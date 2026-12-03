"""Differential privacy for aggregate network statistics (Laplace mechanism).

Used only for counts published about groups of people (for example "how many members list
climbing"). Individual matching does not and cannot use it. Small groups are suppressed.
"""

from __future__ import annotations

import numpy as np


def noisy_count(true_count: int, epsilon: float, rng: np.random.Generator | None = None, sensitivity: float = 1.0) -> int:
    if epsilon <= 0:
        raise ValueError("epsilon must be positive")
    rng = rng or np.random.default_rng()
    return max(0, int(round(true_count + rng.laplace(0.0, sensitivity / epsilon))))


def private_histogram(
    counts: dict[str, int], epsilon: float, min_count: int = 5, rng: np.random.Generator | None = None
) -> dict[str, int]:
    """Each person contributes to at most `k` buckets upstream; callers bound k and pass
    sensitivity via epsilon scaling. Buckets whose noisy value falls under `min_count` are
    dropped so rare (identifying) categories never appear."""
    rng = rng or np.random.default_rng()
    out = {}
    for key in sorted(counts):
        v = noisy_count(counts[key], epsilon, rng)
        if v >= min_count:
            out[key] = v
    return out
