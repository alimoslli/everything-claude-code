"""Differential privacy for aggregate network statistics (Laplace mechanism).

Used only for counts published about groups of people (for example "how many members list
climbing"). Individual matching does not and cannot use it.

What `bounded_histogram` guarantees for one release: epsilon-differential privacy at the level
of a person, because each person adds to at most `max_per_person` buckets, the noise is scaled
to that bound, and the set of buckets is fixed in advance (so which labels appear does not
depend on anyone's data). What it does not do: track a privacy budget across releases. Every
new release spends epsilon again; see docs/security.md.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence

import numpy as np


def noisy_count(true_count: int, epsilon: float, rng: np.random.Generator | None = None, sensitivity: float = 1.0) -> int:
    if epsilon <= 0:
        raise ValueError("epsilon must be positive")
    if sensitivity <= 0:
        raise ValueError("sensitivity must be positive")
    rng = rng or np.random.default_rng()
    return max(0, int(round(true_count + rng.laplace(0.0, sensitivity / epsilon))))


def private_histogram(
    counts: dict[str, int],
    epsilon: float,
    min_count: int = 5,
    rng: np.random.Generator | None = None,
    sensitivity: float = 1.0,
) -> dict[str, int]:
    """Noisy counts for the given buckets. `sensitivity` is the largest number of buckets one
    person can add to; the caller must enforce that bound and must pass every bucket that could
    appear, including empty ones. Buckets whose noisy value falls under `min_count` are dropped
    to keep the output readable."""
    rng = rng or np.random.default_rng()
    out = {}
    for key in sorted(counts):
        v = noisy_count(counts[key], epsilon, rng, sensitivity)
        if v >= min_count:
            out[key] = v
    return out


def bounded_histogram(
    contributions: Iterable[Sequence[str]],
    buckets: Sequence[str],
    epsilon: float,
    max_per_person: int = 3,
    min_count: int = 10,
    rng: np.random.Generator | None = None,
) -> dict[str, int]:
    """One person's list per entry of `contributions`, most important first. Only the first
    `max_per_person` entries that name a known bucket are counted."""
    known = set(buckets)
    counts = {b: 0 for b in buckets}
    for items in contributions:
        used: list[str] = []
        for b in items:
            if b in known and b not in used:
                used.append(b)
                if len(used) == max_per_person:
                    break
        for b in used:
            counts[b] += 1
    return private_histogram(counts, epsilon, min_count, rng, sensitivity=float(max_per_person))
