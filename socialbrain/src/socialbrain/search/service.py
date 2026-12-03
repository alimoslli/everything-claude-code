"""Natural-language social search: "designers in Berlin who like climbing".

A search is a read-only, one-off mission: the query is interpreted into the same MissionSpec
the engine already understands, so results are ranked by reciprocal value and come with the
same explanations as recommendations. Only people who are discoverable and allow matching can
appear, and searching never contacts anyone.
"""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..agents.llm import get_llm
from ..core.taxonomy import get_taxonomy
from ..matching.engine import Engine, MissionSpec
from ..matching.explain import explain
from ..models import User
from ..privacy import audit, consent


def _city(db: Session, q: str) -> str | None:
    cities = {c.lower(): c for c in db.scalars(select(User.city).where(User.city != "").distinct())}
    ql = q.lower()
    for low, name in cities.items():
        if re.search(rf"\b(in|from|near|around)\s+{re.escape(low)}\b", ql):
            return name
    return None


def search(db: Session, user: User, query: str, engine: Engine | None = None, k: int = 10) -> dict:
    consent.require(db, user.id, "feature:matching")
    engine = engine or Engine(db)
    tax = get_taxonomy()
    parsed = get_llm().parse_mission(query)
    seeking = [tax.canonical(s, "skill")[0] for s in parsed.get("seeking", [])]
    focus = [tax.canonical(s, "interest")[0] for s in parsed.get("focus", [])]
    city = _city(db, query)
    near_me = bool(re.search(r"near me|nearby|in my city|local", query.lower()))
    # A bare topical query ("people into jazz") should not be forced into a social intent.
    topical = not re.search(r"cofounder|co-founder|mentor|hir|job|role|friend|play|group|collab|help|advice|study|learn", query.lower())
    kind = "friend" if topical and not seeking else ("advice" if topical else parsed["kind"])
    spec = MissionSpec(kind=kind, seeking=seeking, focus=focus, in_person=near_me, text=query)
    pool = None
    if city:
        pool = [p.id for p in engine.profiles.values() if p.city == city]
    matches = engine.recommend(user.id, k=k if not city else 200, mission=spec, candidates=pool)
    if seeking or focus:
        key = "skill_complement" if seeking else None
        matches = [
            m for m in matches
            if (key and m.ab.features.get(key, 0) > 0.3) or (focus and max(m.ab.features.get("interest", 0), m.ab.features.get("music", 0)) > 0.25)
        ]
    matches = matches[:k]
    audit.record(db, user.id, f"user:{user.id}", "search.run", "", {"results": len(matches)})
    return {
        "query": query,
        "interpreted": {"kind": kind, "skills": [tax.label(c) for c in seeking], "topics": [tax.label(c) for c in focus], "city": city, "near_me": near_me},
        "results": [
            {
                "person": {"id": m.b, "display_name": engine.profiles[m.b].name, "headline": engine.profiles[m.b].headline,
                           "city": engine.profiles[m.b].city, "is_synthetic": engine.profiles[m.b].is_synthetic},
                "score": round(m.score, 3), "explanation": explain(engine, m, user.id),
            }
            for m in matches
        ],
    }
