"""Connector framework: ingestion, fault recovery, permissions, provider loss."""

from __future__ import annotations

import io
import json
import zipfile

from sqlalchemy import select

from socialbrain.identity import service as identity
from socialbrain.integrations import fixtures
from socialbrain.integrations.service import CONNECTORS, IntegrationService
from socialbrain.models import Attribute, ConnectorAccount, ContactHash, Relationship, SourceRecord
from socialbrain.privacy import consent


def _github(db, make_user, name="Ana", **persona):
    u = make_user(name)
    world = fixtures.get_world()
    world.github[name.lower()] = {**fixtures.SAMPLE_PERSONA["github"], **persona}
    svc = IntegrationService(db)
    svc.connect_api(u, "github", name.lower())
    return u, svc, world


def test_every_connector_declares_its_contract():
    assert {"github", "linkedin", "spotify", "instagram", "reddit", "manual"} <= set(CONNECTORS)
    for cls in CONNECTORS.values():
        spec = cls.spec.as_dict()
        assert spec["route"] in ("api", "export", "manual")
        assert spec["scopes"] and spec["data_policy"] and spec["fallback"] and spec["capabilities"]
        assert spec["on_termination"] in ("retain_until_expiry", "delete_raw") and spec["default_retention_days"] > 0


def test_github_sync_stores_encrypted_records_and_proposes(db, make_user):
    u, svc, _ = _github(db, make_user)
    r = svc.sync(u, "github")
    assert r.status == "ok" and r.records >= 4 and r.proposed > 0 and r.attempts == 1
    acc = db.scalar(select(ConnectorAccount).where(ConnectorAccount.user_id == u.id))
    assert acc.status == "connected" and b"fx-ana" not in acc.token_blob  # token is encrypted at rest
    for rec in db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id)):
        assert b"event-pipeline" not in rec.payload_blob and rec.expires_at is not None
    attrs = list(db.scalars(select(Attribute).where(Attribute.user_id == u.id, Attribute.source == "github")))
    assert attrs and all(a.provenance for a in attrs)
    # interpretations wait for review; nothing from a repo is silently a fact about the person
    assert all(a.review == "pending" for a in attrs if a.status in ("inferred", "uncertain"))
    assert any(a.concept == "skill:rust" for a in attrs)


def test_resync_is_idempotent(db, make_user):
    u, svc, _ = _github(db, make_user)
    svc.sync(u, "github")
    n_rec = len(list(db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id))))
    n_attr = len(list(db.scalars(select(Attribute).where(Attribute.user_id == u.id))))
    svc.sync(u, "github")
    assert len(list(db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id)))) == n_rec
    assert len(list(db.scalars(select(Attribute).where(Attribute.user_id == u.id)))) == n_attr


def test_recovers_from_rate_limit_and_server_errors(db, make_user):
    u, svc, world = _github(db, make_user)
    world.queue_fault("github", "429", "500", "timeout")
    r = svc.sync(u, "github")
    assert r.status == "ok" and r.attempts == 4
    assert r.recovered_from == ["rate_limit", "transient_error", "transient_error"] and r.waited_seconds > 0


def test_gives_up_cleanly_after_repeated_failures(db, make_user):
    u, svc, world = _github(db, make_user)
    world.queue_fault("github", *["500"] * 20)
    r = svc.sync(u, "github")
    acc = db.scalar(select(ConnectorAccount).where(ConnectorAccount.user_id == u.id))
    assert r.status == "error" and acc.consecutive_failures == 1 and acc.last_error


def test_revoked_token_is_dropped_and_reported(db, make_user):
    u, svc, world = _github(db, make_user)
    world.revoked_tokens.add("fx-ana")
    r = svc.sync(u, "github")
    acc = db.scalar(select(ConnectorAccount).where(ConnectorAccount.user_id == u.id))
    assert r.status == "token_revoked" and acc.status == "revoked" and acc.token_blob is None
    assert svc.sync(u, "github").status == "token_revoked"  # no further calls with a dead token


def test_provider_outage_is_not_treated_as_revocation(db, make_user):
    u, svc, world = _github(db, make_user)
    world.down.add("github")
    r = svc.sync(u, "github")
    acc = db.scalar(select(ConnectorAccount).where(ConnectorAccount.user_id == u.id))
    assert r.status in ("provider_unavailable", "error") and acc.token_blob is not None
    world.down.clear()
    assert svc.sync(u, "github").status == "ok"


def test_scopes_limit_what_is_read(db, make_user):
    u = make_user("Ana")
    fixtures.get_world().github["ana"] = fixtures.SAMPLE_PERSONA["github"]
    svc = IntegrationService(db)
    svc.connect_api(u, "github", "ana", scopes=["read:user"])
    svc.sync(u, "github")
    assert not [p for p in fixtures.get_world().requests if p.endswith("/user/repos")]
    assert not db.scalar(select(Attribute).where(Attribute.user_id == u.id, Attribute.concept == "skill:rust"))


def test_linkedin_export_parses_real_layout_and_hashes_contacts(db, make_user):
    u = make_user("Ana")
    files = fixtures.linkedin_export({**fixtures.SAMPLE_PERSONA["linkedin"], "connections": [
        {"first": "Ben", "last": "Okoro", "email": "ben.okoro@example.test", "url": "https://www.linkedin.com/in/ben-okoro"}]})
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, content in files.items():
            z.writestr(name, content)
    r = IntegrationService(db).import_export(u, "linkedin", {"Basic_LinkedInDataExport.zip": buf.getvalue()})
    assert r.status == "ok" and r.contacts >= 1
    skills = {a.concept: a for a in db.scalars(select(Attribute).where(Attribute.user_id == u.id, Attribute.dimension == "skill"))}
    assert "skill:python" in skills
    hashes = list(db.scalars(select(ContactHash).where(ContactHash.user_id == u.id, ContactHash.kind == "contact")))
    assert hashes and all(len(h.digest) == 64 for h in hashes)
    raw = b"".join(rec.payload_blob for rec in db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id)))
    assert b"ben.okoro" not in raw and b"Okoro" not in raw  # other people's identifiers are not kept, even encrypted


def test_spotify_keeps_aggregates_not_listening_history(db, make_user):
    u = make_user("Ana")
    svc = IntegrationService(db)
    assert svc.import_export(u, "spotify", fixtures.spotify_export(fixtures.SAMPLE_PERSONA["spotify"])).status == "ok"
    payloads = [svc.keys.decrypt(u.id, rec.payload_blob, "record:spotify") for rec in db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id))]
    assert payloads and "endTime" not in json.dumps(payloads) and "trackName" not in json.dumps(payloads)
    music = {a.concept for a in db.scalars(select(Attribute).where(Attribute.user_id == u.id, Attribute.dimension == "music"))}
    assert "music:jazz" in music


def test_bad_upload_is_an_error_not_a_crash(db, make_user):
    u = make_user("Ana")
    svc = IntegrationService(db)
    assert svc.import_export(u, "linkedin", {"x.zip": b"not a zip"}).status == "error"
    assert svc.import_export(u, "spotify", {"notes.txt": b"hello"}).status == "error"
    assert db.scalar(select(SourceRecord).where(SourceRecord.user_id == u.id)) is None


def test_contacts_become_ties_only_between_members(db, make_user):
    ana, ben = make_user("Ana"), make_user("Ben")
    svc = IntegrationService(db)
    svc.ensure_self_identifiers(ben)
    exp = fixtures.linkedin_export({**fixtures.SAMPLE_PERSONA["linkedin"], "connections": [
        {"first": "Ben", "last": "B", "email": ben.email, "url": ""}, {"first": "No", "last": "Member", "email": "stranger@example.test", "url": ""}]})
    r = svc.import_export(ana, "linkedin", exp)
    rels = list(db.scalars(select(Relationship)))
    assert r.mutuals == 1 and len(rels) == 1
    assert rels[0].status == "inferred" and {rels[0].user_a, rels[0].user_b} == {ana.id, ben.id}
    assert not rels[0].a_allows_path and not rels[0].b_allows_path  # path discovery is opt-in for both
    # once Ben lists Ana too, the tie is confirmed from both sides
    svc.import_export(ben, "linkedin", fixtures.linkedin_export({**fixtures.SAMPLE_PERSONA["linkedin"], "connections": [{"first": "A", "last": "A", "email": ana.email, "url": ""}]}))
    db.refresh(rels[0])
    assert rels[0].status == "verified"


def test_withdrawing_permissions_removes_what_they_covered(db, make_user):
    u, svc, _ = _github(db, make_user)
    svc.sync(u, "github")
    kept = db.scalar(select(Attribute).where(Attribute.user_id == u.id, Attribute.source == "github", Attribute.review == "pending"))
    identity.review_inference(db, u.id, kept.id, True)
    svc.set_permissions(u, "github", allow_storage=False)
    assert db.scalar(select(SourceRecord).where(SourceRecord.user_id == u.id)) is None
    svc.set_permissions(u, "github", allow_analysis=False)
    left = list(db.scalars(select(Attribute).where(Attribute.user_id == u.id, Attribute.source == "github")))
    assert left and all(a.review == "accepted" for a in left)  # only what the user confirmed survives
    assert not consent.allowed(db, u.id, "source:github:analysis")


def test_disconnect_deletes_source_data_but_keeps_confirmed_items(db, make_user):
    u, svc, world = _github(db, make_user)
    svc.sync(u, "github")
    a = db.scalar(select(Attribute).where(Attribute.user_id == u.id, Attribute.concept == "skill:rust"))
    identity.review_inference(db, u.id, a.id, True)
    out = svc.disconnect(u, "github", delete_data=True)
    assert out["raw_records_deleted"] > 0 and out["attributes_deleted"] > 0 and out["attributes_kept"] >= 1
    assert db.scalar(select(ConnectorAccount).where(ConnectorAccount.user_id == u.id)) is None
    rust = db.scalar(select(Attribute).where(Attribute.user_id == u.id, Attribute.concept == "skill:rust"))
    assert rust.source == "native" and rust.provenance["rehomed_from"] == "github"
    assert any(p.endswith("/grant") for p in world.requests)  # revoked at the provider too


def test_provider_shutdown_degrades_without_breaking(db, make_user):
    u, svc, _ = _github(db, make_user)
    svc.sync(u, "github")
    identity.add_attribute(db, u.id, "skill", "python")
    before = svc.capability_report(u)
    assert not before["skill"]["degraded"]
    out = svc.provider_shutdown("github", "API closed")
    assert out["accounts_affected"] == 1 and out["fallback"]
    after = svc.capability_report(u)
    assert after["skill"]["degraded"] and "github" in after["skill"]["lost_sources"] and after["skill"]["still_available"]
    assert svc.sync(u, "github").status == "provider_unavailable"
    assert next(h for h in svc.health() if h["provider"] == "github")["state"] == "unavailable"
    assert db.scalar(select(Attribute).where(Attribute.user_id == u.id, Attribute.source == "native"))  # native identity untouched
    svc.provider_restore("github")
    assert next(h for h in svc.health() if h["provider"] == "github")["state"] != "unavailable"


def test_retention_sweep_removes_expired_raw_records(db, make_user):
    from datetime import timedelta

    from socialbrain.models import utcnow

    u, svc, _ = _github(db, make_user)
    svc.sync(u, "github")
    rows = list(db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id)))
    rows[0].expires_at = utcnow() - timedelta(days=1)
    db.flush()
    assert svc.sweep_retention() == 1
    assert len(list(db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id)))) == len(rows) - 1
