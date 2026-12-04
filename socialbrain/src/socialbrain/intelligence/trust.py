"""Trust intelligence: authenticity and safety signals, with reasons.

The score is a transparent sum of observable facts. It never uses protected characteristics,
never uses popularity, and is shown to the person it describes together with its reasons.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import (
    Attribute,
    Block,
    ConnectorAccount,
    Epistemic,
    Introduction,
    IntroOutcome,
    Relationship,
    Report,
    User,
    utcnow,
)

BASE = 0.2


@dataclass
class Trust:
    score: float
    reasons: list[dict] = field(default_factory=list)


def _score(parts: list[tuple[str, float]]) -> Trust:
    total = BASE + sum(v for _, v in parts)
    return Trust(round(max(0.0, min(1.0, total)), 3), [{"signal": k, "effect": round(v, 3)} for k, v in parts if v])


def trust_scores(db: Session, user_ids: list[str] | None = None) -> dict[str, Trust]:
    """Batch computation for all (or the given) users."""
    q = select(User).where(User.deleted_at.is_(None))
    if user_ids is not None:
        q = q.where(User.id.in_(user_ids))
    users = list(db.scalars(q))
    ids = {u.id for u in users}
    now = utcnow()

    accounts: dict[str, int] = defaultdict(int)
    for uid, n in db.execute(
        select(ConnectorAccount.user_id, func.count()).where(ConnectorAccount.status == "connected", ConnectorAccount.external_id != "")
        .group_by(ConnectorAccount.user_id)
    ):
        accounts[uid] = n
    verified_ties: dict[str, int] = defaultdict(int)
    for a, b in db.execute(select(Relationship.user_a, Relationship.user_b).where(Relationship.status == Epistemic.VERIFIED.value)):
        verified_ties[a] += 1
        verified_ties[b] += 1
    blocks: dict[str, int] = defaultdict(int)
    for uid, n in db.execute(select(Block.blocked_id, func.count()).group_by(Block.blocked_id)):
        blocks[uid] = n
    reports: dict[str, int] = defaultdict(int)
    for uid, n in db.execute(select(Report.reported_id, func.count()).where(Report.status.in_(("open", "upheld"))).group_by(Report.reported_id)):
        reports[uid] = n
    filled: dict[str, set[str]] = defaultdict(set)
    for uid, dim in db.execute(select(Attribute.user_id, Attribute.dimension).where(Attribute.review != "rejected", Attribute.dimension.not_in(("identity", "perk"))).distinct()):
        filled[uid].add(dim)
    good_intros: dict[str, int] = defaultdict(int)
    for intro, out in db.execute(
        select(Introduction, IntroOutcome).join(IntroOutcome, IntroOutcome.intro_id == Introduction.id)
        .where(IntroOutcome.rating >= 4)
    ):
        other = intro.user_b if out.user_id == intro.user_a else intro.user_a
        good_intros[other] += 1  # credit goes to the person who was rated

    out: dict[str, Trust] = {}
    for u in users:
        if u.id not in ids:
            continue
        age_days = (now - u.created_at).days
        parts = [
            ("email verified", 0.15 if u.email_verified else 0.0),
            ("identity checked: a real adult", 0.2 if u.verification == "id_checked" else 0.0),
            ("connected accounts with a verified handle", min(0.3, 0.1 * accounts[u.id])),
            ("account age", min(0.1, 0.1 * age_days / 90.0)),
            ("ties confirmed from both sides", min(0.2, 0.05 * verified_ties[u.id])),
            ("introductions the other person rated well", min(0.15, 0.05 * good_intros[u.id])),
            ("profile completeness", min(0.1, 0.025 * len(filled[u.id]))),
            ("blocked by other members", -min(0.6, 0.15 * blocks[u.id])),
            ("reported by other members", -min(0.6, 0.25 * reports[u.id])),
        ]
        out[u.id] = _score(parts)
    return out
