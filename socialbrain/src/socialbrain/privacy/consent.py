"""Granular, revocable permissions.

Scopes are plain strings so new ones can be added without schema changes:

  feature:matching            be considered as a match for others, and receive matches
  feature:path_discovery      let my ties be used to find introduction paths
  feature:inference           let models propose new attributes from my authorized data
  feature:outcome_learning    let my introduction feedback tune the engine
  feature:agent_missions      let agents run missions on my behalf
  feature:network_stats       include me in differentially private aggregate statistics
  category:<dimension>:matching   use this category of my profile for matching
  category:<dimension>:sharing    name items of this category in explanations shown to others
  source:<provider>:analysis|storage|sharing   per-integration permissions

Analysis, storage and sharing are deliberately separate decisions.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ConsentGrant, Dimension
from . import audit

# Defaults applied at signup. Matching is on, and a match may be told which interests, music,
# skills and projects you share. Everything else that exposes information to other people
# (other categories, paths through your connections, learning, network statistics) is opt-in.
DEFAULTS: dict[str, bool] = {
    "feature:matching": True,
    "feature:path_discovery": False,
    "feature:inference": True,
    "feature:outcome_learning": False,
    "feature:agent_missions": True,
    "feature:network_stats": False,
    # A few introductions the system is less sure about, so it can learn. Shares nothing extra.
    "feature:exploration": True,
}
for _d in Dimension:
    DEFAULTS[f"category:{_d.value}:matching"] = True
    DEFAULTS[f"category:{_d.value}:sharing"] = _d.value in {"interest", "music", "skill", "project", "perk"}

DESCRIPTIONS: dict[str, str] = {
    "feature:matching": "Include me in matching (I can be suggested to others and receive suggestions).",
    "feature:path_discovery": "Allow my connections to be used to find introduction paths.",
    "feature:inference": "Let Social Print propose new profile items from my authorized data (I approve each).",
    "feature:outcome_learning": "Use my introduction feedback to improve matching.",
    "feature:agent_missions": "Let agents run Intelligence Missions for me.",
    "feature:network_stats": "Include me in privacy-protected aggregate statistics.",
    "feature:exploration": "Now and then, show me a less certain introduction so matching keeps learning (always labelled).",
}


class ConsentDenied(PermissionError):
    def __init__(self, user_id: str, scope: str) -> None:
        super().__init__(f"permission '{scope}' is not granted")
        self.user_id, self.scope = user_id, scope


def ensure_defaults(db: Session, user_id: str) -> None:
    have = set(db.scalars(select(ConsentGrant.scope).where(ConsentGrant.user_id == user_id)))
    for scope, granted in DEFAULTS.items():
        if scope not in have:
            db.add(ConsentGrant(user_id=user_id, scope=scope, granted=granted))
    db.flush()


def allowed(db: Session, user_id: str, scope: str) -> bool:
    g = db.scalar(
        select(ConsentGrant.granted).where(ConsentGrant.user_id == user_id, ConsentGrant.scope == scope)
    )
    return bool(g) if g is not None else DEFAULTS.get(scope, False)


def require(db: Session, user_id: str, scope: str) -> None:
    if not allowed(db, user_id, scope):
        raise ConsentDenied(user_id, scope)


def set_scope(db: Session, user_id: str, scope: str, granted: bool, actor: str | None = None) -> None:
    g = db.scalar(select(ConsentGrant).where(ConsentGrant.user_id == user_id, ConsentGrant.scope == scope))
    if g is None:
        g = ConsentGrant(user_id=user_id, scope=scope, granted=granted)
        db.add(g)
    else:
        g.granted = granted
    db.flush()
    audit.record(db, user_id, actor or f"user:{user_id}", "consent.grant" if granted else "consent.revoke", scope)


def all_scopes(db: Session, user_id: str) -> dict[str, bool]:
    out = dict(DEFAULTS)
    for g in db.scalars(select(ConsentGrant).where(ConsentGrant.user_id == user_id)):
        out[g.scope] = g.granted
    return out


def users_allowing(db: Session, scope: str) -> set[str]:
    """Ids of users who currently grant `scope` (explicit rows only; defaults are materialized)."""
    return set(
        db.scalars(select(ConsentGrant.user_id).where(ConsentGrant.scope == scope, ConsentGrant.granted.is_(True)))
    )
