"""First-party network intelligence (Layer C): learn from how introductions actually went.

The engine's hand-set scoring is a prior. Once members answer introductions and (optionally)
report what happened, those outcomes become SocialBrain's own data, independent of any external
platform. This module fits a small, inspectable model on them and uses it to re-rank.

Rules:
  * an outcome is used only if BOTH people in the pair currently allow `feature:outcome_learning`
  * the model sees engineered pair features (overlap scores, distances), never raw profile text
  * it is a regularised logistic regression: coefficients can be read and audited
  * below MIN_ROWS examples the model is not used at all
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..matching.engine import FEATURES, Engine, Match
from ..models import Introduction, IntroOutcome
from ..privacy import consent

MIN_ROWS = 40
COLUMNS = ["score", "weaker_side", "stronger_side", *FEATURES]


def features_of(m: Match) -> list[float]:
    lo, hi = sorted((m.ab.value, m.ba.value))
    return [m.score, lo, hi, *m.feature_vector()]


@dataclass
class OutcomeModel:
    coef: np.ndarray
    intercept: float
    mean: np.ndarray
    scale: np.ndarray
    n: int = 0
    positives: int = 0
    columns: list[str] = field(default_factory=lambda: list(COLUMNS))

    def predict(self, rows: list[list[float]] | np.ndarray) -> np.ndarray:
        x = (np.asarray(rows, dtype=float) - self.mean) / self.scale
        return 1 / (1 + np.exp(-(x @ self.coef + self.intercept)))

    def describe(self) -> dict:
        order = np.argsort(-np.abs(self.coef))
        return {
            "examples": self.n, "positive_rate": round(self.positives / max(self.n, 1), 3),
            "coefficients": [{"feature": self.columns[i], "weight": round(float(self.coef[i]), 3)} for i in order],
            "note": "Standardised logistic-regression weights; positive means the feature made a mutual acceptance more likely.",
        }


def fit(rows: list[list[float]], labels: list[float], *, l2: float = 1.0, iters: int = 400, lr: float = 0.3,
        weights: list[float] | None = None) -> OutcomeModel | None:
    """Regularised logistic regression. Labels may be fractional (0.3 = "mostly did not last"),
    which is how long-term follow-up answers enter: the loss is cross-entropy against the label.
    `weights` are per-example weights (for instance inverse propensities of exploration picks)."""
    if len(rows) < MIN_ROWS or min(labels) >= 0.5 or max(labels) < 0.5:
        return None
    x = np.asarray(rows, dtype=float)
    y = np.clip(np.asarray(labels, dtype=float), 0.0, 1.0)
    sw = np.ones(len(y)) if weights is None else np.asarray(weights, dtype=float)
    sw = sw / sw.mean()
    mean, scale = x.mean(axis=0), x.std(axis=0)
    scale[scale < 1e-9] = 1.0
    z = (x - mean) / scale
    w = np.zeros(z.shape[1])
    base = float(np.average(y, weights=sw))
    b = float(np.log(max(base, 1e-6) / max(1 - base, 1e-6)))
    n = len(y)
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(z @ w + b)))
        g = sw * (p - y)
        w -= lr * (z.T @ g / n + l2 * w / n)
        b -= lr * float(np.mean(g))
    return OutcomeModel(coef=w, intercept=b, mean=mean, scale=scale, n=n, positives=int(round(float(y.sum()))))


def auc(scores: np.ndarray, labels: np.ndarray) -> float:
    pos, neg = scores[labels == 1], scores[labels == 0]
    if not len(pos) or not len(neg):
        return float("nan")
    return float(((pos[:, None] > neg[None, :]).sum() + 0.5 * (pos[:, None] == neg[None, :]).sum()) / (len(pos) * len(neg)))


MIN_DURABLE = 10  # follow-up answers needed before unanswered introductions are filled in from them


def training_rows(db: Session, engine: Engine) -> tuple[list[list[float]], list[float]]:
    """Answered introductions between people who both consent to outcome learning.

    The label is how well the introduction turned out, in [0, 1]:
      * declined by either person: 0 (an unanswered introduction is not counted at all)
      * accepted by both, rated 1 or 2 by someone: 0
      * accepted by both, with a later follow-up answer: how durable it proved (see followups)
      * accepted by both, nothing known later: 1, or, once enough follow-ups exist, the average
        durability of the ones that were answered. "They both said yes" then stops counting
        as a full success on its own.
    """
    from ..introductions.followups import durable_scores

    allowed = consent.users_allowing(db, "feature:outcome_learning")
    rated: dict[str, list[int]] = {}
    for o in db.scalars(select(IntroOutcome).where(IntroOutcome.use_for_learning.is_(True))):
        if o.rating:
            rated.setdefault(o.intro_id, []).append(o.rating)
    durable = durable_scores(db)
    unknown = float(np.mean(list(durable.values()))) if len(durable) >= MIN_DURABLE else 1.0
    rows, labels = [], []
    for i in db.scalars(select(Introduction).where(Introduction.status.in_(("mutual", "declined")))):
        if i.user_a not in allowed or i.user_b not in allowed:
            continue
        if i.user_a not in engine.profiles or i.user_b not in engine.profiles:
            continue
        if i.status != "mutual" or (rated.get(i.id) and max(rated[i.id]) <= 2):
            label = 0.0  # never accepted by both, or both said yes and it went badly
        else:
            label = durable.get(i.id, unknown)
        rows.append(features_of(engine.score_pair(i.user_a, i.user_b)))
        labels.append(label)
    return rows, labels


def train(db: Session, engine: Engine) -> OutcomeModel | None:
    return fit(*training_rows(db, engine))


def rerank(matches: list[Match], model: OutcomeModel | None, blend: float = 0.5) -> list[Match]:
    """Order by a blend of the engine score and the learned probability (both rank-normalised)."""
    if model is None or len(matches) < 2:
        return matches
    p = model.predict([features_of(m) for m in matches])
    s = np.array([m.score for m in matches])

    def norm(v: np.ndarray) -> np.ndarray:
        return (v - v.min()) / (v.max() - v.min()) if v.max() > v.min() else np.zeros_like(v)

    combined = (1 - blend) * norm(s) + blend * norm(p)
    return [m for _, m in sorted(zip(combined, matches, strict=True), key=lambda t: (-t[0], t[1].b))]
