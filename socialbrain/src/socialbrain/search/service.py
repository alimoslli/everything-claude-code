"""Natural-language social search: "designers in Berlin who like climbing".

A search is read-only. The query is interpreted into filters (skill family, topic family,
city) and the people who pass them are ranked by the same reciprocal engine used for
recommendations, so every result carries the same kind of explanation. Only people who are
discoverable and allow matching can appear; only items they allow to be shared can make them
match a filter; and searching never contacts anyone.
"""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..agents.llm import get_llm
from ..core.taxonomy import get_taxonomy
from ..matching.engine import Engine, MissionSpec
from ..matching.explain import explain
from ..matching.profile import PersonProfile
from ..models import User
from ..privacy import audit, consent

# Role nouns people type instead of a skill, mapped to taxonomy concept ids (a parent id covers
# everything beneath it).
ROLE_WORDS = {
    r"designers?": ["skill:ux_design", "skill:creative"], r"engineers?|developers?|programmers?|coders?": ["skill:engineering"],
    r"marketers?": ["skill:marketing"], r"data scientists?": ["skill:data"], r"product managers?|pms?": ["skill:product_management"],
    r"researchers?": ["skill:research"], r"writers?": ["skill:technical_writing", "skill:copywriting"], r"sales ?people|sellers?": ["skill:sales"],
}
_SOCIAL = re.compile(r"cofounder|co-founder|mentor|hir(e|ing)|job|role|collab|help|advice|study|learn")


def _city(db: Session, q: str) -> str | None:
    ql = q.lower()
    for name in db.scalars(select(User.city).where(User.city != "").distinct()):
        if re.search(rf"\b(in|from|near|around|based in)\s+{re.escape(name.lower())}\b", ql):
            return name
    return None


def _family(concepts: list[str]) -> set[str]:
    """Each concept plus everything beneath it in the taxonomy ("design" includes "ux design")."""
    tax = get_taxonomy()
    out = set(concepts)
    grew = True
    while grew:
        grew = False
        for c in tax.concepts.values():
            if c.parent in out and c.id not in out:
                out.add(c.id)
                grew = True
    return out


def _has(p: PersonProfile, dims: tuple[str, ...], family: set[str]) -> bool:
    return any(cid in family and it.shareable and not it.pending for d in dims for cid, it in p.dim(d).items())


def search(db: Session, user: User, query: str, engine: Engine | None = None, k: int = 10) -> dict:
    consent.require(db, user.id, "feature:matching")
    engine = engine or Engine(db)
    tax = get_taxonomy()
    ql = query.lower()
    parsed = get_llm().parse_mission(query)
    skills = [tax.resolve(s) for s in parsed.get("seeking", [])]
    topics = [tax.resolve(s) for s in parsed.get("focus", [])]
    # the interpreter drops skills for purely social requests; a search keeps every concept named
    for cid, _ in tax.extract(ql):
        (skills if tax.get(cid).dimension == "skill" else topics).append(cid)
    named = {c for c in skills if c}
    for pattern, ids in ROLE_WORDS.items():
        if re.search(rf"\b(?:{pattern})\b", ql):
            # "engineers who know rust": the specific skill already says which engineers
            role = [c for c in ids if tax.get(c)]
            if not any(n in _family(role) for n in named):
                skills += role
    skills = list(dict.fromkeys(c for c in skills if c))
    topics = list(dict.fromkeys(c for c in topics if c))
    city = _city(db, query)
    near_me = bool(re.search(r"near me|nearby|in my city|\blocal\b", ql))
    if _SOCIAL.search(ql):
        kind = parsed["kind"]
    else:
        kind = "advice" if skills and not topics else "friend"
    spec = MissionSpec(kind=kind, seeking=skills, focus=topics, in_person=near_me, text=query)

    skill_family, topic_family = _family(skills), _family(topics)
    me = engine.profiles.get(user.id)

    def passes(p: PersonProfile, strict: bool) -> bool:
        if p.id == user.id or not p.matchable or (me is not None and not engine.eligible(me, p)):
            return False
        if city and p.city != city:
            return False
        checks = []
        if skills:
            checks.append(_has(p, ("skill",), skill_family))
        if topics:
            checks.append(_has(p, ("interest", "music"), topic_family))
        return all(checks) if strict else (any(checks) if checks else True)

    relaxed = False
    pool = [p.id for p in engine.profiles.values() if passes(p, True)]
    if not pool and skills and topics:
        pool, relaxed = [p.id for p in engine.profiles.values() if passes(p, False)], True
    matches = engine.recommend(user.id, k=k, mission=spec, candidates=pool) if me is not None else []
    audit.record(db, user.id, f"user:{user.id}", "search.run", "", {"results": len(matches)})
    return {
        "query": query,
        "interpreted": {"kind": kind, "skills": [tax.label(c).lower() for c in skills], "topics": [tax.label(c).lower() for c in topics], "city": city,
                        "near_me": near_me, "interpreted_by": get_llm().name},
        "matched_people": len(pool), "relaxed": relaxed,
        "note": ("Nobody matched every part of the query, so these match at least one part." if relaxed
                 else "People match, but none are close enough to meet in person." if pool and not matches and near_me else None),
        "results": [
            {"person": {"id": m.b, "display_name": engine.profiles[m.b].name, "headline": engine.profiles[m.b].headline,
                        "city": engine.profiles[m.b].city, "is_synthetic": engine.profiles[m.b].is_synthetic},
             "score": round(m.score, 3), "explanation": explain(engine, m, user.id)}
            for m in matches
        ],
    }
