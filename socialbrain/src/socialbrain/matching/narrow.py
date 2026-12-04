"""What the engine did with a request, as counts a member can watch.

Nothing here filters anyone: who is suggested is still decided by the score. These are nested
counts that describe the search honestly: how many people there are, how many answer what was
asked, how many of those can actually be met, and for how many it is worth it both ways. They
exist so an interface can show the engine working with real numbers instead of a spinner.

Only counts leave this module. Nobody who is not suggested is named or described.
"""

from __future__ import annotations

from collections import Counter

from ..core.taxonomy import get_taxonomy
from .engine import Engine, Match, MissionSpec

ANSWERS_SKILL = 0.5  # their skills cover this share of what was asked for
ANSWERS_TOPIC = 0.3  # overlap on the interest or music a request is about
ANSWERS_INTENT = 0.7  # what they are looking for fits what you are looking for
REACH = 0.4  # in person, or both happy to meet remotely (the engine gives that 0.45)
WORTH = 0.2  # value to each side, below which it is not worth an introduction
POOL_CAP = 600  # above this, count within the engine's shortlist and say so

_LINE_FEATURES = ("skill_complement", "interest", "music", "skill_affinity")  # never the personal choices


def _answers(m: Match, mission: MissionSpec | None) -> bool:
    f = m.ab.features
    if mission and mission.seeking:
        return f.get("skill_complement", 0.0) >= ANSWERS_SKILL
    if mission and mission.focus:
        return max(f.get("interest", 0.0), f.get("music", 0.0)) >= ANSWERS_TOPIC
    return f.get("intent", 0.0) >= ANSWERS_INTENT


def narrow(engine: Engine, a_id: str, mission: MissionSpec | None = None) -> dict:
    a = engine.profiles.get(a_id)
    if a is None:
        return {"steps": [], "lines": [], "scored": 0, "sampled": False}
    tax = get_taxonomy()
    everyone = [b for b in engine.ids if b != a_id]
    allowed = [b for b in everyone if engine.eligible(a, engine.profiles[b])]
    sampled = len(allowed) > POOL_CAP
    if sampled:
        keep = set(allowed)
        allowed = [b for b in engine.shortlist(a_id, mission=mission) if b in keep]
    scored = [engine.score_pair(a_id, b, mission) for b in allowed]

    answering = [m for m in scored if _answers(m, mission)]
    need_in_person = bool(mission and mission.in_person)
    reachable = [m for m in answering if (m.in_person if need_in_person else m.in_person or m.ab.features.get("geo", 0.0) >= REACH)]
    both = [m for m in reachable if m.ab.value >= WORTH and m.ba.value >= WORTH]

    if mission and mission.seeking:
        asked = " and ".join(tax.label(c) for c in mission.seeking[:3])
        answer_label = f"have {asked}"
    elif mission and mission.focus:
        answer_label = "share what this is about"
    else:
        answer_label = "are looking for something that fits what you are looking for"
    steps = [
        {"key": "people", "label": "people here", "count": len(everyone)},
        {"key": "answer", "label": answer_label, "count": len(answering)},
        {"key": "reach", "label": "of those, you could meet in person" if need_in_person else "of those, you could actually meet",
         "count": len(reachable), "in_person": sum(1 for m in reachable if m.in_person)},
        {"key": "both", "label": "of those, it is worth it to both of you", "count": len(both)},
    ]

    hits: Counter[str] = Counter()
    for m in both:
        seen = set()
        for feat in _LINE_FEATURES:
            for e in m.ab.evidence.get(feat, []):
                c = e.get("a")
                if c and c not in seen:
                    seen.add(c)
                    hits[c] += 1
    lines = [{"concept": c, "label": tax.label(c), "people": n} for c, n in hits.most_common(8)]
    return {"steps": steps, "lines": lines, "scored": len(scored), "sampled": sampled}
