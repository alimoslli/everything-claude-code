"""Explanations: why two people could benefit from meeting, in words, with evidence.

Rules enforced here:
- Every recommendation carries reasons; there is no unexplained score.
- The other person's profile items are named only if they marked them shareable. Anything else
  is counted ("2 more they keep private"), never named.
- Each piece of evidence says how it is known (verified / you told us / inferred). Reasons that
  rest on unconfirmed guesses about the viewer are flagged so the viewer can correct them.
- Both directions are shown: what you would get, and what they would get.
"""

from __future__ import annotations

from ..core.taxonomy import get_taxonomy
from .engine import CORE, Direction, Engine, Match
from .profile import Item, PersonProfile

TITLES = {
    "interest": "Shared interests", "music": "Music taste", "skill_complement": "Skills you are looking for",
    "skill_affinity": "Same field", "experience": "Experience", "ambition": "Similar goals", "project_fit": "Fit with your projects",
    "intent": "What you are each looking for", "geo": "Meeting is realistic", "availability": "Free at the same times",
    "path": "Mutual connections", "trust": "Trust signals",
}
_ITEM_DIMS = {
    "interest": ("interest", "interest"), "music": ("music", "music"), "skill_complement": (None, "skill"),
    "skill_affinity": ("skill", "skill"), "ambition": ("goal", "goal"),
}
# (second person, third person)
_INTENT_PHRASE = {
    "cofounder": ("looking for a cofounder", "looking for a cofounder"),
    "collaborator": ("looking for a collaborator", "looking for a collaborator"),
    "mentor": ("looking for a mentor", "looking for a mentor"),
    "mentee": ("offering mentoring", "offering mentoring"),
    "hire": ("hiring", "hiring"),
    "job": ("looking for a role", "looking for a role"),
    "friend": ("looking to make friends", "looking to make friends"),
    "activity_partner": ("looking for people to do activities with", "looking for people to do activities with"),
    "music_buddy": ("looking for people who share your music taste", "looking for people who share their music taste"),
    "study_group": ("looking to learn with others", "looking to learn with others"),
    "advice": ("looking for help with something specific", "looking for help with something specific"),
    "helper": ("offering help", "offering help"),
}
_HEADLINE = {
    "cofounder": "Possible cofounder", "collaborator": "Possible collaborator", "mentor": "Possible mentor",
    "mentee": "Someone you could mentor", "hire": "Possible hire", "job": "Possible role", "friend": "Possible friend",
    "activity_partner": "Possible activity partner", "music_buddy": "Shares your music taste",
    "study_group": "Possible study partner", "advice": "Someone who could help", "helper": "Someone you could help",
}


def _join(words: list[str]) -> str:
    words = [w for w in words if w]
    if len(words) <= 1:
        return "".join(words)
    return ", ".join(words[:-1]) + " and " + words[-1]


def _find(p: PersonProfile, concept: str, dim: str | None) -> Item | None:
    if dim:
        return p.dim(dim).get(concept)
    for d in p.items.values():
        if concept in d:
            return d[concept]
    return None


def _direction_reasons(engine: Engine, d: Direction, me: PersonProfile, other: PersonProfile, m: Match, *, second_person: bool) -> tuple[list[dict], list[str]]:
    """Reasons `me` benefits from `other`. When second_person is False the text describes the
    other person's side ("They would get ...") and only names `me`'s shareable items."""
    tax = get_taxonomy()
    reasons: list[dict] = []
    caveats: list[str] = []
    core_total = sum(d.weights[k] * d.features[k] for k in CORE if k in d.features) or 1.0

    for feat in sorted((k for k in CORE if k in d.features), key=lambda k: -d.weights[k] * d.features[k]):
        val, w = d.features[feat], d.weights[feat]
        if val < 0.08 or w <= 0:
            continue
        share = w * val / core_total
        if share < 0.06:
            continue
        ev_items, hidden, names_mine, names_theirs = [], 0, [], []
        mine_dim, their_dim = _ITEM_DIMS.get(feat, (None, None))
        # Someone looking for a job gains when their own skills cover what the other needs, so
        # for them this evidence runs the other way: "a" is the other's need, "b" is their skill.
        offered = feat == "skill_complement" and d.intent_pair[0] == "job"
        for e in d.evidence.get(feat, [])[:5]:
            if offered:
                skill = _find(me, e["b"], "skill")
                if not second_person and skill is not None and not skill.shareable:
                    hidden += 1
                    continue
                need, has = tax.label(e["a"]), tax.label(e["b"])
                ev_items.append({
                    "yours": has if second_person else need, "theirs": need if second_person else has, "exact": e["exact"],
                    "your_status": (skill.status if skill else "user_provided") if second_person else "user_provided",
                    "their_status": "user_provided" if second_person else (skill.status if skill else "user_provided"),
                    "unconfirmed": bool(skill and skill.pending) if second_person else False,
                })
                names_theirs.append(has)
                continue
            mine = _find(me, e["a"], mine_dim)
            theirs = _find(other, e["b"], their_dim)
            # whose items may be named depends on who is reading
            their_ok = theirs is None or theirs.shareable if second_person else True
            mine_ok = True if second_person else (mine is None or mine.shareable)
            if not (their_ok and mine_ok):
                hidden += 1
                continue
            ev_items.append({
                "yours": tax.label(e["a"]) if second_person else tax.label(e["b"]),
                "theirs": tax.label(e["b"]) if second_person else tax.label(e["a"]),
                "exact": e["exact"],
                "your_status": (mine.status if mine else "user_provided") if second_person else (theirs.status if theirs else "user_provided"),
                "their_status": (theirs.status if theirs else "user_provided") if second_person else (mine.status if mine else "user_provided"),
                "unconfirmed": bool(mine and mine.pending) if second_person else False,
            })
            names_mine.append(tax.label(e["a"]))
            names_theirs.append(tax.label(e["b"]))
            if second_person and mine and mine.pending:
                caveats.append(f"'{mine.label}' is our unconfirmed guess about you (from {_join(sorted(set(mine.sources)))}). Confirm or remove it in your profile.")
        if not ev_items and not hidden and feat in _ITEM_DIMS:
            continue
        exact = [x for x in ev_items if x["exact"]]
        who, whose = ("You", "your") if second_person else ("They", "their")
        if feat in ("interest", "music"):
            noun = "interests" if feat == "interest" else "music"
            if exact:
                detail = f"You both have {_join([x['yours'] for x in exact][:4])} in common."
            elif ev_items:
                x = ev_items[0]
                detail = f"Related {noun}: {x['yours']} and {x['theirs']}."
            else:
                detail = f"You overlap on {noun}."
        elif feat == "skill_complement":
            got = _join(list(dict.fromkeys(names_theirs))[:4])
            if offered:
                detail = ((f"You have {got}, which they are looking for." if second_person
                           else f"They have {got}, which you are looking for.") if got
                          else ("Your skills cover part of what they are looking for." if second_person
                                else "Their skills cover part of what you are looking for."))
            else:
                detail = (f"They bring {got}, which you said you are looking for." if second_person
                          else f"You bring {got}, which they are looking for.") if got else "Their skills cover part of what you are looking for."
        elif feat == "skill_affinity":
            detail = f"You work in the same area: {_join(list(dict.fromkeys(names_mine))[:4])}." if names_mine else "You work in the same area."
        elif feat == "experience":
            detail = ("They are more experienced, which suits what you are looking for." if second_person
                      else "You are more experienced, which suits what they are looking for.")
        elif feat == "ambition":
            detail = "Your stated goals point the same way."
        else:
            detail = f"{who} could use the other's skills on {whose} current projects."
        if hidden:
            detail += f" ({hidden} more they keep private.)" if second_person else ""
        reasons.append({"feature": feat, "title": TITLES[feat], "detail": detail, "share": round(share, 3), "evidence": ev_items})
    return reasons, caveats


def _intent_reason(d: Direction, second_person: bool) -> dict | None:
    mine, theirs = d.intent_pair
    if mine is None:
        return None
    a = _INTENT_PHRASE.get(mine, (mine, mine))
    if theirs:
        b = _INTENT_PHRASE.get(theirs, (theirs, theirs))
        detail = f"You are {a[0]}; they are {b[1]}." if second_person else f"They are {a[1]}; you are {b[0]}."
    else:
        detail = (f"You are {a[0]}. They have not said what they are looking for." if second_person else f"They are {a[1]}.")
    return {"feature": "intent", "title": TITLES["intent"], "detail": detail, "share": round(d.features.get("intent", 0.0), 3), "evidence": []}


def explain(engine: Engine, m: Match, viewer: str) -> dict:
    """Explanation of `m` as seen by `viewer` (either m.a or m.b)."""
    if viewer == m.a:
        me, other, mine, theirs = engine.profiles[m.a], engine.profiles[m.b], m.ab, m.ba
    else:
        me, other, mine, theirs = engine.profiles[m.b], engine.profiles[m.a], m.ba, m.ab

    reasons, caveats = _direction_reasons(engine, mine, me, other, m, second_person=True)
    ir = _intent_reason(mine, True)
    if ir:
        reasons.insert(0, ir)
    for_them, _ = _direction_reasons(engine, theirs, other, me, m, second_person=False)
    ir2 = _intent_reason(theirs, False)
    if ir2:
        for_them.insert(0, ir2)

    context = []
    if m.distance_km is not None and m.in_person:
        where = f"both in {me.city}" if me.city and me.city == other.city else "near each other"
        context.append({"feature": "geo", "title": TITLES["geo"], "detail": f"You are {where}, about {max(1, round(m.distance_km))} km apart."})
    elif mine.intent_pair[0] == "activity_partner":
        caveats.append("This is about doing something together in person, and you are too far apart for that.")
    elif me.remote_ok and other.remote_ok:
        context.append({"feature": "geo", "title": "Remote", "detail": "You are in different places; both of you are open to meeting remotely."})
    else:
        context.append({"feature": "geo", "title": "Distance", "detail": "You are in different places and at least one of you prefers meeting in person."})
    got = [x["label"] for x in mine.evidence.get("perk") or []]
    if got:
        context.append({"feature": "perk", "title": "Something in return", "detail": f"They offer: {_join(got)}.", "labels": got})
    give = [x["label"] for x in theirs.evidence.get("perk") or []]
    if give:
        context.append({"feature": "perk_from_you", "title": "What you offer in return", "detail": f"You offer: {_join(give)}. This makes the exchange fairer for them.", "labels": give})
    # something new: what the one who gains more could teach or show the other
    new = mine.evidence.get("new") or []
    if new:
        top = new[0]
        well = "They know it well, and it" if top["depth"] >= 0.8 else "It is on their profile and"
        near = f" It is close to your interest in {top['close_to']}." if top.get("close_to") else ""
        more = f" Also: {_join([x['label'] for x in new[1:]])}." if len(new) > 1 else ""
        context.append({
            "feature": "new", "title": "Something new for you",
            "detail": f"Ask them about {top['label']}. {well} is not on yours.{near}{more}",
            "labels": [x["label"] for x in new], "dims": sorted({x["dimension"] for x in new}),
        })
    show = theirs.evidence.get("new") or []
    if show:  # never says what on their profile it is close to: that may be private to them
        context.append({
            "feature": "new_from_you", "title": "What you could show them",
            "detail": f"They do not have {_join([x['label'] for x in show])} on their profile, and you do. It gives them something back.",
            "labels": [x["label"] for x in show], "dims": sorted({x["dimension"] for x in show}),
        })
    both = mine.evidence.get("chosen") or []
    if both:
        context.append({
            "feature": "chosen", "title": "Something you both chose",
            "detail": f"You both asked to be matched on: {_join([x['label'] for x in both])}. Each of you chose this; nobody else sees it.",
        })
    slots = (mine.evidence.get("availability") or [{}])[0].get("slots") or []
    if slots:
        context.append({"feature": "availability", "title": TITLES["availability"], "detail": f"You are both free {_join([s.replace('_', ' ') for s in slots[:3]])}."})
    if m.mutuals:
        names = [engine.profiles[x].name for x in m.mutuals[:3] if x in engine.profiles]
        more = len(m.mutuals) - len(names)
        context.append({
            "feature": "path", "title": TITLES["path"],
            "detail": f"{len(m.mutuals)} mutual connection{'s' if len(m.mutuals) != 1 else ''}: {_join(names)}" + (f" and {more} more." if more > 0 else "."),
            "mutuals": [{"id": x, "name": engine.profiles[x].name} for x in m.mutuals[:5] if x in engine.profiles],
        })
    trust_label = "strong" if other.trust >= 0.65 else ("moderate" if other.trust >= 0.4 else "limited")
    context.append({"feature": "trust", "title": TITLES["trust"], "detail": f"Their authenticity signals are {trust_label}."})

    gap = mine.value - theirs.value
    balance = "balanced" if abs(gap) < 0.08 else ("stronger for you than for them" if gap > 0 else "stronger for them than for you")
    evidence_n = sum(len(r["evidence"]) for r in reasons)
    unconfirmed = sum(1 for r in reasons for e in r["evidence"] if e.get("unconfirmed"))
    confidence = "low" if evidence_n == 0 or unconfirmed >= max(1, evidence_n // 2 + 1) else ("high" if evidence_n >= 3 else "medium")
    kind = mine.intent_pair[0]
    top = next((r for r in reasons if r["feature"] != "intent"), None)
    headline = _HEADLINE.get(kind or "", "A person worth meeting")
    summary = " ".join(x for x in [ir["detail"] if ir else "", top["detail"] if top else ""] if x)
    if not reasons:
        summary = "There is little evidence yet; this suggestion rests mostly on feasibility and trust."
    return {
        "headline": headline, "for_intent": kind, "summary": summary,
        "score": round(m.score, 3), "you_get": round(mine.value, 3), "they_get": round(theirs.value, 3), "balance": balance,
        "reasons": reasons, "for_them": for_them, "context": context,
        "caveats": list(dict.fromkeys(caveats)), "confidence": confidence,
        "breakdown": {
            "yours": {k: round(v, 3) for k, v in mine.features.items()}, "theirs": {k: round(v, 3) for k, v in theirs.features.items()},
            "parts": {k: round(v, 3) for k, v in mine.parts.items()},
        },
    }
