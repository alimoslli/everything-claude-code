"""Hosting on Vercel: what ships in the bundle, and the demo when no shared database is connected."""

from __future__ import annotations

import fnmatch
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from socialbrain.api import app as api
from socialbrain.identity import auth
from socialbrain.simulation import demo

ROOT = Path(__file__).resolve().parents[1]


def _ignored(rel: str, rules: list[str]) -> bool:
    """The gitignore-style rules .vercelignore uses, for the cases it contains."""
    parts = rel.split("/")
    for rule in rules:
        anchored = rule.startswith("/")
        pat = rule.lstrip("/").removeprefix("**/")
        if anchored:
            if fnmatch.fnmatch(rel, pat) or rel.startswith(pat + "/"):
                return True
        elif any(fnmatch.fnmatch(p, pat) for p in parts) or fnmatch.fnmatch(rel, pat):
            return True
    return False


def test_the_bundle_keeps_the_city_list_and_the_map_files():
    rules = [r.strip() for r in (ROOT / ".vercelignore").read_text().splitlines() if r.strip() and not r.startswith("#")]
    for needed in ("src/socialbrain/data/places.tsv.gz", "web/data/basemap.json", "web/data/labels.json", "web/index.html", "app.py"):
        assert (ROOT / needed).exists(), needed
        assert not _ignored(needed, rules), f"{needed} would be left out of the Vercel bundle"
    assert _ignored("data/socialbrain.db", rules) and _ignored("tests/test_api.py", rules)


@pytest.fixture()
def hosted_demo(db, monkeypatch):
    """Hosted with no database connected: each instance holds its own demo world."""
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("SOCIALBRAIN_KMS_JSON", "test-key-store")
    demo.seed(db, n=40, seed_value=3)
    db.commit()
    return db


def test_a_demo_session_carries_over_to_another_instance(hosted_demo):
    token = auth.login(hosted_demo, demo.DEMO_EMAIL, demo.DEMO_PASSWORD)
    assert token.startswith("p1.")
    # Another instance: same people, but it has never seen this session.
    hosted_demo.query(auth.SessionToken).delete()
    hosted_demo.flush()
    user = auth.user_for_token(hosted_demo, token)
    assert user is not None and user.email == demo.DEMO_EMAIL
    auth.logout(hosted_demo, token)  # and signing out there works


def test_a_tampered_or_foreign_token_is_refused(hosted_demo, monkeypatch):
    token = auth.login(hosted_demo, demo.DEMO_EMAIL, demo.DEMO_PASSWORD)
    hosted_demo.query(auth.SessionToken).delete()
    head, body, mac = token.split(".")
    assert auth.user_for_token(hosted_demo, f"{head}.{body}.{'0' * len(mac)}") is None
    monkeypatch.setenv("SOCIALBRAIN_KMS_JSON", "another-deployment")
    assert auth.user_for_token(hosted_demo, token) is None


def test_with_a_real_database_sessions_stay_server_side(db, monkeypatch):
    monkeypatch.delenv("VERCEL", raising=False)
    demo.seed(db, n=40, seed_value=3)
    token = auth.login(db, demo.DEMO_EMAIL, demo.DEMO_PASSWORD)
    assert not token.startswith("p1.")


def test_the_health_check_walks_the_demo_through(db):
    demo.seed(db, n=40, seed_value=3)
    db.commit()
    api.cache.invalidate()
    with TestClient(api.app) as c:
        r = c.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"], body
    assert set(body["checks"]) >= {"places", "web", "sign_in", "session", "map", "introductions"}
