"""Mutual-consent introductions, agent permissions, missions, search."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from socialbrain.agents import missions
from socialbrain.agents.llm import OfflineLLM
from socialbrain.agents.orchestrator import Orchestrator, Tool, ToolNotAllowed
from socialbrain.introductions import service as intros
from socialbrain.matching.engine import Engine
from socialbrain.models import AgentAction, ApprovalRequest, Introduction
from socialbrain.privacy import audit, consent
from socialbrain.search.service import search

from .test_graph_matching import LISBON, person


def pair(db, make_user):
    a = person(db, make_user, "Ana", interests=["chess"], intents=[("friend", [])])
    b = person(db, make_user, "Ben", interests=["chess"], intents=[("friend", [])])
    e = Engine(db)
    return a, b, e, e.score_pair(a.id, b.id)


def test_contact_is_shared_only_after_both_say_yes(db, make_user):
    a, b, e, m = pair(db, make_user)
    intro = intros.propose(db, e, m, requested_by=a.id)
    va, vb = intros.view_for(db, intro, a.id), intros.view_for(db, intro, b.id)
    assert va["state"] == "awaiting_them" and vb["state"] == "awaiting_you"
    assert "contact" not in va and "contact" not in vb
    assert vb["reason"]["you_get"] == va["reason"]["they_get"]  # each side sees it from their own side
    intros.respond(db, b.id, intro.id, True)
    va = intros.view_for(db, intro, a.id)
    assert va["state"] == "mutual" and va["contact"]["email"] == b.email
    assert intros.view_for(db, intro, b.id)["contact"]["email"] == a.email


def test_a_decline_is_never_revealed(db, make_user):
    a, b, e, m = pair(db, make_user)
    intro = intros.propose(db, e, m, requested_by=a.id)
    intros.respond(db, b.id, intro.id, False)
    va = intros.view_for(db, intro, a.id)
    assert va["state"] == "awaiting_them" and "contact" not in va  # indistinguishable from no answer
    assert intros.view_for(db, intro, b.id)["state"] == "you_declined"
    assert all("declin" not in ev.action for ev in audit.history(db, a.id))  # not in A's access history either
    with pytest.raises(intros.IntroError):
        intros.respond(db, b.id, intro.id, True)


def test_system_proposed_intro_hides_a_decline_from_the_other_side(db, make_user):
    a, b, e, m = pair(db, make_user)
    intro = intros.propose(db, e, m)  # proposed by the system: both pending
    intros.respond(db, a.id, intro.id, False)
    assert intros.view_for(db, intro, b.id) is None  # it quietly disappears for B
    assert intros.inbox(db, b.id) == []


def test_no_duplicates_no_outsiders_and_pair_is_not_suggested_again(db, make_user):
    a, b, e, m = pair(db, make_user)
    c = person(db, make_user, "Cat", interests=["chess"], intents=[("friend", [])])
    intro = intros.propose(db, e, m, requested_by=a.id)
    with pytest.raises(intros.IntroError):
        intros.propose(db, e, m, requested_by=b.id)
    with pytest.raises(intros.IntroError):
        intros.respond(db, c.id, intro.id, True)
    assert b.id not in [x.b for x in Engine(db).recommend(a.id, k=10)]


def test_intro_requires_both_open_to_matching_and_feedback_only_after_mutual(db, make_user):
    a, b, e, m = pair(db, make_user)
    consent.set_scope(db, b.id, "feature:matching", False)
    with pytest.raises(intros.IntroError):
        intros.propose(db, e, m, requested_by=a.id)
    consent.set_scope(db, b.id, "feature:matching", True)
    intro = intros.propose(db, e, m, requested_by=a.id)
    with pytest.raises(intros.IntroError):
        intros.record_outcome(db, a.id, intro.id, conversed=True)
    intros.respond(db, b.id, intro.id, True)
    intros.record_outcome(db, a.id, intro.id, conversed=True, met=True, rating=5)
    f = intros.funnel(db)["hybrid"]
    assert (f["proposed"], f["mutual"], f["conversed"], f["met"], f["mean_rating"]) == (1, 1, 1, 1, 5.0)


def test_unanswered_introductions_expire(db, make_user):
    from datetime import timedelta

    from socialbrain.models import utcnow

    a, b, e, m = pair(db, make_user)
    intro = intros.propose(db, e, m, requested_by=a.id)
    intro.expires_at = utcnow() - timedelta(hours=1)
    db.flush()
    assert intros.expire_stale(db) == 1 and intro.status == "expired"
    assert intros.view_for(db, intro, a.id)["state"] == "closed" and intros.view_for(db, intro, b.id) is None


# ---- agents ---------------------------------------------------------------------------------
def test_orchestrator_enforces_allowlist_consent_and_approval(db, make_user):
    u = make_user("Ana")
    o = Orchestrator(db, u)
    o.register(Tool("read", lambda: 42, "read something", summarize=str))
    o.register(Tool("paths", lambda: ["p"], "find paths", ("feature:path_discovery",)))
    o.register(Tool("send", lambda **_: "sent", "contact someone", external=True))
    o.register(Tool("boom", lambda: 1 / 0, "fails"))
    o.grant("reader", "read", "paths", "boom")
    o.grant("sender", "send")
    assert o.call("reader", "read").value == 42
    with pytest.raises(ToolNotAllowed):
        o.call("reader", "send")  # not on this agent's list
    assert o.call("reader", "paths").outcome == "denied"  # user has not granted path discovery
    consent.set_scope(db, u.id, "feature:path_discovery", True)
    assert o.call("reader", "paths").ok
    r = o.call("sender", "send", candidate_id="x")
    assert r.outcome == "needs_approval" and r.value is None  # nothing was executed
    assert db.get(ApprovalRequest, r.approval_id).status == "pending"
    assert o.call("reader", "boom").outcome == "error"
    outcomes = [a.outcome for a in db.scalars(select(AgentAction).order_by(AgentAction.step))]
    assert outcomes == ["ok", "denied", "denied", "ok", "needs_approval", "error"]  # every attempt is on record
    assert sum(1 for ev in audit.history(db, u.id) if ev.actor.startswith("agent:")) == 6


def test_eleven_agents_exist_with_distinct_roles():
    assert set(missions.AGENTS) == {"identity", "integration", "interest", "professional", "relationship", "matching", "optimization",
                                    "trust", "introduction", "coordination", "memory"}


def _world(db, make_user):
    me = person(db, make_user, "Me", skills=["python"], interests=["climbing"], intents=[("cofounder", ["sales"])])
    seller = person(db, make_user, "Seller", skills=["sales", "marketing"], intents=[("cofounder", ["python"])])
    climber = person(db, make_user, "Climber", interests=["climbing"], intents=[("activity_partner", [])])
    faraway = person(db, make_user, "Faraway", interests=["climbing"], intents=[("activity_partner", [])], **LISBON)
    coder = person(db, make_user, "Coder", skills=["python"], intents=[("cofounder", ["design"])])
    return me, seller, climber, faraway, coder


def test_mission_finds_asks_for_approval_and_sends_nothing(db, make_user):
    me, seller, *_ = _world(db, make_user)
    m = missions.MissionRunner(db, me).run("Find a cofounder who is strong in sales")
    assert m.status == "awaiting_approval" and m.spec["kind"] == "cofounder" and m.spec["seeking"] == ["sales"]
    assert [x["candidate"]["id"] for x in m.result["matches"]] == [seller.id]  # people without the skill are left out
    assert db.scalar(select(Introduction)) is None
    tr = missions.trace(db, m.id)
    assert {t["agent"] for t in tr} >= {"memory", "identity", "professional", "integration", "relationship", "matching", "trust", "optimization", "introduction", "coordination"}
    assert [t["outcome"] for t in tr if t["tool"] == "introduction.send"] == ["needs_approval"]
    approval = m.result["matches"][0]["approval_id"]
    out = missions.decide_approval(db, me, approval, True)
    intro = db.get(Introduction, out["introduction_id"])
    assert {intro.user_a, intro.user_b} == {me.id, seller.id} and intro.origin == "mission"
    with pytest.raises(ValueError):
        missions.decide_approval(db, me, approval, True)
    with pytest.raises(ValueError):
        missions.decide_approval(db, seller, approval, True)  # someone else's approval


def test_rejected_approval_sends_nothing(db, make_user):
    me, *_ = _world(db, make_user)
    m = missions.MissionRunner(db, me).run("Find a cofounder who is strong in sales")
    assert missions.decide_approval(db, me, m.result["matches"][0]["approval_id"], False)["status"] == "rejected"
    assert db.scalar(select(Introduction)) is None


def test_activity_mission_stays_local(db, make_user):
    me, _seller, climber, faraway, _ = _world(db, make_user)
    m = missions.MissionRunner(db, me).run("Find someone to go climbing with this weekend")
    ids = [x["candidate"]["id"] for x in m.result["matches"]]
    assert m.spec["kind"] == "activity_partner" and m.spec["in_person"] and ids == [climber.id] and faraway.id not in ids


def test_mission_blocked_by_privacy_settings(db, make_user):
    me, *_ = _world(db, make_user)
    consent.set_scope(db, me.id, "feature:matching", False)
    m = missions.MissionRunner(db, me).run("Find a cofounder")
    assert m.status == "blocked" and not m.result["matches"]
    consent.set_scope(db, me.id, "feature:agent_missions", False)
    assert missions.MissionRunner(db, me).run("Find a cofounder").status == "blocked"


def test_identity_chat_only_proposes(db, make_user):
    me = make_user("Me")
    out = missions.identity_chat(db, me, "I play chess and I am learning Rust")
    assert {p["label"] for p in out["proposed"]} == {"chess", "rust"}
    assert all(p["review"] == "pending" and p["status"] == "inferred" for p in out["proposed"])


@pytest.mark.parametrize("text,kind,size,in_person", [
    ("Find a cofounder who is strong in sales", "cofounder", None, False),
    ("Find three people to play football with", "activity_partner", 4, True),
    ("Put together a group of 4 for bouldering this weekend", "activity_partner", 4, True),
    ("I need a mentor in product management", "mentor", None, False),
    ("Looking to hire a designer", "hire", None, False),
    ("Find people who listen to jazz", "music_buddy", None, False),
    ("just want to meet new people", "friend", None, False),
])
def test_offline_interpreter_handles_the_brief_phrasings(text, kind, size, in_person):
    out = OfflineLLM().parse_mission(text)
    assert (out["kind"], out["group_size"], out["in_person"]) == (kind, size, in_person)


# ---- search ---------------------------------------------------------------------------------
def test_search_filters_by_skill_topic_and_city_on_shareable_items(db, make_user):
    from socialbrain.identity import service as identity

    me = person(db, make_user, "Me", interests=["chess"], intents=[("friend", [])])
    d_berlin = person(db, make_user, "Dee", skills=["ux design"], interests=["climbing"], intents=[("friend", [])])
    d_lisbon = person(db, make_user, "Lis", skills=["ux design"], interests=["climbing"], intents=[("friend", [])], **LISBON)
    eng = person(db, make_user, "Eng", skills=["rust"], interests=["climbing"], intents=[("helper", [])])
    secret = person(db, make_user, "Sec", interests=["climbing"], intents=[("friend", [])])
    identity.add_attribute(db, secret.id, "skill", "ux design", visibility="matching")  # not shareable: cannot be found by it
    r = search(db, me, "designers in Berlin who like climbing")
    assert r["interpreted"]["city"] == "Berlin" and "climbing" in r["interpreted"]["topics"]
    assert [x["person"]["id"] for x in r["results"]] == [d_berlin.id] and not r["relaxed"]
    assert {x["person"]["id"] for x in search(db, me, "designers who like climbing")["results"]} == {d_berlin.id, d_lisbon.id}
    assert [x["person"]["id"] for x in search(db, me, "engineers who know rust")["results"]] == [eng.id]
    assert db.scalar(select(Introduction)) is None  # searching contacts nobody
    consent.set_scope(db, me.id, "feature:matching", False)
    with pytest.raises(consent.ConsentDenied):
        search(db, me, "people into chess")


def test_plain_ways_of_asking_are_understood(db, make_user):
    from socialbrain.agents.llm import OfflineLLM

    parse = OfflineLLM().parse_mission
    assert parse("find me a gym partner")["kind"] == "activity_partner" and parse("find me a gym partner")["in_person"]
    assert parse("someone to run with")["kind"] == "activity_partner"
    tutor = parse("I need a tutor for statistics")
    assert tutor["kind"] == "mentor" and tutor["seeking"]
    assert parse("I can tutor people in python")["kind"] == "mentee"
    for text in ("I wish I knew somebody for sales", "somebody for sales"):
        got = parse(text)
        assert got["kind"] == "advice" and got["seeking"] == ["sales"]
    assert parse("find my future cofounder")["kind"] == "cofounder"
    assert parse("just someone nice to talk to")["kind"] == "friend"

    me, seller, *_ = _world(db, make_user)
    m = missions.MissionRunner(db, me).run("I wish I knew somebody for sales")
    assert m.spec["kind"] == "advice" and m.spec["seeking"] == ["sales"]
    assert [x["candidate"]["id"] for x in m.result["matches"]] == [seller.id]


def test_a_request_for_romance_is_answered_plainly_and_searches_nobody(db, make_user):
    from socialbrain.agents.llm import asks_for_romance

    me, *_ = _world(db, make_user)
    for text in ("find my soulmate", "I want a girlfriend", "looking for a date this weekend", "someone to fall in love with"):
        m = missions.MissionRunner(db, me).run(text)
        assert m.status == "not_offered" and not m.result["matches"] and not m.spec
        assert "not switched on" in m.result["notes"][0]
        assert missions.trace(db, m.id) == []  # no agent read anything for it
    for text in ("a mentoring relationship with someone in product", "keep me up to date on fundraising people", "set a date to climb with someone"):
        assert not asks_for_romance(text)
