"""Checking that a member is a real adult, once.

Self-declaration at sign-up is the floor. This is the slot for something stronger: a document
and liveness check by an outside provider, which answers three questions and hands back nothing
else: is this a live person, are they an adult, and a stable key for that person so one human
gets one account and a removed person cannot return.

No provider is wired in. `OfflineVerifier` stands in for one in demos and tests. SocialBrain
keeps only the outcome and a keyed hash of the person key: no document, no photo, no date of
birth. With `SOCIALBRAIN_REQUIRE_ID_CHECK=true`, only checked members are matched.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import User
from ..privacy import audit
from ..privacy.crypto import keyed_digest
from ..privacy.keys import get_kms
from .service import SafetyError, hold, is_banned


@dataclass
class Check:
    live_person: bool
    adult: bool
    person_key: str  # the provider's stable identifier for this human; never stored as is


class Verifier(Protocol):
    name: str

    def start(self, user_id: str) -> dict: ...

    def result(self, session: str) -> Check | None: ...


class OfflineVerifier:
    """Stands in for a provider. A session string encodes the outcome: `adult:<key>`,
    `minor:<key>` or `fake:<key>`."""

    name = "offline"

    def start(self, user_id: str) -> dict:
        return {"provider": self.name, "session": f"adult:{user_id}", "note": "simulated identity check"}

    def result(self, session: str) -> Check | None:
        kind, _, key = session.partition(":")
        if kind not in ("adult", "minor", "fake") or not key:
            return None
        return Check(live_person=kind != "fake", adult=kind == "adult", person_key=key)


_verifier: Verifier = OfflineVerifier()


def get_verifier() -> Verifier:
    return _verifier


def set_verifier(v: Verifier | None) -> None:
    global _verifier
    _verifier = v or OfflineVerifier()


def apply(db: Session, user: User, check: Check) -> User:
    """Record the outcome of an identity check."""
    if not check.live_person:
        raise SafetyError("the check could not confirm a real person")
    digest = keyed_digest(get_kms().pepper(), f"person:{check.person_key}")
    if not check.adult:
        user.adult_confirmed_at = None
        hold(db, user, "failed_age_check")
        audit.record(db, user.id, "system:safety", "identity.check", "", {"result": "not an adult"})
        raise SafetyError("Social Print is for adults only")
    if is_banned(db, person_digest=digest):
        hold(db, user, "removed_before")
        raise SafetyError("this account cannot be verified")
    if db.scalar(select(User.id).where(User.person_digest == digest, User.id != user.id, User.deleted_at.is_(None))):
        raise SafetyError("this person already has an account")
    user.verification, user.person_digest = "id_checked", digest
    db.flush()
    audit.record(db, user.id, "system:safety", "identity.check", "", {"result": "adult, real person", "provider": get_verifier().name})
    return user
