"""Compatibility graph, reciprocal matching, explanations, optimisation, learning."""

from __future__ import annotations

import pytest

from socialbrain.graph.store import build_graph
from socialbrain.identity import service as identity
from socialbrain.learning import outcomes
from socialbrain.matching import optimize
from socialbrain.matching.engine import Engine, MissionSpec, reciprocal
from socialbrain.matching.explain import explain
from socialbrain.models import Block, Group, GroupMember, Relationship
from socialbrain.privacy import consent

BERLIN = {"city": "Berlin", "lat": 52.52, "lon": 13.40}
LISBON = {"city": "Lisbon", "lat": 38.72, "lon": -9.14}


def person(db, make_user, name, *, skills=(), interests=(), music=(), intents=(), slots=("weekend_morning",), **fields):
    u = make_user(name, email_verified=True, **{**BERLIN, **fields})
    for s in skills:
        identity.add_attribute(db, u.id, "skill", s)
    for i in interests:
        identity.add_attribute(db, u.id, "interest", i)
    for m in music:
        identity.add_attribute(db, u.id, "music", m)
    for s in slots:
        identity.add_attribute(db, u.id, "availability", s)
    for kind, seeking in intents:
        identity.set_intent(db, u.id, kind, "", list(seeking), [])
    return u


def tie(db, a, b, *, a_ok=True, b_ok=True, strength=0.8):
    x, y = sorted((a.id, b.id))
    db.add(Relationship(user_a=x, user_b=y, kind="connection", status="verified", strength=strength,
                        a_allows_path=a_ok if x == a.id else b_ok, b_allows_path=b_ok if y == b.id else a_ok))
    db.flush()


# ---- graph ------------------------------------------------------------------------------------
def test_paths_use_only_consenting_bridges(db, make_user):
    a, b, c, d = (make_user(n) for n in "ABCD")
    for u in (a, b, c, d):
        consent.set_scope(db, u.id, "feature:path_discovery", True)
    tie(db, a, b)
    tie(db, b, d)
    tie(db, a, c, strength=0.95)
    tie(db, c, d, strength=0.95, a_ok=False)  # C does not allow this tie to be used
    g = build_graph(db)
    paths = g.introduction_paths(a.id, d.id)
    assert [p.bridges for p in paths] == [[b.id]]
    assert paths[0].hops == 2 and paths[0].strength == pytest.approx(0.64)
    assert g.mutuals(a.id, d.id) == [b.id]
    assert g.distance(a.id, d.id) == 2 and g.connected(a.id, b.id) and not g.connected(a.id, d.id)


def test_stronger_chain_is_preferred(db, make_user):
    a, b, c, d = (make_user(n) for n in "ABCD")
    for u in (a, b, c, d):
        consent.set_scope(db, u.id, "feature:path_discovery", True)
    tie(db, a, b, strength=0.4)
    tie(db, b, d, strength=0.4)
    tie(db, a, c, strength=0.9)
    tie(db, c, d, strength=0.9)
    assert build_graph(db).introduction_paths(a.id, d.id)[0].bridges == [c.id]


def test_a_bridge_who_has_not_opted_in_is_invisible(db, make_user):
    a, b, d = (make_user(n) for n in "ABD")
    tie(db, a, b)
    tie(db, b, d)
    assert build_graph(db).introduction_paths(a.id, d.id) == []  # tie flags alone are not enough
    for u in (b, d):
        consent.set_scope(db, u.id, "feature:path_discovery", True)
    assert [p.bridges for p in build_graph(db).introduction_paths(a.id, d.id)] == [[b.id]]


def test_graph_has_typed_edges_hyperedges_and_blocks(db, make_user):
    a = person(db, make_user, "A", skills=["python"], interests=["chess"], intents=[("friend", [])])
    b, c = make_user("B"), make_user("C")
    grp = Group(name="Project X", kind="project")
    db.add(grp)
    db.flush()
    for u in (a, b, c):
        db.add(GroupMember(group_id=grp.id, user_id=u.id))
    db.add(Block(user_id=a.id, blocked_id=c.id))
    db.flush()
    g = build_graph(db)
    st = g.stats()
    assert {"HAS_SKILL", "INTERESTED_IN", "HAS_INTENT", "MEMBER_OF"} <= set(st["edges"]) and st["hyperedges"] == 1
    assert g.blocked(a.id, c.id) and g.blocked(c.id, a.id) and not g.blocked(a.id, b.id)


# ---- engine -----------------------------------------------------------------------------------
def test_reciprocal_score_punishes_one_sided_value():
    assert reciprocal(0.9, 0.9) == pytest.approx(0.9)
    assert reciprocal(0.9, 0.1) < 0.2
    assert reciprocal(0.9, 0.0) == 0.0


def test_complementary_cofounders_beat_similar_people(db, make_user):
    tech = person(db, make_user, "Tech", skills=["python", "backend engineering"], interests=["chess"], intents=[("cofounder", ["sales", "marketing"])])
    biz = person(db, make_user, "Biz", skills=["sales", "marketing"], interests=["cooking"], intents=[("cofounder", ["python"])])
    twin = person(db, make_user, "Twin", skills=["python", "backend engineering"], interests=["chess"], intents=[("cofounder", ["sales"])])
    e = Engine(db)
    ranked = e.recommend(tech.id, k=5)
    assert ranked[0].b == biz.id
    m_biz, m_twin = e.score_pair(tech.id, biz.id), e.score_pair(tech.id, twin.id)
    assert m_biz.score > 2 * m_twin.score  # shared interests alone are not what a cofounder search is about
    assert m_biz.ab.features["skill_complement"] == pytest.approx(1.0)


def test_one_sided_match_scores_low(db, make_user):
    seeker = person(db, make_user, "Seeker", skills=["python"], intents=[("mentor", [])])
    expert = person(db, make_user, "Expert", skills=["python"], intents=[("cofounder", ["sales"])])  # not offering mentoring
    mentor = person(db, make_user, "Mentor", skills=["python"], intents=[("mentee", [])])
    e = Engine(db)
    assert e.recommend(seeker.id, k=1)[0].b == mentor.id
    assert e.score_pair(seeker.id, mentor.id).score > 2 * e.score_pair(seeker.id, expert.id).score


def test_not_eligible_when_connected_blocked_or_opted_out(db, make_user):
    a = person(db, make_user, "A", interests=["chess"], intents=[("friend", [])])
    known = person(db, make_user, "Known", interests=["chess"], intents=[("friend", [])])
    blocked = person(db, make_user, "Blocked", interests=["chess"], intents=[("friend", [])])
    off = person(db, make_user, "Off", interests=["chess"], intents=[("friend", [])])
    fine = person(db, make_user, "Fine", interests=["chess"], intents=[("friend", [])])
    tie(db, a, known)
    db.add(Block(user_id=blocked.id, blocked_id=a.id))
    consent.set_scope(db, off.id, "feature:matching", False)
    db.flush()
    assert [m.b for m in Engine(db).recommend(a.id, k=10)] == [fine.id]


def test_activity_needs_people_within_reach(db, make_user):
    a = person(db, make_user, "A", interests=["climbing"], intents=[("activity_partner", [])])
    near = person(db, make_user, "Near", interests=["climbing"], intents=[("activity_partner", [])])
    far = person(db, make_user, "Far", interests=["climbing"], intents=[("activity_partner", [])], **LISBON)
    e = Engine(db)
    m_near, m_far = e.score_pair(a.id, near.id), e.score_pair(a.id, far.id)
    assert m_near.in_person and not m_far.in_person and m_near.score > 2 * m_far.score
    assert any("too far apart" in c for c in explain(e, m_far, a.id)["caveats"])
    assert [m.b for m in e.recommend(a.id, k=5, mission=MissionSpec("activity_partner", [], ["interest:climbing"], in_person=True))] == [near.id]


def test_mission_respects_the_skill_that_was_asked_for(db, make_user):
    a = person(db, make_user, "A", skills=["python"], intents=[("friend", [])])
    designer = person(db, make_user, "Designer", skills=["ux design"], intents=[("helper", [])])
    ml = person(db, make_user, "ML", skills=["machine learning"], intents=[("helper", [])])
    e = Engine(db)
    out = e.recommend(a.id, k=5, mission=MissionSpec("advice", ["skill:machine_learning"]))
    assert out[0].b == ml.id and out[0].score > 2 * e.score_pair(a.id, designer.id, MissionSpec("advice", ["skill:machine_learning"])).score


def test_explanation_names_only_what_the_other_person_shares(db, make_user):
    a = person(db, make_user, "A", interests=["chess", "climbing"], intents=[("friend", [])])
    b = person(db, make_user, "B", interests=["chess"], intents=[("friend", [])])
    hidden = identity.add_attribute(db, b.id, "interest", "climbing", visibility="matching")
    e = Engine(db)
    m = e.score_pair(a.id, b.id)
    exp = explain(e, m, a.id)
    text = " ".join([exp["summary"], *[r["detail"] for r in exp["reasons"]]])
    assert "chess" in text and "climbing" not in text  # used for the score, never revealed
    assert m.ab.features["interest"] > 0.9 and hidden.visibility == "matching"
    assert exp["you_get"] > 0 and exp["they_get"] > 0 and exp["confidence"] in ("low", "medium", "high")
    mirrored = explain(e, m, b.id)
    assert mirrored["you_get"] == exp["they_get"]


def test_unconfirmed_inference_counts_less_and_is_flagged(db, make_user):
    a = person(db, make_user, "A", interests=["chess"], intents=[("friend", [])])
    said = person(db, make_user, "Said", interests=["chess"], intents=[("friend", [])])
    guessed = person(db, make_user, "Guessed", intents=[("friend", [])])
    identity.propose_inference(db, guessed.id, "interest", "interest:chess", confidence=0.8, source="reddit", evidence={})
    e = Engine(db)
    m_said, m_guess = e.score_pair(a.id, said.id), e.score_pair(a.id, guessed.id)
    assert m_said.score > m_guess.score > 0
    exp = explain(e, m_guess, a.id)
    assert "chess" not in exp["summary"]  # a guess about someone is never told to another person


# ---- optimisation ---------------------------------------------------------------------------
def test_optimiser_respects_capacity_and_beats_greedy_on_coverage():
    # star: everyone's best match is "hub", who can only take one introduction
    scores = {frozenset(("hub", x)): 0.9 for x in "abc"} | {frozenset(("a", "b")): 0.5, frozenset(("c", "d")): 0.45}
    greedy = optimize.greedy_introductions(scores, 1)
    best = optimize.optimize_introductions(scores, 1)
    for sel in (greedy, best):
        used = [p for a, b, _ in sel.pairs for p in (a, b)]
        assert len(used) == len(set(used))  # nobody exceeds one introduction
    assert best.objective >= greedy.objective and best.covered >= greedy.covered
    assert best.covered == 4 and best.status in ("optimal", "feasible")
    assert optimize.optimize_introductions({}, 2).pairs == []


def test_bipartite_assignment_is_one_to_one():
    score = {("m1", "s1"): 0.9, ("m1", "s2"): 0.8, ("m2", "s1"): 0.85, ("m2", "s2"): 0.1}
    out = optimize.bipartite_assignment(["m1", "m2"], ["s1", "s2"], lambda a, b: score[(a, b)])
    assert sorted((a, b) for a, b, _ in out) == [("m1", "s2"), ("m2", "s1")]  # total 1.65 beats the greedy 1.0


def test_group_formation_considers_the_whole_group():
    people = ["me", "a", "b", "c"]
    pair = {frozenset(("me", "a")): 0.9, frozenset(("me", "b")): 0.9, frozenset(("me", "c")): 0.6,
            frozenset(("a", "b")): 0.0, frozenset(("a", "c")): 0.8, frozenset(("b", "c")): 0.1}
    g = optimize.form_group("me", people[1:], 3, lambda x, y: pair[frozenset((x, y))])
    assert set(g.members) == {"me", "a", "c"}  # a and b both suit me best, but have nothing for each other
    skills = {"me": set(), "a": {"design"}, "b": {"sales"}, "c": set()}
    g2 = optimize.form_group("me", people[1:], 3, lambda x, y: 0.5, skills=skills, required_skills=["design", "sales"])
    assert set(g2.members) == {"me", "a", "b"} and set(g2.covered_skills) == {"design", "sales"}
    avail = {"me": {"sat"}, "a": {"sun"}, "b": {"sat"}, "c": {"sat"}}
    g3 = optimize.form_group("me", people[1:], 3, lambda x, y: 0.5, availability=avail, require_common_slot=True)
    assert set(g3.members) == {"me", "b", "c"} and g3.common_slots == ["sat"]
    g4 = optimize.form_group("me", ["a"], 2, lambda x, y: 0.5, availability=avail, prefer_common_slot=True)
    assert set(g4.members) == {"me", "a"} and g4.status == "no_common_slot"


# ---- learning -------------------------------------------------------------------------------
def test_outcome_model_needs_enough_data_and_learns_a_signal():
    import numpy as np

    rng = np.random.default_rng(0)
    assert outcomes.fit([[0.1] * len(outcomes.COLUMNS)] * 5, [0, 1, 0, 1, 0]) is None
    x = rng.random((300, len(outcomes.COLUMNS)))
    y = (rng.random(300) < 0.15 + 0.7 * x[:, 0]).astype(int)
    model = outcomes.fit(x.tolist(), y.tolist())
    assert model is not None and model.describe()["coefficients"][0]["feature"] == "score"
    assert outcomes.auc(model.predict(x), y) > 0.7


def test_training_uses_only_outcomes_both_people_consented_to(db, make_user):
    from socialbrain.introductions import service as intros

    a = person(db, make_user, "A", interests=["chess"], intents=[("friend", [])])
    b = person(db, make_user, "B", interests=["chess"], intents=[("friend", [])])
    e = Engine(db)
    intro = intros.propose(db, e, e.score_pair(a.id, b.id), requested_by=a.id)
    intros.respond(db, b.id, intro.id, True)
    consent.set_scope(db, a.id, "feature:outcome_learning", True)
    assert outcomes.training_rows(db, Engine(db)) == ([], [])  # B has not opted in
    consent.set_scope(db, b.id, "feature:outcome_learning", True)
    rows, labels = outcomes.training_rows(db, Engine(db))
    assert len(rows) == 1 and labels == [1] and len(rows[0]) == len(outcomes.COLUMNS)
