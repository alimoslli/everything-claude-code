"""Timing decisions, long-term follow-ups, controlled exploration and experiments.

Most tests here have the same shape: change one variable, and the output must move the way the
design says it does. That is the claim "this is an engine, not a list of features" made testable.
"""

from __future__ import annotations

from datetime import timedelta

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from socialbrain import experiments, timing
from socialbrain.api import app as api
from socialbrain.experiments import stats
from socialbrain.identity import service as identity
from socialbrain.introductions import cycle, followups
from socialbrain.introductions import service as intros
from socialbrain.learning import explore, outcomes
from socialbrain.matching.engine import Engine
from socialbrain.models import (
    ExperimentExposure,
    FollowUp,
    Intent,
    Introduction,
    LifeEvent,
    User,
    utcnow,
)
from socialbrain.privacy import consent, lifecycle
from socialbrain.simulation import demo
from socialbrain.timing import reservation

BERLIN = {"city": "Berlin", "lat": 52.52, "lon": 13.40}
SAMPLES = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7]


def person(db, make_user, name, *, skills=(), interests=(), intents=(), **fields):
    u = make_user(name, email_verified=True, **{**BERLIN, **fields})
    for s in skills:
        identity.add_attribute(db, u.id, "skill", s)
    for i in interests:
        identity.add_attribute(db, u.id, "interest", i)
    identity.add_attribute(db, u.id, "availability", "weekend_morning")
    for kind, seeking in intents:
        identity.set_intent(db, u.id, kind, "", list(seeking), [])
    return u


def climbers(db, make_user, n=4):
    return [person(db, make_user, f"C{i}", interests=["climbing", "chess"], intents=[("friend", [])]) for i in range(n)]


def mixed_network(db, make_user):
    """Two people who are a so-so fit for each other, each with clearly better fits around."""
    a = person(db, make_user, "A", interests=["climbing", "chess", "coffee", "hiking"], intents=[("friend", [])])
    b = person(db, make_user, "B", interests=["climbing", "jazz", "cooking", "cinema"], intents=[("friend", [])])
    for i in range(3):
        person(db, make_user, f"LikeA{i}", interests=["climbing", "chess", "coffee", "hiking"], intents=[("friend", [])])
        person(db, make_user, f"LikeB{i}", interests=["climbing", "jazz", "cooking", "cinema"], intents=[("friend", [])])
    return a, b


def need(db, user, kind="friend") -> Intent:
    return db.scalar(select(Intent).where(Intent.user_id == user.id, Intent.kind == kind))


def planner(db, joins=3.0, **kw) -> timing.Planner:
    return timing.Planner(Engine(db), timing.load_clocks(db), joins, min_score=0.05, **kw)


def mutual(db, a, b) -> Introduction:
    e = Engine(db)
    intro = intros.propose(db, e, e.score_pair(a.id, b.id), requested_by=a.id)
    return intros.respond(db, b.id, intro.id, True)


# ---- timing: the value of waiting ---------------------------------------------------------------
def test_waiting_is_worth_less_with_a_closer_date_less_patience_or_fewer_arrivals():
    base = reservation.wait_value(SAMPLES, rate=1.0, periods_left=4, discount=0.93)
    assert base > 0
    assert reservation.wait_value(SAMPLES, 1.0, 1, 0.93) < base  # closer date
    assert reservation.wait_value(SAMPLES, 1.0, 0, 0.93) == 0  # the date is this week: nothing to wait for
    assert reservation.wait_value(SAMPLES, 1.0, 4, 0.80) < base  # less patience
    assert reservation.wait_value(SAMPLES, 0.2, 4, 0.93) < base  # fewer people joining
    assert reservation.wait_value(SAMPLES, 0.0, 4, 0.93) == 0  # nobody joining
    assert reservation.wait_value([s / 2 for s in SAMPLES], 1.0, 4, 0.93) < base  # weaker people joining
    assert reservation.wait_value(SAMPLES, 1.0, None, 0.93) >= reservation.wait_value(SAMPLES, 1.0, 8, 0.93)  # no date at all


def test_spare_attempts_make_acting_now_more_attractive():
    def gain(p: float, attempts: int) -> float:
        v = reservation.continuation(SAMPLES, 2.0, None, 0.98, attempts)
        return reservation.act_now(p, v, 0.98) - 0.98 * float(v[-1])

    assert gain(0.3, 1) < 0  # one shot, patient, better people coming: keep it
    assert gain(0.3, 3) > gain(0.3, 1)  # with attempts to spare, trying costs less
    assert gain(0.7, 1) > gain(0.3, 1)  # a better candidate is always more worth acting on
    one = reservation.continuation(SAMPLES, 2.0, None, 0.98, 1)
    assert reservation.act_now(0.3, one, 0.98) == pytest.approx(0.3)  # one attempt: the classic reservation rule


def test_chance_of_someone_better_grows_with_time_and_arrivals():
    assert reservation.chance_of_better(SAMPLES, 1.0, 0.65, 4) > reservation.chance_of_better(SAMPLES, 1.0, 0.65, 1) > 0
    assert reservation.chance_of_better(SAMPLES, 1.0, 0.9, 4) == 0  # nobody like that has ever shown up
    assert reservation.periods_until(13) == 1 and reservation.periods_until(3) == 0 and reservation.periods_until(None) is None


# ---- timing: decisions --------------------------------------------------------------------------
def test_a_date_on_the_need_turns_wait_into_introduce(db, make_user):
    a, b = mixed_network(db, make_user)
    for u in (a, b):
        timing.set_need_clock(db, u.id, need(db, u).id, patience="patient")
    p = planner(db, joins=40.0, attempts=1)
    m = p.engine.score_pair(a.id, b.id)
    waiting = p.decide(m)
    assert waiting.action == "wait" and waiting.gain < 0
    assert "stronger fit" in " ".join(waiting.view(m, a.id)["reasons"])

    for u in (a, b):  # same people, same network: only the date changes
        timing.set_need_clock(db, u.id, need(db, u).id, needed_by=utcnow() + timedelta(days=3))
    p = planner(db, joins=40.0, attempts=1)
    now = p.decide(p.engine.score_pair(a.id, b.id))
    assert now.action == "introduce" and now.gain > waiting.gain
    assert "date" in " ".join(now.view(m, a.id)["reasons"])


def test_nobody_joining_means_nothing_to_wait_for(db, make_user):
    a, b, *_ = climbers(db, make_user)
    for u in (a, b):
        timing.set_need_clock(db, u.id, need(db, u).id, patience="patient")
    p = planner(db, joins=0.0, attempts=1)
    d = p.decide(p.engine.score_pair(a.id, b.id))
    assert d.action == "introduce" and d.a.wait == 0


def test_busy_holds_and_the_other_person_is_not_told_why(db, make_user):
    a, b, *_ = climbers(db, make_user)
    ev = timing.add_life_event(db, b.id, "busy", ends_at=utcnow() + timedelta(days=10))
    p = planner(db)
    m = p.engine.score_pair(a.id, b.id)
    d = p.decide(m)
    assert d.action == "hold" and d.blocked_by == {b.id: "busy"}
    told_a = " ".join(d.view(m, a.id)["reasons"])
    assert "busy" not in told_a and "their side" in told_a
    assert "busy" in " ".join(d.view(m, b.id)["reasons"])

    timing.remove_life_event(db, b.id, ev.id)
    assert planner(db).decide(m).action != "hold"


def test_a_request_to_someone_busy_waits_unseen_until_they_are_free(db, make_user):
    a, b, *_ = climbers(db, make_user)
    ev = timing.add_life_event(db, b.id, "busy", ends_at=utcnow() + timedelta(days=30))
    e = Engine(db)
    intro = intros.propose(db, e, e.score_pair(a.id, b.id), requested_by=a.id)
    assert intro.expires_at > utcnow() + timedelta(days=40)  # it outlives the busy period
    assert intros.inbox(db, b.id) == []  # b asked for no introductions
    assert intros.inbox(db, a.id)[0]["state"] == "awaiting_them"  # a is told nothing about why
    timing.remove_life_event(db, b.id, ev.id)
    assert intros.inbox(db, b.id)[0]["state"] == "awaiting_you"


def test_away_blocks_in_person_needs_only_and_a_passed_date_lapses_the_need(db, make_user):
    a, b = climbers(db, make_user, 2)
    c = person(db, make_user, "Mentor", skills=["python"], intents=[("mentee", [])], headline="Senior engineer")
    d = person(db, make_user, "Learner", skills=["python"], intents=[("mentor", [])], headline="Junior engineer")
    timing.add_life_event(db, a.id, "away", ends_at=utcnow() + timedelta(days=10))
    timing.add_life_event(db, c.id, "away", ends_at=utcnow() + timedelta(days=10))
    p = planner(db)
    assert p.decide(p.engine.score_pair(a.id, b.id)).blocked_by == {a.id: "away"}  # friends meet in person
    assert p.decide(p.engine.score_pair(c.id, d.id)).action != "hold"  # mentoring works remotely

    need(db, d, "mentor").needed_by = utcnow() - timedelta(days=1)
    db.flush()
    p = planner(db)
    lapsed = p.decide(p.engine.score_pair(c.id, d.id))
    assert lapsed.blocked_by == {d.id: "lapsed"}
    with pytest.raises(timing.TimingError):
        timing.add_life_event(db, a.id, "on holiday")
    with pytest.raises(timing.TimingError):
        timing.set_need_clock(db, a.id, need(db, b).id, patience="urgent")  # not their need


def test_scarce_attention_goes_to_whoever_loses_most_by_waiting(db, make_user):
    """Two identical people want the same third person, who has room for one introduction."""
    wanted = person(db, make_user, "Wanted", skills=["sales"], intents=[("cofounder", ["python"])])
    one = person(db, make_user, "One", skills=["python"], intents=[("cofounder", ["sales"])])
    two = person(db, make_user, "Two", skills=["python"], intents=[("cofounder", ["sales"])])

    def chosen(urgent: User, patient: User) -> set[str]:
        timing.set_need_clock(db, urgent.id, need(db, urgent, "cofounder").id, patience="urgent")
        timing.set_need_clock(db, patient.id, need(db, patient, "cofounder").id, patience="patient")
        p = planner(db, joins=3.0)
        plan = p.plan({wanted.id: 1, one.id: 1, two.id: 1})
        return {u for m, _ in plan.introduce for u in (m.a, m.b)} - {wanted.id}

    assert chosen(one, two) == {one.id}
    assert chosen(two, one) == {two.id}  # swap who is in a hurry and the introduction swaps with it


def test_new_in_town_makes_in_person_needs_urgent(db, make_user):
    a, _b = climbers(db, make_user, 2)
    timing.set_need_clock(db, a.id, need(db, a).id, patience="patient")
    assert timing.load_clocks(db)[a.id].need("friend").patience == "patient"
    ev = timing.add_life_event(db, a.id, "new_in_town")
    assert ev.ends_at is not None  # it does not last for ever
    assert timing.load_clocks(db)[a.id].need("friend").patience == "urgent"
    assert timing.load_clocks(db)[a.id].need("mentor").patience == "normal"  # only what happens in person


# ---- long-term follow-ups -----------------------------------------------------------------------
def test_follow_ups_are_scheduled_asked_one_at_a_time_and_private(db, make_user):
    a, b = climbers(db, make_user, 2)
    intro = mutual(db, a, b)
    rows = list(db.scalars(select(FollowUp).where(FollowUp.intro_id == intro.id)))
    assert sorted((f.user_id == a.id, f.stage) for f in rows) == sorted((x, s) for x in (True, False) for s in followups.STAGES)
    assert followups.due(db, a.id) == []  # nothing is asked on day one

    week = utcnow() + timedelta(days=8)
    (q,) = followups.due(db, a.id, now=week)
    assert q["stage"] == "1w" and q["other"]["display_name"] == "C1"
    with pytest.raises(followups.FollowUpError):
        followups.answer(db, b.id, q["id"], in_touch=True, valuable=True, now=week)  # not theirs to answer
    with pytest.raises(followups.FollowUpError):
        followups.answer(db, a.id, q["id"], in_touch=True, valuable=True)  # not due yet

    later = utcnow() + timedelta(days=40)  # a month on, the week question was never answered
    (q,) = followups.due(db, a.id, now=later)
    assert q["stage"] == "1m"  # only the latest question is asked; the older one is dropped
    followups.answer(db, a.id, q["id"], in_touch=True, valuable=True, now=later)
    assert followups.due(db, a.id, now=later) == []
    assert "follow" not in str(intros.view_for(db, intro, b.id))  # b sees nothing of a's answer
    r = followups.retention(db, now=later)["all"]
    assert r["1m"]["due"] == 2 and r["1m"]["answered"] == 1 and r["1m"]["valuable_rate"] == 1.0
    assert intros.funnel(db, now=later)["hybrid"]["later"]["1m"]["answered"] == 1 and "later" not in intros.funnel(db)["hybrid"]


def test_lasting_value_replaces_first_impressions_in_the_training_label(db, make_user):
    a, b, c = climbers(db, make_user, 3)
    for u in (a, b, c):
        consent.set_scope(db, u.id, "feature:outcome_learning", True)
    kept, faded = mutual(db, a, b), mutual(db, a, c)
    assert outcomes.training_rows(db, Engine(db))[1] == [1.0, 1.0]  # both accepted: all the system knows so far

    later = utcnow() + timedelta(days=40)
    for intro, ok in ((kept, True), (faded, False)):
        for uid in (intro.user_a, intro.user_b):
            (q,) = [f for f in followups.due(db, uid, now=later) if f["intro_id"] == intro.id]
            followups.answer(db, uid, q["id"], in_touch=ok, valuable=ok, now=later)
    scores = followups.durable_scores(db)
    assert scores == {kept.id: 1.0, faded.id: 0.0}
    labels = dict(zip([kept.id, faded.id], outcomes.training_rows(db, Engine(db))[1], strict=True))
    assert labels == {kept.id: 1.0, faded.id: 0.0}

    consent.set_scope(db, c.id, "feature:outcome_learning", False)  # withdrawing consent removes the pair from training
    assert len(outcomes.training_rows(db, Engine(db))[0]) == 1


def test_one_sided_lasting_value_does_not_count_as_success_and_answers_need_consent(db, make_user):
    a, b = climbers(db, make_user, 2)
    intro = mutual(db, a, b)
    later = utcnow() + timedelta(days=8)
    qa, qb = (followups.due(db, u.id, now=later)[0] for u in (a, b))
    f = followups.answer(db, a.id, qa["id"], in_touch=True, valuable=True, use_for_learning=True, now=later)
    assert f.use_for_learning is False and followups.durable_scores(db) == {}  # a never allowed outcome learning
    for u in (a, b):
        consent.set_scope(db, u.id, "feature:outcome_learning", True)
    followups.answer(db, a.id, qa["id"], in_touch=True, valuable=True, now=later)
    followups.answer(db, b.id, qb["id"], in_touch=True, valuable=False, now=later)
    assert followups.durable_scores(db) == {intro.id: 0.3}  # the lower of the two: it has to last for both


def test_a_declined_introduction_is_a_negative_example(db, make_user):
    a, b = climbers(db, make_user, 2)
    for u in (a, b):
        consent.set_scope(db, u.id, "feature:outcome_learning", True)
    e = Engine(db)
    intro = intros.propose(db, e, e.score_pair(a.id, b.id), requested_by=a.id)
    assert outcomes.training_rows(db, Engine(db)) == ([], [])  # unanswered: not an outcome yet
    intros.respond(db, b.id, intro.id, False)
    assert outcomes.training_rows(db, Engine(db))[1] == [0.0]


def test_fractional_labels_and_weights_train_a_model():
    rng = np.random.default_rng(0)
    x = rng.random((400, len(outcomes.COLUMNS)))
    y = np.where(rng.random(400) < x[:, 0], rng.choice([1.0, 0.3], 400), 0.0)
    model = outcomes.fit(x.tolist(), y.tolist(), weights=rng.uniform(0.5, 2.0, 400).tolist())
    assert model is not None and model.describe()["coefficients"][0]["feature"] == "score"
    assert outcomes.fit(x.tolist(), [0.3] * 400) is None  # nothing to tell apart


def test_export_and_deletion_cover_life_events_and_follow_ups(db, make_user):
    a, b = climbers(db, make_user, 2)
    timing.add_life_event(db, a.id, "busy", ends_at=utcnow() + timedelta(days=3))
    mutual(db, a, b)
    data = lifecycle.export_user_data(db, a)
    assert data["life_events"][0]["kind"] == "busy" and len(data["follow_ups"]) == 3
    lifecycle.delete_account(db, a)
    assert db.scalar(select(LifeEvent.id)) is None and db.scalar(select(FollowUp.id)) is None  # b's rows about a go too


# ---- controlled exploration ---------------------------------------------------------------------
def matches_for(db, make_user, n=12):
    people = [person(db, make_user, f"P{i}", interests=["climbing", "chess", "coffee"][: 1 + i % 3], intents=[("friend", [])]) for i in range(n)]
    e = Engine(db)
    return people, e, e.recommend(people[0].id, k=50)


def test_exploration_pool_skips_top_picks_and_respects_the_floor(db, make_user):
    _, _, found = matches_for(db, make_user)
    pool = explore.pool_for(found, skip_top=3, min_score=0.0, min_weaker=0.0)
    assert pool and not {m.b for m in pool} & {m.b for m in found[:3]}
    floor = found[5].score
    assert all(m.score >= floor for m in explore.pool_for(found, skip_top=0, min_score=floor, min_weaker=0.0))
    assert explore.pool_for(found, min_score=2.0) == [] and explore.draw([], np.random.default_rng(0)) is None


def test_recorded_propensity_matches_how_often_a_pick_is_really_drawn(db, make_user):
    _, _, found = matches_for(db, make_user)
    pool = explore.pool_for(found, skip_top=2, min_score=0.0, min_weaker=0.0)[:4]
    rng = np.random.default_rng(1)
    seen: dict[str, list[float]] = {}
    for _ in range(4000):
        pick = explore.draw(pool, rng, rate=1.0, temperature=0.5)
        seen.setdefault(pick.match.b, []).append(pick.propensity)
    assert len(seen) == len(pool)  # every candidate in the pool can be drawn
    for props in seen.values():
        assert len(props) / 4000 == pytest.approx(props[0], abs=0.03)
    assert sum(p[0] for p in seen.values()) == pytest.approx(1.0)
    assert explore.draw(pool, rng, rate=0.1).propensity <= 0.1
    assert explore.inverse_propensity_weights([None, {"explore": True, "propensity": 0.001}, {"explore": True, "propensity": 0.5}]) == [1.0, 20.0, 2.0]


def test_an_ensemble_gives_uncertainty_and_uncertain_candidates_are_drawn_more(db, make_user):
    _, _, found = matches_for(db, make_user)
    rng = np.random.default_rng(0)
    x = rng.random((200, len(outcomes.COLUMNS)))
    y = (rng.random(200) < x[:, 0]).astype(float)
    ens = explore.fit_ensemble(x.tolist(), y.tolist(), rng=rng)
    mean, spread = ens.predict(x[:5].tolist())
    assert len(ens.models) >= 2 and (spread > 0).all() and ((mean > 0) & (mean < 1)).all()
    assert explore.fit_ensemble([], [], rng=rng) is None
    pool = explore.pool_for(found, skip_top=0, min_score=0.0, min_weaker=0.0)
    assert explore.draw(pool, rng, ensemble=ens).uncertainty >= 0


def test_cycle_labels_exploration_and_respects_the_switch(db, make_user):
    people, _, _ = matches_for(db, make_user, 14)
    opted_out = people[0]
    consent.set_scope(db, opted_out.id, "feature:exploration", False)
    out = cycle.run_cycle(db, Engine(db), rng=np.random.default_rng(3), explore_rate=1.0)
    explored = [i for i in db.scalars(select(Introduction)) if i.meta.get("explore")]
    assert out["explored"] == len(explored) > 0
    for i in explored:
        assert i.origin == "exploration" and 0 < i.meta["propensity"] <= 1 and i.meta["pool"] >= 1
        assert "less certain" in i.reason_for_a["exploration"] and "less certain" in i.reason_for_b["exploration"]
        assert opted_out.id not in (i.user_a, i.user_b)  # neither as the explorer nor as the person explored
    ordinary = [i for i in db.scalars(select(Introduction)) if not i.meta.get("explore")]
    assert all("exploration" not in i.reason_for_a for i in ordinary)
    assert cycle.run_cycle(db, Engine(db), rng=np.random.default_rng(3), explore_rate=0.0)["explored"] == 0


def test_cycle_never_introduces_a_busy_member_and_explains_why_now(db, make_user):
    people, _, _ = matches_for(db, make_user, 10)
    busy = people[1]
    timing.add_life_event(db, busy.id, "busy", ends_at=utcnow() + timedelta(days=5))
    dry = cycle.run_cycle(db, Engine(db), rng=np.random.default_rng(0), dry_run=True)
    assert dry["proposed"] > 0 and db.scalar(select(Introduction.id)) is None  # a dry run creates nothing
    out = cycle.run_cycle(db, Engine(db), rng=np.random.default_rng(0))
    made = list(db.scalars(select(Introduction)))
    assert out["proposed"] == len(made) > 0 and out["decisions"]["held"] > 0
    assert all(busy.id not in (i.user_a, i.user_b) for i in made)
    assert all(i.origin in ("cycle", "exploration") and i.reason_for_a["why_now"] for i in made)
    per_member: dict[str, int] = {}
    for i in made:
        for u in (i.user_a, i.user_b):
            per_member[u] = per_member.get(u, 0) + 1
    assert max(per_member.values()) <= 3  # the attention budget holds


# ---- experiments ----------------------------------------------------------------------------------
def test_assignment_is_stable_balanced_and_independent_between_experiments():
    ids = [f"user{i}" for i in range(4000)]
    first = [experiments.assign("exp-one", u, ["control", "new"]) for u in ids]
    assert first == [experiments.assign("exp-one", u, ["control", "new"]) for u in ids]
    assert 0.47 < first.count("new") / len(ids) < 0.53
    second = [experiments.assign("exp-two", u, ["control", "new"]) for u in ids]
    agree = sum(a == b for a, b in zip(first, second, strict=True)) / len(ids)
    assert 0.46 < agree < 0.54  # knowing one assignment says nothing about the other
    weighted = [experiments.assign("exp-three", u, [{"name": "control", "weight": 3}, {"name": "new", "weight": 1}]) for u in ids]
    assert 0.22 < weighted.count("new") / len(ids) < 0.28


def test_interleaving_respects_attention_and_splits_identical_lists_evenly():
    pairs = [frozenset((f"a{i}", f"b{i}")) for i in range(200)]
    out = experiments.interleave({"A": pairs, "B": pairs}, 1, np.random.default_rng(0))
    assert len(out) == 200 and len({p for p, _ in out}) == 200  # each pair once
    share = sum(1 for _, arm in out if arm == "A") / 200
    assert 0.45 <= share <= 0.55
    crowded = [frozenset(("hub", f"x{i}")) for i in range(10)]
    out = experiments.interleave({"A": crowded, "B": crowded[::-1]}, {"hub": 2, **{f"x{i}": 1 for i in range(10)}}, np.random.default_rng(0))
    assert len(out) == 2 and {arm for _, arm in out} == {"A", "B"}  # hub has room for two, one from each arm
    assert {p for p, _ in out} == {crowded[0], crowded[-1]}  # each arm got its own first choice


def test_sample_size_and_sample_ratio_checks():
    n = stats.required_per_arm(0.20, 0.15)
    assert 120 < n < 160
    assert stats.required_per_arm(0.20, 0.05) > n > stats.required_per_arm(0.20, 0.30)  # smaller effects need more data
    assert stats.design_effect(4, 0.25) == pytest.approx(1.75)
    assert stats.sample_ratio_p([500, 510], [1, 1]) > 0.5
    assert stats.sample_ratio_p([500, 300], [1, 1]) < 0.001  # the split itself is broken
    with pytest.raises(ValueError):
        stats.required_per_arm(0.2, 0.0)


def test_bootstrap_finds_a_real_difference_and_is_wider_when_outcomes_are_shared():
    rng = np.random.default_rng(0)
    a = (rng.random(400) < 0.30).astype(float)
    b = (rng.random(400) < 0.50).astype(float)
    alone = stats.cluster_bootstrap(a, list(range(400)), b, list(range(400, 800)), rng=rng)
    assert alone["low"] > 0 and alone["diff"] == pytest.approx(b.mean() - a.mean(), abs=1e-4)
    same = stats.cluster_bootstrap(a, list(range(400)), a.copy(), list(range(400, 800)), rng=rng)
    assert same["low"] <= 0 <= same["high"]
    # The same outcomes, but each member is in four observations shared with someone else.
    shared_a = [(i % 100, 100 + (i * 7) % 100) for i in range(400)]
    shared_b = [(200 + i % 100, 300 + (i * 7) % 100) for i in range(400)]
    shared = stats.cluster_bootstrap(a, shared_a, b, shared_b, rng=rng)
    assert shared["high"] - shared["low"] > alone["high"] - alone["low"]
    assert stats.cluster_bootstrap([], [], b, list(range(400)))["diff"] is None


def test_experiment_through_the_cycle_counts_each_introduction_once(db, make_user):
    matches_for(db, make_user, 16)
    with pytest.raises(experiments.ExperimentError):
        experiments.create(db, "solo", ["only_one"])
    exp = experiments.create(db, "ranker", ["interest_overlap", "score_only"], baseline=0.3, minimum_lift=0.2)
    assert exp.planned_per_arm == stats.required_per_arm(0.3, 0.2)
    with pytest.raises(experiments.ExperimentError):
        experiments.create(db, "ranker", ["a", "b"])
    out = cycle.run_cycle(db, Engine(db), rng=np.random.default_rng(1), explore_rate=0.0, experiment_key="ranker")
    made = list(db.scalars(select(Introduction)))
    assert out["experiment"] == "ranker" and len(made) == out["proposed"] > 0
    assert {i.engine for i in made} <= {"interest_overlap", "score_only"}
    assert all(i.meta == {"experiment": "ranker", "arm": i.engine} for i in made)
    assert len(list(db.scalars(select(ExperimentExposure)))) == 2 * len(made)  # one per member

    assert sum(a["observations"] for a in experiments.results(db, "ranker")["arms"]) == 0  # nothing answered yet
    for i in made:
        intros.respond(db, i.user_a, i.id, True)
        intros.respond(db, i.user_b, i.id, i.engine == "score_only")
    res = experiments.results(db, "ranker", n_boot=300)
    assert sum(a["observations"] for a in res["arms"]) == len(made)  # shared outcome, counted once
    by_arm = {a["arm"]: a for a in res["arms"]}
    assert by_arm["interest_overlap"]["rate"] in (0.0, None) and by_arm["score_only"]["rate"] in (1.0, None)
    assert res["verdict"].startswith("Too early") and res["enough_data"] is False  # 16 people cannot settle it
    assert experiments.results(db, "ranker", metric="valuable_1m")["arms"][0]["observations"] == 0  # a month has not passed
    experiments.stop(db, "ranker")
    with pytest.raises(experiments.ExperimentError):
        cycle.run_cycle(db, Engine(db), experiment_key="ranker")


def test_no_experiment_arm_may_introduce_someone_who_said_they_are_busy(db, make_user):
    people, _, _ = matches_for(db, make_user, 12)
    busy = people[2]
    timing.add_life_event(db, busy.id, "busy", ends_at=utcnow() + timedelta(days=5))
    experiments.create(db, "arms", ["interest_overlap", "score_only", "timing"])
    out = cycle.run_cycle(db, Engine(db), rng=np.random.default_rng(2), explore_rate=0.5, experiment_key="arms")
    made = list(db.scalars(select(Introduction)))
    assert out["proposed"] == len(made) > 0 and out["skipped"] == 0
    assert all(busy.id not in (i.user_a, i.user_b) for i in made)


# ---- through HTTP ---------------------------------------------------------------------------------
@pytest.fixture()
def client(db):
    demo.seed(db, n=60, seed_value=5)
    db.commit()
    api.cache.invalidate()
    with TestClient(api.app) as c:
        yield c


def login(c: TestClient) -> dict:
    r = c.post("/api/auth/login", json={"email": demo.DEMO_EMAIL, "password": demo.DEMO_PASSWORD})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_member_sets_urgency_and_life_events_and_sees_timing(client):
    h = login(client)
    me = client.get("/api/me", headers=h).json()
    cofounder = next(i for i in me["intents"] if i["kind"] == "cofounder")
    assert cofounder["patience"] == "patient" and cofounder["needed_by"] is None
    r = client.patch(f"/api/me/intents/{cofounder['id']}", json={"patience": "urgent", "needed_by": "2030-01-01T00:00:00Z"}, headers=h)
    assert r.status_code == 200 and r.json()["patience"] == "urgent" and r.json()["needed_by"].startswith("2030-01-01")
    assert client.patch(f"/api/me/intents/{cofounder['id']}", json={"patience": "whenever"}, headers=h).status_code == 400
    assert client.patch(f"/api/me/intents/{cofounder['id']}", json={"clear_date": True}, headers=h).json()["needed_by"] is None

    found = client.get("/api/matches?k=5", headers=h).json()["matches"]
    assert found and all(m["timing"]["action"] in ("introduce", "wait", "hold") and m["timing"]["headline"] for m in found)

    ev = client.post("/api/me/life-events", json={"kind": "busy", "ends_at": "2031-01-01T00:00:00Z"}, headers=h).json()
    assert ev["active"] and client.get("/api/me/life-events", headers=h).json()["events"][0]["id"] == ev["id"]
    held = client.get("/api/matches?k=5", headers=h).json()["matches"]
    assert all(m["timing"]["action"] == "hold" and "busy" in " ".join(m["timing"]["reasons"]) for m in held)
    assert client.delete(f"/api/me/life-events/{ev['id']}", headers=h).status_code == 200
    assert client.post("/api/me/life-events", json={"kind": "sabbatical"}, headers=h).status_code == 400
    assert all(m["timing"]["action"] != "hold" or "their side" in " ".join(m["timing"]["reasons"])
               for m in client.get("/api/matches?k=5", headers=h).json()["matches"])


def test_cycle_follow_up_and_experiment_over_http(client):
    h = login(client)
    r = client.post("/api/demo/experiments", json={"key": "ranker", "arms": ["interest_overlap", "timing"], "baseline": 0.3, "minimum_lift": 0.2}, headers=h)
    assert r.status_code == 200 and r.json()["planned_per_arm"] > 0
    assert client.post("/api/demo/experiments", json={"key": "bad", "arms": ["timing", "astrology"]}, headers=h).status_code == 400
    out = client.post("/api/demo/cycle", json={"experiment": "ranker"}, headers=h).json()
    assert out["proposed"] > 0 and out["experiment"] == "ranker" and "introductions" not in out
    client.post("/api/demo/simulate-responses", headers=h)
    res = client.get("/api/demo/experiments/ranker", headers=h).json()
    assert {a["arm"] for a in res["arms"]} == {"interest_overlap", "timing"} and res["verdict"]
    assert client.get("/api/demo/experiments", headers=h).json()["experiments"][0]["key"] == "ranker"

    inbox = client.get("/api/introductions", headers=h).json()
    waiting = [i for i in inbox if i["state"] == "awaiting_you"]
    assert waiting
    client.post(f"/api/introductions/{waiting[0]['id']}/respond", json={"accept": True}, headers=h)
    client.post("/api/demo/simulate-responses", headers=h)
    if any(i["state"] == "mutual" for i in client.get("/api/introductions", headers=h).json()):
        assert client.get("/api/follow-ups", headers=h).json() == []  # not due for a week
        assert client.post("/api/demo/advance-follow-ups", json={"stage": "1w"}, headers=h).json()["due_now"] >= 1
        (q, *_) = client.get("/api/follow-ups", headers=h).json()
        assert client.post(f"/api/follow-ups/{q['id']}", json={"in_touch": True, "valuable": True}, headers=h).status_code == 200
        assert all(f["id"] != q["id"] for f in client.get("/api/follow-ups", headers=h).json())
    assert "feature:exploration" in client.get("/api/privacy/consent", headers=h).json()
    assert client.get("/api/privacy/export", headers=h).json()["life_events"] == []
