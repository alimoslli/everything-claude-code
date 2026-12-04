"""Long-term outcomes: asking again, later, whether an introduction is still worth something.

Whether two people both said yes is a first impression. What the system is for is connections
that are still valuable weeks and months later, so each person in an accepted introduction is
asked three short questions over time: after a week, a month and six months. Are you still in
touch? Is it still valuable to you?

Rules:
  * answers are private to the person who gave them; the other person never sees them
  * only the latest unanswered stage is ever asked; older unanswered ones are skipped, not piled up
  * an answer is used for learning only if that person allows `feature:outcome_learning`
  * the operator sees counts per stage, never individual answers
"""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import FollowUp, Introduction, User, utcnow
from ..privacy import audit, consent

STAGES: dict[str, int] = {"1w": 7, "1m": 30, "6m": 182}
STAGE_TITLES = {"1w": "A week on", "1m": "A month on", "6m": "Six months on"}
ORDER = list(STAGES)


class FollowUpError(ValueError):
    pass


def schedule(db: Session, intro: Introduction, start: datetime | None = None) -> int:
    """Create the follow-ups for both people of an introduction that just became mutual."""
    start = start or intro.resolved_at or utcnow()
    have = {(f.user_id, f.stage) for f in db.scalars(select(FollowUp).where(FollowUp.intro_id == intro.id))}
    n = 0
    for uid in (intro.user_a, intro.user_b):
        for stage, days in STAGES.items():
            if (uid, stage) not in have:
                db.add(FollowUp(intro_id=intro.id, user_id=uid, stage=stage, due_at=start + timedelta(days=days)))
                n += 1
    db.flush()
    return n


def due(db: Session, user_id: str, now: datetime | None = None) -> list[dict]:
    """The questions waiting for this member: at most one per introduction, the latest stage due."""
    now = now or utcnow()
    rows = list(db.scalars(select(FollowUp).where(
        FollowUp.user_id == user_id, FollowUp.due_at <= now, FollowUp.answered_at.is_(None), FollowUp.skipped.is_(False))))
    latest: dict[str, FollowUp] = {}
    for f in sorted(rows, key=lambda f: ORDER.index(f.stage)):
        older = latest.get(f.intro_id)
        if older is not None:
            older.skipped = True  # a later question replaces it
        latest[f.intro_id] = f
    db.flush()
    out = []
    for f in latest.values():
        intro = db.get(Introduction, f.intro_id)
        other = db.get(User, intro.user_b if intro and intro.user_a == user_id else intro.user_a) if intro else None
        if intro is None or other is None or intro.status != "mutual":
            continue
        out.append({
            "id": f.id, "intro_id": f.intro_id, "stage": f.stage, "title": STAGE_TITLES[f.stage], "due_at": f.due_at.isoformat(),
            "other": {"id": other.id, "display_name": other.display_name},
            "questions": {"in_touch": f"Are you and {other.display_name} still in touch?", "valuable": "Is this connection still valuable to you?"},
        })
    return sorted(out, key=lambda d: d["due_at"])


def answer(db: Session, user_id: str, followup_id: str, *, in_touch: bool, valuable: bool,
           use_for_learning: bool | None = None, now: datetime | None = None) -> FollowUp:
    f = db.get(FollowUp, followup_id)
    if f is None or f.user_id != user_id:
        raise FollowUpError("follow-up not found")
    now = now or utcnow()
    if f.due_at > now:
        raise FollowUpError("this question is not due yet")
    allowed = consent.allowed(db, user_id, "feature:outcome_learning")
    f.in_touch, f.valuable, f.answered_at, f.skipped = in_touch, valuable, now, False
    f.use_for_learning = allowed if use_for_learning is None else (use_for_learning and allowed)
    intro = db.get(Introduction, f.intro_id)
    if intro is not None:
        from ..identity.known import after_follow_up

        after_follow_up(db, intro.user_a, intro.user_b, in_touch=in_touch, valuable=valuable)
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "introduction.follow_up", f.intro_id, {"stage": f.stage, "use_for_learning": f.use_for_learning})
    return f


def skip(db: Session, user_id: str, followup_id: str) -> None:
    f = db.get(FollowUp, followup_id)
    if f is None or f.user_id != user_id:
        raise FollowUpError("follow-up not found")
    f.skipped = True
    db.flush()


def retention(db: Session, now: datetime | None = None) -> dict:
    """Per stage and per engine: how many were asked, answered, still in touch, still valuable."""
    now = now or utcnow()
    engines = {i.id: i.engine for i in db.scalars(select(Introduction).where(Introduction.status == "mutual"))}
    out: dict[str, dict] = {}
    for f in db.scalars(select(FollowUp).where(FollowUp.due_at <= now)):
        eng = engines.get(f.intro_id)
        if eng is None:
            continue
        for key in ("all", eng):
            row = out.setdefault(key, {}).setdefault(f.stage, {"due": 0, "answered": 0, "in_touch": 0, "valuable": 0})
            row["due"] += 1
            if f.answered_at is not None:
                row["answered"] += 1
                row["in_touch"] += bool(f.in_touch)
                row["valuable"] += bool(f.valuable)
    for stages in out.values():
        for row in stages.values():
            a = row["answered"]
            row["response_rate"] = round(a / row["due"], 3) if row["due"] else None
            row["in_touch_rate"] = round(row["in_touch"] / a, 3) if a else None
            row["valuable_rate"] = round(row["valuable"] / a, 3) if a else None
    return {k: {s: v[s] for s in ORDER if s in v} for k, v in out.items()}


def durable_scores(db: Session) -> dict[str, float]:
    """For each introduction with a consented follow-up answer: how durable it turned out, in [0, 1].

    Per person the latest answered stage counts (valuable 1, in touch but not valuable 0.3,
    neither 0); the pair's score is the lower of the two when both answered, because an
    introduction that kept its value for only one of them was not a reciprocal success.
    """
    latest: dict[tuple[str, str], FollowUp] = {}
    q = select(FollowUp).where(FollowUp.answered_at.is_not(None), FollowUp.use_for_learning.is_(True))
    for f in db.scalars(q):
        key = (f.intro_id, f.user_id)
        if key not in latest or ORDER.index(f.stage) > ORDER.index(latest[key].stage):
            latest[key] = f
    per_intro: dict[str, list[float]] = {}
    for (intro_id, _), f in latest.items():
        per_intro.setdefault(intro_id, []).append(1.0 if f.valuable else (0.3 if f.in_touch else 0.0))
    return {k: min(v) for k, v in per_intro.items()}
