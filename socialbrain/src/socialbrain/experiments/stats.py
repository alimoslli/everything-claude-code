"""Statistics for experiments. Pure functions, no database.

Introductions are not independent observations: one member appears in several, and an
introduction's outcome is shared by two people. Treating each row as independent, or counting
a shared outcome once for each of the two people, makes intervals too narrow and "significant"
results too common. Everything here therefore resamples *members*, not rows.
"""

from __future__ import annotations

import math
from statistics import NormalDist

import numpy as np
from scipy.stats import chi2

_N = NormalDist()


def required_per_arm(baseline: float, lift: float, *, alpha: float = 0.05, power: float = 0.8) -> int:
    """Observations per arm to detect an absolute change of `lift` in a rate of `baseline`
    (two-sided test). Multiply by `design_effect` when members contribute several observations."""
    p1, p2 = baseline, min(max(baseline + lift, 1e-6), 1 - 1e-6)
    if lift == 0:
        raise ValueError("lift must not be zero")
    za, zb = _N.inv_cdf(1 - alpha / 2), _N.inv_cdf(power)
    pbar = (p1 + p2) / 2
    n = (za * math.sqrt(2 * pbar * (1 - pbar)) + zb * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p2 - p1) ** 2
    return math.ceil(n)


def design_effect(mean_cluster_size: float, icc: float) -> float:
    """How much more data clustered observations need: 1 + (m - 1) * intraclass correlation."""
    return 1.0 + max(0.0, mean_cluster_size - 1.0) * icc


def cluster_bootstrap(values_a, clusters_a, values_b, clusters_b, *, n_boot: int = 2000, rng: np.random.Generator | None = None,
                      level: float = 0.95) -> dict:
    """Difference in means (b - a) with a percentile interval, resampling whole members.

    Each observation names the member it belongs to, or, for an outcome two people share (an
    introduction), both of them as a tuple. Members are resampled with replacement and an
    observation counts as often as its members were drawn: once per draw for one member, the
    product of the two counts for a pair (the "pigeonhole" bootstrap for two-sided data). A
    member with observations in both arms, as in an interleaved experiment, is resampled once
    and contributes to both, which keeps the pairing.
    """
    rng = rng or np.random.default_rng(0)
    va, vb = np.asarray(values_a, dtype=float), np.asarray(values_b, dtype=float)
    if len(va) == 0 or len(vb) == 0:
        return {"diff": None, "low": None, "high": None, "p_value": None, "clusters": 0}
    ca = [c if isinstance(c, tuple) else (c,) for c in clusters_a]
    cb = [c if isinstance(c, tuple) else (c,) for c in clusters_b]
    index = {c: i for i, c in enumerate(sorted({m for obs in (*ca, *cb) for m in obs}, key=str))}
    n = len(index)

    def columns(obs: list[tuple]) -> list[np.ndarray]:
        width = max(len(o) for o in obs)
        return [np.array([index[o[k]] if k < len(o) else -1 for o in obs]) for k in range(width)]

    cols_a, cols_b = columns(ca), columns(cb)

    def means(counts: np.ndarray, vals: np.ndarray, cols: list[np.ndarray]) -> np.ndarray:
        w = np.ones((counts.shape[0], len(vals)))
        for col in cols:
            w *= np.where(col >= 0, counts[:, np.maximum(col, 0)], 1.0)
        with np.errstate(invalid="ignore", divide="ignore"):
            return (w @ vals) / w.sum(axis=1)

    diff = float(vb.mean() - va.mean())
    draws = []
    for start in range(0, n_boot, 250):
        counts = rng.multinomial(n, np.full(n, 1.0 / n), size=min(250, n_boot - start)).astype(float)
        draws.append(means(counts, vb, cols_b) - means(counts, va, cols_a))
    d = np.concatenate(draws)
    d = d[np.isfinite(d)]
    lo, hi = np.quantile(d, [(1 - level) / 2, 1 - (1 - level) / 2])
    # Two-sided p-value: how often the resampled difference falls on the other side of zero.
    p = 2 * min(float(np.mean(d <= 0)), float(np.mean(d >= 0)))
    return {"diff": round(diff, 4), "low": round(float(lo), 4), "high": round(float(hi), 4), "p_value": round(min(1.0, p), 4), "clusters": n}


def sample_ratio_p(counts: list[int], weights: list[float]) -> float | None:
    """Chi-square test that the arms received the planned share of traffic. A very small value
    means the assignment itself is broken, and no result from the experiment should be trusted."""
    total, wsum = sum(counts), sum(weights)
    if total == 0 or wsum <= 0 or len(counts) < 2:
        return None
    expected = [total * w / wsum for w in weights]
    stat = sum((o - e) ** 2 / e for o, e in zip(counts, expected, strict=True) if e > 0)
    return float(chi2.sf(stat, len(counts) - 1))
