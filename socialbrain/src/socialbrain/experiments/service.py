"""Running an experiment: define arms, expose introductions under them, read the result.

Two ways to compare:

  * interleaving (default for ranking policies): every arm proposes its own list of
    introductions for the same members in the same week; the lists are merged by turns and each
    introduction is credited to the arm that contributed it. Members are their own control, so
    far fewer introductions are needed than with separate groups.
  * assignment: each member is deterministically placed in one arm (`assign`), for changes that
    cannot be interleaved, such as how the app explains an introduction.

The result is read once, when the planned number of observations is reached. Looking earlier
and stopping on a good day is how experiments produce false wins; `results` says so when the
plan has not been met.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Experiment, ExperimentExposure, FollowUp, Introduction, IntroOutcome, utcnow
from .stats import cluster_bootstrap, required_per_arm, sample_ratio_p

METRICS: dict[str, str] = {
    "mutual": "Both people accepted the introduction",
    "conversed": "The member reported that they talked",
    "valuable_1m": "A month later the member said the connection was still valuable",
}
RESOLVED = ("mutual", "declined", "expired")


class ExperimentError(ValueError):
    pass


def create(db: Session, key: str, arms: list[str] | list[dict], *, description: str = "", primary_metric: str = "mutual",
           baseline: float | None = None, minimum_lift: float | None = None) -> Experiment:
    """Register an experiment. The first arm is the control. With a baseline rate and the
    smallest lift worth detecting, the number of observations needed per arm is fixed up front."""
    if primary_metric not in METRICS:
        raise ExperimentError(f"unknown metric '{primary_metric}'")
    spec = [a if isinstance(a, dict) else {"name": a} for a in arms]
    # `policy` names what the arm does (see introductions.cycle.ARMS); it defaults to the arm's
    # name, and two arms may share a policy, which is how an A/A check is set up.
    spec = [{"name": str(a["name"]), "weight": float(a.get("weight", 1.0)), "policy": str(a.get("policy", a["name"]))} for a in spec]
    if len(spec) < 2 or len({a["name"] for a in spec}) != len(spec):
        raise ExperimentError("an experiment needs at least two differently named arms")
    if db.get(Experiment, key) is not None:
        raise ExperimentError(f"experiment '{key}' already exists")
    planned = required_per_arm(baseline, minimum_lift) if baseline is not None and minimum_lift else 0
    exp = Experiment(key=key, description=description, arms=spec, primary_metric=primary_metric, planned_per_arm=planned)
    db.add(exp)
    db.flush()
    return exp


def stop(db: Session, key: str) -> Experiment:
    exp = db.get(Experiment, key)
    if exp is None:
        raise ExperimentError("experiment not found")
    exp.status = "stopped"
    db.flush()
    return exp


def assign(key: str, unit_id: str, arms: list[dict] | list[str]) -> str:
    """Deterministic assignment of a member to an arm: the same member always gets the same arm,
    different experiments are independent of each other, and no table lookup is needed."""
    spec = [a if isinstance(a, dict) else {"name": a, "weight": 1.0} for a in arms]
    total = sum(float(a.get("weight", 1.0)) for a in spec)
    x = int.from_bytes(hashlib.sha256(f"{key}|{unit_id}".encode()).digest()[:8], "big") / 2**64 * total
    for a in spec:
        x -= float(a.get("weight", 1.0))
        if x < 0:
            return a["name"]
    return spec[-1]["name"]


def interleave(lists: dict[str, list[frozenset[str]]], capacity: int | dict[str, int], rng: np.random.Generator) -> list[tuple[frozenset[str], str]]:
    """Team-draft interleaving of each arm's ranked introductions under the attention budget.

    Arms take turns in a random order that is redrawn every round; on its turn an arm adds its
    best remaining pair that both members still have room for. A pair is credited to the arm
    that added it, so a pair both arms wanted goes to whichever drew the earlier turn.
    """
    room: dict[str, int] = {}

    def left(u: str) -> int:
        if u not in room:
            room[u] = capacity if isinstance(capacity, int) else capacity.get(u, 0)
        return room[u]

    pos = {arm: 0 for arm in lists}
    taken: set[frozenset[str]] = set()
    out: list[tuple[frozenset[str], str]] = []
    active = sorted(lists)
    while active:
        order = [active[i] for i in rng.permutation(len(active))]
        for arm in order:
            ranked = lists[arm]
            while pos[arm] < len(ranked):
                pair = ranked[pos[arm]]
                pos[arm] += 1
                if pair not in taken and all(left(u) > 0 for u in pair):
                    taken.add(pair)
                    for u in pair:
                        room[u] -= 1
                    out.append((pair, arm))
                    break
            else:
                active = [a for a in active if a != arm]
    return out


def expose(db: Session, key: str, arm: str, intro: Introduction) -> None:
    """Record that this introduction was made under `arm`, once for each of the two members."""
    for uid in (intro.user_a, intro.user_b):
        db.add(ExperimentExposure(experiment_key=key, arm=arm, user_id=uid, intro_id=intro.id))
    db.flush()


def _observations(db: Session, exp: Experiment, metric: str, now: datetime) -> dict[str, tuple[list[float], list[tuple]]]:
    """Per arm: outcome values and, for each, the members it depends on.

    "Both accepted" is one outcome per introduction, shared by its two members, so it is
    counted once. What a member reports (talked, still valuable) is one outcome per member,
    which still depends on the other person, so both are named for the resampling.
    """
    rows = list(db.scalars(select(ExperimentExposure).where(ExperimentExposure.experiment_key == exp.key)))
    intro_ids = {r.intro_id for r in rows}
    intros = {i.id: i for i in db.scalars(select(Introduction).where(Introduction.id.in_(intro_ids)))} if intro_ids else {}
    talked = {(o.intro_id, o.user_id) for o in db.scalars(select(IntroOutcome).where(IntroOutcome.intro_id.in_(intro_ids))) if o.conversed} if intro_ids else set()
    valued = {(f.intro_id, f.user_id) for f in db.scalars(select(FollowUp).where(FollowUp.intro_id.in_(intro_ids), FollowUp.stage == "1m")) if f.valuable} if intro_ids else set()
    out: dict[str, tuple[list[float], list[tuple]]] = {a["name"]: ([], []) for a in exp.arms}
    counted: set[str] = set()
    for r in rows:
        i = intros.get(r.intro_id)
        if i is None or i.status not in RESOLVED or r.arm not in out:
            continue  # unanswered introductions are not outcomes yet
        other = i.user_b if r.user_id == i.user_a else i.user_a
        if metric == "mutual":
            if i.id in counted:
                continue
            counted.add(i.id)
            y = float(i.status == "mutual")
        elif metric == "conversed":
            y = float((r.intro_id, r.user_id) in talked)
        else:
            if (i.resolved_at or i.created_at) > now - timedelta(days=30):
                continue  # too recent for the one-month question to have been asked
            y = float((r.intro_id, r.user_id) in valued)
        out[r.arm][0].append(y)
        out[r.arm][1].append((r.user_id, other))
    return out


def results(db: Session, key: str, *, metric: str | None = None, n_boot: int = 2000, seed: int = 0, now: datetime | None = None) -> dict:
    exp = db.get(Experiment, key)
    if exp is None:
        raise ExperimentError("experiment not found")
    metric = metric or exp.primary_metric
    if metric not in METRICS:
        raise ExperimentError(f"unknown metric '{metric}'")
    obs = _observations(db, exp, metric, now or utcnow())
    control = exp.arms[0]["name"]
    arms = []
    for a in exp.arms:
        vals, members = obs[a["name"]]
        arms.append({"arm": a["name"], "observations": len(vals), "members": len({m for pair in members for m in pair}),
                     "rate": round(float(np.mean(vals)), 4) if vals else None})
    comparisons = []
    for a in exp.arms[1:]:
        cmp = cluster_bootstrap(*obs[control], *obs[a["name"]], n_boot=n_boot, rng=np.random.default_rng(seed))
        comparisons.append({"arm": a["name"], "versus": control, **cmp})
    smallest = min(a["observations"] for a in arms)
    enough = exp.planned_per_arm > 0 and smallest >= exp.planned_per_arm
    srm = sample_ratio_p([a["observations"] for a in arms], [a["weight"] for a in exp.arms])
    if srm is not None and srm < 0.001:
        verdict = "The arms did not receive the planned share of introductions. Fix the assignment before reading anything into this."
    elif not exp.planned_per_arm:
        verdict = "No sample size was planned, so treat the interval as descriptive only."
    elif not enough:
        verdict = f"Too early: {smallest} of {exp.planned_per_arm} planned observations per arm. Do not act on the difference yet."
    else:
        wins = [c for c in comparisons if c["low"] is not None and c["low"] > 0]
        loses = [c for c in comparisons if c["high"] is not None and c["high"] < 0]
        verdict = (f"{', '.join(c['arm'] for c in wins)} beat {control}." if wins else
                   f"{', '.join(c['arm'] for c in loses)} did worse than {control}." if loses else
                   f"No difference from {control} that this much data can tell from chance.")
    return {"experiment": experiment_dict(exp), "metric": metric, "metric_meaning": METRICS[metric], "arms": arms,
            "comparisons": comparisons, "sample_ratio_p": None if srm is None else round(srm, 4), "enough_data": enough, "verdict": verdict}


def experiment_dict(exp: Experiment) -> dict:
    return {"key": exp.key, "description": exp.description, "arms": exp.arms, "primary_metric": exp.primary_metric,
            "planned_per_arm": exp.planned_per_arm, "status": exp.status, "created_at": exp.created_at.isoformat()}


def list_experiments(db: Session) -> list[dict]:
    return [experiment_dict(e) for e in db.scalars(select(Experiment).order_by(Experiment.created_at))]
