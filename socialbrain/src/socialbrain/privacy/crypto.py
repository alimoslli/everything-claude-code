"""Authenticated encryption, key wrapping and signatures with algorithm agility.

Every ciphertext and wrapped key starts with a suite identifier, so data written under one
algorithm suite can be read while new data is written under another, and keys can be re-wrapped
without touching the bulk data. Two key-wrapping suites ship:

  AES256GCM-KW        symmetric KEK (what a cloud KMS/HSM gives you)
  X25519+MLKEM768     hybrid public-key wrap: classical X25519 combined with ML-KEM-768
                      (FIPS 203). An attacker must break both to recover the data key.

Nothing here makes the system "quantum-proof". The hybrid suite reduces harvest-now-decrypt-
later risk for wrapped keys; AES-256-GCM bulk encryption is believed to retain a comfortable
margin against known quantum attacks. See docs/security.md for what is and is not claimed.
"""

from __future__ import annotations

import hashlib
import json
import os
import struct
from dataclasses import dataclass
from typing import Protocol

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, mldsa, mlkem, x25519
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

MAGIC = b"SB1"
AEAD_AES256GCM = 1  # bulk data suite id

WRAP_AES256GCM = 1
WRAP_HYBRID_X25519_MLKEM768 = 2

SUITE_NAMES = {
    WRAP_AES256GCM: "AES256GCM-KW",
    WRAP_HYBRID_X25519_MLKEM768: "X25519+MLKEM768/HKDF-SHA256/AES256GCM",
}


class CryptoError(Exception):
    pass


# ---------------------------------------------------------------------------------------
# Bulk data: AES-256-GCM with associated data binding the ciphertext to its owner/purpose
# ---------------------------------------------------------------------------------------
def new_data_key() -> bytes:
    return AESGCM.generate_key(bit_length=256)


def seal(key: bytes, plaintext: bytes, aad: bytes, key_version: int = 1) -> bytes:
    nonce = os.urandom(12)
    header = MAGIC + struct.pack(">BI", AEAD_AES256GCM, key_version)
    ct = AESGCM(key).encrypt(nonce, plaintext, header + aad)
    return header + nonce + ct


def blob_key_version(blob: bytes) -> int:
    if blob[:3] != MAGIC:
        raise CryptoError("not a SocialBrain ciphertext")
    return struct.unpack(">BI", blob[3:8])[1]


def open_sealed(key: bytes, blob: bytes, aad: bytes) -> bytes:
    if blob[:3] != MAGIC:
        raise CryptoError("not a SocialBrain ciphertext")
    suite, _version = struct.unpack(">BI", blob[3:8])
    if suite != AEAD_AES256GCM:
        raise CryptoError(f"unsupported data suite {suite}")
    header, nonce, ct = blob[:8], blob[8:20], blob[20:]
    try:
        return AESGCM(key).decrypt(nonce, ct, header + aad)
    except InvalidTag as e:
        raise CryptoError("ciphertext failed authentication") from e


def seal_json(key: bytes, obj: object, aad: bytes, key_version: int = 1) -> bytes:
    return seal(key, json.dumps(obj, separators=(",", ":"), sort_keys=True).encode(), aad, key_version)


def open_json(key: bytes, blob: bytes, aad: bytes):
    return json.loads(open_sealed(key, blob, aad))


# ---------------------------------------------------------------------------------------
# Key wrapping (the KMS boundary)
# ---------------------------------------------------------------------------------------
class KeyWrapper(Protocol):
    """What we need from a KMS/HSM. Implementations must never expose the KEK."""

    suite: int
    key_id: str

    def wrap(self, dek: bytes, context: bytes) -> bytes: ...
    def unwrap(self, wrapped: bytes, context: bytes) -> bytes: ...


class SymmetricWrapper:
    suite = WRAP_AES256GCM

    def __init__(self, kek: bytes, key_id: str) -> None:
        if len(kek) != 32:
            raise CryptoError("KEK must be 256 bits")
        self._kek = kek
        self.key_id = key_id

    def wrap(self, dek: bytes, context: bytes) -> bytes:
        nonce = os.urandom(12)
        return bytes([self.suite]) + nonce + AESGCM(self._kek).encrypt(nonce, dek, context)

    def unwrap(self, wrapped: bytes, context: bytes) -> bytes:
        if wrapped[0] != self.suite:
            raise CryptoError("wrapped key belongs to a different suite")
        try:
            return AESGCM(self._kek).decrypt(wrapped[1:13], wrapped[13:], context)
        except InvalidTag as e:
            raise CryptoError("wrapped key failed authentication") from e


@dataclass
class HybridKeyPair:
    x_priv: x25519.X25519PrivateKey
    pq_priv: mlkem.MLKEM768PrivateKey

    @classmethod
    def generate(cls) -> HybridKeyPair:
        return cls(x25519.X25519PrivateKey.generate(), mlkem.MLKEM768PrivateKey.generate())

    def to_bytes(self) -> bytes:
        xb = self.x_priv.private_bytes_raw()
        pb = self.pq_priv.private_bytes_raw()
        return struct.pack(">H", len(xb)) + xb + pb

    @classmethod
    def from_bytes(cls, raw: bytes) -> HybridKeyPair:
        (n,) = struct.unpack(">H", raw[:2])
        return cls(
            x25519.X25519PrivateKey.from_private_bytes(raw[2 : 2 + n]),
            mlkem.MLKEM768PrivateKey.from_seed_bytes(raw[2 + n :]),
        )


class HybridWrapper:
    """Wrap a data key to a hybrid X25519 + ML-KEM-768 public key."""

    suite = WRAP_HYBRID_X25519_MLKEM768
    _MLKEM_CT = 1088

    def __init__(self, keypair: HybridKeyPair, key_id: str) -> None:
        self._kp = keypair
        self.key_id = key_id

    @staticmethod
    def _derive(ss_x: bytes, ss_pq: bytes, eph_pub: bytes, pq_ct: bytes, context: bytes) -> bytes:
        # Both shared secrets and both ciphertexts feed the KDF (binds the transcript).
        return HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=hashlib.sha256(eph_pub + pq_ct).digest(),
            info=b"socialbrain/hybrid-wrap/v1|" + context,
        ).derive(ss_x + ss_pq)

    def wrap(self, dek: bytes, context: bytes) -> bytes:
        eph = x25519.X25519PrivateKey.generate()
        eph_pub = eph.public_key().public_bytes_raw()
        ss_x = eph.exchange(self._kp.x_priv.public_key())
        ss_pq, pq_ct = self._kp.pq_priv.public_key().encapsulate()
        key = self._derive(ss_x, ss_pq, eph_pub, pq_ct, context)
        nonce = os.urandom(12)
        return bytes([self.suite]) + eph_pub + pq_ct + nonce + AESGCM(key).encrypt(nonce, dek, context)

    def unwrap(self, wrapped: bytes, context: bytes) -> bytes:
        if wrapped[0] != self.suite:
            raise CryptoError("wrapped key belongs to a different suite")
        p = 1
        eph_pub, p = wrapped[p : p + 32], p + 32
        pq_ct, p = wrapped[p : p + self._MLKEM_CT], p + self._MLKEM_CT
        nonce, ct = wrapped[p : p + 12], wrapped[p + 12 :]
        ss_x = self._kp.x_priv.exchange(x25519.X25519PublicKey.from_public_bytes(eph_pub))
        ss_pq = self._kp.pq_priv.decapsulate(pq_ct)
        key = self._derive(ss_x, ss_pq, eph_pub, pq_ct, context)
        try:
            return AESGCM(key).decrypt(nonce, ct, context)
        except InvalidTag as e:
            raise CryptoError("wrapped key failed authentication") from e


# ---------------------------------------------------------------------------------------
# Signatures (audit checkpoints, credentials). Algorithm chosen by name.
# ---------------------------------------------------------------------------------------
class Signer(Protocol):
    alg: str

    def sign(self, message: bytes) -> bytes: ...
    def public_bytes(self) -> bytes: ...


class Ed25519Signer:
    alg = "EdDSA"

    def __init__(self, key: ed25519.Ed25519PrivateKey | None = None) -> None:
        self._key = key or ed25519.Ed25519PrivateKey.generate()

    @classmethod
    def from_seed(cls, seed: bytes) -> Ed25519Signer:
        return cls(ed25519.Ed25519PrivateKey.from_private_bytes(seed))

    def seed(self) -> bytes:
        return self._key.private_bytes_raw()

    def sign(self, message: bytes) -> bytes:
        return self._key.sign(message)

    def public_bytes(self) -> bytes:
        return self._key.public_key().public_bytes(
            serialization.Encoding.Raw, serialization.PublicFormat.Raw
        )


class MLDSASigner:
    """ML-DSA-65 (FIPS 204). Larger signatures (about 3.3 kB); used where agility is tested."""

    alg = "ML-DSA-65"

    def __init__(self, key: mldsa.MLDSA65PrivateKey | None = None) -> None:
        self._key = key or mldsa.MLDSA65PrivateKey.generate()

    def sign(self, message: bytes) -> bytes:
        return self._key.sign(message)

    def public_bytes(self) -> bytes:
        return self._key.public_key().public_bytes_raw()


def verify(alg: str, public: bytes, message: bytes, signature: bytes) -> bool:
    try:
        if alg == "EdDSA":
            ed25519.Ed25519PublicKey.from_public_bytes(public).verify(signature, message)
        elif alg == "ML-DSA-65":
            mldsa.MLDSA65PublicKey.from_public_bytes(public).verify(signature, message)
        else:
            raise CryptoError(f"unknown signature algorithm {alg}")
        return True
    except InvalidSignature:
        return False


def keyed_digest(pepper: bytes, value: str) -> str:
    """HMAC-style keyed hash used for contact identifiers (not reversible without the pepper)."""
    import hmac

    return hmac.new(pepper, value.strip().lower().encode(), hashlib.sha256).hexdigest()
