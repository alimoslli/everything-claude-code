"""People you already know, and how close you are.

A member can add someone they know in real life, but only through a code they hand over
themselves: there is no directory, no address-book upload and no "people you may know". The
other person entering the code is their agreement that the two of them know each other.

Each side says how close they are. That level is private to whoever set it; the tie counts at
the lower of the two levels, so one person cannot make a friendship warmer than the other
says it is. Ties made through SocialBrain introductions have no level of their own: they start
at 0.5 and grow, or fade, with the answers both give to the follow-up questions.
"""

from __future__ import annotations

import hashlib
import math
import secrets
from datetime import datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..core import places
from ..models import Block, KnowInvite, Relationship, TieCloseness, User, utcnow
from ..privacy import audit, consent

CLOSENESS: dict[str, tuple[str, float]] = {
    "acquaintance": ("We have met", 0.3),
    "friend": ("Friend", 0.55),
    "close_friend": ("Close friend", 0.75),
    "best_friend": ("Best friend", 0.9),
}
INVITE_DAYS = 7
# Time counts: a tie you have had for years is worth more than a new one with the same label. It
# moves up to a quarter of the way toward full strength, about two thirds of that in three years.
DURATION_MAX, DURATION_YEARS = 0.25, 3.0
INTRO_START, INTRO_STEP_UP, INTRO_STEP_DOWN, INTRO_CEILING, INTRO_FLOOR = 0.5, 0.1, 0.15, 0.85, 0.15


class KnownError(ValueError):
    pass


def _hash(code: str) -> str:
    return hashlib.sha256(code.strip().upper().replace("-", "").encode()).hexdigest()


def _pair(a: str, b: str) -> tuple[str, str]:
    return (a, b) if a < b else (b, a)


def _blocked(db: Session, a: str, b: str) -> bool:
    return db.scalar(select(Block.id).where(or_((Block.user_id == a) & (Block.blocked_id == b), (Block.user_id == b) & (Block.blocked_id == a)))) is not None


def _check_level(level: str) -> str:
    if level not in CLOSENESS:
        raise KnownError(f"unknown closeness level: {level}")
    return level


def create_invite(db: Session, user: User, level: str = "friend") -> str:
    """A one-time code for someone you know. Shown once; only its hash is kept."""
    _check_level(level)
    raw = secrets.token_hex(5).upper()  # 10 characters, 40 bits, single use, expires
    db.add(KnowInvite(code_hash=_hash(raw), user_id=user.id, level=level, expires_at=utcnow() + timedelta(days=INVITE_DAYS)))
    db.flush()
    audit.record(db, user.id, f"user:{user.id}", "known.invite", "", {"level": level})
    return f"{raw[:5]}-{raw[5:]}"


def accept_invite(db: Session, user: User, code: str, level: str = "friend") -> Relationship:
    _check_level(level)
    inv = db.scalar(select(KnowInvite).where(KnowInvite.code_hash == _hash(code)))
    if inv is None or inv.used_by or inv.expires_at < utcnow():
        raise KnownError("this code is not valid any more. Ask them for a new one.")
    if inv.user_id == user.id:
        raise KnownError("that is your own code. Give it to someone you know.")
    other = db.get(User, inv.user_id)
    if other is None or other.deleted_at is not None or other.held_at or user.held_at or _blocked(db, user.id, other.id):
        raise KnownError("this code is not valid any more. Ask them for a new one.")
    inv.used_by, inv.used_at = user.id, utcnow()
    a, b = _pair(user.id, other.id)
    rel = db.scalar(select(Relationship).where(Relationship.user_a == a, Relationship.user_b == b, Relationship.kind == "known"))
    if rel is None:
        rel = Relationship(user_a=a, user_b=b, kind="known", source="native", status="verified", strength=CLOSENESS["friend"][1],
                           a_allows_path=consent.allowed(db, a, "feature:path_discovery"),
                           b_allows_path=consent.allowed(db, b, "feature:path_discovery"))
        db.add(rel)
    _set(db, other.id, user.id, inv.level)
    _set(db, user.id, other.id, level)
    db.flush()
    audit.record(db, user.id, f"user:{user.id}", "known.accept", other.id, {"level": level})
    audit.record(db, other.id, "system", "known.accepted_by_them", user.id, {})
    return rel


def _set(db: Session, user_id: str, other_id: str, level: str) -> None:
    row = db.scalar(select(TieCloseness).where(TieCloseness.user_id == user_id, TieCloseness.other_id == other_id))
    if row is None:
        db.add(TieCloseness(user_id=user_id, other_id=other_id, level=level))
    else:
        row.level, row.updated_at = level, utcnow()


def _ties(db: Session, user_id: str) -> list[Relationship]:
    return list(db.scalars(select(Relationship).where(or_(Relationship.user_a == user_id, Relationship.user_b == user_id))))


def set_closeness(db: Session, user: User, other_id: str, level: str) -> None:
    _check_level(level)
    if not any(other_id in (r.user_a, r.user_b) for r in _ties(db, user.id)):
        raise KnownError("you are not connected to this person")
    _set(db, user.id, other_id, level)
    db.flush()
    audit.record(db, user.id, f"user:{user.id}", "known.closeness", other_id, {"level": level})


def remove(db: Session, user: User, other_id: str) -> None:
    """Take a known-person tie away. Introductions you made stay; your level for them goes."""
    a, b = _pair(user.id, other_id)
    for r in db.scalars(select(Relationship).where(Relationship.user_a == a, Relationship.user_b == b, Relationship.kind == "known")):
        db.delete(r)
    for row in db.scalars(select(TieCloseness).where(or_((TieCloseness.user_id == user.id) & (TieCloseness.other_id == other_id),
                                                           (TieCloseness.user_id == other_id) & (TieCloseness.other_id == user.id)))):
        db.delete(row)
    db.flush()
    audit.record(db, user.id, f"user:{user.id}", "known.remove", other_id, {})


def people(db: Session, user: User) -> list[dict]:
    """Everyone you are tied to, with your own level for them (never theirs for you)."""
    mine = {r.other_id: r.level for r in db.scalars(select(TieCloseness).where(TieCloseness.user_id == user.id))}
    out: dict[str, dict] = {}
    for r in _ties(db, user.id):
        oid = r.user_b if r.user_a == user.id else r.user_a
        o = db.get(User, oid)
        if o is None or o.deleted_at is not None:
            continue
        at = places.coords_of(o.city)  # the middle of their city, never where they live
        e = out.setdefault(oid, {"person": {"id": o.id, "display_name": o.display_name, "headline": o.headline, "city": o.city,
                                            "country": places.country_of(o.city), "lat": at[0] if at else None,
                                            "lon": at[1] if at else None, "is_synthetic": o.is_synthetic},
                                 "how": [], "since": r.created_at.isoformat(), "your_level": mine.get(oid)})
        e.setdefault("kinds", []).append(r.kind)
        e["how"].append({"known": "you know each other", "introduced": "introduced through Social Print"}.get(r.kind, "connected"))
        e["since"] = min(e["since"], r.created_at.isoformat())
    for oid, e in out.items():
        # How strong the tie is from your side: your own level (never theirs) and how long it has lasted.
        years = years_since(datetime.fromisoformat(e["since"]))
        base = CLOSENESS[e["your_level"]][1] if e["your_level"] in CLOSENESS else INTRO_START
        e["years"] = round(years, 1)
        e["strength"] = with_duration(base, years)
    return sorted(out.values(), key=lambda e: (-CLOSENESS.get(e["your_level"] or "", ("", 0.0))[1], e["person"]["display_name"]))


def years_since(since: datetime | None, now: datetime | None = None) -> float:
    if since is None:
        return 0.0
    return max(0.0, ((now or utcnow()) - since).total_seconds() / (365.25 * 86400))


def with_duration(strength: float, years: float) -> float:
    """A tie's strength once how long it has lasted is counted."""
    bonus = DURATION_MAX * (1 - math.exp(-years / DURATION_YEARS))
    return round(min(1.0, strength + bonus * (1 - strength)), 3)


def tie_strength(rel_strength: float, levels: list[str]) -> float:
    """What a tie counts for: the lower of the two stated levels, or how the introduction went."""
    stated = [CLOSENESS[x][1] for x in levels if x in CLOSENESS]
    return min(stated) if stated else rel_strength


def ties_among(db: Session, user: User, people_ids: set[str]) -> list[dict]:
    """Which of your people know each other, for drawing the lines between them.

    Only ties both people allow to be used for introduction paths are shown. Strength here is the
    tie's own (how it started, or how its introduction went) and how long it has lasted, never
    either person's private closeness level.
    """
    if len(people_ids) < 2:
        return []
    out: dict[tuple[str, str], dict] = {}
    rows = db.scalars(select(Relationship).where(Relationship.user_a.in_(people_ids), Relationship.user_b.in_(people_ids)))
    for r in rows:
        if not (r.a_allows_path and r.b_allows_path) or _blocked(db, r.user_a, user.id) or _blocked(db, r.user_b, user.id):
            continue
        years = years_since(r.created_at)
        e = out.get((r.user_a, r.user_b))
        s = with_duration(r.strength, years)
        if e is None or s > e["strength"]:
            out[(r.user_a, r.user_b)] = {"a": r.user_a, "b": r.user_b, "strength": s, "years": round(years, 1)}
    return list(out.values())


def after_follow_up(db: Session, intro_user_a: str, intro_user_b: str, *, in_touch: bool, valuable: bool) -> None:
    """An introduction that is still worth something grows warmer; one that faded cools."""
    a, b = _pair(intro_user_a, intro_user_b)
    rel = db.scalar(select(Relationship).where(Relationship.user_a == a, Relationship.user_b == b, Relationship.kind == "introduced"))
    if rel is None:
        return
    if in_touch and valuable:
        rel.strength = round(min(INTRO_CEILING, rel.strength + INTRO_STEP_UP), 3)
    elif not in_touch:
        rel.strength = round(max(INTRO_FLOOR, rel.strength - INTRO_STEP_DOWN), 3)
