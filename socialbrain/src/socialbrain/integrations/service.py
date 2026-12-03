"""Integration service: connect, sync, recover, monitor, degrade, disconnect.

This is where the platform-independence requirements are enforced:

- each provider sits behind its own connector and only emits provider-neutral signals;
- permissions (analysis / storage / sharing) and granted scopes are tracked per account;
- token expiry, revocation, rate limits and transient failures are handled here, once;
- provider health is monitored, and a provider can disappear without stopping anything else;
- what happens to data when an integration ends follows the user's choices and the
  connector's termination policy.
"""

from __future__ import annotations

import hashlib
import io
import json
import random
import time
import zipfile
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from datetime import timedelta

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..core.taxonomy import get_taxonomy
from ..identity import service as identity
from ..models import (
    Attribute,
    ConnectorAccount,
    ContactHash,
    Epistemic,
    Group,
    GroupMember,
    ProviderState,
    Relationship,
    SourceRecord,
    User,
    Visibility,
    utcnow,
)
from ..privacy import audit, consent
from ..privacy.crypto import keyed_digest
from ..privacy.keys import KeyService, get_kms
from .base import (
    ApiConnector,
    Connector,
    ConnectorError,
    ExportConnector,
    Interpretation,
    InvalidExport,
    NormalizedRecord,
    ProviderUnavailable,
    RateLimited,
    TokenExpired,
    TokenRevoked,
    TokenSet,
    TransientError,
)
from .connectors.exports import (
    InstagramExport,
    LinkedInExport,
    ManualImport,
    RedditExport,
    SpotifyExport,
)
from .connectors.github import GitHubConnector
from .fixtures import get_world

MAX_ATTEMPTS = 5
MAX_WAIT_SECONDS = 30.0
FAILURES_BEFORE_ERROR = 3
MAX_UPLOAD_BYTES = 50 * 1024 * 1024

CONNECTORS: dict[str, type[Connector]] = {
    c.spec.provider: c
    for c in (GitHubConnector, LinkedInExport, SpotifyExport, InstagramExport, RedditExport, ManualImport)
}

# Injectable for tests: how API connectors reach the network, and how the engine waits.
ClientFactory = Callable[[str], httpx.Client]


def _default_client(provider: str) -> httpx.Client:
    if get_settings().connectors_live:
        return httpx.Client(timeout=15.0)
    world = get_world()
    transport = {"github": world.github_transport}[provider]()
    return httpx.Client(transport=transport, timeout=5.0)


@dataclass
class SyncReport:
    provider: str
    status: str = "ok"  # ok | partial | token_revoked | provider_unavailable | error | skipped
    records: int = 0
    stored: int = 0
    signals: int = 0
    proposed: int = 0
    contacts: int = 0
    mutuals: int = 0
    attempts: int = 0
    waited_seconds: float = 0.0
    recovered_from: list[str] = field(default_factory=list)
    message: str = ""

    def as_dict(self) -> dict:
        return asdict(self)


class IntegrationService:
    def __init__(
        self, db: Session, *, client_factory: ClientFactory | None = None,
        sleep: Callable[[float], None] | None = None,
    ) -> None:
        self.db = db
        self.keys = KeyService(db)
        self._client_factory = client_factory or _default_client
        # Offline mode never really waits; live mode does.
        self._sleep = sleep or (time.sleep if get_settings().connectors_live else (lambda s: None))

    # ---- catalogue ----------------------------------------------------------------------
    @staticmethod
    def catalogue() -> list[dict]:
        return [c.spec.as_dict() for c in CONNECTORS.values()]

    def _connector(self, provider: str) -> Connector:
        cls = CONNECTORS.get(provider)
        if cls is None:
            raise ConnectorError(f"unknown provider '{provider}'")
        if issubclass(cls, ApiConnector):
            return cls(self._client_factory(provider))
        return cls()

    def provider_available(self, provider: str) -> bool:
        st = self.db.get(ProviderState, provider)
        return st.available if st else True

    # ---- connect ------------------------------------------------------------------------
    def _account(self, user_id: str, provider: str) -> ConnectorAccount | None:
        return self.db.scalar(
            select(ConnectorAccount).where(ConnectorAccount.user_id == user_id, ConnectorAccount.provider == provider)
        )

    def _prepare_account(
        self, user: User, provider: str, scopes: list[str] | None, allow_analysis: bool, allow_storage: bool,
        allow_sharing: bool, retention_days: int | None,
    ) -> tuple[ConnectorAccount, Connector]:
        conn = self._connector(provider)
        if not self.provider_available(provider):
            raise ProviderUnavailable(f"{conn.spec.title} is currently unavailable")
        known = {s.name for s in conn.spec.scopes}
        required = {s.name for s in conn.spec.scopes if s.required}
        granted = (set(scopes) & known if scopes is not None else known) | required
        acc = self._account(user.id, provider)
        if acc is None:
            acc = ConnectorAccount(user_id=user.id, provider=provider)
            self.db.add(acc)
        acc.scopes = sorted(granted)
        acc.allow_analysis, acc.allow_storage, acc.allow_sharing = allow_analysis, allow_storage, allow_sharing
        acc.retention_days = retention_days or conn.spec.default_retention_days
        acc.status, acc.last_error, acc.consecutive_failures = "connected", "", 0
        self.db.flush()
        for kind, val in (("analysis", allow_analysis), ("storage", allow_storage), ("sharing", allow_sharing)):
            consent.set_scope(self.db, user.id, f"source:{provider}:{kind}", val)
        audit.record(self.db, user.id, f"user:{user.id}", "integration.connect", provider, {"scopes": acc.scopes})
        return acc, conn

    def connect_api(
        self, user: User, provider: str, code: str, *, scopes: list[str] | None = None, allow_analysis: bool = True,
        allow_storage: bool = True, allow_sharing: bool = False, retention_days: int | None = None,
    ) -> ConnectorAccount:
        """Complete an OAuth authorization-code flow and store the (encrypted) token."""
        acc, conn = self._prepare_account(user, provider, scopes, allow_analysis, allow_storage, allow_sharing, retention_days)
        if not isinstance(conn, ApiConnector):
            raise ConnectorError(f"{provider} is not an API connector")
        token = conn.exchange_code(code)
        acc.token_blob = self.keys.encrypt(user.id, token.to_json(), f"token:{provider}")
        acc.token_expires_at = token.expires_at
        self.db.flush()
        return acc

    def import_export(
        self, user: User, provider: str, files: dict[str, bytes], *, scopes: list[str] | None = None,
        allow_analysis: bool = True, allow_storage: bool = True, allow_sharing: bool = False,
        retention_days: int | None = None,
    ) -> SyncReport:
        """Ingest a user-provided export. A single ZIP is unpacked in memory."""
        acc, conn = self._prepare_account(user, provider, scopes, allow_analysis, allow_storage, allow_sharing, retention_days)
        if not isinstance(conn, ExportConnector):
            raise ConnectorError(f"{provider} does not accept file imports")
        report = SyncReport(provider=provider, attempts=1)
        try:
            records = conn.parse(_expand_archives(files))
        except InvalidExport as e:
            acc.status, acc.last_error = "error", str(e)
            self.db.flush()
            report.status, report.message = "error", str(e)
            return report
        self._ingest(user, acc, conn, records, report)
        return report

    # ---- sync with recovery -------------------------------------------------------------
    def sync(self, user: User, provider: str) -> SyncReport:
        acc = self._account(user.id, provider)
        report = SyncReport(provider=provider)
        if acc is None:
            report.status, report.message = "skipped", "not connected"
            return report
        conn = self._connector(provider)
        if not isinstance(conn, ApiConnector):
            report.status, report.message = "skipped", "export connectors sync when you upload a new file"
            return report
        if not self.provider_available(provider):
            acc.status = "provider_unavailable"
            self.db.flush()
            report.status, report.message = "provider_unavailable", "provider is marked unavailable"
            return report
        if acc.status == "revoked" or acc.token_blob is None:
            report.status, report.message = "token_revoked", "reconnect required"
            return report

        token = TokenSet.from_json(self.keys.decrypt(user.id, acc.token_blob, f"token:{provider}"))
        records: list[NormalizedRecord] = []
        backoff = 0.5
        refreshed = False
        while report.attempts < MAX_ATTEMPTS:
            report.attempts += 1
            try:
                records = list(conn.fetch(token, set(acc.scopes)))
                break
            except RateLimited as e:
                wait = min(e.retry_after, MAX_WAIT_SECONDS)
                report.recovered_from.append("rate_limit")
                report.waited_seconds += wait
                self._sleep(wait)
            except TransientError:
                wait = min(backoff * (1 + random.random() * 0.25), MAX_WAIT_SECONDS)
                backoff *= 2
                report.recovered_from.append("transient_error")
                report.waited_seconds += wait
                self._sleep(wait)
            except TokenExpired:
                if refreshed:
                    return self._fail(acc, report, "token_revoked", "token expired and could not be refreshed", account_status="expired")
                try:
                    token = conn.refresh(token)
                except ConnectorError:
                    return self._fail(acc, report, "token_revoked", "token expired; reconnect required", account_status="expired")
                refreshed = True
                acc.token_blob = self.keys.encrypt(user.id, token.to_json(), f"token:{provider}")
                acc.token_expires_at = token.expires_at
                report.recovered_from.append("token_refresh")
            except TokenRevoked:
                acc.token_blob = None
                return self._fail(acc, report, "token_revoked", "access was revoked at the provider; reconnect to resume", account_status="revoked")
            except ProviderUnavailable as e:
                return self._fail(acc, report, "provider_unavailable", str(e), account_status="provider_unavailable")
        else:
            return self._fail(acc, report, "error", "gave up after repeated failures")

        self._ingest(user, acc, conn, records, report)
        return report

    def _fail(self, acc: ConnectorAccount, report: SyncReport, status: str, message: str, *, account_status: str | None = None) -> SyncReport:
        acc.consecutive_failures += 1
        acc.last_error = message
        if account_status:
            acc.status = account_status
        elif acc.consecutive_failures >= FAILURES_BEFORE_ERROR:
            acc.status = "error"
        self.db.flush()
        audit.record(self.db, acc.user_id, "system", "integration.sync_failed", acc.provider, {"status": status})
        report.status, report.message = status, message
        return report

    # ---- ingest -------------------------------------------------------------------------
    def _ingest(self, user: User, acc: ConnectorAccount, conn: Connector, records: list[NormalizedRecord], report: SyncReport) -> None:
        provider = acc.provider
        report.records = len(records)
        now = utcnow()
        if acc.allow_storage:
            expires = now + timedelta(days=acc.retention_days)
            existing = {
                (r.record_type, r.external_id): r
                for r in self.db.scalars(select(SourceRecord).where(SourceRecord.account_id == acc.id))
            }
            for rec in records:
                body = json.dumps(rec.data, sort_keys=True, default=str)
                digest = hashlib.sha256(body.encode()).hexdigest()
                row = existing.get((rec.record_type, rec.external_id[:200]))
                if row is None:
                    self.db.add(SourceRecord(
                        user_id=user.id, account_id=acc.id, provider=provider, record_type=rec.record_type,
                        external_id=rec.external_id[:200], payload_blob=self.keys.encrypt(user.id, rec.data, f"record:{provider}"),
                        content_hash=digest, expires_at=expires,
                    ))
                    existing[(rec.record_type, rec.external_id[:200])] = True  # type: ignore[assignment]
                    report.stored += 1
                elif row is not True and row.content_hash != digest:
                    row.payload_blob = self.keys.encrypt(user.id, rec.data, f"record:{provider}")
                    row.content_hash, row.fetched_at, row.expires_at = digest, now, expires
                    report.stored += 1
                elif row is not True:
                    row.expires_at = expires
        if acc.allow_analysis:
            interp = conn.interpret(records, set(acc.scopes))
            self._apply(user, acc, interp, report)
        acc.status, acc.last_sync_at, acc.last_error, acc.consecutive_failures = "connected", now, "", 0
        self.db.flush()
        audit.record(self.db, user.id, "agent:integration", "integration.sync", provider, {
            "records": report.records, "stored": report.stored, "signals": report.signals, "contacts": report.contacts,
        })

    def _apply(self, user: User, acc: ConnectorAccount, interp: Interpretation, report: SyncReport) -> None:
        tax = get_taxonomy()
        provider = acc.provider
        if interp.external_id:
            acc.external_id = interp.external_id
        for sig in interp.signals:
            cid, label = (sig.text, tax.label(sig.text)) if tax.get(sig.text) else tax.canonical(sig.text, sig.dimension)
            concept = tax.get(cid)
            dim = concept.dimension if concept and sig.dimension in ("interest", "music", "skill") else sig.dimension
            report.signals += 1
            if sig.status != "user_provided" and tax.is_sensitive(cid, label):
                continue  # special categories are never derived from a source, verified or not
            if sig.status == "verified":
                identity.record_verified(self.db, user.id, dim, cid, source=provider, evidence=sig.evidence, label=label, weight=sig.weight, observed_at=sig.observed_at)
            elif sig.status == "user_provided":
                self._upsert_imported(user.id, dim, cid, label, provider, sig)
            else:
                a = identity.propose_inference(
                    self.db, user.id, dim, cid, label=label, confidence=sig.confidence, source=provider,
                    evidence=sig.evidence, weight=sig.weight, observed_at=sig.observed_at, actor="agent:integration",
                )
                if a is not None and a.review == "pending":
                    report.proposed += 1
        # Contacts: hash immediately, never persist the identifier itself.
        pepper = get_kms().pepper()
        have = {
            (h.digest, h.kind) for h in self.db.scalars(
                select(ContactHash).where(ContactHash.user_id == user.id, ContactHash.provider == provider)
            )
        }
        for c in interp.contacts:
            digest = keyed_digest(pepper, f"{c.kind}:{c.value}")
            kind = "self" if c.is_self else "contact"
            if (digest, kind) not in have and (digest, "self" if kind == "contact" else "contact") not in have:
                self.db.add(ContactHash(user_id=user.id, provider=provider, digest=digest, kind=kind))
                have.add((digest, kind))
            report.contacts += 0 if c.is_self else 1
        for name in interp.communities:
            self._join_community(user.id, name, provider)
        self.db.flush()
        report.mutuals = self.resolve_mutuals(user)

    def _upsert_imported(self, user_id: str, dim: str, cid: str, label: str, provider: str, sig) -> None:
        a = self.db.scalar(
            select(Attribute).where(
                Attribute.user_id == user_id, Attribute.dimension == dim, Attribute.concept == cid, Attribute.source == provider,
            )
        )
        if a is None:
            self.db.add(Attribute(
                user_id=user_id, dimension=dim, concept=cid, label=label, status=Epistemic.USER_PROVIDED.value,
                confidence=sig.confidence, weight=sig.weight, source=provider,
                provenance={**sig.evidence, "origin": "user_import"}, observed_at=sig.observed_at or utcnow(),
            ))
        elif a.review != "rejected":
            a.weight, a.confidence = sig.weight, sig.confidence
            if a.status in (Epistemic.INFERRED.value, Epistemic.UNCERTAIN.value):
                # the same source also carries the user's own statement of this item
                a.status, a.review = Epistemic.USER_PROVIDED.value, "none"
                a.provenance = {**sig.evidence, "origin": "user_import"}
                a.visibility = Visibility.SHAREABLE.value
        self.db.flush()
        identity.settle_pending(self.db, user_id, cid)

    def _join_community(self, user_id: str, name: str, provider: str) -> None:
        g = self.db.scalar(select(Group).where(Group.name == name, Group.kind == "community"))
        if g is None:
            g = Group(name=name, kind="community", concept=provider)
            self.db.add(g)
            self.db.flush()
        if not self.db.scalar(select(GroupMember.id).where(GroupMember.group_id == g.id, GroupMember.user_id == user_id)):
            self.db.add(GroupMember(group_id=g.id, user_id=user_id))

    # ---- identity resolution across members ----------------------------------------------
    def ensure_self_identifiers(self, user: User) -> None:
        digest = keyed_digest(get_kms().pepper(), f"email:{user.email}")
        if not self.db.scalar(select(ContactHash.id).where(ContactHash.user_id == user.id, ContactHash.digest == digest, ContactHash.kind == "self")):
            self.db.add(ContactHash(user_id=user.id, provider="native", digest=digest, kind="self"))
            self.db.flush()

    def resolve_mutuals(self, user: User) -> int:
        """Turn hashed contacts into member-to-member ties.

        A tie is created only between two members. One-sided evidence is `inferred`; when each
        lists the other it is `verified`. Whether a tie may be used for introduction paths is
        governed separately by both members' path-discovery permission.
        """
        self.ensure_self_identifiers(user)
        mine_self = set(self.db.scalars(select(ContactHash.digest).where(ContactHash.user_id == user.id, ContactHash.kind == "self")))
        mine_contacts = {
            h.digest: h.provider for h in self.db.scalars(
                select(ContactHash).where(ContactHash.user_id == user.id, ContactHash.kind == "contact")
            )
        }
        evidence: dict[str, dict] = {}
        if mine_contacts:
            for h in self.db.scalars(
                select(ContactHash).where(ContactHash.kind == "self", ContactHash.digest.in_(list(mine_contacts)), ContactHash.user_id != user.id)
            ):
                evidence.setdefault(h.user_id, {"out": False, "in": False, "provider": mine_contacts[h.digest]})["out"] = True
        if mine_self:
            for h in self.db.scalars(
                select(ContactHash).where(ContactHash.kind == "contact", ContactHash.digest.in_(list(mine_self)), ContactHash.user_id != user.id)
            ):
                evidence.setdefault(h.user_id, {"out": False, "in": False, "provider": h.provider})["in"] = True
        n = 0
        my_path = consent.allowed(self.db, user.id, "feature:path_discovery")
        for other_id, ev in evidence.items():
            other = self.db.get(User, other_id)
            if other is None or other.deleted_at is not None:
                continue
            a, b = sorted((user.id, other_id))
            reciprocal = ev["out"] and ev["in"]
            rel = self.db.scalar(select(Relationship).where(Relationship.user_a == a, Relationship.user_b == b, Relationship.kind == "contact"))
            if rel is None:
                other_path = consent.allowed(self.db, other_id, "feature:path_discovery")
                rel = Relationship(
                    user_a=a, user_b=b, kind="contact", source=ev["provider"],
                    a_allows_path=my_path if a == user.id else other_path,
                    b_allows_path=my_path if b == user.id else other_path,
                )
                self.db.add(rel)
                n += 1
            rel.status = Epistemic.VERIFIED.value if reciprocal else Epistemic.INFERRED.value
            rel.strength = 0.7 if reciprocal else 0.4
        self.db.flush()
        return n

    # ---- ending an integration ------------------------------------------------------------
    def disconnect(self, user: User, provider: str, *, delete_data: bool = True) -> dict:
        """User-initiated. Revokes the token at the provider; optionally erases what came from it.

        Items the user explicitly confirmed are part of their native identity and are kept
        (re-homed to the native source); unconfirmed inferences and raw records are removed.
        """
        acc = self._account(user.id, provider)
        if acc is None:
            raise ConnectorError("not connected")
        if acc.token_blob:
            conn = self._connector(provider)
            if isinstance(conn, ApiConnector) and self.provider_available(provider):
                try:
                    conn.revoke(TokenSet.from_json(self.keys.decrypt(user.id, acc.token_blob, f"token:{provider}")))
                except Exception:  # noqa: BLE001 - revocation is best effort; local removal still happens
                    pass
        summary = {"provider": provider, "raw_records_deleted": 0, "attributes_deleted": 0, "attributes_kept": 0, "contact_hashes_deleted": 0}
        if delete_data:
            summary.update(self._erase_provider_data(user.id, provider, acc.id))
            self.db.delete(acc)
        else:
            acc.status, acc.token_blob = "disconnected", None
        for kind in ("analysis", "storage", "sharing"):
            consent.set_scope(self.db, user.id, f"source:{provider}:{kind}", False)
        self.db.flush()
        audit.record(self.db, user.id, f"user:{user.id}", "integration.disconnect", provider, summary)
        return summary

    def _erase_provider_data(self, user_id: str, provider: str, account_id: str | None) -> dict:
        out = {"raw_records_deleted": 0, "attributes_deleted": 0, "attributes_kept": 0, "contact_hashes_deleted": 0}
        q = delete(SourceRecord).where(SourceRecord.user_id == user_id, SourceRecord.provider == provider)
        out["raw_records_deleted"] = self.db.execute(q).rowcount or 0
        for a in list(self.db.scalars(select(Attribute).where(Attribute.user_id == user_id, Attribute.source == provider))):
            confirmed = a.review == "accepted" and a.status == Epistemic.USER_PROVIDED.value
            if confirmed:
                clash = self.db.scalar(select(Attribute.id).where(
                    Attribute.user_id == user_id, Attribute.dimension == a.dimension, Attribute.concept == a.concept, Attribute.source == "native",
                ))
                if clash:
                    self.db.delete(a)
                else:
                    a.provenance = {**a.provenance, "rehomed_from": provider}
                    a.source = "native"
                out["attributes_kept"] += 1
            else:
                self.db.delete(a)
                out["attributes_deleted"] += 1
        out["contact_hashes_deleted"] = self.db.execute(
            delete(ContactHash).where(ContactHash.user_id == user_id, ContactHash.provider == provider)
        ).rowcount or 0
        # Ties that existed only because of this provider's contact evidence go with it.
        for rel in list(self.db.scalars(select(Relationship).where(
            ((Relationship.user_a == user_id) | (Relationship.user_b == user_id)), Relationship.kind == "contact", Relationship.source == provider,
        ))):
            self.db.delete(rel)
        self.db.flush()
        return out

    def provider_shutdown(self, provider: str, reason: str) -> dict:
        """The provider withdrew access (API closed, terms changed, partnership ended).

        Nothing else stops. Accounts are marked, raw data follows the connector's termination
        policy, and the report states which capabilities each affected user has lost and which
        other sources still cover them.
        """
        spec = CONNECTORS[provider].spec
        st = self.db.get(ProviderState, provider) or ProviderState(provider=provider)
        st.available, st.reason = False, reason
        self.db.add(st)
        affected = list(self.db.scalars(select(ConnectorAccount).where(ConnectorAccount.provider == provider)))
        raw_deleted = 0
        for acc in affected:
            acc.status, acc.token_blob, acc.last_error = "provider_unavailable", None, reason
            if spec.on_termination == "delete_raw":
                raw_deleted += self.db.execute(delete(SourceRecord).where(SourceRecord.account_id == acc.id)).rowcount or 0
            audit.record(self.db, acc.user_id, "system", "integration.provider_shutdown", provider, {"policy": spec.on_termination})
        self.db.flush()
        return {
            "provider": provider, "accounts_affected": len(affected), "raw_records_deleted": raw_deleted,
            "policy": spec.on_termination, "capabilities_at_risk": list(spec.capabilities), "fallback": spec.fallback,
        }

    def provider_restore(self, provider: str) -> None:
        st = self.db.get(ProviderState, provider)
        if st:
            st.available, st.reason = True, ""
        for acc in self.db.scalars(select(ConnectorAccount).where(ConnectorAccount.provider == provider, ConnectorAccount.status == "provider_unavailable")):
            acc.status = "disconnected"  # tokens were dropped; the user reconnects
        self.db.flush()

    # ---- retention ------------------------------------------------------------------------
    def sweep_retention(self) -> int:
        """Delete raw records past their retention date. Run periodically."""
        n = self.db.execute(delete(SourceRecord).where(SourceRecord.expires_at < utcnow())).rowcount or 0
        self.db.flush()
        return n

    # ---- monitoring -----------------------------------------------------------------------
    def health(self) -> list[dict]:
        rows = self.db.execute(
            select(ConnectorAccount.provider, ConnectorAccount.status, func.count()).group_by(ConnectorAccount.provider, ConnectorAccount.status)
        ).all()
        by: dict[str, dict[str, int]] = {}
        for provider, status, n in rows:
            by.setdefault(provider, {})[status] = n
        out = []
        for provider, cls in CONNECTORS.items():
            counts = by.get(provider, {})
            total = sum(counts.values())
            healthy = counts.get("connected", 0)
            st = self.db.get(ProviderState, provider)
            available = st.available if st else True
            state = "unavailable" if not available else ("degraded" if total and healthy / total < 0.8 else "healthy")
            out.append({
                "provider": provider, "title": cls.spec.title, "route": cls.spec.route, "state": state,
                "reason": st.reason if st and not available else "", "accounts": total, "by_status": counts,
            })
        return out

    def capability_report(self, user: User) -> dict:
        """For each identity capability: which sources feed it for this user, and whether any
        remain. Native identity always remains, so no capability ever drops to nothing."""
        accounts = list(self.db.scalars(select(ConnectorAccount).where(ConnectorAccount.user_id == user.id)))
        caps = ["interest", "music", "skill", "profession", "project", "social_graph", "community"]
        report = {}
        for cap in caps:
            sources = [{"source": "native", "status": "active"}]
            if cap == "social_graph":
                sources[0]["source"] = "socialbrain network"
            for acc in accounts:
                spec = CONNECTORS[acc.provider].spec
                granted_caps = {c for s in spec.scopes if s.name in acc.scopes for c in s.capabilities}
                if cap in granted_caps:
                    active = acc.status == "connected" and self.provider_available(acc.provider) and acc.allow_analysis
                    sources.append({"source": acc.provider, "status": "active" if active else acc.status})
            lost = [s["source"] for s in sources if s["status"] != "active"]
            report[cap] = {"sources": sources, "degraded": bool(lost), "lost_sources": lost, "still_available": True}
        return report

    def accounts(self, user: User) -> list[dict]:
        out = []
        for acc in self.db.scalars(select(ConnectorAccount).where(ConnectorAccount.user_id == user.id)):
            n_raw = self.db.scalar(select(func.count()).select_from(SourceRecord).where(SourceRecord.account_id == acc.id)) or 0
            n_attr = self.db.scalar(select(func.count()).select_from(Attribute).where(
                Attribute.user_id == user.id, Attribute.source == acc.provider, Attribute.review != "rejected")) or 0
            out.append({
                "id": acc.id, "provider": acc.provider, "title": CONNECTORS[acc.provider].spec.title, "status": acc.status,
                "external_id": acc.external_id, "scopes": acc.scopes, "allow_analysis": acc.allow_analysis,
                "allow_storage": acc.allow_storage, "allow_sharing": acc.allow_sharing, "retention_days": acc.retention_days,
                "last_sync_at": acc.last_sync_at.isoformat() if acc.last_sync_at else None, "last_error": acc.last_error,
                "raw_records": n_raw, "derived_attributes": n_attr,
                "provider_available": self.provider_available(acc.provider),
            })
        return out

    def set_permissions(self, user: User, provider: str, *, allow_analysis: bool | None = None, allow_storage: bool | None = None,
                        allow_sharing: bool | None = None, retention_days: int | None = None) -> ConnectorAccount:
        acc = self._account(user.id, provider)
        if acc is None:
            raise ConnectorError("not connected")
        if allow_storage is False and acc.allow_storage:
            self.db.execute(delete(SourceRecord).where(SourceRecord.account_id == acc.id))
        if allow_analysis is False and acc.allow_analysis:
            # Withdrawn analysis permission: drop everything derived that the user did not confirm.
            for a in list(self.db.scalars(select(Attribute).where(Attribute.user_id == user.id, Attribute.source == provider))):
                if not (a.review == "accepted" and a.status == Epistemic.USER_PROVIDED.value):
                    self.db.delete(a)
        if allow_sharing is False:
            for a in self.db.scalars(select(Attribute).where(Attribute.user_id == user.id, Attribute.source == provider)):
                if a.visibility == Visibility.SHAREABLE.value:
                    a.visibility = Visibility.MATCHING.value
        for name, val in (("analysis", allow_analysis), ("storage", allow_storage), ("sharing", allow_sharing)):
            if val is not None:
                setattr(acc, f"allow_{name}", val)
                consent.set_scope(self.db, user.id, f"source:{provider}:{name}", val)
        if retention_days is not None:
            acc.retention_days = max(1, retention_days)
            new_exp = utcnow() + timedelta(days=acc.retention_days)
            for r in self.db.scalars(select(SourceRecord).where(SourceRecord.account_id == acc.id)):
                r.expires_at = min(r.expires_at or new_exp, r.fetched_at + timedelta(days=acc.retention_days))
        self.db.flush()
        return acc


def _expand_archives(files: dict[str, bytes]) -> dict[str, bytes]:
    out: dict[str, bytes] = {}
    for path, content in files.items():
        if path.lower().endswith(".zip"):
            try:
                with zipfile.ZipFile(io.BytesIO(content)) as z:
                    total = 0
                    for info in z.infolist():
                        if info.is_dir() or not info.filename.lower().endswith((".csv", ".json")):
                            continue
                        total += info.file_size
                        if total > MAX_UPLOAD_BYTES * 4:  # zip-bomb guard
                            raise InvalidExport("archive is too large when unpacked")
                        out[info.filename] = z.read(info)
            except zipfile.BadZipFile as e:
                raise InvalidExport("not a valid ZIP archive") from e
        else:
            out[path] = content
    return out
