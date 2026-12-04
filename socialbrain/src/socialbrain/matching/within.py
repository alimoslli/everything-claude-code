"""Asking among the people you already know.

"Who do I know in Germany who can do sales?" is answered from your own ties before anyone new:
nobody is introduced, nobody is contacted, and you only see what each person chose to share.
The order is how well they answer what you asked, then how close you are.
"""

from __future__ import annotations

from ..core import places
from ..core.taxonomy import get_taxonomy
from .engine import Engine, MissionSpec

ANSWERS = 0.5  # skills: they cover at least half of what was asked for
TOPIC = 0.3  # interests or music: enough overlap with what the request is about


def _answer(engine: Engine, a_id: str, b_id: str, spec: MissionSpec) -> tuple[float, list[str]]:
    b = engine.profiles[b_id]
    tax = get_taxonomy()
    if spec.seeking:
        skills = b.dim("skill")
        hit = [c for c in spec.seeking if c in skills and skills[c].shareable]
        return len(hit) / len(spec.seeking), [tax.label(c) for c in hit]
    if spec.focus:
        mine = {**b.dim("interest"), **b.dim("music")}
        hit = [c for c in spec.focus if c in mine and mine[c].shareable]
        return (len(hit) / len(spec.focus)) if hit else 0.0, [tax.label(c) for c in hit]
    m = engine.score_pair(a_id, b_id, spec)
    return m.ab.features.get("intent", 0.0), []


def among_known(engine: Engine, a_id: str, spec: MissionSpec, place: dict | None = None, k: int = 5) -> list[dict]:
    out = []
    for b_id in engine.graph.neighbors(a_id):
        b = engine.profiles.get(b_id)
        if b is None or engine.graph.blocked(a_id, b_id) or not places.matches(place, b.city):
            continue
        share, labels = _answer(engine, a_id, b_id, spec)
        need = ANSWERS if spec.seeking else TOPIC if spec.focus else 0.7
        if share < need:
            continue
        closeness = engine.graph.ties[a_id][b_id]["strength"]
        out.append({"id": b_id, "share": round(share, 2), "labels": labels, "closeness": round(closeness, 2)})
    out.sort(key=lambda r: (-r["share"], -r["closeness"], r["id"]))
    return out[:k]
