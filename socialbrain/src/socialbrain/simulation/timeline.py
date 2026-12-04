"""Does timing matter? A week-by-week simulation of the same network under three policies.

People join over several weeks. Each has a need with a real clock the engine is told about:
how much a week's delay costs them (patience), sometimes a date after which the need is worth
nothing, sometimes a stretch when they are too busy to answer. An introduction succeeds with
the pair's hidden mutual value (`truth.mutual_value`); when it fails, the member has used up
one of a small number of attempts they have patience for. A member whose need is met at week t
after joining at week t0 is worth discount ** (t - t0).

Policies, all using the same engine scores:

  static      every week, the best set of introductions among whoever is free (clocks ignored)
  ready_only  the same, but never introduces someone who is busy or whose date has passed
  time_aware  the timing planner: ready_only, plus waiting when a better fit is likely to join,
              plus giving scarce attention to the pairs that lose most by waiting

The comparison is fair in what each policy knows: none sees the hidden values, and the planner
estimates the arrival rate only from joins it has already seen.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .. import db as dbmod
from ..matching.engine import Engine
from ..matching.optimize import optimize_introductions
from ..timing import DISCOUNT, MemberClock, NeedClock, Planner
from .benchmark import TruthCache, _fresh_db
from .population import generate

BUSY_FACTOR = 0.2  # share of an introduction's chance left when one of the two is too busy to answer
POLICIES = ("static", "ready_only", "time_aware")


@dataclass
class Situation:
    arrival: int
    patience: str
    deadline: int | None  # last week the need is still worth something
    busy: tuple[int, int] | None  # [start, end)

    def busy_at(self, t: int) -> bool:
        return self.busy is not None and self.busy[0] <= t < self.busy[1]

    def lapsed_at(self, t: int) -> bool:
        return self.deadline is not None and t > self.deadline


def situations(ids: list[str], rng: np.random.Generator, *, arrival_weeks: int = 8, initial_share: float = 0.4,
               deadline_share: float = 0.35, busy_share: float = 0.25) -> dict[str, Situation]:
    out = {}
    for u in ids:
        arrival = 0 if rng.random() < initial_share else int(rng.integers(1, arrival_weeks + 1))
        patience = str(rng.choice(["urgent", "normal", "patient"], p=[0.25, 0.5, 0.25]))
        deadline = arrival + int(rng.integers(1, 5)) if rng.random() < deadline_share else None
        busy = None
        if rng.random() < busy_share:
            start = arrival + int(rng.integers(0, 3))
            busy = (start, start + 2)
        out[u] = Situation(arrival, patience, deadline, busy)
    return out


def _clocks(engine: Engine, sit: dict[str, Situation], t: int) -> dict[str, MemberClock]:
    clocks = {}
    for u, s in sit.items():
        left = None if s.deadline is None else max(0, s.deadline - t)
        need = NeedClock(s.patience, left, None, s.lapsed_at(t))
        clocks[u] = MemberClock(busy=s.busy_at(t), needs={i.kind: need for i in engine.profiles[u].intents}, default=need)
    return clocks


def run_policy(policy: str, engine: Engine, truth: TruthCache, sit: dict[str, Situation], cache: dict, *, horizon: int = 16,
               attempts: int = 3, seed: int = 0, per_user: int = 15, min_score: float = 0.2) -> dict:
    rng = np.random.default_rng(seed)
    ids = [u for u in engine.ids if engine.profiles[u].matchable and u in sit]
    left = {u: attempts for u in ids}
    met: dict[str, int] = {}
    tried: set[frozenset[str]] = set()
    joins: list[int] = []
    intros = wasted = 0
    scout = Planner(engine, min_score=min_score, cache=cache)  # only used for its scored candidate lists
    for t in range(horizon):
        arrived = {u for u in ids if sit[u].arrival <= t}
        joins.append(sum(1 for u in ids if sit[u].arrival == t))
        free = {u for u in arrived if left[u] > 0 and u not in met}
        if policy != "static":
            free = {u for u in free if not sit[u].busy_at(t) and not sit[u].lapsed_at(t)}
        if policy == "time_aware":
            rate = float(np.mean(joins[-3:])) if t else 0.0  # week 0 is the founding cohort, not a rate
            planner = Planner(engine, _clocks(engine, sit, t), rate, min_score=min_score, per_user=per_user,
                              attempts=left, known=arrived, available=free, cache=cache, exclude=tried)
            chosen = [(m.a, m.b) for m, _ in planner.plan(1, time_limit=2.0).introduce]
        else:
            scores: dict[frozenset[str], float] = {}
            for u in sorted(free):
                n = 0
                for m in scout._scored(u):
                    if m.b in free and frozenset((u, m.b)) not in tried:
                        scores[frozenset((u, m.b))] = m.score
                        n += 1
                        if n >= per_user:
                            break
            chosen = [(a, b) for a, b, _ in optimize_introductions(scores, 1, time_limit=2.0).pairs]
        for a, b in chosen:
            if frozenset((a, b)) in tried:
                continue
            tried.add(frozenset((a, b)))
            intros += 1
            p = truth.mutual(a, b)
            if sit[a].busy_at(t) or sit[b].busy_at(t):
                p *= BUSY_FACTOR
                wasted += 1
            if sit[a].lapsed_at(t) or sit[b].lapsed_at(t):
                p = 0.0
                wasted += 1
            left[a] -= 1
            left[b] -= 1
            if rng.random() < p:
                met[a] = met[b] = t
    value = sum(DISCOUNT[sit[u].patience] ** (t - sit[u].arrival) for u, t in met.items())
    dated = [u for u in ids if sit[u].deadline is not None]
    return {
        "members": len(ids), "needs_met": round(len(met) / len(ids), 4), "value_per_member": round(value / len(ids), 4),
        "introductions": intros, "success_rate": round(len(met) / 2 / max(intros, 1), 4),
        "wasted_introductions": wasted, "mean_weeks_to_met": round(float(np.mean([t - sit[u].arrival for u, t in met.items()])) if met else 0.0, 2),
        "dated_needs_met_in_time": round(sum(1 for u in dated if u in met) / max(len(dated), 1), 4),
    }


def experiment(n: int = 200, seeds: tuple[int, ...] = (41, 42, 43), *, replicates: int = 3, horizon: int = 16, attempts: int = 3,
               verbose: bool = False) -> dict:
    """Average each policy over independent synthetic networks and outcome draws."""
    rows: dict[str, list[dict]] = {p: [] for p in POLICIES}
    for seed in seeds:
        _fresh_db()
        s = dbmod.new_session()
        try:
            world = generate(s, n=n, seed=seed)
            s.commit()
            engine = Engine(s)
            truth = TruthCache.build(world)
            ids = [u for u in engine.ids if engine.profiles[u].matchable]
            sit = situations(ids, np.random.default_rng(seed * 7 + 1))
            cache: dict = {}
            for policy in POLICIES:
                for r in range(replicates):
                    rows[policy].append(run_policy(policy, engine, truth, sit, cache, horizon=horizon, attempts=attempts, seed=seed * 100 + r))
                if verbose:
                    last = rows[policy][-replicates:]
                    print(f"seed {seed} {policy:<11} value/member {np.mean([x['value_per_member'] for x in last]):.3f}  met {np.mean([x['needs_met'] for x in last]):.3f}")
        finally:
            s.close()
    out = {"n": n, "seeds": list(seeds), "replicates": replicates, "horizon_weeks": horizon, "attempts_per_member": attempts, "policies": {}}
    for policy, rs in rows.items():
        out["policies"][policy] = {k: round(float(np.mean([r[k] for r in rs])), 4) for k in rs[0]}
        out["policies"][policy]["value_per_member_sd"] = round(float(np.std([r["value_per_member"] for r in rs])), 4)
    base = out["policies"]["static"]["value_per_member"]
    for policy in POLICIES:
        out["policies"][policy]["vs_static"] = round(out["policies"][policy]["value_per_member"] / base, 3) if base else None
    return out


def format_table(res: dict) -> str:
    cols = ["value_per_member", "needs_met", "success_rate", "introductions", "wasted_introductions", "mean_weeks_to_met", "dated_needs_met_in_time", "vs_static"]
    lines = [f"{res['n']} members x {len(res['seeds'])} networks x {res['replicates']} outcome draws, {res['horizon_weeks']} weeks", ""]
    lines.append(f"{'policy':<12}" + "".join(f"{c[:16]:>18}" for c in cols))
    for name, v in res["policies"].items():
        lines.append(f"{name:<12}" + "".join(f"{v[c]:>18.3f}" for c in cols))
    return "\n".join(lines)
