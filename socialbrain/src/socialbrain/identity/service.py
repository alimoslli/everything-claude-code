"""Layer A: the native SocialBrain identity.

The identity is a set of attributes, each with an epistemic status. Three rules hold here:

1. What the user states is `user_provided`. What an authoritative source confirms is
   `verified`. What a model or heuristic derives is `inferred` and waits for review.
2. An inference can only become a fact through an explicit user decision; accepting it turns
   it into a `user_provided` attribute whose provenance records where it came from.
3. A rejected inference is kept as a tombstone so the same guess is not proposed again.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.intents import INTENT_KINDS
from ..core.taxonomy import get_taxonomy, identity_concept, sensitive_categories
from ..models import Attribute, Dimension, Epistemic, Intent, User, Visibility, utcnow
from ..privacy import audit, consent

AVAILABILITY_SLOTS = [
    "weekday_morning", "weekday_afternoon", "weekday_evening",
    "weekend_morning", "weekend_afternoon", "weekend_evening",
]

STATUS_RANK = {
    Epistemic.VERIFIED.value: 3,
    Epistemic.USER_PROVIDED.value: 2,
    Epistemic.INFERRED.value: 1,
    Epistemic.UNCERTAIN.value: 0,
}


class IdentityError(ValueError):
    pass


class NeedsConfirmation(IdentityError):
    """The member typed something from a special category. Nothing is saved until they say, in
    so many words, that they want to be matched on it."""

    def __init__(self, label: str, categories: list[str]) -> None:
        super().__init__(
            f"'{label}' is personal. If you add it, it is used for one thing only: to bring you together with "
            "people who chose the same. It is never shown to anyone else, never guessed about anyone, and "
            "never used for hiring. Confirm to add it."
        )
        self.label, self.categories = label, categories


def _dimension_for(concept_id: str, requested: str) -> str:
    c = get_taxonomy().get(concept_id)
    if c and c.dimension in {"interest", "music", "skill"} and requested in {"interest", "music", "skill"}:
        return c.dimension
    return requested


def add_attribute(
    db: Session,
    user_id: str,
    dimension: str,
    text: str,
    *,
    weight: float = 1.0,
    visibility: str = Visibility.SHAREABLE.value,
    actor: str | None = None,
    confirm_sensitive: bool = False,
) -> Attribute:
    """The user states something about themselves.

    Anything from a special category (faith, health, orientation, origin, politics) is kept
    apart: it needs the member's explicit confirmation, is stored under the `identity`
    dimension, is used only when the other person chose the same, and is never shown one-sidedly.
    """
    if dimension not in {d.value for d in Dimension}:
        raise IdentityError(f"unknown dimension '{dimension}'")
    text = text.strip()
    if not text:
        raise IdentityError("empty value")
    categories = sensitive_categories(text)
    if dimension == Dimension.PERK.value and categories:
        # an offer is shown to a match as written, so it is not the place for something personal
        raise IdentityError("Keep personal topics out of what you offer in return: it is shown to the people you are matched with.")
    if dimension == Dimension.IDENTITY.value or categories:
        cid, label = identity_concept(text)
        if not confirm_sensitive:
            raise NeedsConfirmation(label, categories)
        dimension, visibility = Dimension.IDENTITY.value, Visibility.MATCHING.value
    elif dimension == Dimension.PERK.value:
        # the member's own short description of what they can give back; shown to a match as written
        cid, label = f"perk:~{re.sub(r'[^a-z0-9]+', '_', text.lower()).strip('_')[:80]}", text[:120]
    elif dimension == Dimension.AVAILABILITY.value:
        if text not in AVAILABILITY_SLOTS:
            raise IdentityError(f"availability must be one of {AVAILABILITY_SLOTS}")
        cid, label = f"availability:{text}", text.replace("_", " ")
    else:
        cid, label = get_taxonomy().canonical(text, dimension)
        dimension = _dimension_for(cid, dimension)
    existing = db.scalar(
        select(Attribute).where(
            Attribute.user_id == user_id, Attribute.dimension == dimension,
            Attribute.concept == cid, Attribute.source == "native",
        )
    )
    if existing:
        existing.weight, existing.visibility = weight, visibility
        existing.status, existing.review, existing.confidence = Epistemic.USER_PROVIDED.value, "none", 1.0
        existing.observed_at = utcnow()
        attr = existing
    else:
        attr = Attribute(
            user_id=user_id, dimension=dimension, concept=cid, label=label, weight=weight,
            status=Epistemic.USER_PROVIDED.value, confidence=1.0, source="native",
            provenance={"origin": "user_statement"}, visibility=visibility,
        )
        db.add(attr)
    db.flush()
    settle_pending(db, user_id, cid)
    audit.record(db, user_id, actor or f"user:{user_id}", "attribute.state", f"{dimension}:{cid}")
    return attr


def settle_pending(db: Session, user_id: str, concept: str) -> None:
    """A stated or verified item settles pending guesses about the same concept: they stay
    recorded as corroborating evidence (still labelled inferred) and stop asking for review."""
    for other in db.scalars(
        select(Attribute).where(
            Attribute.user_id == user_id, Attribute.concept == concept, Attribute.review == "pending"
        )
    ):
        other.review = "accepted"
    db.flush()


def propose_inference(
    db: Session,
    user_id: str,
    dimension: str,
    concept: str,
    *,
    label: str | None = None,
    confidence: float,
    source: str,
    evidence: dict,
    weight: float = 1.0,
    observed_at: datetime | None = None,
    actor: str = "system",
) -> Attribute | None:
    """Record a model-derived guess. Returns None when not permitted or previously rejected."""
    if not consent.allowed(db, user_id, "feature:inference"):
        return None
    tax = get_taxonomy()
    if dimension == Dimension.IDENTITY.value or tax.is_sensitive(concept, label or ""):
        return None  # special categories are only ever stated by the member, never derived
    existing = db.scalar(
        select(Attribute).where(
            Attribute.user_id == user_id, Attribute.dimension == dimension,
            Attribute.concept == concept, Attribute.source == source,
        )
    )
    if existing:
        if existing.review == "rejected":
            return None
        if existing.status in (Epistemic.INFERRED.value, Epistemic.UNCERTAIN.value):
            existing.confidence = max(existing.confidence, confidence)
            existing.weight = max(existing.weight, weight)
            existing.provenance = {**existing.provenance, **evidence, "origin": "inference"}
            existing.observed_at = observed_at or utcnow()
            existing.status = Epistemic.INFERRED.value if existing.confidence >= 0.5 else Epistemic.UNCERTAIN.value
        db.flush()
        return existing
    # "Not me" holds whatever the source: once rejected, a concept is not proposed again.
    if db.scalar(select(Attribute.id).where(Attribute.user_id == user_id, Attribute.concept == concept, Attribute.review == "rejected")):
        return None
    # If the user already stated this, the inference only adds corroboration, not a new fact.
    stated = db.scalar(
        select(Attribute.id).where(
            Attribute.user_id == user_id, Attribute.concept == concept,
            Attribute.status.in_([Epistemic.USER_PROVIDED.value, Epistemic.VERIFIED.value]),
        )
    )
    attr = Attribute(
        user_id=user_id, dimension=dimension, concept=concept, label=label or tax.label(concept),
        status=Epistemic.INFERRED.value if confidence >= 0.5 else Epistemic.UNCERTAIN.value,
        confidence=confidence, weight=weight, source=source,
        provenance={**evidence, "origin": "inference"},
        visibility=Visibility.MATCHING.value,  # never shown to others until accepted
        review="accepted" if stated else "pending",
        observed_at=observed_at or utcnow(),
    )
    db.add(attr)
    db.flush()
    audit.record(db, user_id, actor, "attribute.infer", f"{dimension}:{concept}", {"source": source, "confidence": round(confidence, 2)})
    return attr


def record_verified(
    db: Session, user_id: str, dimension: str, concept: str, *, source: str, evidence: dict,
    label: str | None = None, weight: float = 1.0, observed_at: datetime | None = None,
) -> Attribute:
    """A fact confirmed by an authoritative source (for example a verified account handle)."""
    existing = db.scalar(
        select(Attribute).where(
            Attribute.user_id == user_id, Attribute.dimension == dimension,
            Attribute.concept == concept, Attribute.source == source,
        )
    )
    if existing:
        existing.status, existing.confidence, existing.review = Epistemic.VERIFIED.value, 1.0, "none"
        existing.provenance = {**evidence, "origin": "verified_source"}
        db.flush()
        return existing
    attr = Attribute(
        user_id=user_id, dimension=dimension, concept=concept,
        label=label or get_taxonomy().label(concept), status=Epistemic.VERIFIED.value, confidence=1.0,
        weight=weight, source=source, provenance={**evidence, "origin": "verified_source"},
        observed_at=observed_at or utcnow(),
    )
    db.add(attr)
    db.flush()
    settle_pending(db, user_id, concept)
    return attr


def review_inference(db: Session, user_id: str, attribute_id: str, accept: bool) -> Attribute:
    attr = db.get(Attribute, attribute_id)
    if attr is None or attr.user_id != user_id:
        raise IdentityError("attribute not found")
    if attr.review != "pending":
        raise IdentityError("attribute is not awaiting review")
    # One decision covers every source that made the same guess.
    same = db.scalars(
        select(Attribute).where(
            Attribute.user_id == user_id, Attribute.concept == attr.concept, Attribute.review == "pending"
        )
    )
    for a in same:
        if accept:
            a.provenance = {
                **a.provenance, "confirmed_by_user_at": utcnow().isoformat(),
                "originally": a.status, "original_confidence": a.confidence,
            }
            a.status, a.review, a.confidence = Epistemic.USER_PROVIDED.value, "accepted", 1.0
            a.visibility = Visibility.SHAREABLE.value
        else:
            a.review = "rejected"
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "attribute.accept" if accept else "attribute.reject", f"{attr.dimension}:{attr.concept}")
    return attr


def remove_attribute(db: Session, user_id: str, attribute_id: str) -> None:
    attr = db.get(Attribute, attribute_id)
    if attr is None or attr.user_id != user_id:
        raise IdentityError("attribute not found")
    if attr.source == "native":
        db.delete(attr)
    else:
        attr.review = "rejected"  # tombstone so a later sync does not bring it back
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "attribute.remove", f"{attr.dimension}:{attr.concept}")


def set_visibility(db: Session, user_id: str, attribute_id: str, visibility: str) -> Attribute:
    if visibility not in {v.value for v in Visibility}:
        raise IdentityError("unknown visibility")
    attr = db.get(Attribute, attribute_id)
    if attr is None or attr.user_id != user_id:
        raise IdentityError("attribute not found")
    if visibility == Visibility.SHAREABLE.value and attr.review == "pending":
        raise IdentityError("confirm this item before making it shareable")
    if visibility == Visibility.SHAREABLE.value and attr.dimension == Dimension.IDENTITY.value:
        raise IdentityError("this is only ever shown to people who chose the same; it cannot be made public")
    attr.visibility = visibility
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "attribute.visibility", f"{attr.dimension}:{attr.concept}", {"visibility": visibility})
    return attr


def set_intent(
    db: Session, user_id: str, kind: str, description: str = "", seeking: list[str] | None = None,
    offering: list[str] | None = None, *, status: str = Epistemic.USER_PROVIDED.value,
    expires_at: datetime | None = None, actor: str | None = None, patience: str | None = None,
    needed_by: datetime | None = None,
) -> Intent:
    if kind not in INTENT_KINDS:
        raise IdentityError(f"unknown intent kind '{kind}'")
    tax = get_taxonomy()

    def canon(items: list[str] | None) -> list[str]:
        out = []
        for it in items or []:
            cid, label = tax.canonical(it, "skill")
            if tax.is_sensitive(cid, label):
                continue  # a need is matched on skills; personal choices live in the profile
            if cid not in out:
                out.append(cid)
        return out

    seeking_c, offering_c = canon(seeking), canon(offering)
    if description:
        for cid, span in tax.extract(description):
            if tax.is_sensitive(cid, span):
                continue
            # mentions in a description are hints; the explicit lists stay authoritative
            if not seeking_c and cid not in offering_c:
                seeking_c.append(cid)
    intent = db.scalar(select(Intent).where(Intent.user_id == user_id, Intent.kind == kind))
    if intent is None:
        intent = Intent(user_id=user_id, kind=kind)
        db.add(intent)
    intent.description, intent.seeking, intent.offering = description, seeking_c, offering_c
    intent.active, intent.status, intent.expires_at = True, status, expires_at
    if patience is not None:
        if patience not in ("urgent", "normal", "patient"):
            raise IdentityError("patience must be urgent, normal or patient")
        intent.patience = patience
    elif intent.patience is None:
        intent.patience = "normal"
    if needed_by is not None:
        intent.needed_by = needed_by
    db.flush()
    audit.record(db, user_id, actor or f"user:{user_id}", "intent.set", kind)
    return intent


def clear_intent(db: Session, user_id: str, intent_id: str) -> None:
    intent = db.get(Intent, intent_id)
    if intent is None or intent.user_id != user_id:
        raise IdentityError("intent not found")
    db.delete(intent)
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "intent.clear", intent.kind)


def infer_from_text(db: Session, user_id: str, text: str, source: str = "native_bio") -> list[Attribute]:
    """Offline extraction: taxonomy mentions in the user's own text become pending proposals."""
    out = []
    for cid, span in get_taxonomy().extract(text):
        c = get_taxonomy().get(cid)
        assert c is not None
        a = propose_inference(
            db, user_id, c.dimension, cid, confidence=0.7, source=source,
            evidence={"matched_text": span, "method": "taxonomy_match"}, actor="agent:identity",
        )
        if a is not None:
            out.append(a)
    return out


# ---------------------------------------------------------------------------------------
# Read model
# ---------------------------------------------------------------------------------------
@dataclass
class EffectiveAttribute:
    """All sources about one concept merged into a single view for display and matching."""

    dimension: str
    concept: str
    label: str
    status: str
    confidence: float
    weight: float
    sources: list[str] = field(default_factory=list)
    pending: bool = False
    shareable: bool = False
    observed_at: datetime | None = None
    ids: list[str] = field(default_factory=list)


def effective_attributes(attrs: list[Attribute]) -> list[EffectiveAttribute]:
    merged: dict[tuple[str, str], EffectiveAttribute] = {}
    for a in attrs:
        if a.review == "rejected" or a.visibility == Visibility.PRIVATE.value:
            continue
        key = (a.dimension, a.concept)
        e = merged.get(key)
        if e is None:
            e = merged[key] = EffectiveAttribute(a.dimension, a.concept, a.label, a.status, 0.0, 0.0)
            e.pending = True
        if STATUS_RANK[a.status] > STATUS_RANK[e.status]:
            e.status = a.status
        # independent sources corroborate each other (noisy-or)
        e.confidence = 1 - (1 - e.confidence) * (1 - a.confidence)
        e.weight = max(e.weight, a.weight)
        e.sources.append(a.source)
        e.ids.append(a.id)
        e.pending = e.pending and a.review == "pending"
        e.shareable = e.shareable or (a.visibility == Visibility.SHAREABLE.value and a.review != "pending")
        if e.observed_at is None or a.observed_at > e.observed_at:
            e.observed_at = a.observed_at
    return sorted(merged.values(), key=lambda e: (e.dimension, -e.weight * e.confidence, e.label))


def get_profile_view(db: Session, user: User) -> dict:
    """Everything the user can see about their own SocialBrain, including private items."""
    attrs = list(db.scalars(select(Attribute).where(Attribute.user_id == user.id)))
    by_dim: dict[str, list[dict]] = {}
    for a in sorted(attrs, key=lambda a: (a.dimension, -STATUS_RANK[a.status], a.label)):
        if a.review == "rejected":
            continue
        by_dim.setdefault(a.dimension, []).append(attribute_dict(a))
    intents = list(db.scalars(select(Intent).where(Intent.user_id == user.id)))
    filled = sum(1 for d in ("interest", "skill", "goal", "availability") if by_dim.get(d))
    completeness = round(
        (filled + bool(user.bio) + bool(user.city) + bool(intents) + bool(by_dim.get("music") or by_dim.get("project"))) / 8, 2
    )
    return {
        "user": user_dict(user, private=True),
        "attributes": by_dim,
        "pending_review": [attribute_dict(a) for a in attrs if a.review == "pending"],
        "intents": [intent_dict(i) for i in intents],
        "completeness": completeness,
    }


def user_dict(u: User, private: bool = False) -> dict:
    d = {"id": u.id, "display_name": u.display_name, "headline": u.headline, "city": u.city, "is_synthetic": u.is_synthetic}
    if private:
        d.update(
            email=u.email, bio=u.bio, lat=u.lat, lon=u.lon, remote_ok=u.remote_ok,
            max_distance_km=u.max_distance_km, discoverable=u.discoverable, email_verified=u.email_verified,
            adult_confirmed=u.adult_confirmed_at is not None, verification=u.verification, on_hold=u.held_at is not None,
            created_at=u.created_at.isoformat(),
        )
    return d


def attribute_dict(a: Attribute) -> dict:
    return {
        "id": a.id, "dimension": a.dimension, "concept": a.concept, "label": a.label, "status": a.status,
        "confidence": round(a.confidence, 2), "weight": a.weight, "source": a.source,
        "provenance": a.provenance, "visibility": a.visibility, "review": a.review,
        "observed_at": a.observed_at.isoformat(),
    }


def intent_dict(i: Intent) -> dict:
    tax = get_taxonomy()
    return {
        "id": i.id, "kind": i.kind, "title": INTENT_KINDS.get(i.kind, i.kind), "description": i.description,
        "seeking": [{"concept": c, "label": tax.label(c)} for c in i.seeking],
        "offering": [{"concept": c, "label": tax.label(c)} for c in i.offering],
        "active": i.active, "status": i.status,
        "patience": i.patience or "normal", "needed_by": i.needed_by.isoformat() if i.needed_by else None,
    }
