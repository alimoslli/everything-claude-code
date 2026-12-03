"""Mutual-consent introductions.

An introduction is a proposal to two people at once. Each answers privately. Only if both say
yes do they learn anything about the other's answer, and only then is contact shared and a tie
created. A "no" is never disclosed: the other side simply never hears back.

Optional outcome feedback (did you talk, did you meet, did it lead to something) is the
system's success measure, in place of engagement. It is used for learning only with each
person's permission.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..matching.engine import Engine, Match
from ..matching.explain import explain
from ..models import Epistemic, Introduction, IntroOutcome, Relationship, User, utcnow
from ..privacy import audit, consent

EXPIRY_DAYS = 14


class IntroError(ValueError):
    pass


def _between(db: Session, a: str, b: str) -> Introduction | None:
    x, y = sorted((a, b))
    return db.scalar(select(Introduction).where(Introduction.user_a == x, Introduction.user_b == y))


def open_count(db: Session, user_id: str) -> int:
    return db.scalar(
        select(func.count()).select_from(Introduction).where(
            or_(Introduction.user_a == user_id, Introduction.user_b == user_id), Introduction.status == "pending"
        )
    ) or 0


def propose(
    db: Session, engine: Engine, match: Match, *, origin: str = "recommendation", mission_id: str | None = None,
    engine_name: str = "hybrid", requested_by: str | None = None, actor: str = "system",
) -> Introduction:
    """Create a pending introduction between match.a and match.b.

    When `requested_by` is one of the two people, their side is recorded as accepted: asking
    for an introduction is itself their yes. The other person still decides privately.
    """
    a, b = sorted((match.a, match.b))
    for uid in (a, b):
        if not consent.allowed(db, uid, "feature:matching"):
            raise IntroError("one of the two people is not open to introductions")
    if _between(db, a, b) is not None:
        raise IntroError("an introduction between these two people already exists")
    cap = get_settings().max_intros_per_user_per_cycle * 3
    for uid in (a, b):
        if uid != requested_by and open_count(db, uid) >= cap:
            raise IntroError("this person already has as many open introductions as they can handle")
    intro = Introduction(
        user_a=a, user_b=b, origin=origin, mission_id=mission_id, engine=engine_name, score=match.score,
        reason_for_a=explain(engine, match, a), reason_for_b=explain(engine, match, b),
        expires_at=utcnow() + timedelta(days=EXPIRY_DAYS),
    )
    if requested_by == a:
        intro.a_decision = "accepted"
    elif requested_by == b:
        intro.b_decision = "accepted"
    db.add(intro)
    db.flush()
    for uid in (a, b):
        audit.record(db, uid, actor, "introduction.propose", intro.id, {"origin": origin, "engine": engine_name})
    return intro


def respond(db: Session, user_id: str, intro_id: str, accept: bool) -> Introduction:
    intro = db.get(Introduction, intro_id)
    if intro is None or user_id not in (intro.user_a, intro.user_b):
        raise IntroError("introduction not found")
    if intro.status != "pending":
        raise IntroError("this introduction is already closed")
    if intro.expires_at and intro.expires_at < utcnow():
        intro.status, intro.resolved_at = "expired", utcnow()
        db.flush()
        raise IntroError("this introduction has expired")
    side = "a" if user_id == intro.user_a else "b"
    setattr(intro, f"{side}_decision", "accepted" if accept else "declined")
    if not accept:
        intro.status, intro.resolved_at = "declined", utcnow()
    elif intro.a_decision == "accepted" and intro.b_decision == "accepted":
        intro.status, intro.resolved_at = "mutual", utcnow()
        if not db.scalar(select(Relationship.id).where(
            Relationship.user_a == intro.user_a, Relationship.user_b == intro.user_b, Relationship.kind == "introduced")):
            db.add(Relationship(
                user_a=intro.user_a, user_b=intro.user_b, kind="introduced", source="socialbrain",
                status=Epistemic.VERIFIED.value, strength=0.5,
                a_allows_path=consent.allowed(db, intro.user_a, "feature:path_discovery"),
                b_allows_path=consent.allowed(db, intro.user_b, "feature:path_discovery"),
            ))
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "introduction.accept" if accept else "introduction.decline", intro.id)
    return intro


def expire_stale(db: Session) -> int:
    n = 0
    for intro in db.scalars(select(Introduction).where(Introduction.status == "pending", Introduction.expires_at < utcnow())):
        intro.status, intro.resolved_at = "expired", utcnow()
        n += 1
    db.flush()
    return n


def view_for(db: Session, intro: Introduction, user_id: str) -> dict | None:
    """What one participant may see. A decline by the other side is never revealed: from the
    viewer's side the introduction just stays unanswered and later lapses."""
    side = "a" if user_id == intro.user_a else "b"
    other_id = intro.user_b if side == "a" else intro.user_a
    mine = getattr(intro, f"{side}_decision")
    theirs = intro.b_decision if side == "a" else intro.a_decision
    other = db.get(User, other_id)
    if other is None:
        return None
    if intro.status == "mutual":
        state = "mutual"
    elif mine == "declined":
        state = "you_declined"
    elif mine == "pending":
        if theirs == "declined" or intro.status in ("declined", "expired"):
            return None  # quietly gone
        state = "awaiting_you"
    else:  # I accepted
        lapsed = intro.expires_at is not None and intro.expires_at < utcnow()
        state = "closed" if (intro.status == "expired" or lapsed) else "awaiting_them"
    out = {
        "id": intro.id, "state": state, "origin": intro.origin, "created_at": intro.created_at.isoformat(),
        "expires_at": intro.expires_at.isoformat() if intro.expires_at else None,
        "other": {"id": other.id, "display_name": other.display_name, "headline": other.headline, "city": other.city, "is_synthetic": other.is_synthetic},
        "reason": intro.reason_for_a if side == "a" else intro.reason_for_b,
    }
    if state == "mutual":
        out["contact"] = {"email": other.email}  # shared only after both said yes
        fb = db.scalar(select(IntroOutcome).where(IntroOutcome.intro_id == intro.id, IntroOutcome.user_id == user_id))
        out["feedback"] = None if fb is None else {
            "conversed": fb.conversed, "met": fb.met, "collaborated": fb.collaborated, "rating": fb.rating, "use_for_learning": fb.use_for_learning,
        }
    return out


def inbox(db: Session, user_id: str) -> list[dict]:
    rows = db.scalars(
        select(Introduction).where(or_(Introduction.user_a == user_id, Introduction.user_b == user_id))
        .order_by(Introduction.created_at.desc())
    )
    return [v for v in (view_for(db, r, user_id) for r in rows) if v is not None]


def record_outcome(
    db: Session, user_id: str, intro_id: str, *, conversed: bool = False, met: bool = False, collaborated: bool = False,
    rating: int | None = None, note: str = "", use_for_learning: bool | None = None,
) -> IntroOutcome:
    intro = db.get(Introduction, intro_id)
    if intro is None or user_id not in (intro.user_a, intro.user_b):
        raise IntroError("introduction not found")
    if intro.status != "mutual":
        raise IntroError("feedback is only possible after both people accepted")
    if rating is not None and not 1 <= rating <= 5:
        raise IntroError("rating must be between 1 and 5")
    learn = consent.allowed(db, user_id, "feature:outcome_learning") if use_for_learning is None else (
        use_for_learning and consent.allowed(db, user_id, "feature:outcome_learning"))
    out = db.scalar(select(IntroOutcome).where(IntroOutcome.intro_id == intro_id, IntroOutcome.user_id == user_id))
    if out is None:
        out = IntroOutcome(intro_id=intro_id, user_id=user_id)
        db.add(out)
    out.conversed, out.met, out.collaborated = conversed or met or collaborated, met, collaborated
    out.rating, out.note, out.use_for_learning = rating, note[:1000], learn
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "introduction.feedback", intro_id, {"use_for_learning": learn})
    return out


def funnel(db: Session) -> dict:
    """Outcome metrics per engine: the numbers the validation study is judged on."""
    out: dict[str, dict] = {}
    intros = list(db.scalars(select(Introduction)))
    outcomes: dict[str, list[IntroOutcome]] = {}
    for o in db.scalars(select(IntroOutcome)):
        outcomes.setdefault(o.intro_id, []).append(o)
    for i in intros:
        e = out.setdefault(i.engine, {"proposed": 0, "answered": 0, "accepted_by_one": 0, "mutual": 0, "conversed": 0, "met": 0, "collaborated": 0, "ratings": []})
        e["proposed"] += 1
        decided = [d for d in (i.a_decision, i.b_decision) if d != "pending"]
        e["answered"] += bool(decided)
        e["accepted_by_one"] += "accepted" in decided
        if i.status == "mutual":
            e["mutual"] += 1
            fb = outcomes.get(i.id, [])
            e["conversed"] += any(o.conversed for o in fb)
            e["met"] += any(o.met for o in fb)
            e["collaborated"] += any(o.collaborated for o in fb)
            e["ratings"] += [o.rating for o in fb if o.rating]
    for e in out.values():
        p = max(e["proposed"], 1)
        e["mutual_rate"] = round(e["mutual"] / p, 3)
        e["conversation_rate"] = round(e["conversed"] / p, 3)
        e["meeting_rate"] = round(e["met"] / p, 3)
        e["mean_rating"] = round(sum(e["ratings"]) / len(e["ratings"]), 2) if e["ratings"] else None
        e.pop("ratings")
    return out
