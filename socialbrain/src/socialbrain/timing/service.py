"""Timing decisions: for each good pair, introduce now, wait for better, or hold.

Inputs that change the answer, each stated by the member and none inferred:

  * the need's clock: how patient the member is about it and whether it has a date on it
  * life events: busy until a date, away until a date, new in town
  * the network: how many people who fit this need join each week, and how good they are

  * attention: how many more introductions for this need the member has patience for

The decision is made per pair and per need. For each of the two people the planner compares
what acting now is worth with what waiting is worth (`reservation`), and the pair is introduced
when the two gains add up to something positive and neither person is busy or, for something
done in person, away. When attention is limited, the slots go to the pairs with the most to
gain from acting now, which is how a closing date or an urgent need gets served first.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..core.intents import IN_PERSON_KINDS
from ..matching.engine import Engine, Match
from ..matching.optimize import Selection, optimize_introductions
from ..models import Intent, LifeEvent, User, utcnow
from ..privacy import audit
from .reservation import (
    DISCOUNT,
    PERIOD_DAYS,
    act_now,
    chance_of_better,
    continuation,
    periods_until,
)

LIFE_EVENT_KINDS: dict[str, str] = {
    "busy": "Busy: no introductions until this ends",
    "away": "Away: nothing in person until this ends",
    "new_in_town": "New in town: in-person needs are urgent for a while",
}
NEW_IN_TOWN_DAYS = 60
MIN_KIND_SAMPLES = 5
LOOKAHEAD = 4  # weeks used when quoting "the chance someone better joins soon" for open-ended needs


class TimingError(ValueError):
    pass


@dataclass
class NeedClock:
    patience: str = "normal"
    periods_left: int | None = None  # None: no deadline
    needed_by: datetime | None = None
    lapsed: bool = False  # the date it was needed by has passed


@dataclass
class MemberClock:
    busy_until: datetime | None = None
    busy: bool = False
    away: bool = False
    new_in_town: bool = False
    needs: dict[str, NeedClock] = field(default_factory=dict)
    default: NeedClock = field(default_factory=NeedClock)  # for a match no stated need explains

    def need(self, kind: str | None) -> NeedClock:
        c = self.needs.get(kind or "") or self.default
        if self.new_in_town and kind in IN_PERSON_KINDS and not c.lapsed:
            return NeedClock("urgent", c.periods_left, c.needed_by, False)
        return c


@dataclass
class Side:
    kind: str | None
    patience: str
    periods_left: int | None
    now: float  # value to this person of being introduced now
    wait: float  # value to this person of waiting
    chance_better: float  # probability a stronger fit joins within the horizon
    horizon: int
    rate: float  # people who fit this need joining per week


@dataclass
class Decision:
    action: str  # introduce | wait | hold
    score: float
    gain: float  # both people's (value of acting now - value of waiting), added up
    a: Side
    b: Side
    blocked_by: dict[str, str] = field(default_factory=dict)  # member id -> busy | away | lapsed

    def view(self, m: Match, viewer: str) -> dict:
        """What `viewer` may be told. The other person's situation is never spelled out."""
        mine, theirs = (self.a, self.b) if viewer == m.a else (self.b, self.a)
        other = m.b if viewer == m.a else m.a
        reasons: list[str] = []
        if self.action == "hold":
            if self.blocked_by.get(viewer) == "busy":
                reasons.append("You said you are busy, so introductions are paused until that ends.")
            elif self.blocked_by.get(viewer) == "away":
                reasons.append("This is something to do in person and you are away.")
            elif self.blocked_by.get(viewer) == "lapsed":
                reasons.append("The date you needed this by has passed. Update the need if it still matters.")
            if other in self.blocked_by and viewer not in self.blocked_by:
                reasons.append("The timing is not right on their side at the moment.")
            return {"action": "hold", "headline": "Not now", "reasons": reasons}
        pct = round(mine.chance_better * 100)
        weeks = f"{mine.horizon} week{'s' if mine.horizon != 1 else ''}"
        if self.action == "introduce":
            if mine.periods_left is not None:
                reasons.append(
                    "Your need has a date on it and it is close." if mine.periods_left <= 1
                    else f"Your need has a date on it, {mine.periods_left} weeks away.")
            if mine.patience == "urgent":
                reasons.append("You said this is urgent.")
            if mine.rate <= 0:
                reasons.append("Nobody new who fits this has joined recently, so there is nothing to wait for.")
            elif pct < 5:
                reasons.append(f"It is very unlikely that a stronger fit joins within {weeks}, so there is nothing to wait for.")
            elif pct < 35:
                reasons.append(f"The chance that a stronger fit joins within {weeks} is only about {pct}%, so waiting is unlikely to pay.")
            else:
                reasons.append(f"A stronger fit may well join (about {pct}% within {weeks}), but meeting this person now does not stop you meeting them later.")
            if theirs.periods_left is not None or theirs.patience == "urgent":
                reasons.append("It matters to them now too.")
            return {"action": "introduce", "headline": "Now is a good time", "reasons": reasons}
        if mine.now < mine.wait:
            lead = "You said you would rather wait for the right person. " if mine.patience == "patient" else ""
            reasons.append(f"{lead}There is about a {pct}% chance that a stronger fit joins within {weeks}.")
        if theirs.now < theirs.wait or not reasons:
            reasons.append("The timing is not right on their side yet.")
        return {"action": "wait", "headline": "Worth waiting", "reasons": reasons}


@dataclass
class Plan:
    introduce: list[tuple[Match, Decision]]
    waiting: list[tuple[Match, Decision]]
    held: list[tuple[Match, Decision]]
    selection: Selection | None = None

    def summary(self) -> dict:
        return {"introduce_now": len(self.introduce), "better_to_wait": len(self.waiting), "held": len(self.held)}


# ---- what members state ----------------------------------------------------------------------
def set_need_clock(db: Session, user_id: str, intent_id: str, *, patience: str | None = None,
                   needed_by: datetime | None = None, clear_date: bool = False) -> Intent:
    intent = db.get(Intent, intent_id)
    if intent is None or intent.user_id != user_id:
        raise TimingError("need not found")
    if patience is not None:
        if patience not in DISCOUNT:
            raise TimingError(f"patience must be one of {', '.join(DISCOUNT)}")
        intent.patience = patience
    if clear_date:
        intent.needed_by = None
    elif needed_by is not None:
        intent.needed_by = needed_by
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "need.clock", intent.id, {"patience": intent.patience, "dated": intent.needed_by is not None})
    return intent


def add_life_event(db: Session, user_id: str, kind: str, *, note: str = "", starts_at: datetime | None = None,
                   ends_at: datetime | None = None) -> LifeEvent:
    if kind not in LIFE_EVENT_KINDS:
        raise TimingError(f"unknown life event '{kind}'")
    start = starts_at or utcnow()
    if ends_at is not None and ends_at <= start:
        raise TimingError("the end must be after the start")
    if kind == "new_in_town" and ends_at is None:
        ends_at = start + timedelta(days=NEW_IN_TOWN_DAYS)
    ev = LifeEvent(user_id=user_id, kind=kind, starts_at=start, ends_at=ends_at)
    db.add(ev)
    ev.note = note[:200]  # sealed in the member's vault
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "life_event.add", ev.id, {"kind": kind})
    return ev


def remove_life_event(db: Session, user_id: str, event_id: str) -> None:
    ev = db.get(LifeEvent, event_id)
    if ev is None or ev.user_id != user_id:
        raise TimingError("life event not found")
    db.delete(ev)
    db.flush()
    audit.record(db, user_id, f"user:{user_id}", "life_event.remove", event_id)


def life_event_dict(ev: LifeEvent, now: datetime | None = None) -> dict:
    now = now or utcnow()
    return {
        "id": ev.id, "kind": ev.kind, "title": LIFE_EVENT_KINDS.get(ev.kind, ev.kind), "note": ev.note,
        "starts_at": ev.starts_at.isoformat(), "ends_at": ev.ends_at.isoformat() if ev.ends_at else None,
        "active": ev.starts_at <= now and (ev.ends_at is None or ev.ends_at > now),
    }


def life_events(db: Session, user_id: str, now: datetime | None = None) -> list[dict]:
    """A member's current and upcoming life events (past ones are dropped from the list)."""
    now = now or utcnow()
    rows = db.scalars(select(LifeEvent).where(
        LifeEvent.user_id == user_id, or_(LifeEvent.ends_at.is_(None), LifeEvent.ends_at > now)).order_by(LifeEvent.starts_at))
    return [life_event_dict(ev, now) for ev in rows]


# ---- reading the situation -------------------------------------------------------------------
def load_clocks(db: Session, now: datetime | None = None) -> dict[str, MemberClock]:
    now = now or utcnow()
    clocks: dict[str, MemberClock] = defaultdict(MemberClock)
    live = select(LifeEvent).where(LifeEvent.starts_at <= now, or_(LifeEvent.ends_at.is_(None), LifeEvent.ends_at > now))
    for ev in db.scalars(live):
        c = clocks[ev.user_id]
        if ev.kind == "busy":
            c.busy = True
            if ev.ends_at is not None and (c.busy_until is None or ev.ends_at > c.busy_until):
                c.busy_until = ev.ends_at
        elif ev.kind == "away":
            c.away = True
        elif ev.kind == "new_in_town":
            c.new_in_town = True
    for i in db.scalars(select(Intent).where(Intent.active.is_(True))):
        days = (i.needed_by - now).total_seconds() / 86400 if i.needed_by else None
        clocks[i.user_id].needs[i.kind] = NeedClock(
            i.patience if i.patience in DISCOUNT else "normal", periods_until(days), i.needed_by, days is not None and days < 0)
    return clocks


def arrival_rate(db: Session, now: datetime | None = None, weeks: int = 4) -> float:
    """New members per week over the last `weeks` weeks."""
    now = now or utcnow()
    since = now - timedelta(days=PERIOD_DAYS * weeks)
    n = db.scalar(select(func.count()).select_from(User).where(User.created_at > since, User.created_at <= now)) or 0
    return n / weeks


# ---- deciding --------------------------------------------------------------------------------
class Planner:
    """Timing decisions over one engine snapshot. Scores are computed once per member and reused."""

    def __init__(self, engine: Engine, clocks: dict[str, MemberClock] | None = None, joins_per_week: float = 0.0, *,
                 min_score: float = 0.2, per_user: int = 15, attempts: int | dict[str, int] = 3,
                 success=None, known: set[str] | None = None, available: set[str] | None = None,
                 cache: dict[str, list[Match]] | None = None, exclude: set[frozenset[str]] | None = None) -> None:
        """`attempts`: introductions each member still has patience for (one number, or per member).
        `success`: maps a Match to its chance of working out; the pair score when not given, the
        learned outcome model when there is one.
        `known` limits whose scores describe "the people who fit" (default: everyone in the
        engine); `available` limits who can be introduced right now (default: the same people).
        `cache` lets several planners over the same engine share the scored candidate lists;
        `exclude` removes pairs that must not be proposed (already introduced since the cache was built)."""
        self.engine = engine
        self.clocks = clocks or {}
        self.joins = max(0.0, joins_per_week)
        self.min_score, self.per_user = min_score, per_user
        self.attempts = attempts
        self.success = success or (lambda m: m.score)
        self.known, self.available = known, available if available is not None else known
        self.population = max(1, len(known) if known is not None else sum(1 for p in engine.profiles.values() if p.matchable))
        self._all = cache if cache is not None else {}
        self.exclude = exclude or set()
        self._wait: dict[tuple[str, str | None], tuple[list[float], float, object]] = {}

    def attempts_left(self, uid: str) -> int:
        return self.attempts if isinstance(self.attempts, int) else self.attempts.get(uid, 1)

    def clock(self, uid: str) -> MemberClock:
        return self.clocks.get(uid) or MemberClock()

    def _scored(self, uid: str) -> list[Match]:
        got = self._all.get(uid)
        if got is None:
            got = self._all[uid] = self.engine.recommend(uid, k=10**6, min_score=self.min_score)
        return got

    def candidates(self, uid: str) -> list[Match]:
        """People `uid` could be introduced to now, best first."""
        got = self._scored(uid)
        if self.available is not None:
            got = [m for m in got if m.b in self.available]
        if self.exclude:
            got = [m for m in got if frozenset((m.a, m.b)) not in self.exclude]
        return got

    def _samples(self, uid: str, kind: str | None) -> list[float]:
        """Scores of the people who fit this need: the stand-in for who will join next."""
        got = self._scored(uid)
        if self.known is not None:
            got = [m for m in got if m.b in self.known]
        samples = [self.success(m) for m in got if m.ab.intent_pair[0] == kind]
        return samples if len(samples) >= MIN_KIND_SAMPLES else [self.success(m) for m in got]

    def _side(self, uid: str, kind: str | None, p: float) -> Side:
        need = self.clock(uid).need(kind)
        disc = DISCOUNT[need.patience]
        cached = self._wait.get((uid, kind))
        if cached is None:
            samples = self._samples(uid, kind)
            # A new member fits this need with the same frequency as today's members do.
            rate = self.joins * len(samples) / self.population
            cached = self._wait[(uid, kind)] = (samples, rate, continuation(samples, rate, need.periods_left, disc, self.attempts_left(uid)))
        samples, rate, v = cached
        horizon = need.periods_left if need.periods_left is not None else LOOKAHEAD
        return Side(kind, need.patience, need.periods_left, act_now(p, v, disc), disc * float(v[-1]),
                    chance_of_better(samples, rate, p, horizon), horizon, rate)

    def decide(self, m: Match) -> Decision:
        ka, kb = m.ab.intent_pair[0], m.ba.intent_pair[0]
        p = float(self.success(m))
        sa, sb = self._side(m.a, ka, p), self._side(m.b, kb, p)
        gain = (sa.now - sa.wait) + (sb.now - sb.wait)
        blocked: dict[str, str] = {}
        in_person = ka in IN_PERSON_KINDS or kb in IN_PERSON_KINDS
        for uid, kind in ((m.a, ka), (m.b, kb)):
            c = self.clock(uid)
            if c.busy:
                blocked[uid] = "busy"
            elif c.away and in_person:
                blocked[uid] = "away"
            elif c.need(kind).lapsed:
                blocked[uid] = "lapsed"
        if blocked:
            return Decision("hold", m.score, gain, sa, sb, blocked)
        return Decision("introduce" if gain >= 0 else "wait", m.score, gain, sa, sb)

    def for_member(self, uid: str, k: int = 10) -> list[tuple[Match, Decision]]:
        return [(m, self.decide(m)) for m in self.candidates(uid)[:k]]

    def plan(self, capacity: int | dict[str, int] = 1, *, user_ids: list[str] | None = None, time_limit: float = 10.0) -> Plan:
        """Decide every candidate pair, then give limited attention to the pairs that lose most by waiting."""
        pairs: dict[frozenset[str], Match] = {}
        everyone = user_ids or (sorted(self.available) if self.available is not None else self.engine.ids)
        for uid in everyone:
            if not self.engine.profiles[uid].matchable:
                continue
            for m in self.candidates(uid)[: self.per_user]:
                key = frozenset((m.a, m.b))
                if key not in pairs or pairs[key].score < m.score:
                    pairs[key] = m
        ready: dict[frozenset[str], tuple[Match, Decision]] = {}
        waiting, held = [], []
        for key, m in pairs.items():
            d = self.decide(m)
            if d.action == "introduce":
                ready[key] = (m, d)
            elif d.action == "wait":
                waiting.append((m, d))
            else:
                held.append((m, d))
        # Objective: what acting now adds over waiting. The small constant keeps a pair with
        # nothing to lose either way (gain 0) preferable to no introduction at all.
        weights = {key: max(0.0, d.gain) + 0.01 for key, (_, d) in ready.items()}
        sel = optimize_introductions(weights, capacity, coverage_bonus=0.02, time_limit=time_limit)
        chosen = [ready[frozenset((a, b))] for a, b, _ in sel.pairs]
        chosen.sort(key=lambda t: -t[1].gain)
        return Plan(chosen, waiting, held, sel)
