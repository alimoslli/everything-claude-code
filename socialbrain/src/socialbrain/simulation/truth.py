"""Hidden ground truth for the synthetic population.

Each synthetic person has latent traits the matching engine never sees directly: their true
skills, needs, interests, values and seniority. `mutual_value` defines, from those latent
traits only, how likely two people are to both find an introduction worthwhile.

This model is intentionally written separately from the engine and uses different mechanics
(exact set overlap on true traits, an unobserved values vector, role-based intent rules, pair
noise), so a benchmark on it is not a tautology. It is still a simulation: it can show whether
the pipeline works and which signals matter under stated assumptions. It cannot prove value
with real people; that is what the controlled user study is for (docs/validation-plan.md).
"""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass, field

import numpy as np

PROFESSIONAL = {"cofounder", "collaborator", "mentor", "mentee", "hire", "job", "advice", "helper"}
SOCIAL = {"friend", "activity_partner", "music_buddy", "study_group"}

# Which of b's intents genuinely answer a's intent (the simulator's own rule table).
ANSWERS: dict[str, set[str]] = {
    "cofounder": {"cofounder"}, "collaborator": {"collaborator", "cofounder", "helper"},
    "mentor": {"mentee", "helper"}, "mentee": {"mentor", "advice"}, "hire": {"job"}, "job": {"hire"},
    "advice": {"helper", "mentee"}, "helper": {"advice", "mentor"},
    "friend": {"friend", "activity_partner"}, "activity_partner": {"activity_partner", "friend"},
    "music_buddy": {"music_buddy", "friend"}, "study_group": {"study_group"},
}


@dataclass
class TruePerson:
    id: str
    name: str
    role: str
    family: str
    seniority: int  # 0 junior, 1 mid, 2 senior
    skills: set[str]
    needs: set[str]
    interests: set[str]
    genres: set[str]
    artists: set[str]
    intents: list[str]
    city: int
    loc: tuple[float, float]
    remote: bool
    slots: set[str]
    values: np.ndarray = field(default_factory=lambda: np.zeros(4))
    reliability: float = 0.8
    ties: set[str] = field(default_factory=set)


def _jaccard(a: set, b: set) -> float:
    return len(a & b) / len(a | b) if a and b else 0.0


def _pair_noise(a: str, b: str, seed: int) -> float:
    key = "|".join(sorted((a, b))) + f"|{seed}"
    h = int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "little")
    return float(np.random.default_rng(h).normal(0.0, 0.6))


def value_to(a: TruePerson, b: TruePerson, seed: int = 0) -> float:
    """Probability that `a` finds meeting `b` worthwhile."""
    same_city = a.city == b.city
    feasible = 1.0 if same_city else (0.55 if a.remote and b.remote else 0.0)
    best = -9.0
    for kind in a.intents or ["friend"]:
        answered = 1.0 if any(k in ANSWERS.get(kind, ()) for k in b.intents) else 0.0
        if kind in ("cofounder", "collaborator", "hire", "advice"):
            core = len(a.needs & b.skills) / len(a.needs) if a.needs else 0.0
        elif kind == "mentor":
            core = (0.5 if b.seniority > a.seniority else 0.0) + 0.5 * (1.0 if a.family == b.family else _jaccard(a.skills, b.skills))
        elif kind in ("mentee", "helper"):
            core = (0.5 if a.seniority > b.seniority else 0.1) + 0.5 * (1.0 if a.family == b.family else _jaccard(a.skills, b.skills))
        elif kind == "job":
            core = len(b.needs & a.skills) / len(b.needs) if b.needs else 0.0
        elif kind == "music_buddy":
            core = 0.6 * _jaccard(a.genres, b.genres) + 0.4 * min(1.0, len(a.artists & b.artists) / 2)
        else:  # friend, activity_partner, study_group
            core = min(1.0, 1.6 * _jaccard(a.interests, b.interests)) * (1.0 if same_city else 0.35)
        in_person = kind in ("friend", "activity_partner", "music_buddy")
        feas = (1.0 if same_city else 0.15) if in_person else feasible
        values = float(1.0 - np.linalg.norm(a.values - b.values) / 2.83)  # unobserved by the engine
        z = -3.6 + 2.4 * answered + 2.6 * core + 1.3 * values + 0.5 * _jaccard(a.interests, b.interests) + 1.2 * feas
        z += 0.5 * (b.reliability - 0.5)
        best = max(best, z)
    return 1.0 / (1.0 + math.exp(-(best + _pair_noise(a.id, b.id, seed))))


def mutual_value(a: TruePerson, b: TruePerson, seed: int = 0) -> float:
    """Probability both sides accept and the introduction is worthwhile to both."""
    return value_to(a, b, seed) * value_to(b, a, seed)


def durable_value(a: TruePerson, b: TruePerson, seed: int = 0) -> float:
    """Probability that an introduction both people accepted is still valuable months later.

    Deliberately not the same thing as acceptance. People say yes to someone who fits what they
    are looking for; a connection lasts when the practical side holds up: free time that
    overlaps, living in the same place, both being reliable, and values that sit well together.
    None of the first three plays any part in `value_to`, so a system that learns only from
    who said yes cannot discover them.
    """
    shared_time = min(1.0, len(a.slots & b.slots) / 2)
    same_city = 1.0 if a.city == b.city else 0.0
    values = float(1.0 - np.linalg.norm(a.values - b.values) / 2.83)
    reliable = (a.reliability + b.reliability) / 2
    z = -3.4 + 1.8 * shared_time + 1.1 * same_city + 1.4 * values + 2.4 * (reliable - 0.5) + 0.6 * _jaccard(a.interests, b.interests)
    return 1.0 / (1.0 + math.exp(-(z + _pair_noise(a.id, b.id, seed + 7919))))
