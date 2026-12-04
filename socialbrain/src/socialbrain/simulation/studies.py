"""Simulated studies for exploration, long-term outcomes and experiments.

Each answers one question against the hidden ground truth, and reports the answer whichever
way it comes out:

  exploration_study   does spending a few introductions on uncertain picks make the learned
                      model better, and what does it cost while it is happening?
  durable_study       does learning from "still valuable a month later" beat learning from
                      "both said yes" at producing connections that last?
  ab_study            does the experiment machinery find a real difference, and stay quiet
                      when there is none?
"""

from __future__ import annotations

import numpy as np

from .. import db as dbmod
from .. import experiments
from ..experiments.stats import cluster_bootstrap
from ..introductions import cycle
from ..introductions import service as intros
from ..learning import explore, outcomes
from ..matching.engine import Engine, Match
from ..models import Introduction
from .benchmark import K, TruthCache, _fresh_db
from .population import generate
from .truth import durable_value


def _world(n: int, seed: int):
    _fresh_db()
    s = dbmod.new_session()
    w = generate(s, n=n, seed=seed)
    s.commit()
    return s, w, Engine(s)


def _scored(engine: Engine, ids: list[str], k: int = 60) -> dict[str, list[Match]]:
    return {a: engine.recommend(a, k=k) for a in ids}


def _top_value(rank: dict[str, list[str]], value, k: int = K) -> float:
    vals = [float(np.mean([value(a, b) for b in top[:k]])) for a, top in rank.items() if top]
    return round(float(np.mean(vals)), 4)


# ---- exploration -----------------------------------------------------------------------------
def _collect(engine: Engine, truth: TruthCache, scored: dict[str, list[Match]], *, rounds: int, per_round: int,
             rate: float, weighted: bool, rng: np.random.Generator) -> dict:
    """Several rounds of introductions with retraining in between. Returns the data and its cost."""
    rows, labels, metas = [], [], []
    seen: set[frozenset[str]] = set()
    model, ensemble = None, None
    shown_value, explored = [], 0
    for _ in range(rounds):
        round_values = []
        for cands in scored.values():
            fresh = [m for m in cands if frozenset((m.a, m.b)) not in seen]
            ranked = outcomes.rerank(fresh, model)
            picks: list[tuple[Match, dict | None]] = [(m, None) for m in ranked[:per_round]]
            if rate > 0 and rng.random() < rate:
                pick = explore.draw(explore.pool_for(ranked), rng, ensemble=ensemble, rate=rate)
                if pick is not None and picks:
                    picks[-1] = (pick.match, pick.meta())
                    explored += 1
            for m, meta in picks:
                key = frozenset((m.a, m.b))
                if key in seen:
                    continue
                seen.add(key)
                v = truth.mutual(m.a, m.b)
                round_values.append(v)
                rows.append(outcomes.features_of(m))
                labels.append(float(rng.random() < v))
                metas.append(meta)
        shown_value.append(round(float(np.mean(round_values)), 4))
        w = explore.inverse_propensity_weights(metas, base_rate=rate) if weighted else None
        model = outcomes.fit(rows, labels, weights=w) or model
        if rate > 0:
            ensemble = explore.fit_ensemble(rows, labels, rng=rng) or ensemble
    return {"model": model, "examples": len(rows), "explored": explored, "shown_value_by_round": shown_value,
            "shown_value": round(float(np.mean(shown_value)), 4)}


def exploration_study(n: int = 200, seeds: tuple[int, ...] = (51, 52, 53), *, rounds: int = 4, per_round: int = 2,
                      rates: tuple[float, ...] = (explore.RATE, 0.3), verbose: bool = False) -> dict:
    arms: dict[str, dict] = {"exploit_only": {"rate": 0.0, "weighted": False}}
    for r in rates:
        arms[f"explore_{int(round(r * 100))}pct"] = {"rate": r, "weighted": False}
    arms[f"explore_{int(round(rates[-1] * 100))}pct_reweighted"] = {"rate": rates[-1], "weighted": True}
    per: dict[str, list[dict]] = {a: [] for a in arms}
    engine_only = []
    for seed in seeds:
        s, world, engine = _world(n, seed)
        try:
            truth = TruthCache.build(world)
            ids = [u for u in engine.ids if engine.profiles[u].matchable]
            scored = _scored(engine, ids)
            collected = {a: _collect(engine, truth, scored, rounds=rounds, per_round=per_round, rng=np.random.default_rng(seed), **cfg)
                         for a, cfg in arms.items()}
        finally:
            s.close()
        s, world, engine = _world(n, seed + 500)
        try:
            truth = TruthCache.build(world)
            ids = [u for u in engine.ids if engine.profiles[u].matchable]
            scored = _scored(engine, ids, k=40)
            engine_only.append(_top_value({a: [m.b for m in ms] for a, ms in scored.items()}, truth.mutual))
            flat = [m for ms in scored.values() for m in ms]
            y = np.array([truth.mutual(m.a, m.b) for m in flat])
            for a, c in collected.items():
                model = c.pop("model")
                if model is None:
                    continue
                rank = {u: [m.b for m in outcomes.rerank(ms, model)] for u, ms in scored.items()}
                c["test_value"] = _top_value(rank, truth.mutual)
                c["test_corr"] = round(float(np.corrcoef(model.predict([outcomes.features_of(m) for m in flat]), y)[0, 1]), 4)
                per[a].append(c)
                if verbose:
                    print(f"seed {seed} {a:<26} shown {c['shown_value']:.3f}  test value {c['test_value']:.3f}  corr {c['test_corr']:.3f}  explored {c['explored']}")
        finally:
            s.close()
    out = {"n": n, "seeds": list(seeds), "rounds": rounds, "per_round": per_round, "engine_only_test_value": round(float(np.mean(engine_only)), 4), "arms": {}}
    for a, rs in per.items():
        if rs:
            out["arms"][a] = {k: round(float(np.mean([r[k] for r in rs])), 4) for k in ("examples", "explored", "shown_value", "test_value", "test_corr")}
            out["arms"][a]["shown_value_by_round"] = [round(float(np.mean([r["shown_value_by_round"][i] for r in rs])), 4) for i in range(rounds)]
    return out


# ---- long-term outcomes ----------------------------------------------------------------------
def durable_study(n: int = 200, seeds: tuple[int, ...] = (61, 62, 63), *, per_user: int = 6, random_extra: int = 2,
                  response_rate: float = 0.6, verbose: bool = False) -> dict:
    """Train one model on who accepted and one on who still found it valuable later; compare
    both, on a different population, by the share of top picks that are accepted AND last."""
    rows_out = []
    for seed in seeds:
        s, world, engine = _world(n, seed)
        try:
            truth = TruthCache.build(world)
            people = world.people
            rng = np.random.default_rng(seed)
            ids = [u for u in engine.ids if engine.profiles[u].matchable]
            seen: set[frozenset[str]] = set()
            rows, accepted, lasting, known = [], [], [], []
            for a in ids:
                picks = [m.b for m in engine.recommend(a, k=per_user)]
                pool = [b for b in ids if b != a and engine.eligible(engine.profiles[a], engine.profiles[b])]
                if pool and random_extra:
                    picks += [str(x) for x in rng.choice(pool, size=min(random_extra, len(pool)), replace=False)]
                for b in picks:
                    if frozenset((a, b)) in seen:
                        continue
                    seen.add(frozenset((a, b)))
                    rows.append(outcomes.features_of(engine.score_pair(a, b)))
                    yes = rng.random() < truth.mutual(a, b)
                    accepted.append(float(yes))
                    answered = yes and rng.random() < response_rate
                    lasts = rng.random() < durable_value(people[a], people[b], world.seed)
                    known.append(answered)
                    # the follow-up answer: still valuable 1, still in touch only 0.3, neither 0
                    lasting.append((1.0 if lasts else (0.3 if rng.random() < 0.3 else 0.0)) if answered else None)
            base = float(np.mean([v for v in lasting if v is not None]))
            soft = [0.0 if not yes else (v if v is not None else base) for yes, v in zip(accepted, lasting, strict=True)]
            first = outcomes.fit(rows, accepted)
            later = outcomes.fit(rows, soft)
        finally:
            s.close()
        s, world, engine = _world(n, seed + 500)
        try:
            truth = TruthCache.build(world)
            people = world.people
            ids = [u for u in engine.ids if engine.profiles[u].matchable]
            scored = _scored(engine, ids, k=40)

            def lasts_value(a: str, b: str) -> float:
                return truth.mutual(a, b) * durable_value(people[a], people[b], world.seed)  # noqa: B023

            res = {"train_examples": len(rows), "accepted_rate": round(float(np.mean(accepted)), 3),
                   "followups_answered": int(sum(known)), "lasting_rate_among_answered": round(float(np.mean([v == 1.0 for v in lasting if v is not None])), 3)}
            for name, model in (("engine", None), ("learned_from_acceptance", first), ("learned_from_follow_ups", later)):
                rank = {u: [m.b for m in outcomes.rerank(ms, model)] for u, ms in scored.items()}
                res[name] = {"accepted": _top_value(rank, truth.mutual), "accepted_and_lasting": _top_value(rank, lasts_value)}
            if later is not None:
                res["follow_up_model_weights"] = {c["feature"]: c["weight"] for c in later.describe()["coefficients"][:6]}
                res["acceptance_model_weights"] = {c["feature"]: c["weight"] for c in first.describe()["coefficients"][:6]} if first else {}
            rows_out.append(res)
            if verbose:
                print(f"seed {seed}: " + "  ".join(f"{k} {res[k]['accepted_and_lasting']:.3f}" for k in ("engine", "learned_from_acceptance", "learned_from_follow_ups")))
        finally:
            s.close()
    out: dict = {"n": n, "seeds": list(seeds), "response_rate": response_rate, "per_seed": rows_out, "mean": {}}
    for name in ("engine", "learned_from_acceptance", "learned_from_follow_ups"):
        out["mean"][name] = {m: round(float(np.mean([r[name][m] for r in rows_out])), 4) for m in ("accepted", "accepted_and_lasting")}
    return out


# ---- experiments -----------------------------------------------------------------------------
def _answer_by_truth(db, truth: TruthCache, rng: np.random.Generator) -> None:
    """Each side accepts with the probability that they would find the other worthwhile."""
    from sqlalchemy import select

    for i in list(db.scalars(select(Introduction).where(Introduction.status == "pending"))):
        ya = rng.random() < truth.value(i.user_a, i.user_b)
        yb = rng.random() < truth.value(i.user_b, i.user_a)
        intros.respond(db, i.user_a, i.id, bool(ya))
        if ya:
            intros.respond(db, i.user_b, i.id, bool(yb))


def ab_study(n: int = 200, seed: int = 71, *, weeks: int = 3, verbose: bool = False) -> dict:
    """Run a real experiment through the product code path on a synthetic network: the engine's
    selection against the shared-interests baseline, interleaved, answered by the hidden truth.
    Then the same with two identical arms, which must not show a difference."""
    out: dict = {"n": n, "seed": seed, "weeks": weeks}
    for name, arms in (("engine_vs_baseline", [{"name": "interest_overlap"}, {"name": "score_only"}]),
                       ("a_a_check", [{"name": "A", "policy": "score_only"}, {"name": "B", "policy": "score_only"}])):
        s, world, _ = _world(n, seed)
        try:
            truth = TruthCache.build(world)
            rng = np.random.default_rng(seed)
            experiments.create(s, name, arms, baseline=0.2, minimum_lift=0.15)
            for _ in range(weeks):
                cycle.run_cycle(s, Engine(s), rng=rng, explore_rate=0.0, experiment_key=name)
                _answer_by_truth(s, truth, rng)
            res = experiments.results(s, name, seed=seed)
            out[name] = {k: res[k] for k in ("arms", "comparisons", "sample_ratio_p", "enough_data", "verdict")}
            out[name]["planned_per_arm"] = res["experiment"]["planned_per_arm"]
            if verbose:
                print(name, out[name]["arms"], out[name]["comparisons"], out[name]["verdict"])
        finally:
            s.close()
    return out


def false_positive_study(trials: int = 400, *, members: int = 150, per_member: int = 4, rate: float = 0.35,
                         member_effect: float = 0.25, seed: int = 0) -> dict:
    """With no real difference, how often does each analysis claim one at the 5% level?

    Members differ in how readily they accept (a shared member effect), so their observations
    are correlated. The cluster bootstrap should be wrong about 5% of the time; a test that
    treats every row as independent is wrong more often.
    """
    from statistics import NormalDist

    rng = np.random.default_rng(seed)
    z975 = NormalDist().inv_cdf(0.975)
    naive = clustered = 0
    for _ in range(trials):
        arm = rng.integers(0, 2, members)  # each member wholly in one arm: the hard case for a naive test
        p = np.clip(rate + rng.normal(0, member_effect, members), 0.02, 0.98)
        vals, cl, arms = [], [], []
        for m in range(members):
            y = (rng.random(per_member) < p[m]).astype(float)
            vals += list(y)
            cl += [m] * per_member
            arms += [int(arm[m])] * per_member
        vals_a = [v for v, a in zip(vals, arms, strict=True) if a == 0]
        vals_b = [v for v, a in zip(vals, arms, strict=True) if a == 1]
        cl_a = [c for c, a in zip(cl, arms, strict=True) if a == 0]
        cl_b = [c for c, a in zip(cl, arms, strict=True) if a == 1]
        pa, pb = float(np.mean(vals_a)), float(np.mean(vals_b))
        se = np.sqrt(pa * (1 - pa) / len(vals_a) + pb * (1 - pb) / len(vals_b))
        naive += abs(pb - pa) / se > z975 if se > 0 else 0
        r = cluster_bootstrap(vals_a, cl_a, vals_b, cl_b, n_boot=400, rng=rng)
        clustered += r["low"] > 0 or r["high"] < 0
    return {"trials": trials, "members": members, "observations_per_member": per_member,
            "false_positive_rate_rows_independent": round(naive / trials, 3),
            "false_positive_rate_cluster_bootstrap": round(clustered / trials, 3), "target": 0.05}
