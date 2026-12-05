"""A profile opens in stages, and each connection sees its own slice.

  suggested   before both said yes: a name, a headline, and why you two might matter to each
              other. Nothing to browse.
  connected   both said yes: the parts of the other person's profile that have to do with why
              you were introduced. Someone you met over music sees your music; someone you met
              to build with sees your skills and projects.
  open        both chose to open up to each other: the whole shareable profile, and the bio.
  known       people who already knew each other and connected by code: how much each sees
              follows how close they both say they are (the lower of the two levels).

Between the first slice and the whole profile, people keep discovering each other: every
follow-up where both are still in touch and still finding it valuable shows one more part
of the profile, and a known tie shows more as both say they are closer. Each view also says
how many shareable things are still to discover, never what they are.

Only items the owner marked shareable are ever shown. Personal choices (the `identity`
dimension) are never part of any slice: they are named only when both people chose the same.
"""

from __future__ import annotations

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..core.intents import IN_PERSON_KINDS
from ..models import Attribute, Introduction, Relationship, TieCloseness, User
from ..privacy import audit, consent

STAGES = {
    "suggested": "You see why you might matter to each other. Profiles open after you both say yes.",
    "connected": "You see the parts of each other's profile that relate to why you were introduced.",
    "open": "You have both opened your full profiles to each other.",
    "known": "You already know each other. The closer you both say you are, the more of each other you see here.",
}
NEXT = {
    "connected": "Each check-in where you are both still in touch shows a little more. Opening up to each other shows everything.",
    "known": "Say how close you are. When you both say you are closer, you each see more.",
}
# A known tie at each strength (the lower of the two stated levels) shows these parts.
KNOWN_DIMS = ((0.75, None), (0.55, ("interest", "music", "skill", "project", "perk")), (0.0, ("interest", "music", "perk")))
# Which parts of a profile a reason for matching points at.
FEATURE_DIMS: dict[str, tuple[str, ...]] = {
    "interest": ("interest",), "music": ("music",), "skill_complement": ("skill", "project"),
    "skill_affinity": ("skill", "profession"), "experience": ("profession", "skill"),
    "ambition": ("goal",), "project_fit": ("project", "skill"),
}
SOCIAL_DIMS = ("interest", "music")
WORK_DIMS = ("skill", "project", "profession", "goal")
ALL_DIMS = ("interest", "music", "skill", "project", "profession", "goal", "perk")
SOCIAL_KINDS = IN_PERSON_KINDS | {"study_group"}


class RevealError(ValueError):
    pass


def _tie(db: Session, a: str, b: str, kind: str = "introduced") -> Relationship | None:
    return db.scalar(select(Relationship).where(
        Relationship.kind == kind,
        or_((Relationship.user_a == a) & (Relationship.user_b == b), (Relationship.user_a == b) & (Relationship.user_b == a)),
    ))


def _reason(db: Session, viewer: str, person: str) -> dict:
    intro = db.scalar(select(Introduction).where(
        Introduction.status == "mutual",
        or_((Introduction.user_a == viewer) & (Introduction.user_b == person), (Introduction.user_a == person) & (Introduction.user_b == viewer)),
    ).order_by(Introduction.created_at.desc()))
    if intro is None:
        return {}
    return intro.reason_for_a if intro.user_a == viewer else intro.reason_for_b


def relevant_dims(reason: dict) -> list[str]:
    """Parts of a profile that relate to why two people were introduced."""
    dims: list[str] = []
    for r in [*reason.get("reasons", []), *reason.get("for_them", [])]:
        for d in FEATURE_DIMS.get(r.get("feature", ""), ()):
            if d not in dims:
                dims.append(d)
    for c in reason.get("context", []):  # what one of them could show the other is part of why they met
        if c.get("feature") in ("new", "new_from_you"):
            for d in c.get("dims", []):
                if d not in dims:
                    dims.append(d)
    if not dims:  # thin evidence: fall back on what the introduction was for
        dims = list(SOCIAL_DIMS if reason.get("for_intent") in SOCIAL_KINDS else WORK_DIMS)
    return [*dims, "perk"]  # what someone offers in return is always part of the exchange


def stage(db: Session, viewer: str, person: str) -> tuple[str, Relationship | None]:
    tie = _tie(db, viewer, person)
    if tie is None:
        known_tie = _tie(db, viewer, person, "known")
        return ("known", known_tie) if known_tie is not None else ("suggested", None)
    return ("open" if tie.a_opened and tie.b_opened else "connected"), tie


def _known_dims(db: Session, viewer: str, person: str, tie: Relationship) -> tuple[str, ...]:
    from ..identity import known

    levels = [r.level for r in db.scalars(select(TieCloseness).where(or_(
        (TieCloseness.user_id == viewer) & (TieCloseness.other_id == person),
        (TieCloseness.user_id == person) & (TieCloseness.other_id == viewer))))]
    # both must have said something; until then it counts as the lowest step
    strength = known.tie_strength(tie.strength, levels) if len(levels) == 2 else 0.0
    for floor, dims in KNOWN_DIMS:
        if strength >= floor:
            return dims or ALL_DIMS
    return KNOWN_DIMS[-1][1] or ALL_DIMS


def _discovered_dims(db: Session, viewer: str, person: str, st: str, tie: Relationship) -> tuple[str, ...]:
    if st == "open":
        return ALL_DIMS
    if st == "known":
        return _known_dims(db, viewer, person, tie)
    dims = list(relevant_dims(_reason(db, viewer, person)))
    # every lasting check-in warmed the tie by one step; each step shows one more part
    from ..identity.known import INTRO_START, INTRO_STEP_UP

    steps = max(0, round((tie.strength - INTRO_START) / INTRO_STEP_UP))
    for d in ALL_DIMS:
        if steps <= 0:
            break
        if d not in dims:
            dims.append(d)
            steps -= 1
    return tuple(dims)


def profile_for(db: Session, viewer: str, person: str) -> dict:
    """What `viewer` may see of `person` right now."""
    st, tie = stage(db, viewer, person)
    out: dict = {"stage": st, "about": STAGES[st], "items": {}}
    if tie is None:
        return out
    if st != "known":
        mine = tie.a_opened if tie.user_a == viewer else tie.b_opened
        theirs = tie.b_opened if tie.user_a == viewer else tie.a_opened
        out.update(you_opened=mine, they_opened=theirs)
    dims = _discovered_dims(db, viewer, person, st, tie)
    rows = db.scalars(select(Attribute).where(
        Attribute.user_id == person, Attribute.visibility == "shareable", Attribute.review.in_(("none", "accepted")),
        Attribute.dimension.in_(ALL_DIMS),
    ).order_by(Attribute.weight.desc()))
    allowed = {d: consent.allowed(db, person, f"category:{d}:sharing") for d in ALL_DIMS}
    hidden: set[tuple[str, str]] = set()
    for a in rows:
        if not allowed.get(a.dimension):
            continue
        if a.dimension not in dims:
            hidden.add((a.dimension, a.label))
            continue
        got = out["items"].setdefault(a.dimension, [])
        if a.label not in [x["label"] for x in got]:
            got.append({"label": a.label, "status": a.status})
    out["undiscovered"] = len(hidden)
    if st in NEXT and hidden:
        out["next"] = NEXT[st]
    if st == "open":
        other = db.get(User, person)
        out["bio"] = other.bio if other else ""
    return out


def open_up(db: Session, viewer: str, person: str, on: bool = True) -> dict:
    """Offer (or withdraw) your full profile to someone you are connected with. It becomes
    visible only when they have done the same."""
    tie = _tie(db, viewer, person)
    if tie is None:
        raise RevealError("you can open your profile only to someone you have been introduced to")
    if tie.user_a == viewer:
        tie.a_opened = on
    else:
        tie.b_opened = on
    db.flush()
    audit.record(db, viewer, f"user:{viewer}", "profile.open" if on else "profile.close", person)
    return profile_for(db, viewer, person)
