"""Benchmark: does the hybrid engine beat simpler recommenders, and by how much?

Every method ranks the same eligible candidates from the same observed data. Quality is
judged against the hidden ground truth (`truth.mutual_value`), which no method can see.

Reported per method, averaged over users and seeds:
  mv@k      mean true mutual value of the top-k (expected share of worthwhile introductions)
  ndcg@k    ranking quality against the ideal ordering
  onesided  mean |value to a - value to b| in the top-k (lower = more reciprocal)
  coverage  share of members who appear in at least one other member's top-k
  gini      inequality of exposure (0 = everyone suggested equally often)
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass

import numpy as np

from .. import db as dbmod
from ..integrations import fixtures
from ..matching import baselines
from ..matching.engine import Engine, Match
from ..matching.optimize import greedy_introductions, optimize_introductions
from ..privacy import keys
from .population import World, generate
from .truth import value_to

K = 5


@dataclass
class TruthCache:
    world: World
    _v: dict[tuple[str, str], float]

    @classmethod
    def build(cls, world: World) -> TruthCache:
        return cls(world, {})

    def value(self, a: str, b: str) -> float:
        key = (a, b)
        v = self._v.get(key)
        if v is None:
            v = self._v[key] = value_to(self.world.people[a], self.world.people[b], self.world.seed)
        return v

    def mutual(self, a: str, b: str) -> float:
        return self.value(a, b) * self.value(b, a)


def _gini(counts: np.ndarray) -> float:
    if counts.sum() == 0:
        return 0.0
    x = np.sort(counts.astype(float))
    n = len(x)
    return float((2 * np.arange(1, n + 1) - n - 1) @ x / (n * x.sum()))


def _metrics(rankings: dict[str, list[str]], truth: TruthCache, eligible: dict[str, list[str]], k: int = K) -> dict[str, float]:
    mv, ndcg, onesided = [], [], []
    exposure: dict[str, int] = {u: 0 for u in truth.world.people}
    discounts = 1.0 / np.log2(np.arange(2, k + 2))
    for a, ranked in rankings.items():
        top = ranked[:k]
        if not top:
            continue
        gains = np.array([truth.mutual(a, b) for b in top])
        mv.append(float(gains.mean()))
        onesided.append(float(np.mean([abs(truth.value(a, b) - truth.value(b, a)) for b in top])))
        ideal = np.sort(np.array([truth.mutual(a, b) for b in eligible[a]]))[::-1][:k]
        dcg = float(gains @ discounts[: len(gains)])
        idcg = float(ideal @ discounts[: len(ideal)])
        ndcg.append(dcg / idcg if idcg > 0 else 0.0)
        for b in top:
            exposure[b] += 1
    counts = np.array(list(exposure.values()))
    return {
        "mv@k": round(float(np.mean(mv)), 4), "ndcg@k": round(float(np.mean(ndcg)), 4),
        "onesided": round(float(np.mean(onesided)), 4), "coverage": round(float((counts > 0).mean()), 4),
        "gini": round(_gini(counts), 4),
    }


def _fresh_db() -> None:
    dbmod.init_engine("sqlite://")
    dbmod.create_all()
    keys.set_kms(keys.LocalKMS(in_memory=True))
    fixtures.reset_world()


def evaluate_world(engine: Engine, world: World, *, k: int = K, seed: int = 0, optimizer: bool = True, capacity: int = 3) -> dict:
    truth = TruthCache.build(world)
    rng = np.random.default_rng(seed)
    ids = [u for u in engine.ids if engine.profiles[u].matchable]
    eligible = {a: [b for b in ids if engine.eligible(engine.profiles[a], engine.profiles[b])] for a in ids}
    sets = baselines._sets(engine)
    rankings: dict[str, dict[str, list[str]]] = {m: {} for m in ("random", "popularity", "jaccard", "embedding", "hybrid_one_way", "hybrid")}
    matches: dict[frozenset[str], Match] = {}
    for a in ids:
        cand = eligible[a]
        if not cand:
            continue
        rankings["random"][a] = [c for c, _ in baselines.rank_random(engine, a, cand, rng)]
        rankings["popularity"][a] = [c for c, _ in baselines.rank_popularity(engine, a, cand)]
        rankings["jaccard"][a] = [c for c, _ in baselines.rank_jaccard(engine, a, cand, sets)]
        rankings["embedding"][a] = [c for c, _ in baselines.rank_embedding(engine, a, cand)]
        scored = engine.recommend(a, k=10**6)  # uses the engine's own shortlist, as in production
        rankings["hybrid"][a] = [m.b for m in scored[:25]]
        # Ablation: same features, but ranked only by what `a` gets (no reciprocity).
        rankings["hybrid_one_way"][a] = [m.b for m in sorted(scored, key=lambda m: (-m.ab.value, m.b))[:25]]
        for m in scored[:12]:
            key = frozenset((m.a, m.b))
            if key not in matches or matches[key].score < m.score:
                matches[key] = m
    out = {name: _metrics(r, truth, eligible, k) for name, r in rankings.items()}

    if optimizer:
        # System-level selection: each member has attention for `capacity` introductions.
        hybrid_scores = {p: m.score for p, m in matches.items()}
        jac_scores: dict[frozenset[str], float] = {}
        for a, ranked in rankings["jaccard"].items():
            sa = sets[a]
            for b in ranked[:12]:
                sb = sets[b]
                jac_scores[frozenset((a, b))] = len(sa & sb) / len(sa | sb) if sa and sb else 0.0

        def realised(sel) -> dict:
            pairs = [(a, b) for a, b, _ in sel.pairs]
            per_user: dict[str, int] = {}
            for a, b in pairs:
                per_user[a] = per_user.get(a, 0) + 1
                per_user[b] = per_user.get(b, 0) + 1
            return {
                "introductions": len(pairs),
                "expected_successes": round(sum(truth.mutual(a, b) for a, b in pairs), 2),
                "mean_mutual_value": round(float(np.mean([truth.mutual(a, b) for a, b in pairs])) if pairs else 0.0, 4),
                "members_with_intro": len(per_user), "members_total": len(ids),
            }

        out["selection"] = {
            "jaccard_greedy": realised(greedy_introductions(jac_scores, capacity)),
            "hybrid_greedy": realised(greedy_introductions(hybrid_scores, capacity)),
            "hybrid_optimized": realised(optimize_introductions(hybrid_scores, capacity)),
        }
    return out


def run(n: int = 300, seeds: tuple[int, ...] = (11, 12, 13), *, k: int = K, weights: dict | None = None, verbose: bool = False,
        aggregate_how: str = "harmonic") -> dict:
    """Generate independent synthetic populations and average the metrics."""
    per_seed = []
    for seed in seeds:
        t = time.time()
        _fresh_db()
        s = dbmod.new_session()
        try:
            world = generate(s, n=n, seed=seed)
            s.commit()
            engine = Engine(s, weights=weights, aggregate=aggregate_how)
            res = evaluate_world(engine, world, k=k, seed=seed)
        finally:
            s.close()
        per_seed.append(res)
        if verbose:
            print(f"seed {seed}: {time.time() - t:.1f}s  hybrid mv@k={res['hybrid']['mv@k']}  jaccard mv@k={res['jaccard']['mv@k']}")
    return aggregate(per_seed) | {"n": n, "seeds": list(seeds), "k": k}


def aggregate(per_seed: list[dict]) -> dict:
    methods = [m for m in per_seed[0] if m != "selection"]
    out: dict = {"methods": {}}
    for m in methods:
        out["methods"][m] = {
            metric: {"mean": round(float(np.mean([r[m][metric] for r in per_seed])), 4),
                     "std": round(float(np.std([r[m][metric] for r in per_seed])), 4)}
            for metric in per_seed[0][m]
        }
    if "selection" in per_seed[0]:
        out["selection"] = {
            name: {metric: round(float(np.mean([r["selection"][name][metric] for r in per_seed])), 3) for metric in per_seed[0]["selection"][name]}
            for name in per_seed[0]["selection"]
        }
    return out


def format_table(result: dict) -> str:
    lines = [f"Population {result['n']} synthetic members x {len(result['seeds'])} seeds, top-{result['k']}", ""]
    cols = ["mv@k", "ndcg@k", "onesided", "coverage", "gini"]
    lines.append(f"{'method':<16}" + "".join(f"{c:>12}" for c in cols))
    for m, vals in result["methods"].items():
        lines.append(f"{m:<16}" + "".join(f"{vals[c]['mean']:>12.3f}" for c in cols))
    if "selection" in result:
        lines += ["", "Selecting introductions under a per-member attention budget:"]
        cols2 = ["introductions", "expected_successes", "mean_mutual_value", "members_with_intro", "members_total"]
        lines.append(f"{'strategy':<18}" + "".join(f"{c:>20}" for c in cols2))
        for name, vals in result["selection"].items():
            lines.append(f"{name:<18}" + "".join(f"{vals[c]:>20.2f}" for c in cols2))
    return "\n".join(lines)


if __name__ == "__main__":  # pragma: no cover
    r = run(verbose=True)
    print(format_table(r))
    print(json.dumps(r)[:200])
