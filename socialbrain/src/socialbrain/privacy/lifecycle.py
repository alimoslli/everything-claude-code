"""Data subject rights: export everything, delete everything.

Deletion is two things at once: rows are removed, and the user's data keys are destroyed, so
any encrypted blob that survives in a backup is unreadable (crypto-shredding). The audit chain
keeps only pseudonymous event records (ids and counts, never content) so that tampering stays
detectable; after deletion that id no longer maps to a person.
"""

from __future__ import annotations

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from ..identity.service import attribute_dict, intent_dict, user_dict
from ..models import (
    AgentAction,
    ApprovalRequest,
    Attribute,
    Block,
    ConnectorAccount,
    ConsentGrant,
    ContactHash,
    ExperimentExposure,
    FollowUp,
    GroupMember,
    Intent,
    Introduction,
    IntroOutcome,
    LifeEvent,
    MemoryItem,
    Mission,
    Recommendation,
    Relationship,
    Report,
    SessionToken,
    SourceRecord,
    User,
    utcnow,
)
from . import audit, consent
from .keys import KeyService


def export_user_data(db: Session, user: User) -> dict:
    """Machine-readable copy of everything held about the user (portability)."""
    keys = KeyService(db)
    uid = user.id
    names = {u.id: u.display_name for u in db.scalars(select(User))}
    records = []
    for r in db.scalars(select(SourceRecord).where(SourceRecord.user_id == uid)):
        records.append({
            "provider": r.provider, "type": r.record_type, "fetched_at": r.fetched_at.isoformat(),
            "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            "data": keys.decrypt(uid, r.payload_blob, f"record:{r.provider}"),
        })
    intros = []
    for i in db.scalars(select(Introduction).where(or_(Introduction.user_a == uid, Introduction.user_b == uid))):
        side = "a" if i.user_a == uid else "b"
        other = i.user_b if side == "a" else i.user_a
        # the other person's private decision is not the user's data and is not exported
        intros.append({
            "id": i.id, "with": names.get(other, "former member") if i.status == "mutual" else None, "origin": i.origin,
            "your_decision": getattr(i, f"{side}_decision"), "mutual": i.status == "mutual", "created_at": i.created_at.isoformat(),
        })
    n_hashes = len(list(db.scalars(select(ContactHash.id).where(ContactHash.user_id == uid))))
    out = {
        "exported_at": utcnow().isoformat(),
        "format": "socialbrain-export/1",
        "account": user_dict(user, private=True),
        "attributes": [attribute_dict(a) for a in db.scalars(select(Attribute).where(Attribute.user_id == uid))],
        "intents": [intent_dict(i) for i in db.scalars(select(Intent).where(Intent.user_id == uid))],
        "permissions": consent.all_scopes(db, uid),
        "connected_sources": [
            {"provider": a.provider, "status": a.status, "scopes": a.scopes, "analysis": a.allow_analysis, "storage": a.allow_storage,
             "sharing": a.allow_sharing, "retention_days": a.retention_days}
            for a in db.scalars(select(ConnectorAccount).where(ConnectorAccount.user_id == uid))
        ],
        "source_records": records,
        "contact_hashes": {"count": n_hashes, "note": "keyed hashes only; the identifiers themselves are never stored"},
        "connections": [
            {"with": names.get(r.user_b if r.user_a == uid else r.user_a, "former member"), "kind": r.kind, "source": r.source, "status": r.status}
            for r in db.scalars(select(Relationship).where(or_(Relationship.user_a == uid, Relationship.user_b == uid)))
        ],
        "introductions": intros,
        "life_events": [
            {"kind": e.kind, "note": e.note, "starts_at": e.starts_at.isoformat(), "ends_at": e.ends_at.isoformat() if e.ends_at else None}
            for e in db.scalars(select(LifeEvent).where(LifeEvent.user_id == uid))
        ],
        # only the user's own answers; the other person's are theirs
        "follow_ups": [
            {"introduction": f.intro_id, "stage": f.stage, "due_at": f.due_at.isoformat(), "answered_at": f.answered_at.isoformat() if f.answered_at else None,
             "in_touch": f.in_touch, "valuable": f.valuable, "use_for_learning": f.use_for_learning}
            for f in db.scalars(select(FollowUp).where(FollowUp.user_id == uid))
        ],
        "missions": [{"text": m.text, "spec": m.spec, "status": m.status, "created_at": m.created_at.isoformat()} for m in db.scalars(select(Mission).where(Mission.user_id == uid))],
        # reports the member made; reports about them stay private to the people who made them
        "reports_made": [{"reason": r.reason, "detail": r.detail, "created_at": r.created_at.isoformat()} for r in db.scalars(select(Report).where(Report.reporter_id == uid))],
        "memory": [{"kind": m.kind, "text": m.text, "created_at": m.created_at.isoformat()} for m in db.scalars(select(MemoryItem).where(MemoryItem.user_id == uid))],
        "access_history": [
            {"at": e.ts.isoformat(), "actor": e.actor, "action": e.action, "resource": e.resource} for e in audit.history(db, uid, limit=1000)
        ],
    }
    audit.record(db, uid, f"user:{uid}", "data.export")
    return out


def delete_account(db: Session, user: User) -> dict:
    """Erase the user. Irreversible."""
    uid = user.id
    counts = {}
    keys_destroyed = KeyService(db).shred(uid)
    intro_ids = list(db.scalars(select(Introduction.id).where(or_(Introduction.user_a == uid, Introduction.user_b == uid))))
    if intro_ids:
        db.execute(delete(IntroOutcome).where(IntroOutcome.intro_id.in_(intro_ids)))
        db.execute(delete(FollowUp).where(FollowUp.intro_id.in_(intro_ids)))
        db.execute(delete(ExperimentExposure).where(ExperimentExposure.intro_id.in_(intro_ids)))
    for model, cond in (
        (SourceRecord, SourceRecord.user_id == uid), (ConnectorAccount, ConnectorAccount.user_id == uid),
        (Attribute, Attribute.user_id == uid), (Intent, Intent.user_id == uid), (ContactHash, ContactHash.user_id == uid),
        (Relationship, or_(Relationship.user_a == uid, Relationship.user_b == uid)),
        (Block, or_(Block.user_id == uid, Block.blocked_id == uid)), (GroupMember, GroupMember.user_id == uid),
        (ConsentGrant, ConsentGrant.user_id == uid), (Recommendation, or_(Recommendation.user_id == uid, Recommendation.candidate_id == uid)),
        (Introduction, or_(Introduction.user_a == uid, Introduction.user_b == uid)), (AgentAction, AgentAction.user_id == uid),
        (ApprovalRequest, ApprovalRequest.user_id == uid), (Mission, Mission.user_id == uid), (MemoryItem, MemoryItem.user_id == uid),
        (SessionToken, SessionToken.user_id == uid), (LifeEvent, LifeEvent.user_id == uid),
        (Report, or_(Report.reporter_id == uid, Report.reported_id == uid)),
    ):
        counts[model.__tablename__] = db.execute(delete(model).where(cond)).rowcount or 0
    db.execute(delete(User).where(User.id == uid))
    db.flush()
    db.expunge_all()
    audit.record(db, uid, "system", "account.delete", "", {"keys_destroyed": keys_destroyed, "rows": sum(counts.values())})
    return {"deleted": True, "keys_destroyed": keys_destroyed, "rows_removed": counts}
