"""Controlled exploration: a small, bounded share of introductions the system is unsure about.

A system that only ever shows its current best guesses can never find out where its guesses
are wrong: it has no outcomes for the people it never suggested. So a capped share of
introductions is drawn from *outside* a member's top picks, on purpose, and logged as such.

What "controlled" means here:

  * rate     at most `rate` of members get an exploration pick in a cycle, at most one each
  * floor    a pick must still be a plausible match: above a minimum pair score and a minimum
             for the weaker side, so nobody is used as an experiment on a bad introduction
  * consent  both people must allow `feature:exploration`
  * honesty  the introduction says it is a less certain pick
  * record   every pick is stored with the probability with which it was drawn (its
             propensity), so later analysis can correct for how the data was collected

Which candidate is drawn: optimistic Boltzmann sampling. Each candidate in the pool gets
  u = predicted chance of working out + bonus * uncertainty
and is drawn with probability proportional to exp(u / temperature). Uncertainty is the spread
of predictions across a bootstrap ensemble of the outcome model; before any model exists it is
zero and the draw is a soft preference for higher scores.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ..matching.engine import Match
from . import outcomes

RATE = 0.12
MIN_SCORE = 0.25
MIN_WEAKER_SIDE = 0.15
SKIP_TOP = 5  # a member's top picks are exploitation, not exploration
POOL = 40
TEMPERATURE = 0.15
BONUS = 1.0


@dataclass
class Ensemble:
    """Bootstrap ensemble of outcome models: the spread of its predictions is the uncertainty."""

    models: list[outcomes.OutcomeModel]

    def predict(self, rows: list[list[float]]) -> tuple[np.ndarray, np.ndarray]:
        p = np.stack([m.predict(rows) for m in self.models])
        return p.mean(axis=0), p.std(axis=0)


def fit_ensemble(rows: list[list[float]], labels: list[float], *, size: int = 8, rng: np.random.Generator | None = None) -> Ensemble | None:
    rng = rng or np.random.default_rng(0)
    n = len(rows)
    models = []
    for _ in range(size):
        idx = rng.integers(0, n, n) if n else []
        m = outcomes.fit([rows[i] for i in idx], [labels[i] for i in idx], iters=200)
        if m is not None:
            models.append(m)
    return Ensemble(models) if len(models) >= 2 else None


@dataclass
class Pick:
    match: Match
    propensity: float  # probability this exact introduction was drawn as the member's exploration pick
    pool: int
    uncertainty: float

    def meta(self) -> dict:
        return {"explore": True, "propensity": round(self.propensity, 6), "pool": self.pool, "uncertainty": round(self.uncertainty, 4)}


def pool_for(candidates: list[Match], *, skip_top: int = SKIP_TOP, min_score: float = MIN_SCORE,
             min_weaker: float = MIN_WEAKER_SIDE, size: int = POOL) -> list[Match]:
    """Candidates (best first) a member may be shown as an exploration pick."""
    return [m for m in candidates[skip_top:] if m.score >= min_score and min(m.ab.value, m.ba.value) >= min_weaker][:size]


def draw(pool: list[Match], rng: np.random.Generator, *, ensemble: Ensemble | None = None, rate: float = RATE,
         temperature: float = TEMPERATURE, bonus: float = BONUS) -> Pick | None:
    """Draw one exploration pick from `pool`. The caller has already decided, with probability
    `rate`, that this member explores this cycle; `rate` is only used to record the propensity."""
    if not pool:
        return None
    if ensemble is not None:
        mean, spread = ensemble.predict([outcomes.features_of(m) for m in pool])
    else:
        mean, spread = np.array([m.score for m in pool]), np.zeros(len(pool))
    u = (mean + bonus * spread) / temperature
    p = np.exp(u - u.max())
    p /= p.sum()
    i = int(rng.choice(len(pool), p=p))
    return Pick(pool[i], float(rate * p[i]), len(pool), float(spread[i]))


def explorers(member_ids: list[str], rng: np.random.Generator, rate: float = RATE) -> list[str]:
    """Which members get an exploration pick this cycle: each independently with probability `rate`."""
    ids = sorted(member_ids)
    return [u for u, r in zip(ids, rng.random(len(ids)), strict=True) if r < rate]


def inverse_propensity_weights(metas: list[dict | None], *, base_rate: float = 1.0, cap: float = 20.0) -> list[float]:
    """Example weights that undo the selection: an exploration pick drawn with probability p
    stands for 1/p introductions that could have been made. Exploitation picks count once.
    Weights are capped, the usual guard against a few rare picks dominating the fit."""
    out = []
    for meta in metas:
        if meta and meta.get("explore") and meta.get("propensity"):
            out.append(min(cap, base_rate / float(meta["propensity"])))
        else:
            out.append(1.0)
    return out
