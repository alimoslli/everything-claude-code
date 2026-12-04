"""The value of waiting: a search model with a deadline and limited attention.

A member has a need. Today the best person available for it would work out with probability
`p`. New people join the network; each week a Poisson number of them fit this need, and each
one's chance of working out is a draw from the chances of the people who fit it today. The
member can be introduced now or look again next week. Three things make that a real choice:

  * delay costs something: a need met a week later is worth `discount` < 1 of what it was
  * some needs have a date after which they are worth nothing
  * attention is limited: a member only has patience for `attempts` introductions for one
    need, so an introduction that does not work out has used something up

Let V(n, k) be the expected value of the need with n weeks and k attempts left, before that
week's arrivals are seen (a met need is worth 1):

    V(0, k) = V(n, 0) = 0
    V(n, k) = E[ max( P + (1 - P) * discount * V(n-1, k-1),      try the best arrival
                      discount * V(n-1, k) ) ]                   keep the attempt

    P = chance of the best arrival that week working out (0 when nobody joins)

Introducing today's candidate is worth  p + (1 - p) * discount * V(n, k-1);  waiting is worth
discount * V(n, k).  The difference is the *gain* from acting now. It moves the way it should:
a closer date, less patience, fewer or weaker arrivals and more attempts in hand all favour
acting now; the opposite favours waiting. With one attempt this is the classic reservation
rule p >= discount * V. With no date the recursion is run to its fixed point.

Simplifications, stated: a candidate passed over today is assumed gone (they may not be, so
waiting is slightly undervalued) and arrivals are assumed to resemble today's candidates.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np

PERIOD_DAYS = 7
# How much of a met need's value is left after one more week of waiting.
DISCOUNT: dict[str, float] = {"urgent": 0.80, "normal": 0.93, "patient": 0.98}
PATIENCE: dict[str, str] = {
    "urgent": "I need this soon",
    "normal": "No rush, but do not sit on it",
    "patient": "I would rather wait for the right person",
}
MAX_PERIODS = 520  # ten years: far past the point where the open-ended recursion has converged


def continuation(samples: Sequence[float], rate: float, periods_left: int | None, discount: float, attempts: int = 1) -> np.ndarray:
    """V(periods_left, k) for k = 0..attempts."""
    v = np.zeros(max(attempts, 0) + 1)
    if len(samples) == 0 or rate <= 0 or discount <= 0 or attempts <= 0:
        return v
    if periods_left is not None and periods_left <= 0:
        return v
    p = np.sort(np.clip(np.asarray(samples, dtype=float), 0.0, 1.0))
    m = len(p)
    # P(best arrival <= p_i) = exp(-rate * share of the distribution above p_i)
    cdf = np.exp(-rate * (1.0 - np.arange(0, m + 1) / m))
    mass, nobody = np.diff(cdf), float(cdf[0])
    for _ in range(periods_left if periods_left is not None else MAX_PERIODS):
        new = np.zeros_like(v)
        for k in range(1, len(v)):
            keep = discount * v[k]
            attempt = p + (1.0 - p) * discount * v[k - 1]
            new[k] = nobody * keep + float(mass @ np.maximum(attempt, keep))
        done = float(np.abs(new - v).max()) < 1e-7
        v = new
        if done:
            break
    return v


def act_now(p: float, v: np.ndarray, discount: float) -> float:
    """Value of introducing a candidate who works out with probability `p`, given V(n, 0..k)."""
    return p + (1.0 - p) * discount * float(v[-2]) if len(v) >= 2 else 0.0


def wait_value(samples: Sequence[float], rate: float, periods_left: int | None, discount: float, attempts: int = 1) -> float:
    """Value today of *not* introducing now: discount * V(n, attempts). Zero when waiting cannot pay."""
    return float(discount * continuation(samples, rate, periods_left, discount, attempts)[-1])


def chance_of_better(samples: Sequence[float], rate: float, score: float, periods: int) -> float:
    """Probability that at least one arrival better than `score` turns up within `periods`."""
    if len(samples) == 0 or rate <= 0 or periods <= 0:
        return 0.0
    above = float(np.mean(np.asarray(samples, dtype=float) > score))
    return 1.0 - math.exp(-rate * periods * above)


def periods_until(days_left: float | None) -> int | None:
    """Whole decision periods left before a deadline (None when there is no deadline)."""
    if days_left is None:
        return None
    return max(0, int(days_left // PERIOD_DAYS))
