"""A first message, drafted from the reasons two people were introduced.

The first line is the hardest part of meeting anyone. The engine already knows why these two
were matched, so it can say it for them. This is a template writer: plain, short, true to the
reasons, and always editable. A language model can replace `draft` later; the inputs stay.
"""

from __future__ import annotations

WORK_ASK = "Would you be up for a 20-minute call this week?"
OPENERS: dict[str, str] = {
    "cofounder": "I'm looking for a cofounder{skills_they}.",
    "collaborator": "I'm looking for someone to build with{skills_they}.",
    "mentor": "I'm trying to get better at this{field} and you have real experience there. Could I ask you two or three questions?",
    "advice": "I'm stuck on something{skills_they_about} and it looks like you know it well. Could I ask you two or three questions?",
    "mentee": "I saw you're looking for guidance{field}. I've spent a while on that and I'm happy to share what I know.",
    "helper": "It looks like I might be able to help with what you're working on{field}.",
    "hire": "I'm hiring, and what you do{skills_they} stood out.",
    "job": "I'm looking for my next role, and it sounds like you need someone who does what I do{skills_mine}.",
    "study_group": "I'm learning{field} too and it's easier with someone else.",
}


def _join(xs: list[str]) -> str:
    xs = list(dict.fromkeys(x for x in xs if x))[:3]
    return xs[0] if len(xs) == 1 else (", ".join(xs[:-1]) + " and " + xs[-1] if xs else "")


def _labels(reason: dict, features: tuple[str, ...], key: str, source: str = "reasons") -> list[str]:
    return [e[key] for r in reason.get(source, []) if r.get("feature") in features for e in r.get("evidence", []) if e.get(key)]


def draft(reason: dict, other_name: str) -> dict:
    """A suggested first message from the viewer to `other_name`, built from the viewer's reason."""
    first = (other_name or "there").split()[0]
    kind = reason.get("for_intent")
    shared = _labels(reason, ("interest", "music"), "yours")
    skills_they = _labels(reason, ("skill_complement",), "theirs")
    field = _labels(reason, ("skill_affinity",), "yours")
    skills_mine = _labels(reason, ("skill_complement",), "yours", "for_them")
    slots = next((c["detail"] for c in reason.get("context", []) if c.get("feature") == "availability"), "")
    near = any(c.get("feature") == "geo" and c.get("title") != "Remote" and "apart" in c.get("detail", "") for c in reason.get("context", []))
    perk = next((c.get("labels") for c in reason.get("context", []) if c.get("feature") == "perk_from_you"), None)
    ask_about = next((c.get("labels") for c in reason.get("context", []) if c.get("feature") == "new"), None)
    can_show = next((c.get("labels") for c in reason.get("context", []) if c.get("feature") == "new_from_you"), None)

    if kind in OPENERS:
        body = OPENERS[kind].format(
            skills_they=f", and you bring {_join(skills_they)}" if skills_they else "",
            skills_they_about=f" around {_join(skills_they)}" if skills_they else "",
            skills_mine=f": {_join(skills_mine)}" if skills_mine else "",
            field=f" ({_join(field or skills_they)})" if (field or skills_they) else "",
        )
        if shared:
            body += f" We also both like {_join(shared)}."
        ask = "" if body.endswith("?") else WORK_ASK
    else:  # friends, activities, music
        body = f"We both like {_join(shared)}." if shared else "It looks like we have a fair bit in common."
        if slots:
            body += f" We're also free at the same times ({slots.removeprefix('You are both free ').rstrip('.')})."
        what = shared[0] if shared else "a coffee"
        ask = (f"Want to meet up for some {what} sometime?" if near and shared else "Want to grab a coffee sometime?" if near
               else "Fancy a call sometime this week?")
    text = f"Hi {first}, Social Print introduced us. {body}"
    if perk:
        text += f" In return, I can offer {_join(perk)}."
    elif can_show:
        text += f" In return, I'm happy to show you what I know about {can_show[0]}."
    if ask_about:
        text += f" I'd also like to hear about {ask_about[0]}."
    if ask:
        text += " " + ask
    return {"text": text, "note": "A suggestion to get past the first line. Edit it, or write your own."}
