"""End-to-end through HTTP: the journeys a member actually takes."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from socialbrain.api import app as api
from socialbrain.simulation import demo


@pytest.fixture()
def client(db):
    demo.seed(db, n=60, seed_value=5)
    db.commit()
    api.cache.invalidate()
    with TestClient(api.app) as c:
        yield c


def login(c: TestClient, email=demo.DEMO_EMAIL, password=demo.DEMO_PASSWORD) -> dict:
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_requires_sign_in(client):
    assert client.get("/api/me").status_code == 401
    assert client.post("/api/auth/login", json={"email": demo.DEMO_EMAIL, "password": "wrong-password"}).status_code == 401
    assert client.get("/api/meta").json()["intent_kinds"]


def test_signup_profile_and_inference_review(client):
    r = client.post("/api/auth/signup", json={"email": "new@example.test", "display_name": "New Person", "password": "long-enough-pw", "adult": True})
    assert r.status_code == 200
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.post("/api/auth/signup", json={"email": "new@example.test", "display_name": "x", "password": "long-enough-pw", "adult": True}).status_code == 400

    r = client.patch("/api/me", json={"bio": "Designer who loves climbing and jazz", "city": "Berlin", "lat": 52.5, "lon": 13.4}, headers=h)
    proposed = r.json()["proposed"]
    assert proposed and all(p["status"] == "inferred" and p["review"] == "pending" for p in proposed)

    me = client.get("/api/me", headers=h).json()
    assert len(me["pending_review"]) == len(proposed)
    first = proposed[0]
    accepted = client.post(f"/api/me/attributes/{first['id']}/review", json={"accept": True}, headers=h).json()
    assert accepted["status"] == "user_provided" and accepted["review"] == "accepted"

    a = client.post("/api/me/attributes", json={"dimension": "skill", "text": "ux design"}, headers=h).json()
    assert a["status"] == "user_provided"
    assert client.post("/api/me/attributes", json={"dimension": "nonsense", "text": "x"}, headers=h).status_code == 400
    assert client.post("/api/me/intents", json={"kind": "collaborator", "seeking": ["python"]}, headers=h).status_code == 200
    assert client.get("/api/matches", headers=h).status_code == 200


def test_connect_sources_offline(client):
    h = login(client)
    r = client.post("/api/connectors/github/connect", json={}, headers=h).json()
    assert r["simulated"] and r["report"]["status"] == "ok" and r["report"]["records"] > 0
    r = client.post("/api/connectors/spotify/import?sample=true", headers=h).json()
    assert r["report"]["status"] == "ok"
    assert client.post("/api/connectors/linkedin/import?filename=x.zip", content=b"not a zip", headers=h).json()["report"]["status"] == "error"
    c = client.get("/api/connectors", headers=h).json()
    assert {a["provider"] for a in c["accounts"]} >= {"github", "spotify"}
    me = client.get("/api/me", headers=h).json()
    assert any(a["source"] == "github" for a in me["pending_review"])

    # provider withdraws access: nothing else breaks, the report says what was lost
    assert client.post("/api/demo/provider/github/shutdown", headers=h).json()["accounts_affected"] >= 1
    c = client.get("/api/connectors", headers=h).json()
    assert next(x for x in c["health"] if x["provider"] == "github")["state"] == "unavailable"
    assert all(v["still_available"] for v in c["capabilities"].values())
    assert client.get("/api/matches", headers=h).json()["matches"]

    out = client.delete("/api/connectors/spotify?delete_data=true", headers=h)
    assert out.status_code == 200
    assert not [a for a in client.get("/api/me", headers=h).json()["pending_review"] if a["source"] == "spotify"]


def test_match_introduce_and_mutual(client):
    h = login(client)
    ms = client.get("/api/matches?k=8", headers=h).json()["matches"]
    assert len(ms) >= 3
    top = ms[0]
    assert top["explanation"]["reasons"] and 0 < top["score"] <= 1
    assert client.get(f"/api/people/{top['person']['id']}", headers=h).json()["person"]["display_name"]

    intro = client.post(f"/api/matches/{top['person']['id']}/introduce", headers=h).json()
    assert intro["state"] == "awaiting_them" and "contact" not in intro
    assert client.post(f"/api/matches/{top['person']['id']}/introduce", headers=h).status_code == 409
    assert top["person"]["id"] not in {m["person"]["id"] for m in client.get("/api/matches?k=8", headers=h).json()["matches"]}

    inbox = client.get("/api/introductions", headers=h).json()
    waiting = [i for i in inbox if i["state"] == "awaiting_you"]
    assert waiting, "the seed creates incoming requests"
    done = client.post(f"/api/introductions/{waiting[0]['id']}/respond", json={"accept": True}, headers=h).json()
    assert done["state"] == "mutual" and done["contact"]["email"]
    assert client.post(f"/api/introductions/{waiting[0]['id']}/feedback", json={"conversed": True, "rating": 5}, headers=h).status_code == 200
    client.post("/api/demo/simulate-responses", headers=h)
    states = {i["state"] for i in client.get("/api/introductions", headers=h).json()}
    assert states <= {"mutual", "awaiting_them", "awaiting_you", "closed", "you_declined"}


def test_mission_needs_approval_before_contact(client):
    h = login(client)
    m = client.post("/api/missions", json={"text": "Find a cofounder who is strong in sales"}, headers=h).json()
    assert m["status"] == "awaiting_approval" and m["result"]["matches"]
    assert {t["agent"] for t in m["trace"]} >= {"identity", "matching", "trust", "introduction"}
    before = len(client.get("/api/introductions", headers=h).json())
    pending = client.get("/api/approvals", headers=h).json()
    assert pending and pending[0]["action"] == "introduction.send"
    assert len(client.get("/api/introductions", headers=h).json()) == before  # nothing was sent yet
    ok = client.post(f"/api/approvals/{pending[0]['id']}", json={"approve": True}, headers=h).json()
    assert ok["status"] == "approved" and ok["introduction_id"]
    assert client.post(f"/api/approvals/{pending[0]['id']}", json={"approve": True}, headers=h).status_code == 400
    assert len(client.get("/api/agents", headers=h).json()) == 11


def test_search_graph_insights(client):
    h = login(client)
    s = client.get("/api/search", params={"q": "people into climbing"}, headers=h).json()
    assert s["interpreted"]["topics"] and "results" in s
    g = client.get("/api/graph", headers=h).json()
    assert g["ego"]["nodes"]
    assert "opportunity_radar" in client.get("/api/insights", headers=h).json()


def test_privacy_controls(client):
    h = login(client)
    scopes = client.get("/api/privacy/consent", headers=h).json()
    assert scopes["feature:matching"] is True and scopes["feature:outcome_learning"] is False
    client.put("/api/privacy/consent", json={"scope": "feature:matching", "granted": False}, headers=h)
    assert client.get("/api/matches", headers=h).status_code == 403
    assert client.put("/api/privacy/consent", json={"scope": "made:up", "granted": True}, headers=h).status_code == 400
    client.put("/api/privacy/consent", json={"scope": "feature:matching", "granted": True}, headers=h)

    log = client.get("/api/privacy/audit", headers=h).json()
    assert log["chain_intact"] and any(e["action"] == "consent.revoke" or "consent" in e["action"] for e in log["events"])
    exp = client.get("/api/privacy/export", headers=h).json()
    assert exp["account"]["email"] == demo.DEMO_EMAIL and exp["attributes"] and exp["permissions"]
    assert client.post("/api/privacy/rotate-key", headers=h).status_code == 200

    assert client.request("DELETE", "/api/privacy/account", json={"confirm_email": "wrong@example.test"}, headers=h).status_code == 400
    gone = client.request("DELETE", "/api/privacy/account", json={"confirm_email": demo.DEMO_EMAIL}, headers=h).json()
    assert gone["deleted"]
    assert client.get("/api/me", headers=h).status_code == 401
    assert client.post("/api/auth/login", json={"email": demo.DEMO_EMAIL, "password": demo.DEMO_PASSWORD}).status_code == 401


def test_selective_disclosure_credential(client):
    h = login(client)
    me = client.get("/api/me", headers=h).json()
    ids = [a["id"] for a in me["attributes"]["skill"]][:3]
    cred = client.post("/api/credentials/issue", json={"attribute_ids": ids}, headers=h).json()
    assert len(cred["claims"]) == len(ids) and cred["issuer"].startswith("did:key:z")
    pres = client.post("/api/credentials/present", json={"credential": cred["credential"], "disclose": cred["claims"][:1]}, headers=h).json()["presentation"]
    v = client.post("/api/credentials/verify", json={"presentation": pres}).json()  # no auth: third party
    assert v["trusted_issuer"] and list(v["claims"]) == cred["claims"][:1] and v["undisclosed"] == len(ids) - 1
    tampered = pres.replace(pres.split(".")[1][:12], "A" * 12, 1)
    assert client.post("/api/credentials/verify", json={"presentation": tampered}).status_code == 400


def test_network_statistics_are_noised_category_level_and_stable(client):
    h = login(client)
    first = client.get("/api/graph", headers=h).json()["community_interests"]
    assert first["granularity"] == "category" and first["members"] % 10 == 0 and first["members"] >= 20
    labels = {label for label, _ in first["top"]}
    assert labels and labels <= {"Arts", "Food", "Games", "Ideas", "Making", "Outdoors", "Sports"}
    # Reloading returns the same release: the noise cannot be averaged away by asking again.
    assert client.get("/api/graph", headers=h).json()["community_interests"] == first
