"""Envelope encryption: per-user data keys wrapped by a KMS-held key.

`LocalKMS` is a development stand-in that keeps key material in the data directory. In
production the same `KeyWrapper` protocol is implemented by a cloud KMS or HSM, so the KEK
never leaves the hardware boundary.
"""

from __future__ import annotations

import base64
import json
import os
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings, hosted
from ..models import ConnectorAccount, KeyRecord, SourceRecord, utcnow
from . import crypto
from .crypto import CryptoError, HybridKeyPair, HybridWrapper, KeyWrapper, SymmetricWrapper


class LocalKMS:
    """File-backed key store with versioned KEKs in both wrapping suites."""

    def __init__(self, path: Path | None = None, *, in_memory: bool = False) -> None:
        settings = get_settings()
        self._path = None if in_memory else (path or settings.data_dir / "local_kms.json")
        self._state: dict = {"current": None, "keys": {}, "pepper": ""}
        if not in_memory and path is None and settings.kms_json:
            # Hosted: the key store comes from a secret, the same for every instance, never written.
            raw = settings.kms_json.strip()
            self._state = json.loads(raw if raw.startswith("{") else base64.b64decode(raw))
            self._path = None
        elif not in_memory and path is None and hosted():
            raise CryptoError("SOCIALBRAIN_KMS_JSON must be set on a hosted deployment, or data sealed by one "
                              "server instance could not be opened by another.")
        if self._path and self._path.exists():
            self._state = json.loads(self._path.read_text())
        if not self._state["keys"]:
            self.create_key(crypto.WRAP_AES256GCM)
        if not self._state.get("pepper") or not self._state.get("issuer_seed"):
            self._state.setdefault("pepper", "")
            self._state["pepper"] = self._state["pepper"] or base64.b64encode(os.urandom(32)).decode()
            self._state["issuer_seed"] = self._state.get("issuer_seed") or base64.b64encode(os.urandom(32)).decode()
            self._save()

    def _save(self) -> None:
        if self._path:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self._path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self._state))
            os.chmod(tmp, 0o600)
            tmp.replace(self._path)

    def create_key(self, suite: int = crypto.WRAP_AES256GCM) -> str:
        """Create a new KEK version and make it current (KEK rotation)."""
        n = len(self._state["keys"]) + 1
        key_id = f"local/kek/v{n}"
        if suite == crypto.WRAP_AES256GCM:
            material = os.urandom(32)
        elif suite == crypto.WRAP_HYBRID_X25519_MLKEM768:
            material = HybridKeyPair.generate().to_bytes()
        else:
            raise CryptoError(f"unknown wrap suite {suite}")
        self._state["keys"][key_id] = {
            "suite": suite,
            "material": base64.b64encode(material).decode(),
        }
        self._state["current"] = key_id
        self._save()
        return key_id

    @property
    def current_key_id(self) -> str:
        return self._state["current"]

    def pepper(self) -> bytes:
        return base64.b64decode(self._state["pepper"])

    def issuer_signer(self) -> crypto.Ed25519Signer:
        """Signing key for credentials issued by this SocialBrain instance."""
        if not self._state.get("issuer_seed"):
            self._state["issuer_seed"] = base64.b64encode(os.urandom(32)).decode()
            self._save()
        return crypto.Ed25519Signer.from_seed(base64.b64decode(self._state["issuer_seed"]))

    def wrapper(self, key_id: str | None = None) -> KeyWrapper:
        key_id = key_id or self._state["current"]
        entry = self._state["keys"].get(key_id)
        if entry is None:
            raise CryptoError(f"unknown KEK {key_id}")
        material = base64.b64decode(entry["material"])
        if entry["suite"] == crypto.WRAP_AES256GCM:
            return SymmetricWrapper(material, key_id)
        return HybridWrapper(HybridKeyPair.from_bytes(material), key_id)


_kms: LocalKMS | None = None


def get_kms() -> LocalKMS:
    global _kms
    if _kms is None:
        _kms = LocalKMS()
    return _kms


def set_kms(kms: LocalKMS | None) -> None:
    global _kms
    _kms = kms


class KeyService:
    """Per-user data keys. All encrypted blobs for a user are sealed under their active key."""

    def __init__(self, db: Session, kms: LocalKMS | None = None) -> None:
        self.db = db
        self.kms = kms or get_kms()
        self._cache: dict[tuple[str, int], bytes] = {}

    @staticmethod
    def _ctx(user_id: str, version: int) -> bytes:
        return f"user:{user_id}|dek:v{version}".encode()

    def _active(self, user_id: str) -> KeyRecord | None:
        return self.db.scalar(
            select(KeyRecord)
            .where(KeyRecord.user_id == user_id, KeyRecord.active.is_(True))
            .order_by(KeyRecord.version.desc())
        )

    def _create(self, user_id: str, version: int) -> tuple[KeyRecord, bytes]:
        dek = crypto.new_data_key()
        w = self.kms.wrapper()
        rec = KeyRecord(
            user_id=user_id,
            version=version,
            wrapped=w.wrap(dek, self._ctx(user_id, version)),
            kek_id=w.key_id,
            suite=crypto.SUITE_NAMES[w.suite],
        )
        self.db.add(rec)
        self.db.flush()
        self._cache[(user_id, version)] = dek
        return rec, dek

    def _key(self, user_id: str, version: int | None = None) -> tuple[int, bytes]:
        if version is None:
            rec = self._active(user_id)
            if rec is None:
                if self.db.scalar(select(KeyRecord.id).where(KeyRecord.user_id == user_id)):
                    raise CryptoError("user keys were destroyed")
                rec, dek = self._create(user_id, 1)
                return rec.version, dek
        else:
            rec = self.db.scalar(
                select(KeyRecord).where(KeyRecord.user_id == user_id, KeyRecord.version == version)
            )
        if rec is None or rec.wrapped is None:
            raise CryptoError("data key unavailable (destroyed or never created)")
        cached = self._cache.get((user_id, rec.version))
        if cached is None:
            cached = self.kms.wrapper(rec.kek_id).unwrap(rec.wrapped, self._ctx(user_id, rec.version))
            self._cache[(user_id, rec.version)] = cached
        return rec.version, cached

    # ---- public API ----------------------------------------------------------------------
    def encrypt(self, user_id: str, obj: object, purpose: str) -> bytes:
        version, dek = self._key(user_id)
        return crypto.seal_json(dek, obj, f"{user_id}|{purpose}".encode(), version)

    def decrypt(self, user_id: str, blob: bytes, purpose: str):
        version = crypto.blob_key_version(blob)
        _, dek = self._key(user_id, version)
        return crypto.open_json(dek, blob, f"{user_id}|{purpose}".encode())

    def rotate_user_key(self, user_id: str) -> int:
        """Issue a new data key and re-encrypt this user's blobs under it."""
        old = self._active(user_id)
        if old is None:
            return self._key(user_id)[0]
        new_rec, _ = self._create(user_id, old.version + 1)
        old.active = False
        self.db.flush()
        for rec in self.db.scalars(select(SourceRecord).where(SourceRecord.user_id == user_id)):
            purpose = f"record:{rec.provider}"
            rec.payload_blob = self.encrypt(user_id, self.decrypt(user_id, rec.payload_blob, purpose), purpose)
        for acc in self.db.scalars(select(ConnectorAccount).where(ConnectorAccount.user_id == user_id)):
            if acc.token_blob:
                purpose = f"token:{acc.provider}"
                acc.token_blob = self.encrypt(user_id, self.decrypt(user_id, acc.token_blob, purpose), purpose)
        from .vault import reseal_all

        reseal_all(self, user_id)  # every sealed free-text field (the vault)
        # Old key is no longer needed by any blob; destroy it.
        old.wrapped = None
        old.destroyed_at = utcnow()
        self._cache.pop((user_id, old.version), None)
        self.db.flush()
        return new_rec.version

    def rewrap_all(self) -> int:
        """After KEK rotation: re-wrap every live data key under the current KEK."""
        w = self.kms.wrapper()
        n = 0
        for rec in self.db.scalars(select(KeyRecord).where(KeyRecord.wrapped.is_not(None))):
            if rec.kek_id == w.key_id:
                continue
            ctx = self._ctx(rec.user_id, rec.version)
            dek = self.kms.wrapper(rec.kek_id).unwrap(rec.wrapped, ctx)
            rec.wrapped, rec.kek_id, rec.suite = w.wrap(dek, ctx), w.key_id, crypto.SUITE_NAMES[w.suite]
            n += 1
        self.db.flush()
        return n

    def shred(self, user_id: str) -> int:
        """Destroy all of a user's data keys. Their encrypted blobs become unreadable."""
        n = 0
        for rec in self.db.scalars(select(KeyRecord).where(KeyRecord.user_id == user_id)):
            if rec.wrapped is not None:
                rec.wrapped, rec.active, rec.destroyed_at = None, False, utcnow()
                n += 1
            self._cache.pop((user_id, rec.version), None)
        self.db.flush()
        return n
