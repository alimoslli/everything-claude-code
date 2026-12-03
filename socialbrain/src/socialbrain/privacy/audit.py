"""Append-only, hash-chained audit trail.

Each event commits to the previous one, so any later edit or deletion in the middle of the
chain is detectable by `verify_chain`. This gives users an access history they can inspect
and gives operators tamper evidence; it is not a substitute for write-once external storage.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import AuditEvent, utcnow


def _digest(prev: str, e: AuditEvent) -> str:
    body = json.dumps(
        [prev, e.subject_id, e.actor, e.action, e.resource, e.detail, e.ts.isoformat()],
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(body.encode()).hexdigest()


def record(
    db: Session,
    subject_id: str,
    actor: str,
    action: str,
    resource: str = "",
    detail: dict[str, Any] | None = None,
) -> AuditEvent:
    """Append an event. Callers pass identifiers and counts, never personal content."""
    last = db.scalar(select(AuditEvent).order_by(AuditEvent.seq.desc()).limit(1))
    ev = AuditEvent(
        subject_id=subject_id,
        actor=actor,
        action=action,
        resource=resource,
        detail=detail or {},
        ts=utcnow().replace(microsecond=0),
        prev_hash=last.hash if last else "",
    )
    ev.hash = _digest(ev.prev_hash, ev)
    db.add(ev)
    db.flush()
    return ev


def verify_chain(db: Session) -> tuple[bool, int | None]:
    """Return (ok, first_bad_seq)."""
    prev = ""
    for ev in db.scalars(select(AuditEvent).order_by(AuditEvent.seq)):
        if ev.prev_hash != prev or ev.hash != _digest(prev, ev):
            return False, ev.seq
        prev = ev.hash
    return True, None


def history(db: Session, subject_id: str, limit: int = 200) -> list[AuditEvent]:
    return list(
        db.scalars(
            select(AuditEvent)
            .where(AuditEvent.subject_id == subject_id)
            .order_by(AuditEvent.seq.desc())
            .limit(limit)
        )
    )
