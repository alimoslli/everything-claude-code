"""Demo world for the local prototype: synthetic members plus one account you can log in as.

Everything here is fabricated. No real person's data is used anywhere in the demo.
"""

from __future__ import annotations

import copy
import hashlib

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..identity import auth
from ..identity import service as identity
from ..integrations import fixtures
from ..introductions import service as intros
from ..matching.engine import Engine
from ..models import Introduction, Relationship, User
from ..privacy import consent
from .population import DEMO_CITIES, DEMO_CITY_P, generate

DEMO_EMAIL = "demo@socialbrain.test"
DEMO_PASSWORD = "demo-password"  # local demo only; shown on the login page in demo mode


def sample_login(user_id: str) -> str:
    return f"sample-{user_id[:10]}"


def register_sample_persona(user_id: str) -> str:
    """Make the bundled sample GitHub persona available to this user's simulated OAuth flow."""
    login = sample_login(user_id)
    fixtures.get_world().github.setdefault(login, copy.deepcopy(fixtures.SAMPLE_PERSONA["github"]))
    return login


def sample_export(provider: str) -> dict[str, bytes]:
    build = {"linkedin": fixtures.linkedin_export, "spotify": fixtures.spotify_export, "instagram": fixtures.instagram_export,
             "reddit": fixtures.reddit_export}[provider]
    return build(copy.deepcopy(fixtures.SAMPLE_PERSONA[provider]))


# Bump when the demo world changes shape, so an old local demo database is rebuilt on start.
DEMO_VERSION = 2


def seed(db: Session, n: int = 150, seed_value: int = 7) -> dict:
    """Create the synthetic population and the demo account. Safe to call on an empty database."""
    if db.scalar(select(User.id).limit(1)):
        return {"created": False, "reason": "database is not empty"}
    world = generate(db, n=n, seed=seed_value, cities=DEMO_CITIES, city_p=DEMO_CITY_P)
    me = auth.create_user(
        db, DEMO_EMAIL, "Alex Demo", DEMO_PASSWORD, headline="Backend engineer exploring a climate-data startup",
        bio="", city="Livermore", lat=37.682, lon=-121.768, remote_ok=True, max_distance_km=80.0, email_verified=True,
    )
    for dim, text in (
        ("skill", "python"), ("skill", "data engineering"), ("skill", "backend engineering"),
        ("interest", "climbing"), ("interest", "climate tech"), ("interest", "coffee"), ("interest", "hiking"),
        ("music", "jazz"), ("music", "techno"), ("project", "climate dashboard"),
        ("availability", "weekday_evening"), ("availability", "weekend_morning"),
    ):
        identity.add_attribute(db, me.id, dim, text)
    identity.add_attribute(db, me.id, "interest", "running", visibility="private")
    identity.set_intent(db, me.id, "cofounder", "Build a climate-data product with a commercial cofounder", ["sales", "marketing", "product management"], [],
                        patience="patient")
    identity.set_intent(db, me.id, "activity_partner", "Find people to climb with at the weekend", [], [], patience="urgent")
    identity.add_attribute(db, me.id, "goal", "Build a climate-data product with a commercial cofounder")
    consent.set_scope(db, me.id, "feature:path_discovery", True)
    # Most synthetic members opt in to aggregate statistics, so the noised "popular in the
    # network" panel has a group large enough to publish. The demo member starts opted out.
    for u in db.scalars(select(User).where(User.is_synthetic.is_(True)).order_by(User.id)):
        if int(hashlib.sha256(f"stats|{u.id}".encode()).hexdigest()[:8], 16) % 10 < 7:
            consent.set_scope(db, u.id, "feature:network_stats", True)

    _situations(db)

    _people_you_know(db, me)

    # Two synthetic members already asked to meet the demo user, so the inbox is not empty.
    engine = Engine(db)
    incoming = 0
    for m in engine.recommend(me.id, k=12)[3:]:
        if incoming >= 2:
            break
        try:
            intros.propose(db, engine, m, origin="recommendation", requested_by=m.b, actor="system")
            incoming += 1
        except intros.IntroError:
            continue
    db.flush()
    _introduced_before(db, engine, me)
    return {"created": True, "members": len(world.people), "demo_email": DEMO_EMAIL, "incoming_introductions": incoming}


# People the demo member already knows, by city and how close they say they are. Both sides
# state a level; the tie counts at the lower one.
# The last number is how many years you have known each other.
KNOWN = [("Livermore", "best_friend", 14), ("Oakland", "close_friend", 9), ("San Francisco", "friend", 4), ("San Francisco", "acquaintance", 0.7),
         ("Berkeley", "friend", 2.5), ("New York", "friend", 6), ("London", "close_friend", 11), ("Berlin", "acquaintance", 1.2), ("Tokyo", "friend", 3)]
# Some of them know each other too (by position in KNOWN), and for how long.
BETWEEN = [(0, 1, 0.75, 12), (1, 4, 0.55, 5), (2, 3, 0.3, 0.5), (1, 2, 0.5, 3), (5, 6, 0.6, 7), (6, 7, 0.4, 2), (0, 5, 0.35, 4), (2, 8, 0.45, 2.5)]


def _people_you_know(db: Session, me: User) -> None:
    from ..identity import known
    from ..models import TieCloseness

    from datetime import timedelta

    from ..models import utcnow

    ago = lambda years: utcnow() - timedelta(days=round(years * 365.25))  # noqa: E731
    taken: set[str] = set()
    picked: list[User | None] = []
    for city, level, years in KNOWN:
        u = next((x for x in db.scalars(select(User).where(User.city == city, User.is_synthetic.is_(True)).order_by(User.id))
                  if x.id not in taken), None)
        picked.append(u)
        if u is None:
            continue
        taken.add(u.id)
        a, b = sorted((me.id, u.id))
        db.add(Relationship(user_a=a, user_b=b, kind="known", source="native", status="verified", strength=known.CLOSENESS[level][1],
                            a_allows_path=True, b_allows_path=True, created_at=ago(years)))
        db.add(TieCloseness(user_id=me.id, other_id=u.id, level=level))
        db.add(TieCloseness(user_id=u.id, other_id=me.id, level=level))
    db.flush()
    for i, j, strength, years in BETWEEN:
        if picked[i] is None or picked[j] is None:
            continue
        a, b = sorted((picked[i].id, picked[j].id))
        rel = db.scalar(select(Relationship).where(Relationship.user_a == a, Relationship.user_b == b))
        if rel is None:
            db.add(Relationship(user_a=a, user_b=b, kind="connection", source="native", status="verified", strength=strength,
                                a_allows_path=True, b_allows_path=True, created_at=ago(years)))
        else:
            rel.created_at = min(rel.created_at, ago(years))
    db.flush()


def _introduced_before(db: Session, engine: Engine, me: User) -> None:
    """Two people SocialBrain introduced earlier. One of them stayed in touch: two check-ins
    later, both see more of each other."""
    from datetime import timedelta

    from ..introductions import followups
    from ..models import FollowUp, utcnow

    done = 0
    for m in engine.recommend(me.id, k=20):
        if done >= 2:
            break
        try:
            intro = intros.propose(db, engine, m, origin="recommendation", requested_by=me.id, actor="system")
        except intros.IntroError:
            continue
        intros.respond(db, me.id, intro.id, True)
        intros.respond(db, m.b, intro.id, True)
        if done == 0:
            later = utcnow() + timedelta(days=400)
            for f in db.scalars(select(FollowUp).where(FollowUp.user_id == me.id).order_by(FollowUp.due_at)).all()[:2]:
                followups.answer(db, me.id, f.id, in_touch=True, valuable=True, now=later)
        done += 1
    db.flush()


def _situations(db: Session) -> None:
    """Give the synthetic network a past and a present, so timing has something to read: members
    joined over the last twenty weeks rather than all at once, their needs differ in urgency,
    some needs have a date on them, and a few members are busy right now."""
    from datetime import timedelta

    from ..models import Intent, LifeEvent, utcnow

    now = utcnow()

    def roll(uid: str, what: str) -> float:
        return int(hashlib.sha256(f"{what}|{uid}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF

    for u in db.scalars(select(User).where(User.is_synthetic.is_(True)).order_by(User.id)):
        u.created_at = now - timedelta(days=int(roll(u.id, "joined") * 140))
        r = roll(u.id, "patience")
        patience = "urgent" if r < 0.25 else ("patient" if r > 0.75 else "normal")
        for i in db.scalars(select(Intent).where(Intent.user_id == u.id)):
            i.patience = patience
            if roll(u.id, f"date|{i.kind}") < 0.3:
                i.needed_by = now + timedelta(days=7 + int(roll(u.id, "when") * 28))
        if roll(u.id, "busy") < 0.12:
            db.add(LifeEvent(user_id=u.id, kind="busy", starts_at=now - timedelta(days=2),
                             ends_at=now + timedelta(days=5 + int(roll(u.id, "until") * 14))))
    db.flush()


def simulate_responses(db: Session, engine: Engine, user_id: str | None = None) -> dict:
    """Let synthetic members answer their pending introductions.

    A synthetic member says yes when the engine's estimate of the value *to them* is high
    enough, with a deterministic pseudo-random element so not everything is accepted. This
    exists only so the demo can show the full mutual-consent flow.
    """
    answered = accepted = 0
    q = select(Introduction).where(Introduction.status == "pending")
    for i in list(db.scalars(q)):
        if user_id and user_id not in (i.user_a, i.user_b):
            continue
        for side, uid, other in (("a", i.user_a, i.user_b), ("b", i.user_b, i.user_a)):
            if getattr(i, f"{side}_decision") != "pending" or i.status != "pending":
                continue
            u = db.get(User, uid)
            if u is None or not u.is_synthetic or uid not in engine.profiles or other not in engine.profiles:
                continue
            value = engine.score_pair(uid, other).ab.value
            coin = int(hashlib.sha256(f"{i.id}|{uid}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
            yes = value + 0.25 * (coin - 0.5) >= 0.33
            intros.respond(db, uid, i.id, yes)
            answered += 1
            accepted += yes
    # A synthetic member whose connection offered their full profile offers theirs back, so the
    # demo can show a profile opening all the way.
    opened = 0
    for tie in db.scalars(select(Relationship).where(Relationship.kind == "introduced")):
        if user_id and user_id not in (tie.user_a, tie.user_b):
            continue
        for mine, theirs, uid in (("a_opened", "b_opened", tie.user_a), ("b_opened", "a_opened", tie.user_b)):
            u = db.get(User, uid)
            if u is not None and u.is_synthetic and getattr(tie, theirs) and not getattr(tie, mine):
                setattr(tie, mine, True)
                opened += 1
    db.flush()
    return {"answered": answered, "accepted": accepted, "opened": opened}
