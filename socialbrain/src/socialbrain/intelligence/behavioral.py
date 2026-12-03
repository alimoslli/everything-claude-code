"""Behavioral intelligence: how a person's interests are changing, from permitted observations.

Only timestamps of attributes the user has allowed us to keep are used. Nothing here tracks
activity inside SocialBrain (there is no engagement signal anywhere in the system).
"""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Attribute, utcnow

HALF_LIFE_DAYS = 540.0
FLOOR = 0.4


def recency_weight(observed_at: datetime | None, source: str, now: datetime | None = None) -> float:
    """Statements the user made natively do not decay; observed evidence fades slowly."""
    if observed_at is None or source == "native":
        return 1.0
    age = max(0.0, ((now or utcnow()) - observed_at).total_seconds() / 86400.0)
    return max(FLOOR, 0.5 ** (age / HALF_LIFE_DAYS))


def interest_trends(db: Session, user_id: str, now: datetime | None = None) -> dict[str, list[dict]]:
    now = now or utcnow()
    emerging, fading = [], []
    by_concept: dict[str, list[Attribute]] = {}
    for a in db.scalars(select(Attribute).where(
        Attribute.user_id == user_id, Attribute.review != "rejected", Attribute.dimension.in_(["interest", "music", "skill"]),
    )):
        by_concept.setdefault(a.concept, []).append(a)
    for concept, rows in by_concept.items():
        first = min(r.created_at for r in rows)
        last = max(r.observed_at for r in rows)
        item = {"concept": concept, "label": rows[0].label, "dimension": rows[0].dimension}
        if now - first <= timedelta(days=90) and now - last <= timedelta(days=90):
            emerging.append({**item, "since": first.date().isoformat()})
        elif all(r.source != "native" for r in rows) and now - last > timedelta(days=365):
            fading.append({**item, "last_seen": last.date().isoformat()})
    return {"emerging": sorted(emerging, key=lambda d: d["label"]), "fading": sorted(fading, key=lambda d: d["label"])}
