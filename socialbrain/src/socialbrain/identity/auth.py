"""Accounts and sessions (argon2id password hashes, opaque bearer tokens stored hashed)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import time
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import SessionToken, User, utcnow
from ..privacy import audit, consent

_ph = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)


class AuthError(Exception):
    pass


def hash_password(password: str) -> str:
    return _ph.hash(password)


def create_user(
    db: Session,
    email: str,
    display_name: str,
    password: str | None = None,
    *,
    password_hash: str | None = None,
    is_synthetic: bool = False,
    adult: bool = True,
    **fields,
) -> User:
    """Create a member. Members are adults: `adult` is the person's own confirmation, which the
    sign-up route requires. Trusted callers (seeding, tests) default to confirmed."""
    email = email.strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise AuthError("an account with this email already exists")
    from ..safety.service import is_banned

    if is_banned(db, email=email):
        raise AuthError("this account cannot be created")
    bio = fields.pop("bio", "")
    if password is not None and len(password) < 8:
        raise AuthError("password must be at least 8 characters")
    user = User(
        email=email,
        display_name=display_name.strip() or email.split("@")[0],
        password_hash=password_hash or (hash_password(password) if password else ""),
        is_synthetic=is_synthetic,
        **fields,
    )
    if adult:
        user.adult_confirmed_at, user.verification = utcnow(), "self_declared"
    db.add(user)
    db.flush()
    if bio:
        user.bio = bio  # sealed in the member's vault
    consent.ensure_defaults(db, user.id)
    audit.record(db, user.id, f"user:{user.id}", "account.create")
    return user


def login(db: Session, email: str, password: str) -> str:
    user = db.scalar(select(User).where(User.email == email.strip().lower(), User.deleted_at.is_(None)))
    if user is None or not user.password_hash:
        raise AuthError("invalid email or password")
    try:
        _ph.verify(user.password_hash, password)
    except VerifyMismatchError as e:
        raise AuthError("invalid email or password") from e
    return issue_token(db, user.id)


def _instance_local() -> bool:
    """Hosted with no shared database: every server instance holds its own copy of the demo world,
    so a session row written on one instance is unknown to the next."""
    from ..config import hosted

    return hosted() and get_settings().database_url.startswith("sqlite") and bool(os.environ.get("SOCIALBRAIN_KMS_JSON"))


def _mac(body: str) -> str:
    key = hashlib.sha256(b"social-print session v1|" + os.environ.get("SOCIALBRAIN_KMS_JSON", "").encode()).digest()
    return hmac.new(key, body.encode(), hashlib.sha256).hexdigest()[:40]


def _portable_token(email: str, ttl_hours: int) -> str:
    """A token any instance can check: who it is for and when it ends, signed with the deployment's key."""
    raw = f"{email}|{int(time.time()) + ttl_hours * 3600}|{secrets.token_urlsafe(12)}"
    body = base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")
    return f"p1.{body}.{_mac(body)}"


def _portable_user(db: Session, token: str) -> User | None:
    try:
        _, body, mac = token.split(".")
        if not hmac.compare_digest(mac, _mac(body)):
            return None
        email, expires, _nonce = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)).decode().split("|")
        if int(expires) < time.time():
            return None
    except (ValueError, UnicodeDecodeError):
        return None
    user = db.scalar(select(User).where(User.email == email, User.deleted_at.is_(None)))
    if user is None:
        return None
    # Remember it here too, so signing out on this instance works.
    db.add(SessionToken(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=user.id,
                        expires_at=utcnow() + timedelta(seconds=int(expires) - time.time())))
    db.flush()
    return user


def issue_token(db: Session, user_id: str) -> str:
    ttl = get_settings().session_ttl_hours
    user = db.get(User, user_id) if _instance_local() else None
    token = _portable_token(user.email, ttl) if user is not None else secrets.token_urlsafe(32)
    db.add(
        SessionToken(
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            user_id=user_id,
            expires_at=utcnow() + timedelta(hours=ttl),
        )
    )
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "session.start")
    return token


def user_for_token(db: Session, token: str) -> User | None:
    row = db.get(SessionToken, hashlib.sha256(token.encode()).hexdigest())
    if row is None and token.startswith("p1.") and _instance_local():
        return _portable_user(db, token)
    if row is None or row.expires_at < utcnow():
        return None
    user = db.get(User, row.user_id)
    return user if user and user.deleted_at is None else None


def logout(db: Session, token: str) -> None:
    row = db.get(SessionToken, hashlib.sha256(token.encode()).hexdigest())
    if row:
        db.delete(row)
        db.flush()
