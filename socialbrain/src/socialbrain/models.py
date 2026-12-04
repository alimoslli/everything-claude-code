"""Relational schema.

Design notes
- Every fact about a person is an `Attribute` row carrying its epistemic status, source and
  provenance. Inferences are never promoted to facts without a user decision.
- Raw provider payloads and tokens are stored only as envelope-encrypted blobs.
- People who are not SocialBrain members are never stored in identifiable form; only keyed
  hashes of identifiers are kept (ContactHash) so mutual members can be discovered.
"""

from __future__ import annotations

import enum
import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base
from .privacy.vault import Sealed


def _id() -> str:
    return uuid.uuid4().hex


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Epistemic(str, enum.Enum):
    """How we know something. Ordered from strongest to weakest."""

    VERIFIED = "verified"  # confirmed by an authoritative source or a checked credential
    USER_PROVIDED = "user_provided"  # the person said so
    INFERRED = "inferred"  # produced by a model or heuristic from authorized data
    UNCERTAIN = "uncertain"  # weak or conflicting evidence


class Dimension(str, enum.Enum):
    INTEREST = "interest"
    MUSIC = "music"
    SKILL = "skill"
    PROFESSION = "profession"
    PROJECT = "project"
    GOAL = "goal"
    COMMUNITY = "community"
    # Things a member chose to be matched on that the system would never derive (faith,
    # health, orientation, origin...). Stated by the member, used only when both people chose it.
    IDENTITY = "identity"
    # Something a member can give back that is not a skill: a discount, a favour, an introduction.
    PERK = "perk"
    LOCATION = "location"
    AVAILABILITY = "availability"
    LANGUAGE = "language"


class Visibility(str, enum.Enum):
    PRIVATE = "private"  # stored, never used for matching or shown to others
    MATCHING = "matching"  # used for matching; not revealed in explanations to others
    SHAREABLE = "shareable"  # may be named in an explanation shown to a match


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255), default="")
    headline: Mapped[str] = mapped_column(String(255), default="")
    bio_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    bio = Sealed("bio_blob", "note:bio", owner="id")
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    discoverable: Mapped[bool] = mapped_column(Boolean, default=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    city: Mapped[str] = mapped_column(String(120), default="")
    remote_ok: Mapped[bool] = mapped_column(Boolean, default=True)
    max_distance_km: Mapped[float] = mapped_column(Float, default=50.0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Safety. Members are adults: confirmed at sign-up, and by an identity check where one is
    # configured (see safety/verification.py). A held account takes no part in matching.
    adult_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    verification: Mapped[str] = mapped_column(String(16), default="none")  # none|self_declared|id_checked
    person_digest: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    held_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    hold_reason: Mapped[str] = mapped_column(String(40), default="")

    attributes: Mapped[list[Attribute]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    intents: Mapped[list[Intent]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class SessionToken(Base):
    __tablename__ = "session_tokens"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)


class Attribute(Base):
    """One statement about a person, with status, source and provenance."""

    __tablename__ = "attributes"
    __table_args__ = (
        UniqueConstraint("user_id", "dimension", "concept", "source", name="uq_attr"),
        Index("ix_attr_user_dim", "user_id", "dimension"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    dimension: Mapped[str] = mapped_column(String(24))
    concept: Mapped[str] = mapped_column(String(120))  # canonical concept id or normalized text
    label: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(16), default=Epistemic.USER_PROVIDED.value)
    confidence: Mapped[float] = mapped_column(Float, default=1.0)
    weight: Mapped[float] = mapped_column(Float, default=1.0)  # strength / level
    source: Mapped[str] = mapped_column(String(40), default="native")
    provenance: Mapped[dict] = mapped_column(JSON, default=dict)
    visibility: Mapped[str] = mapped_column(String(12), default=Visibility.SHAREABLE.value)
    # Inferences wait here until the user accepts or rejects them.
    review: Mapped[str] = mapped_column(String(12), default="none")  # none|pending|accepted|rejected
    observed_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="attributes")


class Intent(Base):
    """What a person currently wants from new connections."""

    __tablename__ = "intents"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(32))  # see core.intents.INTENT_KINDS
    description_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    description = Sealed("description_blob", "note:need")  # the member's own words; the engine reads the tags below
    seeking: Mapped[list] = mapped_column(JSON, default=list)  # concept ids wanted in the other
    offering: Mapped[list] = mapped_column(JSON, default=list)  # concept ids offered
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(16), default=Epistemic.USER_PROVIDED.value)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # The need's clock (see timing/): how long the member is happy to wait for a better match,
    # and, when there is one, the date after which the need is worth nothing.
    patience: Mapped[str] = mapped_column(String(12), default="normal")  # urgent | normal | patient
    needed_by: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    user: Mapped[User] = relationship(back_populates="intents")


class LifeEvent(Base):
    """Something about a member's situation right now that changes when to introduce them.

    Stated by the member, never inferred. Kinds: `busy` (no introductions until it ends),
    `away` (no in-person introductions until it ends), `new_in_town` (in-person needs are
    treated as urgent while it lasts).
    """

    __tablename__ = "life_events"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(24))
    note_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    note = Sealed("note_blob", "note:life_event")
    starts_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ConnectorAccount(Base):
    __tablename__ = "connector_accounts"
    __table_args__ = (UniqueConstraint("user_id", "provider", name="uq_account"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(40))
    external_id: Mapped[str] = mapped_column(String(160), default="")
    status: Mapped[str] = mapped_column(String(24), default="connected")
    scopes: Mapped[list] = mapped_column(JSON, default=list)
    allow_analysis: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_storage: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_sharing: Mapped[bool] = mapped_column(Boolean, default=False)
    retention_days: Mapped[int] = mapped_column(Integer, default=90)
    token_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    token_expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_error: Mapped[str] = mapped_column(Text, default="")
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class SourceRecord(Base):
    """A normalized record fetched from a provider. Payload is encrypted per user."""

    __tablename__ = "source_records"
    __table_args__ = (
        UniqueConstraint("account_id", "record_type", "external_id", name="uq_record"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    account_id: Mapped[str] = mapped_column(
        ForeignKey("connector_accounts.id", ondelete="CASCADE"), index=True
    )
    provider: Mapped[str] = mapped_column(String(40))
    record_type: Mapped[str] = mapped_column(String(40))
    external_id: Mapped[str] = mapped_column(String(200))
    payload_blob: Mapped[bytes] = mapped_column(LargeBinary)
    content_hash: Mapped[str] = mapped_column(String(64))
    fetched_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ContactHash(Base):
    """Keyed hash of an identifier found in a user's authorized contact list."""

    __tablename__ = "contact_hashes"
    __table_args__ = (
        UniqueConstraint("user_id", "provider", "digest", name="uq_contact"),
        Index("ix_contact_digest", "digest"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(40))
    digest: Mapped[str] = mapped_column(String(64))
    kind: Mapped[str] = mapped_column(String(16), default="contact")  # contact | self


class Relationship(Base):
    """Undirected tie between two members. Stored once with user_a < user_b."""

    __tablename__ = "relationships"
    __table_args__ = (UniqueConstraint("user_a", "user_b", "kind", name="uq_rel"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_a: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    user_b: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(24), default="connection")
    source: Mapped[str] = mapped_column(String(40), default="native")
    status: Mapped[str] = mapped_column(String(16), default=Epistemic.USER_PROVIDED.value)
    strength: Mapped[float] = mapped_column(Float, default=0.5)
    # Each side decides whether this tie may be used to suggest introduction paths.
    a_allows_path: Mapped[bool] = mapped_column(Boolean, default=True)
    b_allows_path: Mapped[bool] = mapped_column(Boolean, default=True)
    # Each side may offer their full profile to the other; it opens when both have (introductions/reveal.py).
    a_opened: Mapped[bool] = mapped_column(Boolean, default=False)
    b_opened: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class TieCloseness(Base):
    """How close one member says they are to someone they are tied to. Private to that member.

    Each side states their own level; the tie counts at the lower of the two, so nobody can make
    a tie warmer than the other person says it is.
    """

    __tablename__ = "tie_closeness"
    __table_args__ = (UniqueConstraint("user_id", "other_id", name="uq_closeness"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    other_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    level: Mapped[str] = mapped_column(String(16))  # see identity/known.py CLOSENESS
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class KnowInvite(Base):
    """A single-use code one member hands to someone they already know, outside the app.

    There is no directory to find people in: the only way to add someone you know is for them to
    enter the code you gave them, which is also their agreement that you know each other.
    """

    __tablename__ = "know_invites"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    level: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Block(Base):
    __tablename__ = "blocks"
    __table_args__ = (UniqueConstraint("user_id", "blocked_id", name="uq_block"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    blocked_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Report(Base):
    """One member telling us another member behaved badly. The reporter is never revealed."""

    __tablename__ = "reports"
    __table_args__ = (UniqueConstraint("reporter_id", "reported_id", name="uq_report"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    reporter_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    reported_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    intro_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reason: Mapped[str] = mapped_column(String(24))  # see safety.service.REASONS
    detail_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    detail = Sealed("detail_blob", "note:report", owner="reporter_id")
    status: Mapped[str] = mapped_column(String(12), default="open")  # open|upheld|dismissed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class BannedIdentity(Base):
    """Keyed hash of the email (or checked person) behind a removed account, so they cannot rejoin."""

    __tablename__ = "banned_identities"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    digest: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    kind: Mapped[str] = mapped_column(String(12), default="email")  # email | person
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Group(Base):
    """A hyperedge: a set of people tied by one project, community or formed group."""

    __tablename__ = "groups"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    name: Mapped[str] = mapped_column(String(160))
    kind: Mapped[str] = mapped_column(String(24), default="community")
    concept: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class GroupMember(Base):
    __tablename__ = "group_members"
    __table_args__ = (UniqueConstraint("group_id", "user_id", name="uq_member"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    group_id: Mapped[str] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(40), default="member")


class ConsentGrant(Base):
    """Current state of one permission scope for one user. History lives in the audit log."""

    __tablename__ = "consent_grants"
    __table_args__ = (UniqueConstraint("user_id", "scope", name="uq_consent"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scope: Mapped[str] = mapped_column(String(80))
    granted: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class AuditEvent(Base):
    """Append-only, hash-chained access and action history."""

    __tablename__ = "audit_events"

    seq: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    subject_id: Mapped[str] = mapped_column(String(32), index=True)  # whose data
    actor: Mapped[str] = mapped_column(String(64))  # user:<id> | agent:<name> | system
    action: Mapped[str] = mapped_column(String(64))
    resource: Mapped[str] = mapped_column(String(160), default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    prev_hash: Mapped[str] = mapped_column(String(64), default="")
    hash: Mapped[str] = mapped_column(String(64), default="")


class KeyRecord(Base):
    """Per-user data key, wrapped by the KMS key. Destroying it crypto-shreds the blobs."""

    __tablename__ = "key_records"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(String(32), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    wrapped: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    kek_id: Mapped[str] = mapped_column(String(80))
    suite: Mapped[str] = mapped_column(String(40))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    destroyed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Mission(Base):
    __tablename__ = "missions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    text_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    text = Sealed("text_blob", "note:mission")  # what the member asked for, in their words
    spec: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="created")
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AgentAction(Base):
    """One auditable tool call made by an agent during a mission."""

    __tablename__ = "agent_actions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    mission_id: Mapped[str | None] = mapped_column(
        ForeignKey("missions.id", ondelete="CASCADE"), index=True, nullable=True
    )
    user_id: Mapped[str] = mapped_column(String(32), index=True)
    step: Mapped[int] = mapped_column(Integer, default=0)
    agent: Mapped[str] = mapped_column(String(40))
    tool: Mapped[str] = mapped_column(String(60))
    outcome: Mapped[str] = mapped_column(String(24))  # ok|denied|needs_approval|error|skipped
    summary: Mapped[str] = mapped_column(Text, default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ApprovalRequest(Base):
    """An agent wants to do something with effects outside the user's own workspace."""

    __tablename__ = "approval_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    mission_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    agent: Mapped[str] = mapped_column(String(40))
    action: Mapped[str] = mapped_column(String(60))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    summary: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Recommendation(Base):
    __tablename__ = "recommendations"
    __table_args__ = (Index("ix_rec_user", "user_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    candidate_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    mission_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    engine: Mapped[str] = mapped_column(String(24), default="hybrid")
    score: Mapped[float] = mapped_column(Float)
    value_to_user: Mapped[float] = mapped_column(Float, default=0.0)
    value_to_candidate: Mapped[float] = mapped_column(Float, default=0.0)
    explanation: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="new")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Introduction(Base):
    """Double opt-in introduction. Neither side learns the other's answer unless both accept."""

    __tablename__ = "introductions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_a: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    user_b: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    origin: Mapped[str] = mapped_column(String(24), default="recommendation")
    mission_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    engine: Mapped[str] = mapped_column(String(24), default="hybrid")
    score: Mapped[float] = mapped_column(Float, default=0.0)
    reason_for_a: Mapped[dict] = mapped_column(JSON, default=dict)
    reason_for_b: Mapped[dict] = mapped_column(JSON, default=dict)
    a_decision: Mapped[str] = mapped_column(String(12), default="pending")
    b_decision: Mapped[str] = mapped_column(String(12), default="pending")
    status: Mapped[str] = mapped_column(String(12), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # How this introduction was chosen: {"explore": true, "propensity": 0.25} for a controlled
    # exploration pick, {"experiment": key, "arm": name} when it belongs to an experiment.
    meta: Mapped[dict] = mapped_column(JSON, default=dict)


class FollowUp(Base):
    """A later question about an introduction both people accepted: is it still valuable?

    One row per person per stage. Answers are private to the person who gave them.
    """

    __tablename__ = "follow_ups"
    __table_args__ = (UniqueConstraint("intro_id", "user_id", "stage", name="uq_followup"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    intro_id: Mapped[str] = mapped_column(ForeignKey("introductions.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    stage: Mapped[str] = mapped_column(String(8))  # 1w | 1m | 6m
    due_at: Mapped[datetime] = mapped_column(DateTime)
    answered_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    skipped: Mapped[bool] = mapped_column(Boolean, default=False)
    in_touch: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    valuable: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    use_for_learning: Mapped[bool] = mapped_column(Boolean, default=False)


class Experiment(Base):
    """A controlled comparison between ways of choosing introductions."""

    __tablename__ = "experiments"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    description: Mapped[str] = mapped_column(Text, default="")
    arms: Mapped[list] = mapped_column(JSON, default=list)  # [{"name": "...", "weight": 1.0}]
    primary_metric: Mapped[str] = mapped_column(String(24), default="mutual")
    planned_per_arm: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(12), default="running")  # running | stopped
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ExperimentExposure(Base):
    """One member's side of an introduction made under one arm. Analysis resamples by `user_id`."""

    __tablename__ = "experiment_exposures"
    __table_args__ = (UniqueConstraint("experiment_key", "intro_id", "user_id", name="uq_exposure"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    experiment_key: Mapped[str] = mapped_column(ForeignKey("experiments.key", ondelete="CASCADE"), index=True)
    arm: Mapped[str] = mapped_column(String(40))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    intro_id: Mapped[str] = mapped_column(ForeignKey("introductions.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class IntroOutcome(Base):
    """Optional, consented feedback about what happened after an introduction."""

    __tablename__ = "intro_outcomes"
    __table_args__ = (UniqueConstraint("intro_id", "user_id", name="uq_outcome"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    intro_id: Mapped[str] = mapped_column(
        ForeignKey("introductions.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    conversed: Mapped[bool] = mapped_column(Boolean, default=False)
    met: Mapped[bool] = mapped_column(Boolean, default=False)
    collaborated: Mapped[bool] = mapped_column(Boolean, default=False)
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    note_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    note = Sealed("note_blob", "note:outcome")
    use_for_learning: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class MemoryItem(Base):
    """User-controlled memory: things the system should remember, visible and deletable."""

    __tablename__ = "memory_items"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(24), default="note")
    text_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    text = Sealed("text_blob", "note:memory")
    source: Mapped[str] = mapped_column(String(40), default="user")
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ProviderState(Base):
    """Platform-wide health of one integration (not per user)."""

    __tablename__ = "provider_states"

    provider: Mapped[str] = mapped_column(String(40), primary_key=True)
    available: Mapped[bool] = mapped_column(Boolean, default=True)
    reason: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
