"""Portable, selectively disclosable identity (SocialBrain Identity Protocol, prototype).

Built on existing standards rather than a new one:

  did:key            issuer and holder identifiers (W3C DID, Ed25519 keys)
  SD-JWT             selective disclosure: the issuer signs salted hashes of each claim; the
                     holder reveals only the claims they choose (IETF SD-JWT, used by SD-JWT VC)
  EdDSA              signature (the `alg` header makes the suite replaceable, e.g. by ML-DSA)

A user can ask SocialBrain to issue a credential over attributes of their profile, then
present any subset to a third party, who verifies it against the issuer's public key without
contacting SocialBrain and without learning the undisclosed claims.

Prototype limits (documented in docs/security.md): no holder key binding, no revocation list,
no zero-knowledge predicates ("over 18" without the birthdate). Those are the next steps.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import time

from . import crypto

_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def _b58(data: bytes) -> str:
    n = int.from_bytes(data, "big")
    out = ""
    while n:
        n, r = divmod(n, 58)
        out = _B58[r] + out
    return "1" * (len(data) - len(data.lstrip(b"\0"))) + out


def _b58decode(s: str) -> bytes:
    n = 0
    for ch in s:
        n = n * 58 + _B58.index(ch)
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return b"\0" * (len(s) - len(s.lstrip("1"))) + raw


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def did_key(public: bytes) -> str:
    """did:key for an Ed25519 public key (multicodec 0xed01, multibase base58btc)."""
    return "did:key:z" + _b58(b"\xed\x01" + public)


def public_from_did(did: str) -> bytes:
    if not did.startswith("did:key:z"):
        raise ValueError("unsupported DID method")
    raw = _b58decode(did[len("did:key:z"):])
    if raw[:2] != b"\xed\x01":
        raise ValueError("unsupported key type in did:key")
    return raw[2:]


def issue(signer: crypto.Ed25519Signer, subject: str, claims: dict, vct: str = "SocialBrainProfile", ttl_seconds: int = 90 * 86400) -> str:
    """Return an SD-JWT: `<issuer-jwt>~<disclosure>~<disclosure>~...~`.

    Every claim is individually disclosable. The signed payload contains only salted digests.
    """
    disclosures, digests = [], []
    for name in sorted(claims):
        d = _b64(json.dumps([_b64(os.urandom(16)), name, claims[name]], separators=(",", ":")).encode())
        disclosures.append(d)
        digests.append(_b64(hashlib.sha256(d.encode()).digest()))
    now = int(time.time())
    header = {"alg": signer.alg, "typ": "vc+sd-jwt"}
    payload = {
        "iss": did_key(signer.public_bytes()), "sub": subject, "iat": now, "exp": now + ttl_seconds, "vct": vct,
        "_sd_alg": "sha-256", "_sd": sorted(digests),
    }
    signing_input = f"{_b64(json.dumps(header, separators=(',', ':')).encode())}.{_b64(json.dumps(payload, separators=(',', ':')).encode())}"
    jwt = f"{signing_input}.{_b64(signer.sign(signing_input.encode()))}"
    return "~".join([jwt, *disclosures]) + "~"


def claim_names(sd_jwt: str) -> list[str]:
    return [json.loads(_unb64(d))[1] for d in sd_jwt.split("~")[1:] if d]


def present(sd_jwt: str, disclose: list[str]) -> str:
    """Holder side: keep only the disclosures for the claims being revealed."""
    jwt, *disclosures = sd_jwt.split("~")
    keep = [d for d in disclosures if d and json.loads(_unb64(d))[1] in set(disclose)]
    return "~".join([jwt, *keep]) + "~"


def verify(presentation: str, *, now: int | None = None) -> dict:
    """Verifier side. Returns issuer, subject and exactly the disclosed claims, or raises."""
    jwt, *disclosures = presentation.split("~")
    try:
        h, p, sig = jwt.split(".")
        header, payload = json.loads(_unb64(h)), json.loads(_unb64(p))
    except (ValueError, json.JSONDecodeError) as e:
        raise ValueError("malformed credential") from e
    if not crypto.verify(header.get("alg", ""), public_from_did(payload["iss"]), f"{h}.{p}".encode(), _unb64(sig)):
        raise ValueError("signature check failed")
    if payload.get("exp", 0) < (now or int(time.time())):
        raise ValueError("credential has expired")
    signed = set(payload.get("_sd", []))
    claims = {}
    for d in disclosures:
        if not d:
            continue
        if _b64(hashlib.sha256(d.encode()).digest()) not in signed:
            raise ValueError("a disclosure does not belong to this credential")
        _salt, name, value = json.loads(_unb64(d))
        claims[name] = value
    return {"issuer": payload["iss"], "subject": payload["sub"], "type": payload.get("vct"), "claims": claims,
            "undisclosed": len(signed) - len(claims), "expires_at": payload.get("exp")}
