"""Intelligence Missions: a user's request, carried out by specialised agents.

Pipeline (each line is one agent using only its own tools, through the orchestrator):

  Memory        recall what the user asked us to remember and earlier missions
  Identity      read the profile, turn the request into a mission spec, note profile gaps
  Integration   check which sources feed the relevant capabilities; report degradation
  Interest /    work out what the mission is about (focus interests) or what is needed
  Professional  (skills sought), filling gaps from the user's own profile
  Relationship  summarise the user's network and consented paths
  Matching      search for reciprocal matches for this mission
  Trust         screen candidates on authenticity signals
  Optimization  choose a diverse set, or solve for the best group
  Introduction  draft each introduction and request the user's approval to send it
  Coordination  suggest when and how the people could meet
  Memory        store a short, user-visible record of the mission

Agents propose; the user approves. No other person is contacted until the user approves the
specific introduction, and that person then decides privately whether to accept.
"""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core import places
from ..core.intents import IN_PERSON_KINDS, INTENT_KINDS
from ..core.taxonomy import get_taxonomy, sensitive_categories
from ..identity import service as identity
from ..integrations.service import IntegrationService
from ..introductions import service as intros
from ..matching.engine import Engine, Match, MissionSpec
from ..matching.explain import explain
from ..matching.narrow import narrow
from ..matching.optimize import form_group
from ..matching.within import among_known
from ..models import AgentAction, ApprovalRequest, MemoryItem, Mission, TieCloseness, User, utcnow
from ..privacy import audit, consent
from .llm import asks_for_romance, get_llm
from .orchestrator import Orchestrator, Tool

AGENTS = {
    "memory": "Remembers what you asked it to, and shows you everything it holds.",
    "identity": "Maintains your native profile and proposes updates for your approval.",
    "integration": "Looks after connected sources: freshness, permissions, health.",
    "interest": "Understands interests, music and activities.",
    "professional": "Understands skills, projects, goals and complementary capabilities.",
    "relationship": "Maps your network and finds consented introduction paths.",
    "matching": "Searches for people where the value runs both ways.",
    "trust": "Checks authenticity and safety signals.",
    "optimization": "Chooses the best set of introductions or the best group.",
    "introduction": "Drafts introductions. Sends nothing without your approval.",
    "coordination": "Suggests when and how to meet once both people agree.",
}

CAPABILITY_FOR_KIND = {
    "music_buddy": ["music"], "activity_partner": ["interest"], "friend": ["interest", "music"],
    "cofounder": ["skill", "project"], "collaborator": ["skill", "project"], "mentor": ["skill", "profession"],
    "mentee": ["skill", "profession"], "hire": ["skill"], "job": ["skill", "profession"], "advice": ["skill"],
    "helper": ["skill"], "study_group": ["skill", "interest"],
}


RELEVANCE_FLOOR = 0.12  # below this a mission result is noise
RELEVANCE_SHARE = 0.4  # ... and so is anything far behind the best answer


def _person(u: User | None) -> dict:
    if u is None:
        return {}
    return {"id": u.id, "display_name": u.display_name, "headline": u.headline, "city": u.city, "is_synthetic": u.is_synthetic,
            **places.pin(u.city)}


class MissionRunner:
    def __init__(self, db: Session, user: User, engine: Engine | None = None) -> None:
        self.db, self.user = db, user
        self._engine = engine
        self.orch = Orchestrator(db, user)
        self._register()

    @property
    def engine(self) -> Engine:
        if self._engine is None:
            self._engine = Engine(self.db)
        return self._engine

    # ---- tools ------------------------------------------------------------------------------
    def _register(self) -> None:
        o, db, user = self.orch, self.db, self.user
        tax = get_taxonomy()

        def recall() -> list[dict]:
            rows = db.scalars(select(MemoryItem).where(MemoryItem.user_id == user.id).order_by(MemoryItem.created_at.desc()).limit(20))
            return [{"kind": m.kind, "text": m.text} for m in rows]

        def remember(kind: str, text: str) -> str:
            m = MemoryItem(user_id=user.id, kind=kind, source="agent:memory")
            db.add(m)
            m.text = text[:500]
            db.flush()
            return m.id

        def read_profile() -> dict:
            return identity.get_profile_view(db, user)

        def parse(text: str) -> dict:
            return get_llm().parse_mission(text)

        def capability_report() -> dict:
            return IntegrationService(db).capability_report(user)

        def network_summary() -> dict:
            g = self.engine.graph
            return {
                "direct": len(g.neighbors(user.id)), "second_degree": len(g.second_degree(user.id)),
                "path_discovery": consent.allowed(db, user.id, "feature:path_discovery"),
            }

        def find_paths(target: str) -> list[dict]:
            return [
                {"via": [self.engine.profiles[x].name for x in p.bridges if x in self.engine.profiles], "hops": p.hops, "strength": p.strength}
                for p in self.engine.graph.introduction_paths(user.id, target, max_hops=3, k=2)
            ]

        def search(spec: MissionSpec, k: int) -> list[Match]:
            return self.engine.recommend(user.id, k=k, mission=spec)

        def screen(matches: list[Match]) -> list[Match]:
            return [m for m in matches if self.engine.profiles[m.b].trust >= self.engine.min_trust]

        def select_diverse(matches: list[Match], k: int) -> list[Match]:
            """Greedy maximal-marginal-relevance: avoid k near-identical suggestions, and skip
            people who already have as many open introductions as they can handle."""
            chosen: list[Match] = []
            pool = [m for m in matches if intros.open_count(db, m.b) < 9]
            while pool and len(chosen) < k:
                def gain(m: Match) -> float:
                    if not chosen:
                        return m.score
                    v = self.engine.profiles[m.b].all_vec
                    sim = max(float(v @ self.engine.profiles[c.b].all_vec) for c in chosen)
                    return m.score - 0.15 * max(0.0, sim)
                best = max(pool, key=gain)
                chosen.append(best)
                pool.remove(best)
            return chosen

        def group(spec: MissionSpec, matches: list[Match], size: int):
            cands = [m.b for m in matches[:14]]
            if len(cands) < size - 1:
                size = len(cands) + 1
            seed_score = {m.b: m.score for m in matches}

            def pair(a: str, b: str) -> float:
                if a == user.id:
                    return seed_score.get(b, 0.0)
                if b == user.id:
                    return seed_score.get(a, 0.0)
                other = MissionSpec(spec.kind, list(spec.seeking), list(spec.focus), spec.in_person)
                return self.engine.score_pair(a, b, other).score

            prof = self.engine.profiles
            return form_group(
                user.id, cands, size, pair, skills={c: set(prof[c].dim("skill")) for c in [user.id, *cands]},
                required_skills=list(spec.seeking), availability={c: prof[c].availability for c in [user.id, *cands]},
                prefer_common_slot=spec.in_person, time_limit=6.0,
            )

        def draft(match: Match) -> dict:
            return explain(self.engine, match, user.id)

        def meeting(match: Match) -> dict:
            me, other = self.engine.profiles[match.a], self.engine.profiles[match.b]
            slots = sorted(me.availability & other.availability)
            if match.in_person:
                how = f"In person in {me.city}" if me.city and me.city == other.city else "In person"
            else:
                how = "Video call" if me.remote_ok and other.remote_ok else "To be agreed (you are in different places)"
            return {"how": how, "slots": [s.replace("_", " ") for s in slots[:3]], "distance_km": round(match.distance_km) if match.distance_km is not None else None}

        for t in (
            Tool("memory.recall", recall, "Read stored memory", summarize=lambda r: f"{len(r)} items recalled"),
            Tool("memory.store", remember, "Store a memory item", summarize=lambda r: "stored"),
            Tool("identity.read_profile", read_profile, "Read the user's own profile", ("feature:agent_missions",), summarize=lambda r: f"profile {int(r['completeness'] * 100)}% complete"),
            Tool("identity.parse_request", parse, "Interpret the request", summarize=lambda r: f"kind={r['kind']}, group={r['group_size']}"),
            Tool("integration.capability_report", capability_report, "Check data sources", summarize=lambda r: ", ".join(f"{k}: degraded" for k, v in r.items() if v["degraded"]) or "all sources healthy"),
            Tool("graph.network_summary", network_summary, "Summarise the user's network", ("feature:agent_missions",), summarize=lambda r: f"{r['direct']} direct, {r['second_degree']} second-degree"),
            Tool("graph.find_paths", find_paths, "Find consented introduction paths", ("feature:path_discovery",), summarize=lambda r: f"{len(r)} path(s)"),
            Tool("matching.search", search, "Search for reciprocal matches", ("feature:matching",), summarize=lambda r: f"{len(r)} candidates scored"),
            Tool("trust.screen", screen, "Screen candidates on trust signals", summarize=lambda r: f"{len(r)} passed"),
            Tool("optimize.select", select_diverse, "Choose a diverse set", summarize=lambda r: f"{len(r)} selected"),
            Tool("optimize.form_group", group, "Solve for the best group", summarize=lambda r: f"group of {len(r.members)} ({r.status})"),
            Tool("introduction.draft", draft, "Draft an introduction", summarize=lambda r: r["headline"]),
            Tool("introduction.send", lambda **_: None, "Send an introduction request to another member", ("feature:matching",), external=True),
            Tool("coordination.suggest_meeting", meeting, "Suggest how to meet", summarize=lambda r: r["how"]),
        ):
            o.register(t)
        o.grant("memory", "memory.recall", "memory.store")
        o.grant("identity", "identity.read_profile", "identity.parse_request")
        o.grant("integration", "integration.capability_report")
        o.grant("interest", "identity.read_profile")
        o.grant("professional", "identity.read_profile")
        o.grant("relationship", "graph.network_summary", "graph.find_paths")
        o.grant("matching", "matching.search")
        o.grant("trust", "trust.screen")
        o.grant("optimization", "optimize.select", "optimize.form_group")
        o.grant("introduction", "introduction.draft", "introduction.send")
        o.grant("coordination", "coordination.suggest_meeting")
        self.tax = tax

    # ---- run ----------------------------------------------------------------------------------
    def run(self, text: str, k: int = 5) -> Mission:
        db, user, o, tax = self.db, self.user, self.orch, self.tax
        mission = Mission(user_id=user.id, status="running")
        db.add(mission)
        mission.text = text.strip()  # sealed in the member's vault
        db.flush()
        o.mission_id = mission.id
        notes: list[str] = []
        result: dict = {"matches": [], "group": None, "notes": notes, "degraded": []}

        def finish(status: str) -> Mission:
            mission.status, mission.result, mission.finished_at = status, result, utcnow()
            db.flush()
            return mission

        if not consent.allowed(db, user.id, "feature:agent_missions"):
            notes.append("Agent missions are switched off in your privacy settings.")
            return finish("blocked")

        if asks_for_romance(text):
            notes.append("Romantic introductions are not switched on yet. They will be something both people choose to turn on, "
                         "never the default. Nothing was searched and nobody was told.")
            return finish("not_offered")

        o.call("memory", "memory.recall")
        profile = o.call("identity", "identity.read_profile").value or {}
        parsed = o.call("identity", "identity.parse_request", text=text).value or {"kind": "friend", "seeking": [], "focus": [], "in_person": False, "group_size": None}
        kind = parsed["kind"] if parsed.get("kind") in INTENT_KINDS else "friend"

        # Interest / Professional agents: ground the request in the taxonomy and the profile.
        attrs = profile.get("attributes", {})
        seeking = [tax.canonical(s, "skill")[0] for s in parsed.get("seeking", [])]
        focus = [tax.canonical(s, "interest")[0] for s in parsed.get("focus", [])]
        # A request is never turned into a filter on something personal. "Other Muslim founders"
        # searches for founders; people who chose the same thing as the member rank higher on
        # their own, through the profile item both of them confirmed.
        personal = [c for c in (*seeking, *focus) if tax.is_sensitive(c, tax.label(c))]
        seeking = [c for c in seeking if c not in personal]
        focus = [c for c in focus if c not in personal]
        if personal or sensitive_categories(text):
            notes.append("To be matched on something personal, add it to your profile under 'Things I choose to be matched on'. "
                         "People who chose the same will then rank higher; it is never used to filter anyone out.")
        if kind in ("activity_partner", "friend", "music_buddy", "study_group"):
            o.call("interest", "identity.read_profile")
            dim = "music" if kind == "music_buddy" else "interest"
            if not focus and kind in ("activity_partner", "music_buddy"):
                mine = [a["concept"] for a in attrs.get(dim, []) if a["review"] != "pending"]
                if kind == "activity_partner" and "sport" in text.lower():
                    mine = [c for c in mine if (tax.get(c) and tax.get(c).parent == "interest:sports")]
                    if not mine:
                        mine = ["interest:sports"]
                        notes.append("You have not listed any sports, so this looks for people into sports in general. Name a sport to sharpen it.")
                focus = list(dict.fromkeys(mine))[:8]
                if not focus:
                    notes.append(f"Your profile has no {dim} items yet, so this search is broad. Add a few to sharpen it.")
        else:
            o.call("professional", "identity.read_profile")
            if not seeking and kind in ("cofounder", "collaborator", "hire", "advice") and not attrs.get("skill"):
                notes.append("You have not listed skills or said what skills you are looking for. Results rely on intent and goals only.")
        spec = MissionSpec(
            kind=kind, seeking=seeking, focus=focus, in_person=bool(parsed.get("in_person")) or kind in IN_PERSON_KINDS and not user.remote_ok,
            group_size=parsed.get("group_size"), text=text,
        )
        mission.spec = {
            "kind": kind, "title": INTENT_KINDS[kind], "seeking": [tax.label(c) for c in seeking], "focus": [tax.label(c) for c in focus],
            "in_person": spec.in_person, "group_size": spec.group_size, "interpreted_by": get_llm().name,
        }

        # Where, and whether to look among people you know, new people, or both (the default).
        place = places.parse_place(text)
        if place and place["kind"] == "unknown":
            notes.append(f"I do not know where {place['name']} is yet, so this searches everywhere.")
            place = None
        if place:
            mission.spec["place"] = place["name"]
        low = text.lower()
        known_only = bool(KNOWN_ONLY.search(low))
        new_only = bool(NEW_ONLY.search(low)) and not known_only
        mission.spec["scope"] = "known" if known_only else "new" if new_only else "both"
        if not new_only:
            o.call("relationship", "graph.network_summary")
            levels = {c.other_id: c.level for c in db.scalars(select(TieCloseness).where(TieCloseness.user_id == user.id))}
            result["known"] = [
                {"person": _person(db.get(User, r["id"])), "has": r["labels"], "your_level": levels.get(r["id"])}
                for r in among_known(self.engine, user.id, spec, place) if db.get(User, r["id"]) is not None
            ]
            if known_only:
                if not result["known"]:
                    notes.append("Nobody you know answers this yet. Ask again without 'my connections' to look for someone new.")
                return finish("done")

        caps = o.call("integration", "integration.capability_report").value or {}
        for cap in CAPABILITY_FOR_KIND.get(kind, []):
            info = caps.get(cap)
            if info and info["degraded"]:
                result["degraded"].append({"capability": cap, "lost_sources": info["lost_sources"]})
                notes.append(f"Some {cap} sources are unavailable ({', '.join(info['lost_sources'])}). Continuing with what remains.")

        net = o.call("relationship", "graph.network_summary").value or {}
        search = o.call("matching", "matching.search", spec=spec, k=30)
        if search.outcome == "denied":
            notes.append("Matching is switched off in your privacy settings, so no search was run.")
            return finish("blocked")
        if not search.ok:
            notes.append("The search failed and was stopped. Nothing was sent to anyone.")
            return finish("failed")
        screened = o.call("trust", "trust.screen", matches=search.value).value or []
        if place:
            screened = [m for m in screened if places.matches(place, self.engine.profiles[m.b].city)]
        result["narrowing"] = narrow(self.engine, user.id, spec)  # the same search, as counts to show
        # Keep only people who are a real answer to this request. A mission that names a skill
        # or a topic should return fewer people rather than pad the list with weak ones.
        if screened:
            bar = max(RELEVANCE_FLOOR, RELEVANCE_SHARE * screened[0].score)
            relevant = [m for m in screened if m.score >= bar]
            if len(relevant) < len(screened) and len(relevant) < (spec.group_size or k):
                notes.append(f"Only {len(relevant)} {'person fits' if len(relevant) == 1 else 'people fit'} this request well right now, so the list is short on purpose.")
            screened = relevant
        if not screened:
            notes.append("No suitable people found yet for this mission. It will find more as the network grows.")
            o.call("memory", "memory.store", kind="mission", text=f"Mission '{text[:120]}': no matches yet.")
            return finish("done")

        chosen: list[Match]
        if spec.group_size and spec.group_size > 2:
            g = o.call("optimization", "optimize.form_group", spec=spec, matches=screened, size=spec.group_size).value
            members = [m for m in g.members if m != user.id]
            by_id = {m.b: m for m in screened}
            chosen = [by_id[m] for m in members if m in by_id]
            result["group"] = {
                "size": len(g.members), "status": g.status, "pair_value": round(g.pair_value, 3),
                "covered_skills": [tax.label(s) for s in g.covered_skills], "common_slots": [s.replace("_", " ") for s in g.common_slots],
                "members": [_person(db.get(User, m)) for m in members],
            }
            if g.status == "no_common_slot":
                notes.append("No free time slot on record suits everyone in the best group, so you will need to agree a time.")
            if len(g.members) < spec.group_size:
                notes.append(f"You asked for a group of {spec.group_size}; a group of {len(g.members)} is the best available now.")
        else:
            chosen = o.call("optimization", "optimize.select", matches=screened, k=k).value or []

        use_paths = bool(net.get("path_discovery"))
        for m in chosen:
            exp = o.call("introduction", "introduction.draft", match=m).value
            meet = o.call("coordination", "coordination.suggest_meeting", match=m).value
            paths = []
            if use_paths:
                r = o.call("relationship", "graph.find_paths", target=m.b)
                paths = r.value or [] if r.ok else []
            other = db.get(User, m.b)
            ask = o.call(
                "introduction", "introduction.send", candidate_id=m.b, mission_id=mission.id,
                _summary=f"Ask {other.display_name} for an introduction ({exp['headline'].lower()})",
            )
            through = [self.engine.profiles[x].name for x in m.mutuals[:2] if x in self.engine.profiles]
            result["matches"].append({
                "through": through,
                "candidate": _person(other), "score": round(m.score, 3), "explanation": exp, "meeting": meet, "paths": paths,
                "approval_id": ask.approval_id, "note": get_llm().intro_note({"summary": exp["summary"], "meeting": f"Suggested: {meet['how'].lower()}." if meet else ""}),
            })
        if not use_paths:
            notes.append("Introduction paths through mutual connections are off. Turn on path discovery in privacy settings to use them.")
        o.call("memory", "memory.store", kind="mission", text=f"Mission '{text[:120]}' ({INTENT_KINDS[kind].lower()}): {len(chosen)} suggestions.")
        return finish("awaiting_approval" if chosen else "done")


KNOWN_ONLY = re.compile(r"\b(in|among|from|of) my (connections|friends|network|people|contacts)\b|\bpeople i (already )?know\b"
                        r"|\bsomeone i (already )?know\b|\bwho do i know\b|\banyone i know\b|\bfriends? of mine\b")
NEW_ONLY = re.compile(r"\bnew (connection|people|person|friend|contact)s?\b|\bsomeone new\b|\bsomebody new\b|\bi do(n'?| no)t know (yet|already)?\b")


def trace(db: Session, mission_id: str) -> list[dict]:
    rows = db.scalars(select(AgentAction).where(AgentAction.mission_id == mission_id).order_by(AgentAction.step))
    return [{"step": a.step, "agent": a.agent, "tool": a.tool, "outcome": a.outcome, "summary": a.summary} for a in rows]


def mission_dict(db: Session, m: Mission, with_trace: bool = True) -> dict:
    d = {
        "id": m.id, "text": m.text, "spec": m.spec, "status": m.status, "result": m.result,
        "created_at": m.created_at.isoformat(), "finished_at": m.finished_at.isoformat() if m.finished_at else None,
    }
    if with_trace:
        d["trace"] = trace(db, m.id)
    # reflect current approval state
    states = {a.id: a.status for a in db.scalars(select(ApprovalRequest).where(ApprovalRequest.mission_id == m.id))}
    for match in d["result"].get("matches", []):
        match["approval_status"] = states.get(match.get("approval_id"), "none")
    return d


def decide_approval(db: Session, user: User, approval_id: str, approve: bool, engine: Engine | None = None) -> dict:
    """The user's decision on something an agent wants to do on their behalf."""
    req = db.get(ApprovalRequest, approval_id)
    if req is None or req.user_id != user.id:
        raise ValueError("approval request not found")
    if req.status != "pending":
        raise ValueError("this request was already decided")
    req.status, req.decided_at = ("approved" if approve else "rejected"), utcnow()
    out: dict = {"id": req.id, "status": req.status}
    if approve and req.action == "introduction.send":
        consent.require(db, user.id, "feature:matching")
        engine = engine or Engine(db)
        cand = req.payload["candidate_id"]
        if cand not in engine.profiles:
            raise ValueError("this person is no longer available")
        mission = db.get(Mission, req.mission_id) if req.mission_id else None
        spec = None
        if mission and mission.spec:
            tax = get_taxonomy()
            spec = MissionSpec(
                mission.spec["kind"], [tax.canonical(s, "skill")[0] for s in mission.spec.get("seeking", [])],
                [tax.canonical(s, "interest")[0] for s in mission.spec.get("focus", [])], mission.spec.get("in_person", False),
            )
        match = engine.score_pair(user.id, cand, spec)
        intro = intros.propose(db, engine, match, origin="mission", mission_id=req.mission_id, requested_by=user.id, actor=f"user:{user.id}")
        out["introduction_id"] = intro.id
    db.flush()
    audit.record(db, user.id, f"user:{user.id}", f"approval.{req.status}", req.action, {"agent": req.agent})
    return out


def identity_chat(db: Session, user: User, message: str) -> dict:
    """Conversational profile building. The agent proposes; nothing is added as a fact until
    the user confirms each item."""
    parsed = get_llm().parse_statement(message)
    tax = get_taxonomy()
    proposed = []
    for it in parsed.get("items", []):
        cid, label = tax.canonical(it["text"], it["dimension"])
        dim = tax.get(cid).dimension if tax.get(cid) else it["dimension"]
        a = identity.propose_inference(
            db, user.id, dim, cid, label=label, confidence=0.85, source="conversation",
            evidence={"from": "your message to the identity agent", "quote": message[:160]}, actor="agent:identity",
        )
        if a is not None and a.review == "pending":
            proposed.append(identity.attribute_dict(a))
    reply = []
    if proposed:
        names = ", ".join(p["label"] for p in proposed)
        reply.append(f"I understood: {names}. I have added these as suggestions; confirm the ones that are right.")
    elif parsed.get("items"):
        reply.append("That is already in your profile.")
    else:
        reply.append("I did not find anything I can add to your profile in that. Try naming interests, skills, music or a goal.")
    if parsed.get("intent"):
        reply.append(f"It sounds like you are {INTENT_KINDS[parsed['intent']].lower().replace('find', 'looking for')}. You can set that as an intent or run it as a mission.")
    return {"reply": " ".join(reply), "proposed": proposed, "suggested_intent": parsed.get("intent")}
