"""Read model the engine scores against: one `PersonProfile` per member.

Built only from attributes the member allows to be used for matching. Provider schemas never
reach this layer: every item is (dimension, concept, weight) with its status and shareability.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..core.embeddings import Embedder, get_embedder, weighted_centroid
from ..identity.service import effective_attributes
from ..intelligence.behavioral import recency_weight
from ..intelligence.trust import trust_scores
from ..models import Attribute, ConsentGrant, Intent, User, utcnow
from ..privacy.consent import DEFAULTS

PENDING_DISCOUNT = 0.5  # unconfirmed inferences count, but only half
MATCH_DIMS = ("interest", "music", "skill", "goal", "project", "profession", "availability")


@dataclass
class IntentView:
    kind: str
    seeking: list[str] = field(default_factory=list)
    offering: list[str] = field(default_factory=list)


@dataclass
class Item:
    concept: str
    label: str
    weight: float
    status: str
    pending: bool
    shareable: bool
    sources: list[str]


@dataclass
class PersonProfile:
    id: str
    name: str
    headline: str = ""
    city: str = ""
    loc: tuple[float, float] | None = None
    remote_ok: bool = True
    max_km: float = 50.0
    matchable: bool = True
    trust: float = 0.5
    items: dict[str, dict[str, Item]] = field(default_factory=dict)  # dimension -> concept -> Item
    intents: list[IntentView] = field(default_factory=list)
    availability: set[str] = field(default_factory=set)
    vec: dict[str, np.ndarray] = field(default_factory=dict)  # dimension -> centroid
    is_synthetic: bool = False
    seniority: int | None = None  # 0 junior, 1 mid, 2 senior; None when not stated
    # Personal things the member chose to be matched on (concept -> label). Never part of the
    # vectors, the features or the learned model: they count only when the other person chose
    # the same (see Engine.score_pair).
    chosen: dict[str, str] = field(default_factory=dict)
    # What the member can give back that is not a skill (labels, shareable only).
    perks: list[str] = field(default_factory=list)

    def dim(self, name: str) -> dict[str, Item]:
        return self.items.get(name, {})

    def weights(self, name: str) -> dict[str, float]:
        return {c: it.weight for c, it in self.dim(name).items()}

    @property
    def all_vec(self) -> np.ndarray:
        v = self.vec.get("_all")
        return v if v is not None else np.zeros(1)


_SENIOR = ("senior", "staff", "principal", "lead", "head of", "director", "vp ", "chief", "founder", "professor", "partner")
_JUNIOR = ("junior", "intern", "student", "graduate", "trainee", "apprentice", "entry level")


def seniority_of(headline: str, titles: list[str]) -> int | None:
    """Coarse seniority from what the person wrote about their own role. None when unstated."""
    text = " ".join([headline or "", *titles]).lower()
    if not text.strip():
        return None
    if any(k in text for k in _SENIOR):
        return 2
    if any(k in text for k in _JUNIOR):
        return 0
    return 1


def load_profiles(db: Session, user_ids: list[str] | None = None, embedder: Embedder | None = None) -> dict[str, PersonProfile]:
    emb = embedder or get_embedder()
    now = utcnow()
    q = select(User).where(User.deleted_at.is_(None))
    if user_ids is not None:
        q = q.where(User.id.in_(user_ids))
    users = list(db.scalars(q))
    ids = [u.id for u in users]
    if not ids:
        return {}

    grants: dict[str, dict[str, bool]] = defaultdict(dict)
    cq = select(ConsentGrant)
    if user_ids is not None:
        cq = cq.where(ConsentGrant.user_id.in_(ids))
    for gr in db.scalars(cq):
        grants[gr.user_id][gr.scope] = gr.granted

    def ok(uid: str, scope: str) -> bool:
        return grants[uid].get(scope, DEFAULTS.get(scope, False))

    attrs: dict[str, list[Attribute]] = defaultdict(list)
    aq = select(Attribute).where(Attribute.review != "rejected")
    if user_ids is not None:
        aq = aq.where(Attribute.user_id.in_(ids))
    for a in db.scalars(aq):
        attrs[a.user_id].append(a)

    intents: dict[str, list[Intent]] = defaultdict(list)
    iq = select(Intent).where(Intent.active.is_(True))
    if user_ids is not None:
        iq = iq.where(Intent.user_id.in_(ids))
    for i in db.scalars(iq):
        if i.expires_at is None or i.expires_at > now:
            intents[i.user_id].append(i)

    trust = trust_scores(db, ids if user_ids is not None else None)
    need_check = get_settings().require_id_check
    out: dict[str, PersonProfile] = {}
    for u in users:
        p = PersonProfile(
            id=u.id, name=u.display_name, headline=u.headline, city=u.city,
            loc=(u.lat, u.lon) if u.lat is not None and u.lon is not None else None,
            remote_ok=u.remote_ok, max_km=u.max_distance_km,
            # adults only, and nobody whose account is on hold
            matchable=(
                u.discoverable and ok(u.id, "feature:matching") and u.adult_confirmed_at is not None and u.held_at is None
                and (not need_check or u.verification == "id_checked" or u.is_synthetic)
            ),
            trust=trust[u.id].score if u.id in trust else 0.2, is_synthetic=u.is_synthetic,
        )
        use_inference = ok(u.id, "feature:inference")
        raw_by_key = {(a.dimension, a.concept): a for a in attrs[u.id]}
        for e in effective_attributes(attrs[u.id]):
            if e.dimension not in MATCH_DIMS or not ok(u.id, f"category:{e.dimension}:matching"):
                continue
            if e.pending and not use_inference:
                continue
            if e.dimension == "availability":
                p.availability.add(e.concept.split(":", 1)[1])
                continue
            src = raw_by_key[(e.dimension, e.concept)].source if len(e.sources) == 1 else "mixed"
            w = e.weight * e.confidence * recency_weight(e.observed_at, src, now)
            if e.pending:
                w *= PENDING_DISCOUNT
            share = e.shareable and ok(u.id, f"category:{e.dimension}:sharing")
            p.items.setdefault(e.dimension, {})[e.concept] = Item(e.concept, e.label, round(w, 4), e.status, e.pending, share, e.sources)
        if ok(u.id, "category:identity:matching"):
            p.chosen = {
                a.concept: a.label for a in attrs[u.id]
                if a.dimension == "identity" and a.visibility == "matching" and a.status == "user_provided" and a.source == "native"
            }
        if ok(u.id, "category:perk:matching") and ok(u.id, "category:perk:sharing"):
            p.perks = [a.label for a in attrs[u.id] if a.dimension == "perk" and a.visibility == "shareable" and a.source == "native"]
        p.seniority = seniority_of(u.headline, [it.label for it in p.dim("profession").values()])
        # tags only: the member's own description of a need stays sealed in their vault
        p.intents = [IntentView(i.kind, list(i.seeking), list(i.offering)) for i in intents[u.id]]
        for dim in ("interest", "music", "skill", "goal", "project"):
            p.vec[dim] = weighted_centroid(emb, list(p.weights(dim).items()))
        everything = [(c, w) for d in ("interest", "music", "skill", "goal") for c, w in p.weights(d).items()]
        p.vec["_all"] = weighted_centroid(emb, everything)
        out[u.id] = p
    return out
