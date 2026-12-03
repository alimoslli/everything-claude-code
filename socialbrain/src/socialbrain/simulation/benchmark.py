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


def learning_experiment(n: int = 200, train_seed: int = 31, test_seed: int = 32, *, per_user: int = 6, explore: int = 2, k: int = K) -> dict:
    """Does learning from simulated introduction outcomes improve ranking on an unseen population?

    Train world: every member is shown their top `per_user` engine picks plus `explore` random
    eligible people; each pair becomes mutual with probability equal to its hidden mutual value.
    A logistic model is fitted on those outcomes, then used to re-rank on a different world.
    """
    from ..learning import outcomes

    def world_for(seed: int):
        _fresh_db()
        s = dbmod.new_session()
        w = generate(s, n=n, seed=seed)
        s.commit()
        return s, w, Engine(s)

    s, world, engine = world_for(train_seed)
    try:
        truth = TruthCache.build(world)
        rng = np.random.default_rng(train_seed)
        ids = [u for u in engine.ids if engine.profiles[u].matchable]
        seen: set[frozenset[str]] = set()
        rows, labels = [], []
        for a in ids:
            picks = [m.b for m in engine.recommend(a, k=per_user)]
            pool = [b for b in ids if b != a and engine.eligible(engine.profiles[a], engine.profiles[b])]
            if pool and explore:
                picks += [str(x) for x in rng.choice(pool, size=min(explore, len(pool)), replace=False)]
            for b in picks:
                key = frozenset((a, b))
                if key in seen:
                    continue
                seen.add(key)
                rows.append(outcomes.features_of(engine.score_pair(a, b)))
                labels.append(int(rng.random() < truth.mutual(a, b)))
        model = outcomes.fit(rows, labels)
    finally:
        s.close()
    if model is None:
        return {"trained": False}

    s, world, engine = world_for(test_seed)
    try:
        truth = TruthCache.build(world)
        ids = [u for u in engine.ids if engine.profiles[u].matchable]
        eligible = {a: [b for b in ids if engine.eligible(engine.profiles[a], engine.profiles[b])] for a in ids}
        base, learned = {}, {}
        pairs, y = [], []
        for a in ids:
            scored = engine.recommend(a, k=40)
            if not scored:
                continue
            base[a] = [m.b for m in scored]
            learned[a] = [m.b for m in outcomes.rerank(scored, model)]
            pairs += [outcomes.features_of(m) for m in scored[:10]]
            y += [truth.mutual(a, m.b) for m in scored[:10]]
        pred = model.predict(pairs)
        res = {
            "trained": True, "train_examples": model.n, "train_positive_rate": round(model.positives / model.n, 3),
            "engine": _metrics(base, truth, eligible, k), "engine_plus_learned": _metrics(learned, truth, eligible, k),
            "corr_learned_vs_truth": round(float(np.corrcoef(pred, np.array(y))[0, 1]), 3),
            "corr_engine_vs_truth": round(float(np.corrcoef(np.array([r[0] for r in pairs]), np.array(y))[0, 1]), 3),
            "model": model.describe(), "n": n, "train_seed": train_seed, "test_seed": test_seed,
        }
    finally:
        s.close()
    return res



def resilience_experiment(n: int = 200, seed: int = 21, *, k: int = K) -> dict:
    """Platform independence, measured: how much matching quality is left when sources vanish?

    Worst case for each provider: it shuts down AND everything derived from it has to be purged
    (the strictest reading of a provider's termination terms). Items a member had personally
    confirmed stay, because by then they are the member's own statements. The last row removes
    every external source at once, leaving only native identity and first-party connections.
    """
    from sqlalchemy import select

    from ..integrations.service import CONNECTORS, IntegrationService
    from ..models import ConnectorAccount, User

    def measure(purge: list[str], native_share: float = 1.0) -> dict:
        _fresh_db()
        s = dbmod.new_session()
        try:
            world = generate(s, n=n, seed=seed, native_share=native_share)
            svc = IntegrationService(s)
            accounts = 0
            for provider in purge:
                svc.provider_shutdown(provider, "resilience experiment")
                for acc in list(s.scalars(select(ConnectorAccount).where(ConnectorAccount.provider == provider))):
                    svc.disconnect(s.get(User, acc.user_id), provider, delete_data=True)
                    accounts += 1
            s.commit()
            engine = Engine(s)
            truth = TruthCache.build(world)
            ids = [u for u in engine.ids if engine.profiles[u].matchable]
            eligible = {a: [b for b in ids if engine.eligible(engine.profiles[a], engine.profiles[b])] for a in ids}
            ranks = {a: [m.b for m in engine.recommend(a, k=25)] for a in ids if eligible[a]}
            sets = baselines._sets(engine)
            jac = {a: [c for c, _ in baselines.rank_jaccard(engine, a, eligible[a], sets)] for a in ids if eligible[a]}
            m, j = _metrics(ranks, truth, eligible, k), _metrics(jac, truth, eligible, k)
            return {"accounts_removed": accounts, "mv@k": m["mv@k"], "ndcg@k": m["ndcg@k"], "coverage": m["coverage"], "jaccard_mv@k": j["mv@k"]}
        finally:
            s.close()

    providers = [p for p in CONNECTORS if p != "manual"]
    rows = {"all sources available": measure([])}
    for p in providers:
        rows[f"without {p}"] = measure([p])
    rows["no external source at all"] = measure(providers)
    base = rows["all sources available"]["mv@k"]
    for r in rows.values():
        r["retained"] = round(r["mv@k"] / base, 3) if base else None
    # The same question for members who state little about themselves (a third of the default).
    sparse = {"all sources available": measure([], 0.35), "no external source at all": measure(providers, 0.35)}
    sb = sparse["all sources available"]["mv@k"]
    for r in sparse.values():
        r["retained"] = round(r["mv@k"] / sb, 3) if sb else None
    return {"n": n, "seed": seed, "k": k, "scenarios": rows, "sparse_native_profiles": sparse}
