"""People you already know, closeness, and why mutuals matter more the closer they are."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from socialbrain.agents import missions
from socialbrain.core import places
from socialbrain.identity import known
from socialbrain.introductions import followups
from socialbrain.introductions import service as intros
from socialbrain.matching.engine import Engine
from socialbrain.models import FollowUp, Relationship, TieCloseness
from socialbrain.privacy import consent

from .test_graph_matching import LISBON, person, tie


def _paths_on(db, *users):
    for u in users:
        consent.set_scope(db, u.id, "feature:path_discovery", True)


def test_a_warmer_mutual_counts_for_more(db, make_user):
    me = person(db, make_user, "Me", skills=["python"], intents=[("cofounder", ["sales"])])
    close = person(db, make_user, "Close", skills=["sales"], intents=[("cofounder", ["python"])])
    loose = person(db, make_user, "Loose", skills=["sales"], intents=[("cofounder", ["python"])])
    best, acquaintance = person(db, make_user, "Best"), person(db, make_user, "Acq")
    _paths_on(db, me, close, loose, best, acquaintance)
    tie(db, me, best, strength=0.9), tie(db, best, close, strength=0.9)          # my best friend knows Close well
    tie(db, me, acquaintance, strength=0.3), tie(db, acquaintance, loose, strength=0.3)  # someone I barely know knows Loose
    e = Engine(db)
    warm, cold = e.score_pair(me.id, close.id), e.score_pair(me.id, loose.id)
    assert warm.mutuals == [best.id] and cold.mutuals == [acquaintance.id]
    assert warm.ab.features["path"] > 2 * cold.ab.features["path"] > 0
    assert warm.score > cold.score
    assert e.graph.warm_mutuals(me.id, close.id)[0][0] == best.id


def test_mutuals_are_ordered_by_warmth(db, make_user):
    me, them = person(db, make_user, "Me"), person(db, make_user, "Them")
    a, b = person(db, make_user, "A"), person(db, make_user, "B")
    _paths_on(db, me, them, a, b)
    tie(db, me, a, strength=0.3), tie(db, a, them, strength=0.5)
    tie(db, me, b, strength=0.9), tie(db, b, them, strength=0.8)
    assert Engine(db).score_pair(me.id, them.id).mutuals == [b.id, a.id]


def test_adding_someone_you_know_takes_their_code_and_counts_at_the_lower_level(db, make_user):
    me, friend = person(db, make_user, "Me"), person(db, make_user, "Friend")
    code = known.create_invite(db, me, "best_friend")
    with pytest.raises(known.KnownError):
        known.accept_invite(db, me, code)  # not your own code
    known.accept_invite(db, friend, code, "friend")
    with pytest.raises(known.KnownError):
        known.accept_invite(db, friend, code)  # single use
    e = Engine(db)
    assert e.graph.connected(me.id, friend.id)
    assert e.graph.ties[me.id][friend.id]["strength"] == known.CLOSENESS["friend"][1]  # the lower of best friend and friend
    mine = known.people(db, me)
    assert mine[0]["person"]["id"] == friend.id and mine[0]["your_level"] == "best_friend"  # my level, never theirs
    assert known.people(db, friend)[0]["your_level"] == "friend"
    known.set_closeness(db, friend, me.id, "best_friend")
    assert Engine(db).graph.ties[me.id][friend.id]["strength"] == known.CLOSENESS["best_friend"][1]
    known.remove(db, me, friend.id)
    assert not Engine(db).graph.connected(me.id, friend.id)
    assert db.scalar(select(TieCloseness)) is None


def test_you_cannot_set_closeness_for_someone_you_are_not_tied_to(db, make_user):
    me, stranger = person(db, make_user, "Me"), person(db, make_user, "Stranger")
    with pytest.raises(known.KnownError):
        known.set_closeness(db, me, stranger.id, "best_friend")


def test_an_introduction_that_lasts_grows_warmer_and_one_that_fades_cools(db, make_user):
    from datetime import timedelta

    from socialbrain.models import utcnow

    a = person(db, make_user, "A", skills=["python"], intents=[("cofounder", ["sales"])])
    b = person(db, make_user, "B", skills=["sales"], intents=[("cofounder", ["python"])])
    e = Engine(db)
    intro = intros.propose(db, e, e.score_pair(a.id, b.id))
    intros.respond(db, a.id, intro.id, True)
    intros.respond(db, b.id, intro.id, True)
    rel = db.scalar(select(Relationship).where(Relationship.kind == "introduced"))
    assert rel.strength == known.INTRO_START
    later = utcnow() + timedelta(days=400)
    f1 = db.scalars(select(FollowUp).where(FollowUp.user_id == a.id).order_by(FollowUp.due_at)).all()
    followups.answer(db, a.id, f1[0].id, in_touch=True, valuable=True, now=later)
    followups.answer(db, a.id, f1[1].id, in_touch=True, valuable=True, now=later)
    assert rel.strength == pytest.approx(0.7)
    followups.answer(db, a.id, f1[2].id, in_touch=False, valuable=False, now=later)
    assert rel.strength == pytest.approx(0.55)


def test_places_are_found_by_city_or_country_and_never_guessed():
    assert places.parse_place("someone in Germany who knows sales") == {"kind": "country", "name": "Germany"}
    assert places.parse_place("a designer in New York") == {"kind": "city", "name": "New York", "country": "United States"}
    assert places.parse_place("who do I know in the UK for fundraising")["name"] == "United Kingdom"
    assert places.parse_place("a tutor in Atlantis")["kind"] == "unknown"
    assert places.parse_place("find me a cofounder") is None
    assert places.matches({"kind": "country", "name": "Germany"}, "Munich") and not places.matches({"kind": "country", "name": "Germany"}, "Lisbon")


def test_ask_looks_among_people_you_know_first_and_can_stay_there(db, make_user):
    me = person(db, make_user, "Me", skills=["python"], intents=[("cofounder", ["sales"])])
    friend = person(db, make_user, "Friend", skills=["sales"])                      # Berlin, Germany
    far_friend = person(db, make_user, "FarFriend", skills=["sales"], **LISBON)   # Lisbon, Portugal
    stranger = person(db, make_user, "Stranger", skills=["sales"], intents=[("cofounder", ["python"])])
    for f in (friend, far_friend):
        known.accept_invite(db, f, known.create_invite(db, me, "close_friend"), "friend")

    m = missions.MissionRunner(db, me).run("Who do I know in Germany who can do sales?")
    assert m.spec["scope"] == "known" and m.spec["place"] == "Germany"
    assert [k["person"]["id"] for k in m.result["known"]] == [friend.id]
    assert m.result["known"][0]["has"] == ["sales"] and m.result["known"][0]["your_level"] == "close_friend"
    assert not m.result["matches"]  # known only: nobody new was searched or contacted

    both = missions.MissionRunner(db, me).run("I need someone for sales")
    assert both.spec["scope"] == "both"
    assert {k["person"]["id"] for k in both.result["known"]} == {friend.id, far_friend.id}
    assert stranger.id in [x["candidate"]["id"] for x in both.result["matches"]]

    new = missions.MissionRunner(db, me).run("Find me a new connection for sales in Germany")
    assert new.spec["scope"] == "new" and "known" not in new.result
    assert all(x["candidate"]["id"] != far_friend.id for x in new.result["matches"])
