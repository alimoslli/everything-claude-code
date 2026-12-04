"""What goes where, and who is allowed in.

These tests are the rules of the data map and of member safety, written so that breaking one
breaks the build:

- a member's own words are stored only as ciphertext under their own key;
- every stored field is placed in a zone, and the engine's zone holds no free text;
- something personal is used only when the member confirmed it and the other person chose the
  same, is never shown one-sidedly, never inferred and never used for hiring;
- members are adults, one real person has one account, and a report separates two people for
  good without the reported person learning who it was.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from socialbrain import timing
from socialbrain.agents.missions import MissionRunner
from socialbrain.api import app as api
from socialbrain.config import get_settings
from socialbrain.identity import auth
from socialbrain.identity import service as identity
from socialbrain.intelligence.trust import trust_scores
from socialbrain.introductions import service as intros
from socialbrain.matching.engine import CHOSEN_BONUS, Engine
from socialbrain.matching.explain import explain
from socialbrain.matching.profile import load_profiles
from socialbrain.models import Attribute, Block, Introduction, MemoryItem, Report
from socialbrain.privacy import lifecycle, zones
from socialbrain.privacy.keys import KeyService
from socialbrain.safety import service as safety
from socialbrain.safety import verification
from socialbrain.simulation import demo

BERLIN = {"city": "Berlin", "lat": 52.52, "lon": 13.40}
SECRET = "I was laid off in March and my confidence is low"


def founder(db, make_user, name, *, chosen=(), kind="cofounder", **fields):
    u = make_user(name, email_verified=True, **{**BERLIN, **fields})
    for s in ("python", "product management"):
        identity.add_attribute(db, u.id, "skill", s)
    identity.add_attribute(db, u.id, "availability", "weekend_morning")
    identity.set_intent(db, u.id, kind, "", [], [])
    for c in chosen:
        identity.add_attribute(db, u.id, "identity", c, confirm_sensitive=True)
    return u


def introduced(db, a, b, *, accept=False) -> Introduction:
    e = Engine(db)
    intro = intros.propose(db, e, e.score_pair(a.id, b.id), requested_by=a.id)
    return intros.respond(db, b.id, intro.id, True) if accept else intro


# ---- the vault ---------------------------------------------------------------------------------
def test_a_members_own_words_are_stored_only_as_ciphertext(db, make_user):
    u = make_user("Writer")
    intent = identity.set_intent(db, u.id, "cofounder", SECRET, ["python"], [])
    ev = timing.add_life_event(db, u.id, "busy", note=SECRET)
    u.bio = SECRET
    m = MemoryItem(user_id=u.id, kind="note")
    db.add(m)
    m.text = SECRET
    db.flush()

    assert intent.description == ev.note == u.bio == m.text == SECRET  # the member reads it back
    for table, column in (("intents", "description_blob"), ("life_events", "note_blob"), ("users", "bio_blob"), ("memory_items", "text_blob")):
        raw = db.execute(text(f"select {column} from {table} where {column} is not null")).scalar()  # noqa: S608
        assert isinstance(raw, bytes) and b"laid off" not in raw and b"confidence" not in raw
    # nothing in any table holds the words in the clear
    for t in db.execute(text("select name from sqlite_master where type='table'")).scalars():
        for row in db.execute(text(f"select * from {t}")):  # noqa: S608
            assert not any(isinstance(v, str) and "laid off" in v for v in row)


def test_sealed_text_survives_key_rotation_and_dies_with_the_key(db, make_user):
    u = make_user("Rotator")
    intent = identity.set_intent(db, u.id, "friend", SECRET, [], [])
    before = intent.description_blob
    keys = KeyService(db)
    keys.rotate_user_key(u.id)
    assert intent.description_blob != before and intent.description == SECRET
    keys.shred(u.id)
    assert intent.description == ""  # unreadable for good, by anyone


def test_the_engine_never_sees_free_text(db, make_user):
    u = founder(db, make_user, "Ana")
    identity.set_intent(db, u.id, "cofounder", SECRET, ["design"], [])
    p = load_profiles(db)[u.id]
    assert SECRET not in repr(p) and not hasattr(p.intents[0], "description")


def test_every_stored_field_has_a_zone_and_the_zones_hold():
    assert zones.problems() == []
    rows = zones.data_map()
    assert all(r["encrypted"] for r in rows if r["zone"] == "vault")
    assert not [r for r in rows if r["zone"] == "engine" and r["free_text"]]
    assert "| `intents` |" in zones.as_markdown()


def test_export_returns_the_members_words_and_deletion_removes_everything(db, make_user):
    u = make_user("Leaver")
    identity.set_intent(db, u.id, "friend", SECRET, [], [])
    assert lifecycle.export_user_data(db, u)["intents"][0]["description"] == SECRET
    lifecycle.delete_account(db, u)
    assert db.execute(text("select count(*) from intents")).scalar() == 0


# ---- something personal, chosen by the member ----------------------------------------------------
def test_something_personal_needs_the_members_explicit_yes(db, make_user):
    u = make_user("Sam")
    with pytest.raises(identity.NeedsConfirmation) as e:
        identity.add_attribute(db, u.id, "interest", "Muslim")
    assert e.value.categories == ["faith"] and not db.scalars(select(Attribute).where(Attribute.user_id == u.id)).all()
    a = identity.add_attribute(db, u.id, "interest", "Muslim", confirm_sensitive=True)
    assert (a.dimension, a.concept, a.visibility) == ("identity", "identity:muslim", "matching")
    with pytest.raises(identity.IdentityError):
        identity.set_visibility(db, u.id, a.id, "shareable")  # never public
    # different words for the same choice land on the same tag
    assert identity.add_attribute(db, u.id, "identity", "Islam", confirm_sensitive=True).id == a.id
    # and it is never guessed, from anything
    other = make_user("Guessed")
    assert identity.propose_inference(db, other.id, "identity", "identity:muslim", label="Muslim", confidence=0.99, source="reddit", evidence={}) is None


def test_a_shared_choice_lifts_a_match_and_a_one_sided_one_changes_nothing(db, make_user):
    a = founder(db, make_user, "Amina", chosen=["Muslim"])
    same = founder(db, make_user, "Bilal", chosen=["Islam"])  # other wording, same choice
    plain = founder(db, make_user, "Chris")
    e = Engine(db)
    with_choice, without = e.score_pair(a.id, same.id), e.score_pair(a.id, plain.id)
    assert with_choice.score == pytest.approx(min(1.0, without.score * (1 + CHOSEN_BONUS)), abs=1e-3)
    assert without.score > 0.2  # the founder who chose nothing is still a match, as before

    told = explain(e, with_choice, a.id)
    assert any(c["feature"] == "chosen" and "Muslim" in c["detail"] for c in told["context"])
    for viewer in (a.id, plain.id):  # one-sided: no lift, and the choice is named to nobody
        assert "uslim" not in repr(explain(e, without, viewer))
    assert e.score_pair(plain.id, same.id).score == pytest.approx(e.score_pair(plain.id, a.id).score, abs=1e-6)


def test_a_personal_choice_is_never_used_for_hiring_and_can_be_switched_off(db, make_user):
    boss = founder(db, make_user, "Boss", chosen=["Muslim"], kind="hire")
    cand = founder(db, make_user, "Cand", chosen=["Muslim"], kind="job")
    other = founder(db, make_user, "Other", kind="job")
    e = Engine(db)
    assert e.score_pair(boss.id, cand.id).score == pytest.approx(e.score_pair(boss.id, other.id).score, abs=1e-6)

    a, b = founder(db, make_user, "A1", chosen=["Muslim"]), founder(db, make_user, "B1", chosen=["Muslim"])
    lifted = Engine(db).score_pair(a.id, b.id).score
    item = db.scalar(select(Attribute).where(Attribute.user_id == a.id, Attribute.dimension == "identity"))
    identity.set_visibility(db, a.id, item.id, "private")  # paused by the member
    assert Engine(db).score_pair(a.id, b.id).score < lifted


def test_needs_and_ask_never_filter_on_something_personal(db, make_user):
    u = founder(db, make_user, "Asker", chosen=["Muslim"])
    for i in range(3):
        founder(db, make_user, f"F{i}", chosen=["Muslim"] if i == 0 else [])
    intent = identity.set_intent(db, u.id, "cofounder", "I want to meet other Muslim founders", ["muslim", "python"], [])
    assert intent.seeking == ["skill:python"]
    m = MissionRunner(db, u, Engine(db)).run("find me a cofounder, ideally other Muslim founders")
    assert m.spec["kind"] == "cofounder" and "uslim" not in repr(m.spec)
    assert any("choose to be matched on" in n for n in m.result.get("notes", []))
    names = [s["candidate"]["display_name"] for s in m.result.get("matches", [])]
    assert names and names[0] == "F0" and len(names) > 1  # the shared choice ranks first; nobody is filtered out


# ---- adults only, real people, one account ----------------------------------------------------------
def test_only_confirmed_adults_are_matched_and_saying_you_are_a_minor_pauses_the_account(db, make_user):
    a, b = founder(db, make_user, "Adult"), founder(db, make_user, "Other")
    kid = auth.create_user(db, "kid@example.test", "Kid", password_hash="x", adult=False)
    assert load_profiles(db)[kid.id].matchable is False and load_profiles(db)[a.id].matchable is True

    intro = introduced(db, a, b)
    notices = safety.screen(db, b, "hey I'm 16 and want to learn to code")
    assert b.held_at is not None and b.hold_reason == "possible_minor" and "adults only" in notices[0]
    assert load_profiles(db)[b.id].matchable is False
    assert intro.status == "expired" and intros.view_for(db, intro, a.id)["state"] == "closed"  # a just never hears back
    assert safety.screen(db, a, "I have 15 years of experience in sales") == [] and a.held_at is None


def test_identity_check_one_person_one_account_and_no_way_back_after_removal(db, make_user):
    u, twin = founder(db, make_user, "Real"), founder(db, make_user, "Twin")
    v = verification.get_verifier()
    before = trust_scores(db, [u.id])[u.id].score
    verification.apply(db, u, v.result("adult:person-1"))
    assert u.verification == "id_checked" and u.person_digest and "person-1" not in u.person_digest
    assert trust_scores(db, [u.id])[u.id].score > before
    with pytest.raises(safety.SafetyError, match="already has an account"):
        verification.apply(db, twin, v.result("adult:person-1"))
    with pytest.raises(safety.SafetyError):
        verification.apply(db, twin, v.result("fake:nobody"))

    young = founder(db, make_user, "Young")
    with pytest.raises(safety.SafetyError, match="adults only"):
        verification.apply(db, young, v.result("minor:person-2"))
    assert young.held_at is not None and young.adult_confirmed_at is None

    email = u.email
    safety.remove(db, u)
    with pytest.raises(auth.AuthError, match="cannot be created"):
        auth.create_user(db, email, "Back again", password_hash="x")
    again = founder(db, make_user, "NewEmail")
    with pytest.raises(safety.SafetyError):
        verification.apply(db, again, v.result("adult:person-1"))  # same person, new email
    assert again.held_at is not None


def test_when_an_identity_check_is_required_unchecked_members_are_not_matched(db, make_user, monkeypatch):
    u = founder(db, make_user, "Unchecked")
    monkeypatch.setattr(get_settings(), "require_id_check", True)
    assert load_profiles(db)[u.id].matchable is False
    verification.apply(db, u, verification.get_verifier().result("adult:p9"))
    assert load_profiles(db)[u.id].matchable is True


# ---- reports -----------------------------------------------------------------------------------------
def test_a_report_is_private_separates_the_two_and_needs_an_introduction(db, make_user):
    a, b, stranger = founder(db, make_user, "Ann"), founder(db, make_user, "Bob"), founder(db, make_user, "Zed")
    with pytest.raises(safety.SafetyError, match="introduced"):
        safety.report(db, a.id, stranger.id, "harassment")  # nobody can be reported out of the blue
    intro = introduced(db, b, a)
    safety.report(db, a.id, b.id, "unwanted_advances", "kept asking me out")
    assert db.scalar(select(Block.id).where(Block.user_id == a.id, Block.blocked_id == b.id))
    assert intro.status == "declined" and intros.view_for(db, intro, b.id)["state"] == "awaiting_them"  # b is told nothing
    assert not Engine(db).eligible(Engine(db).profiles[a.id], Engine(db).profiles[b.id])
    assert b.held_at is None and trust_scores(db, [b.id])[b.id].score < trust_scores(db, [stranger.id])[stranger.id].score
    # the detail is sealed, the reported person's own export says nothing, the reporter's does
    assert b"asking me out" not in db.execute(text("select detail_blob from reports")).scalar()
    assert "reports_made" in lifecycle.export_user_data(db, a) and lifecycle.export_user_data(db, b)["reports_made"] == []
    assert not any(e["action"].startswith("report") for e in lifecycle.export_user_data(db, b)["access_history"])


def test_serious_reports_hold_at_once_and_two_members_hold_for_anything(db, make_user):
    a, b, c, bad = (founder(db, make_user, n) for n in ("R1", "R2", "R3", "Bad"))
    introduced(db, bad, a, accept=True)
    introduced(db, bad, b, accept=True)
    safety.report(db, a.id, bad.id, "selling")
    assert bad.held_at is None
    safety.report(db, a.id, bad.id, "selling")  # the same member again counts once
    assert bad.held_at is None and len(db.scalars(select(Report)).all()) == 1
    safety.report(db, b.id, bad.id, "not_genuine")
    assert bad.held_at is not None and load_profiles(db)[bad.id].matchable is False

    worse = founder(db, make_user, "Worse")
    introduced(db, worse, c, accept=True)
    safety.report(db, c.id, worse.id, "threat")
    assert worse.held_at is not None  # one is enough

    q = safety.queue(db)
    assert {h["display_name"] for h in q["held"]} == {"Bad", "Worse"} and len(q["reports"]) == 3
    safety.release(db, worse)
    assert worse.held_at is None and load_profiles(db)[worse.id].matchable is True


# ---- over HTTP ---------------------------------------------------------------------------------------
@pytest.fixture()
def client(db):
    demo.seed(db, n=60, seed_value=5)
    db.commit()
    api.cache.invalidate()
    with TestClient(api.app) as c:
        yield c


def test_joining_asks_for_18_and_personal_items_ask_before_saving(client):
    body = {"email": "joiner@example.test", "display_name": "Joiner", "password": "long-enough-pw"}
    r = client.post("/api/auth/signup", json=body)
    assert r.status_code == 400 and "18" in r.json()["detail"]
    r = client.post("/api/auth/signup", json={**body, "adult": True})
    assert r.status_code == 200 and r.json()["user"]["adult_confirmed"] is True and r.json()["user"]["verification"] == "self_declared"
    h = {"Authorization": f"Bearer {r.json()['token']}"}

    r = client.post("/api/me/attributes", json={"dimension": "interest", "text": "Muslim"}, headers=h)
    assert r.status_code == 409 and r.json()["needs_confirmation"] is True and "never shown" in r.json()["detail"]
    r = client.post("/api/me/attributes", json={"dimension": "interest", "text": "Muslim", "confirm_sensitive": True}, headers=h)
    assert r.status_code == 200 and r.json()["dimension"] == "identity" and r.json()["visibility"] == "matching"

    r = client.patch("/api/me", json={"headline": "Muslim founder building a climate startup"}, headers=h)
    assert any("visible to people you are matched with" in n for n in r.json()["notices"])  # allowed, but knowingly
    r = client.post("/api/me/intents", json={"kind": "cofounder", "description": "other Muslim founders", "seeking": ["python"]}, headers=h)
    assert r.status_code == 200 and r.json()["description"] == "other Muslim founders" and r.json()["notices"]

    s = client.post("/api/safety/verify/start", headers=h).json()
    r = client.post("/api/safety/verify/finish", json={"session": s["session"]}, headers=h)
    assert r.status_code == 200 and r.json()["user"]["verification"] == "id_checked"
    r = client.patch("/api/me", json={"bio": "honestly I'm 17"}, headers=h)
    assert r.json()["user"]["on_hold"] is True and client.get("/api/matches?k=5", headers=h).json()["matches"] == []


def test_reporting_over_http(client):
    tok = client.post("/api/auth/login", json={"email": demo.DEMO_EMAIL, "password": demo.DEMO_PASSWORD}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    assert "unwanted_advances" in client.get("/api/meta").json()["report_reasons"]
    first = client.get("/api/matches?k=3", headers=h).json()["matches"][0]["person"]["id"]
    assert client.post(f"/api/people/{first}/report", json={"reason": "threat"}, headers=h).status_code == 400  # not introduced yet
    assert client.post(f"/api/matches/{first}/introduce", headers=h).status_code == 200
    r = client.post(f"/api/people/{first}/report", json={"reason": "threat", "detail": "said something frightening"}, headers=h)
    assert r.status_code == 200 and "not told" in r.json()["message"]
    assert first not in [m["person"]["id"] for m in client.get("/api/matches?k=30", headers=h).json()["matches"]]
    q = client.get("/api/demo/safety/queue", headers=h).json()
    assert q["held"][0]["id"] == first and q["reports"][0]["detail"] == "said something frightening"
    assert client.post(f"/api/demo/safety/accounts/{first}/remove", headers=h).json() == {"ok": True}
    assert client.get("/api/demo/safety/queue", headers=h).json() == {"held": [], "reports": []}


def test_the_published_data_map_matches_the_code():
    from pathlib import Path

    doc = Path(__file__).resolve().parents[1] / "docs" / "data-map.md"
    assert zones.as_markdown().strip() in doc.read_text(), "run `socialbrain datamap --save`"
