"""Simpler recommenders the hybrid engine has to beat (validation requirement).

All of them see exactly the same observed profiles as the hybrid engine.
"""

from __future__ import annotations

import numpy as np

from .engine import Engine


def _sets(engine: Engine) -> dict[str, set[str]]:
    return {
        u: set(p.dim("interest")) | set(p.dim("music")) | set(p.dim("skill"))
        for u, p in engine.profiles.items()
    }


def rank_random(engine: Engine, a: str, candidates: list[str], rng: np.random.Generator) -> list[tuple[str, float]]:
    order = rng.permutation(len(candidates))
    return [(candidates[i], 1.0 - k / max(len(candidates), 1)) for k, i in enumerate(order)]


def rank_popularity(engine: Engine, a: str, candidates: list[str]) -> list[tuple[str, float]]:
    """What an engagement-driven feed would do: show the best-connected people to everyone."""
    deg = {c: engine.graph.ties.degree(c) if c in engine.graph.ties else 0 for c in candidates}
    return sorted(deg.items(), key=lambda t: (-t[1], t[0]))


def rank_jaccard(engine: Engine, a: str, candidates: list[str], sets: dict[str, set[str]] | None = None) -> list[tuple[str, float]]:
    """Basic interest-based recommendation: overlap of everything listed on both profiles."""
    sets = sets or _sets(engine)
    sa = sets[a]
    out = []
    for c in candidates:
        sb = sets[c]
        out.append((c, len(sa & sb) / len(sa | sb) if sa and sb else 0.0))
    return sorted(out, key=lambda t: (-t[1], t[0]))


def rank_embedding(engine: Engine, a: str, candidates: list[str]) -> list[tuple[str, float]]:
    """Semantic similarity of whole profiles (nearest neighbours in embedding space)."""
    va = engine.M_all[engine.pos[a]]
    idx = np.array([engine.pos[c] for c in candidates])
    scores = engine.M_all[idx] @ va
    order = np.argsort(-scores)
    return [(candidates[i], float(scores[i])) for i in order]
