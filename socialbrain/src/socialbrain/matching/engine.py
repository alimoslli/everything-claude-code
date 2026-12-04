"""Hybrid matching engine.

For an ordered pair (a, b) the engine computes the *value b offers a*:

    value = max over a's intents of
            intent_answer x (prior + evidence_of_fit) x feasibility x trust_and_path_adjustment

where evidence_of_fit is a weighted blend of the evidence features, emphasised by that intent. The pair's score is the harmonic mean of both directions, so a match that is great for one side and useless for the
other scores low. That is the "reciprocal value" requirement in mathematical form.

Nothing in the score rewards popularity, activity or time spent: the only inputs are the two
people's own profiles, their stated intents, feasibility of meeting, trust signals and
consented relationship paths.

Features (each in [0, 1], or absent when there is no evidence either way):

  interest          how much of a's interest profile b shares (soft, rare interests count more)
  music             same for music
  skill_complement  how well b's skills cover what a is seeking
  intent            do their current intents answer each other
  skill_affinity    same field (matters for mentoring and learning together)
  experience        seniority difference in the direction the intent needs
  ambition          similarity of stated goals
  project_fit       b's skills against a's projects and goals
  geo               can they realistically meet
  availability      overlapping free time
  trust             b's authenticity signals
  path              consented mutual connections, weighted by how close each side is to them
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..core.embeddings import Embedder, get_embedder
from ..core.intents import EMPHASIS, IN_PERSON_KINDS, compat
from ..core.taxonomy import get_taxonomy
from ..graph.store import CompatibilityGraph, build_graph
from ..intelligence.context import availability_overlap, geo_feasibility
from ..models import Introduction
from .profile import IntentView, PersonProfile, load_profiles

FEATURES = (
    "interest", "music", "skill_complement", "skill_affinity", "experience", "intent", "ambition", "project_fit",
    "geo", "availability", "trust", "path",
)

BASE_WEIGHTS: dict[str, float] = {
    "interest": 1.0, "music": 0.5, "skill_complement": 1.1, "skill_affinity": 1.0, "experience": 1.0, "intent": 1.0,
    "ambition": 0.4, "project_fit": 0.4, "geo": 0.7, "availability": 0.3, "trust": 0.5, "path": 0.5,
}
CORE = ("interest", "music", "skill_complement", "skill_affinity", "experience", "ambition", "project_fit")
# Emphasis applied when an intent kind does not mention a feature.
DEFAULT_EMPHASIS = {"skill_affinity": 0.15, "experience": 0.0}
SIM_FLOOR = 0.45  # below this two concepts are treated as unrelated
INTENT_GATE_FLOOR = 0.2  # share of value kept when the other person's intents do not answer
UNKNOWN_ANSWER = 0.3  # the other person stated no intent
OPEN_ANSWER = 0.5  # the receiver stated no intent
CORE_PRIOR = 0.35  # share of value granted before any evidence of fit
MISSION_FLOOR = 0.2  # share kept by a candidate who lacks what a mission explicitly asks for
FEAS_FLOOR = 0.35  # an infeasible in-person match keeps at most this share of its value
TRUST_SPAN = 0.3
PATH_BONUS = 0.35  # a warm mutual is among the strongest signals that an introduction works
MUTUAL_K = 2.0  # how fast warmth saturates: one best friend in common is most of the effect
OUT_OF_REACH = 0.3  # doing an activity together needs both people within reach of each other
# Something personal both people chose to be matched on (faith, community, ...). A lift on top
# of a match that already stands on its own: it never creates one, never removes one, and is
# never applied to hiring.
CHOSEN_BONUS = 0.25
NO_CHOSEN_KINDS = frozenset({"hire", "job"})
# Something in return. When one person stands to gain clearly more than the other (a newcomer
# asking an expert for advice), a perk offered by the one who gains more raises what the other
# gets, up to parity at most. It rebalances an exchange; it cannot buy a match that does not fit.
PERK_LIFT = 0.15
# Something new. Whoever gains more from a match nearly always knows something the other does
# not: a skill, a hobby, a kind of music. The engine looks for it among what they openly share,
# names it to both ("ask him about the piano"), and raises the other person's side a little:
# more when it is something they know well and it sits close to what the other already cares
# about. Like a perk it only closes a gap, never past parity, and it is not used for hiring.
NEW_LIFT = 0.10
NEW_DIMS = ("interest", "music", "skill")
NEW_SAME = 0.9  # this close to something they already have and it is not new to them


@dataclass
class MissionSpec:
    """A user's explicit request, which temporarily overrides their standing intents."""

    kind: str
    seeking: list[str] = field(default_factory=list)  # concept ids wanted in the other person
    focus: list[str] = field(default_factory=list)  # interest/music concepts the mission is about
    in_person: bool = False
    max_km: float | None = None
    group_size: int | None = None
    text: str = ""


@dataclass
class Direction:
    """What `receiver` gets from `giver`."""

    value: float
    features: dict[str, float]
    weights: dict[str, float]
    evidence: dict[str, list[dict]]
    intent_pair: tuple[str | None, str | None] = (None, None)
    gate: float = 1.0
    parts: dict[str, float] = field(default_factory=dict)


@dataclass
class Match:
    a: str
    b: str
    score: float
    ab: Direction  # value to a
    ba: Direction  # value to b
    distance_km: float | None = None
    in_person: bool = False
    mutuals: list[str] = field(default_factory=list)

    def feature_vector(self) -> list[float]:
        """Symmetric feature vector for learning: mean of both directions (0 when absent)."""
        return [(self.ab.features.get(f, 0.0) + self.ba.features.get(f, 0.0)) / 2 for f in FEATURES]


def reciprocal(x: float, y: float, how: str = "harmonic") -> float:
    """Combine the two directions so that a one-sided match cannot score well."""
    if x <= 0 or y <= 0:
        return 0.0
    if how == "geometric":
        return math.sqrt(x * y)
    if how == "min":
        return min(x, y)
    return 2 * x * y / (x + y)


class Engine:
    def __init__(
        self, db: Session | None = None, *, profiles: dict[str, PersonProfile] | None = None,
        graph: CompatibilityGraph | None = None, embedder: Embedder | None = None,
        weights: dict[str, float] | None = None, excluded_pairs: set[frozenset[str]] | None = None,
        aggregate: str = "harmonic",
    ) -> None:
        self.aggregate = aggregate
        self.emb = embedder or get_embedder()
        self.tax = get_taxonomy()
        self.weights = {**BASE_WEIGHTS, **(weights or {})}
        self.min_trust = get_settings().min_trust_for_matching
        if profiles is None:
            assert db is not None
            profiles = load_profiles(db, embedder=self.emb)
        self.profiles = profiles
        self.graph = graph if graph is not None else (build_graph(db) if db is not None else CompatibilityGraph())
        self.excluded = excluded_pairs if excluded_pairs is not None else (self._load_excluded(db) if db is not None else set())
        self._index()

    # ---- preparation ----------------------------------------------------------------------
    @staticmethod
    def _load_excluded(db: Session) -> set[frozenset[str]]:
        """Pairs already introduced, awaiting an answer, or declined are not suggested again."""
        return {frozenset((i.user_a, i.user_b)) for i in db.scalars(select(Introduction))}

    def _index(self) -> None:
        concepts: dict[str, int] = {}
        df: dict[str, int] = {}
        for p in self.profiles.values():
            for dim in ("interest", "music", "skill", "goal", "project"):
                for c in p.dim(dim):
                    concepts.setdefault(c, len(concepts))
                    df[c] = df.get(c, 0) + 1
            for i in p.intents:
                for c in (*i.seeking, *i.offering):
                    concepts.setdefault(c, len(concepts))
        self.cidx = concepts
        n = max(len(self.profiles), 1)
        self.idf = {c: 1.0 + math.log((n + 1) / (df.get(c, 0) + 1)) for c in concepts}
        if concepts:
            mat = np.stack([self.emb.concept(c) for c in concepts])
            sim = mat @ mat.T
            sim[sim < SIM_FLOOR] = 0.0
            np.fill_diagonal(sim, 1.0)
            self.sim = sim.astype(np.float32)
            self._cmat = mat
        else:
            self.sim = np.zeros((0, 0), dtype=np.float32)
            self._cmat = np.zeros((0, self.emb.dim))
        self.ids = list(self.profiles)
        self.pos = {u: i for i, u in enumerate(self.ids)}
        self.by_chosen: dict[str, list[int]] = {}
        for u, p in self.profiles.items():
            for c in p.chosen:
                self.by_chosen.setdefault(c, []).append(self.pos[u])
        dim = self.emb.dim
        z = np.zeros(dim)

        def stack(key: str) -> np.ndarray:
            return np.stack([self.profiles[u].vec.get(key, z) for u in self.ids]) if self.ids else np.zeros((0, dim))

        self._new_cache: dict[str, tuple] = {}
        self.M_all, self.M_skill, self.M_music, self.M_interest = stack("_all"), stack("skill"), stack("music"), stack("interest")

    def _ensure_concepts(self, cids: list[str]) -> None:
        new = [c for c in cids if c not in self.cidx]
        if not new:
            return
        for c in new:
            self.cidx[c] = len(self.cidx)
            self.idf[c] = 1.0 + math.log(len(self.profiles) + 1)
        mat = np.vstack([self._cmat, np.stack([self.emb.concept(c) for c in new])])
        sim = mat @ mat.T
        sim[sim < SIM_FLOOR] = 0.0
        np.fill_diagonal(sim, 1.0)
        self.sim, self._cmat = sim.astype(np.float32), mat

    # ---- feature primitives -----------------------------------------------------------------
    def _soft_overlap(self, a_w: dict[str, float], b_w: dict[str, float]) -> tuple[float | None, list[dict]]:
        """Share of a's (idf-weighted) items that b matches, exactly or by a related concept."""
        if not a_w or not b_w:
            return None, []
        ac, bc = list(a_w), list(b_w)
        ia = np.fromiter((self.cidx[c] for c in ac), dtype=np.int64)
        ib = np.fromiter((self.cidx[c] for c in bc), dtype=np.int64)
        wb = np.minimum(np.fromiter((b_w[c] for c in bc), dtype=np.float64), 1.0)
        m = self.sim[np.ix_(ia, ib)] * wb
        best, arg = m.max(axis=1), m.argmax(axis=1)
        wa = np.fromiter((min(a_w[c], 1.0) * self.idf[c] for c in ac), dtype=np.float64)
        total = float(wa.sum())
        if total <= 0:
            return None, []
        contrib = wa * best
        ev = [
            {"a": ac[i], "b": bc[int(arg[i])], "exact": ac[i] == bc[int(arg[i])], "w": float(contrib[i] / total)}
            for i in np.argsort(-contrib)[:6] if contrib[i] > 0
        ]
        return float(contrib.sum() / total), ev

    def _needs(self, p: PersonProfile, intents: list[IntentView]) -> list[str]:
        needs: list[str] = []
        for i in intents:
            for c in i.seeking:
                if c not in needs:
                    needs.append(c)
        if not needs and any(i.kind in ("cofounder", "collaborator") for i in intents):
            # Nothing stated: assume skills that complement the person's own strongest ones.
            own = sorted(p.weights("skill").items(), key=lambda t: -t[1])[:4]
            for c, _ in own:
                for comp in sorted(self.tax.complements.get(c, ())):
                    if comp not in p.dim("skill") and comp not in needs:
                        needs.append(comp)
            self._ensure_concepts(needs)
        return needs

    def _coverage(self, needs: list[str], giver: PersonProfile) -> tuple[float | None, list[dict]]:
        if not needs:
            return None, []
        have = dict(giver.weights("skill"))
        for i in giver.intents:
            for c in i.offering:
                have[c] = max(have.get(c, 0.0), 1.0)
        if not have:
            return 0.0, []
        hc = list(have)
        self._ensure_concepts(needs + hc)
        m = self.sim[np.ix_([self.cidx[c] for c in needs], [self.cidx[c] for c in hc])] * np.minimum(
            np.array([have[c] for c in hc]), 1.0
        )
        best, arg = m.max(axis=1), m.argmax(axis=1)
        ev = [
            {"a": needs[i], "b": hc[int(arg[i])], "exact": needs[i] == hc[int(arg[i])], "w": float(best[i] / len(needs))}
            for i in np.argsort(-best)[:6] if best[i] > 0
        ]
        return float(best.mean()), ev

    @staticmethod
    def _cos(u: np.ndarray, v: np.ndarray) -> float | None:
        if not u.any() or not v.any():
            return None
        return float(max(0.0, u @ v))

    # ---- one direction ------------------------------------------------------------------------
    def _direction(
        self, a: PersonProfile, b: PersonProfile, a_intents: list[IntentView], b_intents: list[IntentView],
        shared: dict, focus: list[str] | None = None, explicit: bool = False,
    ) -> Direction:
        """Value b offers a. Each of a's intents is judged on its own terms and the best one wins:
        a person looking for both a cofounder and a climbing partner should see a great climbing
        partner as exactly that, not as a mediocre average of the two."""
        base: dict[str, float] = {}
        ev: dict[str, list[dict]] = {}

        a_int, a_mus = a.weights("interest"), a.weights("music")
        if focus:
            self._ensure_concepts(focus)
            keep = set(focus)
            is_music = {c: (self.tax.get(c) is not None and self.tax.get(c).dimension == "music") for c in focus}
            a_int = {c: w for c, w in a_int.items() if c in keep} or {c: 1.0 for c in focus if not is_music[c]}
            a_mus = {c: w for c, w in a_mus.items() if c in keep} or {c: 1.0 for c in focus if is_music[c]} or a_mus
        for name, aw, bw in (
            ("interest", a_int, b.weights("interest")), ("music", a_mus, b.weights("music")),
            ("skill_affinity", a.weights("skill"), b.weights("skill")), ("ambition", a.weights("goal"), b.weights("goal")),
        ):
            v, e = self._soft_overlap(aw, bw)
            if v is not None:
                base[name], ev[name] = v, e
        need_vec = a.vec["project"] + a.vec["goal"]
        nrm = float(np.linalg.norm(need_vec))
        if nrm > 0 and b.vec["skill"].any():
            base["project_fit"] = float(max(0.0, (need_vec / nrm) @ b.vec["skill"]))
        if a.seniority is not None and b.seniority is not None:
            base["_gap"] = float(b.seniority - a.seniority)
        base.update(geo=shared["geo"], availability=shared["availability"], trust=b.trust, path=shared["path"])
        ev["availability"] = [{"slots": shared["slots"]}]
        adjust = (1.0 - TRUST_SPAN + TRUST_SPAN * b.trust) * (1.0 + PATH_BONUS * shared["path"])

        best: Direction | None = None
        for ia in a_intents or [None]:
            kind = ia.kind if ia else None
            f = {k: v for k, v in base.items() if not k.startswith("_")}
            e_local = dict(ev)
            if ia is not None:
                answer, other = 0.0, None
                for ib in b_intents:
                    c = compat(kind, ib.kind)
                    if c > answer:
                        answer, other = c, ib.kind
                if not b_intents:
                    answer = UNKNOWN_ANSWER  # their openness is unknown, not absent
                f["intent"] = answer
                e_local["intent"] = [{"a": kind, "b": other, "w": answer}]
                if kind == "job":
                    # a job seeker is valuable to someone whose needs they cover
                    hirers = [ib for ib in b_intents if ib.kind in ("hire", "cofounder")]
                    v, e = self._coverage(self._needs(b, hirers), a) if hirers else (None, [])
                else:
                    v, e = self._coverage(self._needs(a, [ia]), b)
                if v is not None:
                    f["skill_complement"], e_local["skill_complement"] = v, e
                if "_gap" in base and kind in ("mentor", "mentee", "advice", "helper"):
                    gap = base["_gap"] if kind in ("mentor", "advice") else -base["_gap"]
                    f["experience"] = 1.0 if gap > 0 else (0.35 if gap == 0 else 0.1)
            else:
                answer = OPEN_ANSWER if b_intents else UNKNOWN_ANSWER
            emphasis = EMPHASIS.get(kind or "", {})
            w = {k: self.weights[k] * emphasis.get(k, DEFAULT_EMPHASIS.get(k, 1.0)) for k in f}
            core_w = sum(w[k] for k in CORE if k in f)
            core = sum(w[k] * f[k] for k in CORE if k in f) / core_w if core_w > 0 else 0.0
            # Profiles are partial: a person who answers the intent keeps a prior share of the
            # value even where evidence of fit is missing. Absence of evidence is not a "no".
            fit = CORE_PRIOR + (1.0 - CORE_PRIOR) * core
            if explicit:
                # A mission names what it is about. People who do not have the requested skill
                # or share the named interest are not what was asked for, whatever else fits.
                if ia is not None and ia.seeking:
                    fit *= MISSION_FLOOR + (1.0 - MISSION_FLOOR) * f.get("skill_complement", 0.0)
                if focus:
                    on_topic = max(f.get("interest", 0.0), f.get("music", 0.0))
                    fit *= MISSION_FLOOR + (1.0 - MISSION_FLOOR) * on_topic
            gate = INTENT_GATE_FLOOR + (1.0 - INTENT_GATE_FLOOR) * answer
            fw = w["geo"] + w["availability"]
            feas = (w["geo"] * f["geo"] + w["availability"] * f["availability"]) / fw if fw > 0 else 1.0
            importance = min(1.0, emphasis.get("geo", 1.0))
            floor = 1.0 - (1.0 - FEAS_FLOOR) * importance
            feasibility = floor + (1.0 - floor) * feas
            if kind == "activity_partner" and not shared.get("in_person", True):
                feasibility *= OUT_OF_REACH  # an activity cannot be done remotely
            value = gate * fit * feasibility * adjust
            if shared.get("chosen") and kind not in NO_CHOSEN_KINDS:
                value *= 1.0 + CHOSEN_BONUS
                e_local["chosen"] = [{"concept": c, "label": lab} for c, lab in sorted(shared["chosen"].items())]
            value = min(1.0, value)
            if best is None or value > best.value:
                best = Direction(
                    round(value, 5), f, w, e_local, (kind, e_local.get("intent", [{}])[0].get("b")), gate,
                    {"core": core, "fit": fit, "feasibility": feasibility, "adjust": adjust},
                )
        assert best is not None
        return best

    def _something_new(self, receiver: PersonProfile, giver: PersonProfile) -> list[dict]:
        """What `giver` could teach or show `receiver`: things giver states and shares openly that
        receiver does not have. Ranked by how well giver knows each (`depth`) and how close it is
        to something receiver already cares about (`near`); at most three."""
        cache = self._new_cache
        if receiver.id not in cache:
            cache[receiver.id] = self._new_index(receiver)
        if giver.id not in cache:
            cache[giver.id] = self._new_index(giver)
        have, have_idx, have_labels, _ = cache[receiver.id]
        offers = cache[giver.id][3]
        out: list[dict] = []
        for concept, label, dim, depth, idx in offers:
            if concept in have:
                continue
            near, close_to = 0.0, ""
            if have_idx.size:
                row = self.sim[idx, have_idx]
                j = int(row.argmax())
                near, close_to = float(row[j]), have_labels[j]
                if near >= NEW_SAME:
                    continue  # as good as something they already have
            out.append({"concept": concept, "label": label, "dimension": dim, "depth": round(depth, 3),
                        "near": round(near, 3), "close_to": close_to if near > 0 else "",
                        "strength": round(depth * (0.5 + 0.5 * min(1.0, near / NEW_SAME)), 4)})
        out.sort(key=lambda x: (-x["strength"], x["label"]))
        return out[:3]

    def _new_index(self, p: PersonProfile) -> tuple[set[str], np.ndarray, list[str], list[tuple]]:
        have: set[str] = set()
        idx: list[int] = []
        labels: list[str] = []
        offers: list[tuple] = []
        for dim in NEW_DIMS:
            for c, it in p.dim(dim).items():
                have.add(c)
                if c in self.cidx:
                    idx.append(self.cidx[c])
                    labels.append(it.label)
                    known = it.status in ("verified", "user_provided") and not it.pending
                    if known and it.shareable and not self.tax.is_sensitive(c, it.label):
                        depth = min(1.0, it.weight) * (1.0 if it.status == "verified" else 0.85)
                        if dim == "skill" and p.seniority == 2:
                            depth = min(1.0, depth * 1.15)  # a senior person's own field
                        offers.append((c, it.label, dim, depth, self.cidx[c]))
        return have, np.asarray(idx, dtype=np.int64), labels, offers

    # ---- pairs ----------------------------------------------------------------------------------
    def eligible(self, a: PersonProfile, b: PersonProfile) -> bool:
        return (
            a.id != b.id and b.matchable and a.matchable and b.trust >= self.min_trust
            and not self.graph.blocked(a.id, b.id) and not self.graph.connected(a.id, b.id)
            and frozenset((a.id, b.id)) not in self.excluded
        )

    def score_pair(self, a_id: str, b_id: str, mission: MissionSpec | None = None) -> Match:
        a, b = self.profiles[a_id], self.profiles[b_id]
        a_intents = [IntentView(mission.kind, list(mission.seeking))] if mission else a.intents
        a_max = mission.max_km if mission and mission.max_km else a.max_km
        geo, dist, in_person = geo_feasibility(a.loc, b.loc, a_max, b.max_km, a.remote_ok, b.remote_ok)
        avail, slots = availability_overlap(a.availability, b.availability)
        warm = self.graph.warm_mutuals(a_id, b_id)
        mutuals = [x for x, _ in warm]
        chosen = {c: a.chosen[c] for c in a.chosen.keys() & b.chosen.keys()}
        path = 1.0 - math.exp(-MUTUAL_K * sum(w for _, w in warm))
        shared = {"geo": geo, "availability": avail, "slots": slots, "path": path, "in_person": in_person, "chosen": chosen}
        ab = self._direction(a, b, a_intents, b.intents, shared, mission.focus if mission else None, explicit=mission is not None)
        ba = self._direction(b, a, b.intents, a_intents, shared)
        # ...and only for an exchange of help. Company is not something to pay for: when the one
        # who gains more is looking for a friend or someone to do things with, a perk does nothing.
        if a.perks and ab.value > ba.value and ab.intent_pair[0] not in IN_PERSON_KINDS:
            ba.value = round(min(ab.value, ba.value * (1.0 + PERK_LIFT)), 5)
            ba.evidence["perk"] = [{"label": x} for x in a.perks[:3]]
        elif b.perks and ba.value > ab.value and ba.intent_pair[0] not in IN_PERSON_KINDS:
            ab.value = round(min(ba.value, ab.value * (1.0 + PERK_LIFT)), 5)
            ab.evidence["perk"] = [{"label": x} for x in b.perks[:3]]
        # ...and there is nearly always something new the one who gains more can show the other
        hiring = NO_CHOSEN_KINDS & {*ab.intent_pair, *ba.intent_pair}
        if ab.value != ba.value and not hiring:
            (low, low_p), (high, high_p) = sorted(((ab, a), (ba, b)), key=lambda t: t[0].value)
            new = self._something_new(low_p, high_p)
            if new:
                low.evidence["new"] = new
                low.value = round(min(high.value, low.value * (1.0 + NEW_LIFT * new[0]["strength"])), 5)
        s = reciprocal(ab.value, ba.value, self.aggregate)
        return Match(a_id, b_id, round(s, 5), ab, ba, dist, in_person, mutuals)

    def shortlist(self, a_id: str, k: int = 120, mission: MissionSpec | None = None) -> list[str]:
        """Cheap candidate generation before full scoring: nearest by overall profile, by what
        a needs, by music, plus second-degree connections and intent-compatible people."""
        a = self.profiles[a_id]
        i = self.pos[a_id]
        picks: set[int] = set()

        def top(scores: np.ndarray, n: int) -> None:
            if scores.size:
                n = min(n, scores.size)
                picks.update(int(j) for j in np.argpartition(-scores, n - 1)[:n])

        top(self.M_all @ self.M_all[i], k)
        top(self.M_interest @ self.M_interest[i], k // 2)
        top(self.M_music @ self.M_music[i], k // 3)
        intents = [IntentView(mission.kind, list(mission.seeking))] if mission else a.intents
        needs = self._needs(a, intents)
        if needs:
            nv = np.sum([self.emb.concept(c) for c in needs], axis=0)
            top(self.M_skill @ (nv / (np.linalg.norm(nv) or 1.0)), k)
        if mission and mission.focus:
            fv = np.sum([self.emb.concept(c) for c in mission.focus], axis=0)
            top(self.M_all @ (fv / (np.linalg.norm(fv) or 1.0)), k)
        kinds = {x.kind for x in intents}
        if kinds:
            base = self.M_all @ self.M_all[i]
            compat_idx = [
                self.pos[p.id] for p in self.profiles.values()
                if any(compat(ka, ib.kind) >= 0.7 for ka in kinds for ib in p.intents)
            ]
            if compat_idx:
                arr = np.array(compat_idx)
                order = arr[np.argsort(-base[arr])[: k]]
                picks.update(int(j) for j in order)
        for y in self.graph.second_degree(a_id):
            if y in self.pos:
                picks.add(self.pos[y])
        for c in a.chosen:  # people who chose the same thing are always worth scoring
            picks.update(self.by_chosen.get(c, ()))
        picks.discard(i)
        return [self.ids[j] for j in picks]

    def recommend(
        self, a_id: str, k: int = 10, mission: MissionSpec | None = None, *, candidates: list[str] | None = None,
        min_score: float = 0.0,
    ) -> list[Match]:
        a = self.profiles.get(a_id)
        if a is None:
            return []
        pool = candidates if candidates is not None else self.shortlist(a_id, mission=mission)
        out = []
        need_in_person = bool(mission and (mission.in_person or mission.kind in IN_PERSON_KINDS and not a.remote_ok))
        for b_id in pool:
            b = self.profiles.get(b_id)
            if b is None or not self.eligible(a, b):
                continue
            m = self.score_pair(a_id, b_id, mission)
            if need_in_person and not m.in_person:
                continue
            if m.score >= min_score:
                out.append(m)
        out.sort(key=lambda m: (-m.score, m.b))
        return out[:k]

    def candidate_pairs(self, per_user: int = 15, min_score: float = 0.2, user_ids: list[str] | None = None) -> dict[frozenset[str], Match]:
        """Scored pairs for global optimisation: each person's top candidates, deduplicated."""
        pairs: dict[frozenset[str], Match] = {}
        for uid in user_ids or self.ids:
            if not self.profiles[uid].matchable:
                continue
            for m in self.recommend(uid, k=per_user, min_score=min_score):
                key = frozenset((m.a, m.b))
                if key not in pairs or pairs[key].score < m.score:
                    pairs[key] = m
        return pairs
