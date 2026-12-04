"""The weekly cycle: where timing, exploration and experiments meet and become introductions.

One run decides, for the whole network at once, which introductions the system proposes on
its own this week (introductions a member asks for are separate and immediate):

  1. read every member's situation: needs and their clocks, life events, attention left
  2. timing: for each good pair, introduce now, wait, or hold (`timing.Planner`)
  3. exploration: a capped share of members get one less certain pick, logged with its
     propensity (`learning.explore`), taken out of their attention budget before step 4
  4. selection: the pairs with most to gain from acting now, under everyone's attention
     budget; when an experiment is running, each arm proposes its own selection and the
     proposals are interleaved (`experiments.interleave`)
  5. every introduction is created pending for both people, tagged with how it was chosen and
     told, in plain words, why now

Every variable in steps 1 to 3 changes what comes out of step 4. Nothing is sent anywhere:
an introduction is a proposal both people answer privately.
"""

from __future__ import annotations

from datetime import datetime, timedelta

import numpy as np
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import experiments, timing
from ..config import get_settings
from ..learning import explore
from ..learning import outcomes as learning
from ..matching import baselines
from ..matching.engine import Engine, Match
from ..matching.optimize import optimize_introductions
from ..models import Experiment, Introduction, utcnow
from ..privacy import consent
from . import service as intros

ARMS: dict[str, str] = {
    "timing": "The timing planner: act where waiting loses most",
    "score_only": "Best total pair score, with no waiting for a better fit",
    "interest_overlap": "Shared interests only (the baseline every app has)",
}
ATTEMPT_WINDOW_DAYS = 60
EXPLORE_NOTE = ("This one is a less certain pick. A small share of introductions are chosen from outside your top "
                "matches so the system keeps learning who really fits. You can switch this off in Privacy.")


def _attention(db: Session, ids: list[str], now: datetime) -> tuple[dict[str, int], dict[str, int]]:
    """Per member: room for new introductions this cycle, and attempts left before they tire."""
    s = get_settings()
    per_cycle = s.max_intros_per_user_per_cycle
    open_now: dict[str, int] = {}
    recent_misses: dict[str, int] = {}
    since = now - timedelta(days=ATTEMPT_WINDOW_DAYS)
    for i in db.scalars(select(Introduction).where(or_(Introduction.status == "pending", Introduction.created_at > since))):
        for uid in (i.user_a, i.user_b):
            if i.status == "pending":
                open_now[uid] = open_now.get(uid, 0) + 1
            elif i.status in ("declined", "expired"):
                recent_misses[uid] = recent_misses.get(uid, 0) + 1
    room = {u: max(0, per_cycle - open_now.get(u, 0)) for u in ids}
    attempts = {u: max(1, per_cycle - recent_misses.get(u, 0)) for u in ids}
    return room, attempts


def _arm_pairs(arm: str, planner: timing.Planner, room: dict[str, int], per_user: int) -> list[frozenset[str]]:
    """One arm's own choice of introductions, best first.

    Arms differ in how they rank and whether they wait. None of them may introduce someone who
    said they are busy or away, or act on a need whose date has passed: that is the member's
    instruction, not a tuning choice, so held pairs are removed for every arm.
    """
    engine = planner.engine
    if arm == "timing":
        return [frozenset((m.a, m.b)) for m, _ in planner.plan(room).introduce]
    scores: dict[frozenset[str], float] = {}
    if arm == "score_only":
        for u in engine.ids:
            if room.get(u, 0) > 0:
                for m in planner.candidates(u)[:per_user]:
                    if room.get(m.b, 0) > 0 and planner.decide(m).action != "hold":
                        scores[frozenset((m.a, m.b))] = m.score
    elif arm == "interest_overlap":
        sets = baselines._sets(engine)
        free = [u for u in engine.ids if room.get(u, 0) > 0 and engine.profiles[u].matchable]
        for u in free:
            cand = [v for v in free if engine.eligible(engine.profiles[u], engine.profiles[v]) and frozenset((u, v)) not in planner.exclude]
            for v, sc in baselines.rank_jaccard(engine, u, cand, sets)[:per_user]:
                if sc > 0 and frozenset((u, v)) not in scores and planner.decide(engine.score_pair(u, v)).action != "hold":
                    scores[frozenset((u, v))] = sc
    else:
        raise experiments.ExperimentError(f"unknown arm '{arm}'; known arms: {', '.join(ARMS)}")
    return [frozenset((a, b)) for a, b, _ in optimize_introductions(scores, room).pairs]


def run_cycle(db: Session, engine: Engine, *, now: datetime | None = None, rng: np.random.Generator | None = None,
              explore_rate: float = explore.RATE, experiment_key: str | None = None, model: learning.OutcomeModel | None = None,
              ensemble: explore.Ensemble | None = None, per_user: int = 15, dry_run: bool = False) -> dict:
    now = now or utcnow()
    rng = rng or np.random.default_rng()
    ids = [u for u in engine.ids if engine.profiles[u].matchable]
    room, attempts = _attention(db, ids, now)
    success = (lambda m: float(model.predict([learning.features_of(m)])[0])) if model is not None else None
    planner = timing.Planner(engine, timing.load_clocks(db, now), timing.arrival_rate(db, now), per_user=per_user,
                             attempts=attempts, success=success)

    chosen: list[tuple[Match, str, dict, timing.Decision | None]] = []  # match, arm, meta, timing decision
    used: set[frozenset[str]] = set()

    # Exploration first: its picks come out of the same attention budget as everything else.
    explored = 0
    if explore_rate > 0:
        willing = {u for u in ids if room[u] > 0 and consent.allowed(db, u, "feature:exploration")}
        for u in explore.explorers(sorted(willing), rng, explore_rate):
            if room[u] <= 0:
                continue
            pool = [m for m in explore.pool_for(planner.candidates(u))
                    if m.b in willing and room[m.b] > 0 and frozenset((m.a, m.b)) not in used
                    and planner.decide(m).action != "hold"]
            pick = explore.draw(pool, rng, ensemble=ensemble, rate=explore_rate)
            if pick is None:
                continue
            m = pick.match
            used.add(frozenset((m.a, m.b)))
            room[m.a] -= 1
            room[m.b] -= 1
            chosen.append((m, "exploration", pick.meta(), planner.decide(m)))
            explored += 1
    planner.exclude = set(used)

    exp = db.get(Experiment, experiment_key) if experiment_key else None
    if experiment_key and (exp is None or exp.status != "running"):
        raise experiments.ExperimentError("experiment not found or not running")
    if exp is not None:
        lists = {a["name"]: _arm_pairs(a.get("policy", a["name"]), planner, dict(room), per_user) for a in exp.arms}
        for pair, arm in experiments.interleave(lists, dict(room), rng):
            a, b = sorted(pair)
            m = engine.score_pair(a, b)
            chosen.append((m, arm, {"experiment": exp.key, "arm": arm}, planner.decide(m)))
        plan_summary = {"arms": {arm: len(v) for arm, v in lists.items()}}
    else:
        plan = planner.plan(room)
        chosen += [(m, "hybrid", {}, d) for m, d in plan.introduce]
        plan_summary = plan.summary()

    created, skipped = [], 0
    for m, arm, meta, decision in chosen:
        if dry_run:
            created.append({"a": m.a, "b": m.b, "score": m.score, "how": arm, "gain": round(decision.gain, 4) if decision else None})
            continue
        notes: dict[str, dict] = {}
        for uid in (m.a, m.b):
            note: dict = {}
            if decision is not None and decision.action == "introduce":
                note["why_now"] = decision.view(m, uid)["reasons"]
            if meta.get("explore"):
                note["exploration"] = EXPLORE_NOTE
            notes[uid] = note
        try:
            intro = intros.propose(db, engine, m, origin="exploration" if meta.get("explore") else "cycle",
                                   engine_name="hybrid" if arm == "exploration" else arm, meta=meta, notes=notes)
        except intros.IntroError:
            skipped += 1
            continue
        if exp is not None and meta.get("experiment"):
            experiments.expose(db, exp.key, arm, intro)
        created.append({"id": intro.id, "a": m.a, "b": m.b, "score": m.score, "how": arm})
    return {"proposed": len(created), "explored": explored, "skipped": skipped, "experiment": exp.key if exp else None,
            "decisions": plan_summary, "joins_per_week": round(planner.joins, 2), "introductions": created, "dry_run": dry_run}
