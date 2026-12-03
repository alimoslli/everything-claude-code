"""Intent kinds and which kinds satisfy each other.

`COMPAT[a][b]` is how well a person holding intent `b` answers a person holding intent `a`
(directional: a mentee is well served by a mentor, and vice versa, but two mentees are not).
"""

from __future__ import annotations

INTENT_KINDS: dict[str, str] = {
    "cofounder": "Find a cofounder",
    "collaborator": "Find a collaborator for a project",
    "mentor": "Find a mentor",
    "mentee": "Offer mentoring",
    "hire": "Hire someone",
    "job": "Find a role",
    "friend": "Make friends",
    "activity_partner": "Find people to do an activity with",
    "music_buddy": "Find people who share my music taste",
    "study_group": "Learn together",
    "advice": "Get help or advice on something specific",
    "helper": "Help others with what I know",
}

COMPAT: dict[str, dict[str, float]] = {
    "cofounder": {"cofounder": 1.0, "collaborator": 0.45, "job": 0.2},
    "collaborator": {"collaborator": 1.0, "cofounder": 0.5, "helper": 0.5, "study_group": 0.3},
    "mentor": {"mentee": 1.0, "helper": 0.7},
    "mentee": {"mentor": 1.0, "advice": 0.6, "study_group": 0.2},
    "hire": {"job": 1.0, "collaborator": 0.3},
    "job": {"hire": 1.0, "cofounder": 0.25},
    "friend": {"friend": 1.0, "activity_partner": 0.7, "music_buddy": 0.6},
    "activity_partner": {"activity_partner": 1.0, "friend": 0.7},
    "music_buddy": {"music_buddy": 1.0, "friend": 0.6, "activity_partner": 0.4},
    "study_group": {"study_group": 1.0, "collaborator": 0.3, "mentee": 0.3},
    "advice": {"helper": 1.0, "mentee": 0.8},
    "helper": {"advice": 1.0, "mentor": 0.7, "collaborator": 0.4},
}

# Which evidence matters for each intent kind. Weights are relative emphasis multipliers on
# the engine's base feature weights (see matching/engine.py).
EMPHASIS: dict[str, dict[str, float]] = {
    "cofounder": {"skill_complement": 2.0, "ambition": 0.8, "project_fit": 0.6, "interest": 0.25, "music": 0.0, "skill_affinity": 0.0, "geo": 0.8},
    "collaborator": {"skill_complement": 1.8, "project_fit": 0.8, "ambition": 0.6, "interest": 0.35, "music": 0.0, "skill_affinity": 0.2, "geo": 0.7},
    "mentor": {"skill_affinity": 1.6, "experience": 1.6, "skill_complement": 0.8, "ambition": 0.4, "interest": 0.2, "music": 0.0, "project_fit": 0.2, "geo": 0.5},
    "mentee": {"skill_affinity": 1.6, "experience": 1.6, "skill_complement": 0.4, "ambition": 0.4, "interest": 0.2, "music": 0.0, "project_fit": 0.2, "geo": 0.5},
    "hire": {"skill_complement": 2.2, "project_fit": 0.6, "ambition": 0.3, "interest": 0.1, "music": 0.0, "skill_affinity": 0.2, "geo": 0.7},
    "job": {"skill_complement": 2.0, "project_fit": 0.5, "ambition": 0.5, "interest": 0.1, "music": 0.0, "skill_affinity": 0.3, "geo": 0.7},
    "friend": {"interest": 1.8, "music": 0.8, "ambition": 0.2, "skill_complement": 0.0, "project_fit": 0.0, "skill_affinity": 0.1, "geo": 1.5, "availability": 1.3},
    "activity_partner": {"interest": 2.0, "music": 0.3, "ambition": 0.1, "skill_complement": 0.0, "project_fit": 0.0, "skill_affinity": 0.0, "geo": 1.8, "availability": 1.6},
    "music_buddy": {"music": 2.4, "interest": 0.5, "ambition": 0.1, "skill_complement": 0.0, "project_fit": 0.0, "skill_affinity": 0.0, "geo": 1.2},
    "study_group": {"skill_affinity": 1.2, "interest": 0.8, "ambition": 0.6, "skill_complement": 0.4, "music": 0.0, "availability": 1.4, "geo": 0.8},
    "advice": {"skill_complement": 2.0, "experience": 0.8, "skill_affinity": 0.4, "interest": 0.2, "music": 0.0, "ambition": 0.2, "geo": 0.3},
    "helper": {"skill_affinity": 1.2, "experience": 1.0, "skill_complement": 0.4, "interest": 0.3, "music": 0.0, "ambition": 0.2, "geo": 0.3},
}

IN_PERSON_KINDS = {"activity_partner", "friend", "music_buddy"}


def compat(a_kind: str, b_kind: str) -> float:
    return COMPAT.get(a_kind, {}).get(b_kind, 0.0)
