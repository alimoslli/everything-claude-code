"""Context intelligence: can these two people realistically meet?"""

from __future__ import annotations

import math


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def geo_feasibility(
    a_loc: tuple[float, float] | None, b_loc: tuple[float, float] | None, a_max_km: float, b_max_km: float,
    a_remote: bool, b_remote: bool,
) -> tuple[float, float | None, bool]:
    """Return (score in [0,1], distance_km or None, in_person_possible)."""
    remote = a_remote and b_remote
    if a_loc is None or b_loc is None:
        return (0.5 if remote else 0.3), None, False
    d = haversine_km(*a_loc, *b_loc)
    reach = min(a_max_km, b_max_km)
    if d <= reach:
        return 1.0 - 0.3 * (d / max(reach, 1e-6)), d, True
    # beyond both people's stated radius: only remote contact is realistic
    return (0.45 if remote else max(0.0, 0.25 * math.exp(-(d - reach) / 200.0))), d, False


def availability_overlap(a: set[str], b: set[str]) -> tuple[float, list[str]]:
    if not a or not b:
        return 0.5, []  # unknown, not bad
    common = sorted(a & b)
    return len(common) / min(len(a), len(b)), common
