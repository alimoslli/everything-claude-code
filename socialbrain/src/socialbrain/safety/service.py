"""Reports, holds and removals.

The structure of the product does most of the safety work: nobody can browse or search for
people, nobody can message anyone before both said yes, and a no is never revealed. This module
covers what structure cannot: someone behaving badly after an introduction, or someone who
should not be here at all.

- A member can report only a person they were introduced to. The report is private: the person
  reported is never told who it was, or that it was a report.
- A report always separates the two for good (a block), and withdraws a pending introduction.
- Some reasons hold the reported account at once, until a person has looked at it: a threat, or
  a belief that the member is under 18. Otherwise an account is held when two different members
  have reported it.
- A held account takes no part in matching and its pending introductions lapse quietly.
- Removing an account records a keyed hash of its email (and of the person, where an identity
  check ran) so the same person cannot simply sign up again.
"""

from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..core.taxonomy import says_minor, sensitive_categories
from ..models import BannedIdentity, Block, Introduction, Report, User, utcnow
from ..privacy import audit
from ..privacy.crypto import keyed_digest
from ..privacy.keys import get_kms

REASONS: dict[str, str] = {
    "unwanted_advances": "Made it romantic or sexual when that is not what this was",
    "harassment": "Harassment or abuse",
    "threat": "Threats, or I feel unsafe",
    "not_genuine": "Not who they said they were",
    "selling": "Selling, recruiting or spam",
    "possible_minor": "I think this person is under 18",
    "other": "Something else",
}
IMMEDIATE = frozenset({"threat", "possible_minor"})  # one report holds the account until reviewed
HOLD_AFTER = 2  # otherwise: this many different members


class SafetyError(ValueError):
    pass


def email_digest(email: str) -> str:
    return keyed_digest(get_kms().pepper(), f"ban:email:{email.strip().lower()}")


def is_banned(db: Session, *, email: str | None = None, person_digest: str | None = None) -> bool:
    digests = [d for d in (email_digest(email) if email else None, person_digest) if d]
    return bool(digests) and db.scalar(select(BannedIdentity.id).where(BannedIdentity.digest.in_(digests))) is not None


def hold(db: Session, user: User, reason: str) -> None:
    """Take an account out of matching until a person has reviewed it."""
    if user.held_at is not None:
        return
    user.held_at, user.hold_reason = utcnow(), reason[:40]
    for intro in db.scalars(select(Introduction).where(
        Introduction.status == "pending", or_(Introduction.user_a == user.id, Introduction.user_b == user.id))):
        intro.status, intro.resolved_at = "expired", utcnow()  # the other person just never hears back
    db.flush()
    audit.record(db, user.id, "system:safety", "account.hold", "", {"reason": "under review"})


def release(db: Session, user: User, actor: str = "operator") -> None:
    user.held_at, user.hold_reason = None, ""
    for r in db.scalars(select(Report).where(Report.reported_id == user.id, Report.status == "open")):
        r.status, r.reviewed_at = "dismissed", utcnow()
    db.flush()
    audit.record(db, user.id, actor, "account.release")


def remove(db: Session, user: User, actor: str = "operator") -> dict:
    """Remove a member for good and make sure the same person cannot rejoin."""
    from ..privacy.lifecycle import delete_account

    db.add(BannedIdentity(digest=email_digest(user.email), kind="email"))
    if user.person_digest:
        db.add(BannedIdentity(digest=user.person_digest, kind="person"))
    for r in db.scalars(select(Report).where(Report.reported_id == user.id, Report.status == "open")):
        r.status, r.reviewed_at = "upheld", utcnow()
    db.flush()
    audit.record(db, user.id, actor, "account.remove")
    return delete_account(db, user)


def report(db: Session, reporter_id: str, reported_id: str, reason: str, detail: str = "") -> Report:
    if reason not in REASONS:
        raise SafetyError("unknown reason")
    target = db.get(User, reported_id)
    if target is None or reported_id == reporter_id:
        raise SafetyError("person not found")
    intro = db.scalar(select(Introduction).where(
        or_((Introduction.user_a == reporter_id) & (Introduction.user_b == reported_id),
            (Introduction.user_a == reported_id) & (Introduction.user_b == reporter_id))
    ).order_by(Introduction.created_at.desc()))
    if intro is None:
        raise SafetyError("you can only report someone you were introduced to")

    rep = db.scalar(select(Report).where(Report.reporter_id == reporter_id, Report.reported_id == reported_id))
    if rep is None:
        rep = Report(reporter_id=reporter_id, reported_id=reported_id, intro_id=intro.id, reason=reason)
        db.add(rep)
    rep.reason, rep.status = reason, "open"
    rep.detail = detail[:2000]  # sealed under the reporter's key
    if not db.scalar(select(Block.id).where(Block.user_id == reporter_id, Block.blocked_id == reported_id)):
        db.add(Block(user_id=reporter_id, blocked_id=reported_id))
    if intro.status == "pending":
        from ..introductions.service import respond

        mine = intro.a_decision if intro.user_a == reporter_id else intro.b_decision
        if mine != "declined":
            respond(db, reporter_id, intro.id, False)  # a quiet no; the other side is told nothing
    db.flush()
    reporters = db.scalar(select(func.count(func.distinct(Report.reporter_id))).where(
        Report.reported_id == reported_id, Report.status.in_(("open", "upheld")))) or 0
    if reason in IMMEDIATE or reporters >= HOLD_AFTER:
        hold(db, target, reason)
    audit.record(db, reporter_id, f"user:{reporter_id}", "report.file", "", {"reason": reason})
    return rep


def screen(db: Session, user: User, text: str, *, shown: bool = False) -> list[str]:
    """Look at something a member just wrote. Returns notices for the member.

    Text that says the writer is under 18 holds the account. Text that will be shown to matches
    and touches a special category gets a notice, so the member decides knowingly; it is not
    blocked, because saying it is their choice.
    """
    notices: list[str] = []
    if not text:
        return notices
    if says_minor(text):
        hold(db, user, "possible_minor")
        notices.append("Social Print is for adults only. Your account is paused until we have checked your age.")
    cats = sensitive_categories(text)
    if cats and shown:
        notices.append(
            f"This mentions something personal ({', '.join(cats)}). It will be visible to people you are matched with. "
            "To be matched on it without showing it, add it under 'Things I choose to be matched on' instead."
        )
    return notices


def queue(db: Session) -> dict:
    """What a reviewer needs: held accounts and open reports. Operator use only."""
    users = {u.id: u for u in db.scalars(select(User))}
    reports = [
        {"id": r.id, "reported": r.reported_id, "reported_name": users[r.reported_id].display_name if r.reported_id in users else "",
         "reason": r.reason, "reason_text": REASONS.get(r.reason, r.reason), "detail": r.detail, "created_at": r.created_at.isoformat()}
        for r in db.scalars(select(Report).where(Report.status == "open").order_by(Report.created_at))
    ]
    held = [
        {"id": u.id, "display_name": u.display_name, "reason": u.hold_reason, "held_at": u.held_at.isoformat(),
         "reports": sum(1 for r in reports if r["reported"] == u.id)}
        for u in users.values() if u.held_at is not None
    ]
    return {"held": held, "reports": reports}
