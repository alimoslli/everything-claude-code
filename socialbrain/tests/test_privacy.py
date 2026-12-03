"""Cryptography, keys, audit chain, consent, credentials, data lifecycle."""

from __future__ import annotations

import numpy as np
import pytest
from sqlalchemy import select

from socialbrain.identity import service as identity
from socialbrain.integrations import fixtures
from socialbrain.integrations.service import IntegrationService
from socialbrain.models import (
    Attribute,
    AuditEvent,
    ConnectorAccount,
    KeyRecord,
    SourceRecord,
    User,
)
from socialbrain.privacy import audit, consent, credentials, crypto, dp, lifecycle
from socialbrain.privacy.keys import KeyService, LocalKMS, get_kms


def test_seal_roundtrip_and_tamper_detection():
    key = crypto.new_data_key()
    blob = crypto.seal_json(key, {"a": 1}, b"user:1")
    assert crypto.open_json(key, blob, b"user:1") == {"a": 1}
    assert b'"a"' not in blob
    with pytest.raises(crypto.CryptoError):
        crypto.open_json(key, blob, b"user:2")  # bound to its context
    flipped = blob[:-1] + bytes([blob[-1] ^ 1])
    with pytest.raises(crypto.CryptoError):
        crypto.open_json(key, flipped, b"user:1")
    with pytest.raises(crypto.CryptoError):
        crypto.open_json(crypto.new_data_key(), blob, b"user:1")


def test_hybrid_post_quantum_wrap_roundtrip():
    w = crypto.HybridWrapper(crypto.HybridKeyPair.generate(), "k1")
    dek = crypto.new_data_key()
    wrapped = w.wrap(dek, b"ctx")
    assert w.unwrap(wrapped, b"ctx") == dek and dek not in wrapped
    with pytest.raises(crypto.CryptoError):
        w.unwrap(wrapped, b"other")
    other = crypto.HybridWrapper(crypto.HybridKeyPair.generate(), "k2")
    with pytest.raises(crypto.CryptoError):
        other.unwrap(wrapped, b"ctx")


def test_signature_suites_are_interchangeable():
    for signer in (crypto.Ed25519Signer(), crypto.MLDSASigner()):
        sig = signer.sign(b"hello")
        assert crypto.verify(signer.alg, signer.public_bytes(), b"hello", sig)
        assert not crypto.verify(signer.alg, signer.public_bytes(), b"hellO", sig)


def test_keyed_digest_needs_the_pepper():
    assert crypto.keyed_digest(b"p1", "a@b.c") == crypto.keyed_digest(b"p1", "a@b.c")
    assert crypto.keyed_digest(b"p1", "a@b.c") != crypto.keyed_digest(b"p2", "a@b.c")


def test_user_key_rotation_keeps_data_readable(db, make_user):
    u = make_user("Ana")
    ks = KeyService(db)
    blob = ks.encrypt(u.id, {"secret": "x"}, "record:test")
    v1 = crypto.blob_key_version(blob)
    svc = IntegrationService(db)
    svc.import_export(u, "spotify", fixtures.spotify_export(fixtures.SAMPLE_PERSONA["spotify"]))
    assert ks.rotate_user_key(u.id) == v1 + 1
    for r in db.scalars(select(SourceRecord).where(SourceRecord.user_id == u.id)):
        assert crypto.blob_key_version(r.payload_blob) == v1 + 1
        assert ks.decrypt(u.id, r.payload_blob, f"record:{r.provider}")
    old = db.scalar(select(KeyRecord).where(KeyRecord.user_id == u.id, KeyRecord.version == v1))
    assert old.wrapped is None and old.destroyed_at is not None  # the previous key is gone once everything is re-encrypted


def test_kek_rotation_to_post_quantum_suite(db, make_user):
    u = make_user("Ana")
    ks = KeyService(db)
    blob = ks.encrypt(u.id, {"n": 1}, "p")
    new_id = get_kms().create_key(crypto.WRAP_HYBRID_X25519_MLKEM768)
    assert ks.rewrap_all() >= 1
    rec = db.scalar(select(KeyRecord).where(KeyRecord.user_id == u.id, KeyRecord.active.is_(True)))
    assert rec.kek_id == new_id
    assert KeyService(db).decrypt(u.id, blob, "p") == {"n": 1}  # data was not re-encrypted, only the key re-wrapped


def test_crypto_shredding_makes_blobs_unreadable(db, make_user):
    u = make_user("Ana")
    ks = KeyService(db)
    blob = ks.encrypt(u.id, {"n": 1}, "p")
    assert ks.shred(u.id) == 1
    with pytest.raises(Exception):  # noqa: B017 - any failure to decrypt is the point
        KeyService(db).decrypt(u.id, blob, "p")


def test_local_kms_persists_between_processes(tmp_path):
    a = LocalKMS(tmp_path / "kms.json")
    b = LocalKMS(tmp_path / "kms.json")
    assert a.current_key_id == b.current_key_id and a.pepper() == b.pepper()
    assert a.issuer_signer().public_bytes() == b.issuer_signer().public_bytes()


def test_audit_chain_detects_edits_and_deletions(db, make_user):
    u = make_user("Ana")
    for i in range(5):
        audit.record(db, u.id, "system", f"test.{i}")
    assert audit.verify_chain(db) == (True, None)
    ev = db.scalars(select(AuditEvent).order_by(AuditEvent.seq)).all()[2]
    ev.action = "something.else"
    db.flush()
    ok, bad = audit.verify_chain(db)
    assert not ok and bad == ev.seq


def test_audit_chain_detects_removed_event(db, make_user):
    u = make_user("Ana")
    for i in range(4):
        audit.record(db, u.id, "system", f"test.{i}")
    rows = db.scalars(select(AuditEvent).order_by(AuditEvent.seq)).all()
    db.delete(rows[-2])
    db.flush()
    assert audit.verify_chain(db)[0] is False


def test_consent_defaults_are_conservative_and_changes_are_audited(db, make_user):
    u = make_user("Ana")
    assert consent.allowed(db, u.id, "feature:matching")
    for off in ("feature:path_discovery", "feature:outcome_learning", "feature:network_stats", "category:goal:sharing"):
        assert not consent.allowed(db, u.id, off)
    with pytest.raises(consent.ConsentDenied):
        consent.require(db, u.id, "feature:path_discovery")
    consent.set_scope(db, u.id, "feature:path_discovery", True)
    consent.require(db, u.id, "feature:path_discovery")
    assert u.id in consent.users_allowing(db, "feature:path_discovery")
    assert any(e.action.startswith("consent.") for e in audit.history(db, u.id))
    assert not consent.allowed(db, u.id, "feature:does_not_exist")


def test_private_histogram_suppresses_small_groups():
    rng = np.random.default_rng(0)
    out = dp.private_histogram({"common": 400, "rare": 1}, epsilon=1.0, min_count=5, rng=rng)
    assert "rare" not in out and abs(out["common"] - 400) < 20
    with pytest.raises(ValueError):
        dp.noisy_count(3, 0)


def test_selective_disclosure_credential():
    signer = crypto.Ed25519Signer()
    cred = credentials.issue(signer, "urn:member:1", {"skill:python": {"status": "verified"}, "interest:chess": {"status": "user_provided"}, "city": "Berlin"})
    assert sorted(credentials.claim_names(cred)) == ["city", "interest:chess", "skill:python"]
    pres = credentials.present(cred, ["skill:python"])
    out = credentials.verify(pres)
    assert out["claims"] == {"skill:python": {"status": "verified"}} and out["undisclosed"] == 2
    assert out["issuer"] == credentials.did_key(signer.public_bytes())
    assert "Berlin" not in pres and "chess" not in credentials._unb64(pres.split("~")[0].split(".")[1]).decode()
    # a disclosure from another credential cannot be smuggled in
    other = credentials.issue(signer, "urn:member:1", {"skill:surgery": {"status": "verified"}})
    forged = pres + other.split("~")[1] + "~"
    with pytest.raises(ValueError):
        credentials.verify(forged)
    # a different key cannot produce a credential that verifies as this issuer
    fake = credentials.issue(crypto.Ed25519Signer(), "urn:member:1", {"skill:python": 1})
    assert credentials.verify(fake)["issuer"] != out["issuer"]
    with pytest.raises(ValueError):
        credentials.verify(pres, now=out["expires_at"] + 1)
    assert credentials.public_from_did(credentials.did_key(signer.public_bytes())) == signer.public_bytes()


def _member_with_data(db, make_user):
    u = make_user("Ana", city="Berlin")
    identity.add_attribute(db, u.id, "interest", "climbing")
    identity.set_intent(db, u.id, "friend")
    svc = IntegrationService(db)
    svc.import_export(u, "linkedin", fixtures.linkedin_export(fixtures.SAMPLE_PERSONA["linkedin"]))
    return u


def test_export_contains_decrypted_records_and_history(db, make_user):
    u = _member_with_data(db, make_user)
    data = lifecycle.export_user_data(db, u)
    assert data["account"]["email"] == u.email
    assert any(a["label"] == "climbing" for a in data["attributes"])
    assert data["source_records"] and all(isinstance(r["data"], dict) for r in data["source_records"])
    assert data["connected_sources"][0]["provider"] == "linkedin"
    assert any(e["action"] == "account.create" for e in data["access_history"])


def test_account_deletion_removes_rows_and_destroys_keys(db, make_user):
    u = _member_with_data(db, make_user)
    other = make_user("Ben")
    uid = u.id
    out = lifecycle.delete_account(db, u)
    assert out["deleted"] and out["keys_destroyed"] >= 1
    assert db.get(User, uid) is None
    for model in (Attribute, SourceRecord, ConnectorAccount):
        assert db.scalar(select(model).where(model.user_id == uid)) is None
    assert all(k.wrapped is None for k in db.scalars(select(KeyRecord).where(KeyRecord.user_id == uid)))
    assert db.get(User, other.id) is not None
    assert audit.verify_chain(db)[0]  # the chain survives; it holds ids and counts, not content


def test_bounded_histogram_limits_each_person_and_fixes_the_label_set():
    buckets = ["a", "b", "c", "d"]
    # One person listing every bucket plus an unknown label adds to only two known buckets.
    people = [["zzz-free-text", "a", "b", "c", "d"]] + [["a"]] * 300
    out = dp.bounded_histogram(people, buckets, epsilon=50.0, max_per_person=2, min_count=1, rng=np.random.default_rng(1))
    assert "zzz-free-text" not in out
    assert abs(out["a"] - 301) <= 2 and abs(out.get("b", 0) - 1) <= 2
    assert out.get("c", 0) <= 1 and out.get("d", 0) <= 1  # beyond the per-person bound: not counted
    # Noise is scaled to the per-person bound.
    rng = np.random.default_rng(2)
    spread = [dp.bounded_histogram([["a"]] * 500, ["a"], 1.0, max_per_person=4, min_count=0, rng=rng).get("a", 0) for _ in range(400)]
    assert 4.0 < float(np.std(spread)) < 7.5  # Laplace(scale 4) has standard deviation about 5.7
