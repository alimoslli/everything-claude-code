"""Synthetic population generator.

Creates clearly-labelled synthetic members (`is_synthetic=True`) through the same code paths
real members use: native statements via the identity service, and connector data via the
integration service (GitHub fixture API, LinkedIn/Spotify/Instagram/Reddit export files).
What the system observes is a noisy, partial view of each person's latent truth.
"""

from __future__ import annotations

import hashlib
import json
import zlib
from dataclasses import dataclass
from datetime import timedelta

import numpy as np
from sqlalchemy.orm import Session

from ..core.taxonomy import get_taxonomy
from ..identity import auth
from ..identity import service as identity
from ..integrations import fixtures
from ..integrations.connectors.exports import ARTIST_GENRES
from ..integrations.service import IntegrationService
from ..models import Group, GroupMember, Relationship, utcnow
from ..privacy import consent
from .truth import TruePerson

CITIES = [
    ("Berlin", 52.52, 13.405), ("London", 51.507, -0.128), ("Paris", 48.857, 2.352), ("Amsterdam", 52.37, 4.895),
    ("Lisbon", 38.722, -9.139), ("Dubai", 25.2, 55.27), ("New York", 40.713, -74.006), ("San Francisco", 37.775, -122.418),
]
CITY_P = [0.2, 0.18, 0.12, 0.1, 0.08, 0.1, 0.12, 0.1]

# The demo's world: centred on the San Francisco Bay Area, with people elsewhere too. The fourth
# field is the metro area: members in the same metro know each other more often, whichever town.
DEMO_CITIES = [
    ("San Francisco", 37.775, -122.418, "bay"), ("Oakland", 37.804, -122.271, "bay"), ("San Jose", 37.338, -121.886, "bay"),
    ("Livermore", 37.682, -121.768, "bay"), ("Berkeley", 37.872, -122.273, "bay"), ("Palo Alto", 37.442, -122.143, "bay"),
    ("Los Angeles", 34.052, -118.244, "la"), ("New York", 40.713, -74.006, "ny"), ("London", 51.507, -0.128, "london"),
    ("Berlin", 52.52, 13.405, "berlin"), ("Lisbon", 38.722, -9.139, "lisbon"), ("Mexico City", 19.433, -99.133, "mexico"),
    ("Toronto", 43.653, -79.383, "toronto"), ("Tokyo", 35.676, 139.65, "tokyo"), ("Dubai", 25.2, 55.27, "dubai"),
    ("Nairobi", -1.286, 36.817, "nairobi"), ("Seoul", 37.566, 126.978, "seoul"), ("São Paulo", -23.55, -46.633, "saopaulo"),
]
DEMO_CITY_P = [0.16, 0.08, 0.08, 0.05, 0.05, 0.05, 0.06, 0.08, 0.08, 0.06, 0.04, 0.04, 0.04, 0.04, 0.03, 0.02, 0.02, 0.02]

# role -> (family, headline, core skills, typical needs, github language mix)
ROLES: dict[str, tuple[str, str, list[str], list[str], list[str]]] = {
    "backend_engineer": ("eng", "Backend engineer", ["python", "backend engineering", "databases", "distributed systems", "golang", "devops", "cloud infrastructure", "rust"],
                         ["sales", "product management", "ux design", "marketing", "fundraising"], ["Python", "Go", "Rust"]),
    "ml_engineer": ("eng", "Machine learning engineer", ["machine learning", "python", "nlp", "computer vision", "data science", "data engineering"],
                    ["product management", "backend engineering", "sales", "business development", "medicine"], ["Python", "Jupyter Notebook"]),
    "frontend_engineer": ("eng", "Frontend engineer", ["typescript", "react", "frontend engineering", "javascript", "mobile development"],
                          ["ux design", "backend engineering", "branding", "product management"], ["TypeScript", "JavaScript"]),
    "designer": ("design", "Product designer", ["ux design", "user research", "branding", "design", "animation"],
                 ["frontend engineering", "backend engineering", "product management", "content marketing"], []),
    "product_manager": ("product", "Product manager", ["product management", "user research", "analytics", "project management", "strategy"],
                        ["backend engineering", "machine learning", "ux design", "marketing"], []),
    "growth_marketer": ("biz", "Growth marketer", ["marketing", "content marketing", "community building", "analytics", "branding"],
                        ["backend engineering", "product management", "ux design", "video production"], []),
    "sales_bizdev": ("biz", "Sales and partnerships", ["sales", "business development", "fundraising", "strategy", "public speaking"],
                     ["backend engineering", "machine learning", "product management", "legal"], []),
    "scientist": ("science", "Research scientist", ["research", "biology", "data science", "neuroscience", "chemistry", "medicine"],
                  ["machine learning", "fundraising", "product management", "backend engineering"], ["Python", "R"]),
    "ops_finance": ("biz", "Operations and finance", ["operations", "finance", "project management", "legal", "recruiting"],
                    ["backend engineering", "sales", "hardware engineering", "data engineering"], []),
    "creative": ("creative", "Filmmaker and creative", ["video production", "branding", "audio engineering", "journalism", "animation"],
                 ["marketing", "frontend engineering", "content marketing"], []),
    "hardware_engineer": ("eng", "Hardware engineer", ["hardware engineering", "embedded systems", "electrical engineering", "mechanical engineering", "c++"],
                          ["operations", "fundraising", "backend engineering", "sales"], ["C++", "Rust"]),
    "security_engineer": ("eng", "Security engineer", ["security engineering", "cryptography", "backend engineering", "cloud infrastructure", "rust"],
                          ["product management", "sales", "legal"], ["Rust", "Go", "Python"]),
}
ROLE_P = [0.16, 0.12, 0.1, 0.09, 0.09, 0.08, 0.08, 0.08, 0.06, 0.06, 0.04, 0.04]

PRO_INTENTS = ["cofounder", "collaborator", "mentor", "mentee", "hire", "job", "advice", "helper"]
PRO_P = [0.2, 0.2, 0.15, 0.12, 0.06, 0.1, 0.08, 0.09]
SOC_INTENTS = ["friend", "activity_partner", "music_buddy", "study_group"]
SOC_P = [0.35, 0.35, 0.22, 0.08]

FIRST = ["Amira", "Jonas", "Leila", "Mateo", "Sofia", "Kenji", "Nora", "Omar", "Priya", "Lukas", "Zara", "Diego", "Hana", "Felix", "Yara",
         "Noah", "Ines", "Tariq", "Mila", "Arjun", "Elif", "Hugo", "Sana", "Theo", "Lina", "Rafael", "Maya", "Idris", "Clara", "Emeka",
         "Aiko", "Samir", "Freya", "Dario", "Nadia", "Viktor", "Salma", "Ben", "Chloe", "Karim", "Ana", "Mikael", "Rania", "Tomas", "Layla",
         "Oskar", "Farah", "Luca", "Dalia", "Ravi"]
LAST = ["Haddad", "Keller", "Nasser", "Alvarez", "Rossi", "Tanaka", "Lindqvist", "Farouk", "Sharma", "Weber", "Khan", "Moreno", "Sato",
        "Hoffmann", "Aziz", "Bennett", "Costa", "Rahman", "Novak", "Mehta", "Demir", "Laurent", "Qureshi", "Fischer", "Saleh", "Santos",
        "Cohen", "Bello", "Dubois", "Okafor", "Mori", "Hakimi", "Nilsen", "Conti", "Petrova", "Sokolov", "Mansour", "Clarke", "Martin",
        "Jaber", "Silva", "Berg", "Khalil", "Vargas", "Hamdan", "Lund", "Darwish", "Bianchi", "Sabbagh", "Iyer"]

GOALS = {
    "cofounder": ["Start a company in {area}", "Build a product that helps with {area}"],
    "collaborator": ["Ship a side project around {area}", "Contribute to open source in {area}"],
    "mentor": ["Grow into a senior role in {area}", "Learn {area} from someone experienced"],
    "mentee": ["Help people starting out in {area}"], "hire": ["Build a strong team in {area}"],
    "job": ["Find a role where I can work on {area}"], "advice": ["Get unstuck on a problem in {area}"],
    "helper": ["Share what I know about {area}"], "friend": ["Meet people outside work"],
    "activity_partner": ["Find a regular group for {hobby}"], "music_buddy": ["Go to more {genre} gigs"],
    "study_group": ["Learn {area} with others"],
}
SLOTS = ["weekday_morning", "weekday_afternoon", "weekday_evening", "weekend_morning", "weekend_afternoon", "weekend_evening"]
GENRE_ARTISTS: dict[str, list[str]] = {}
for _artist, _genre in ARTIST_GENRES.items():
    GENRE_ARTISTS.setdefault(_genre, []).append(_artist)


@dataclass
class World:
    people: dict[str, TruePerson]
    seed: int

    def ids(self) -> list[str]:
        return list(self.people)


def _latent(rng: np.random.Generator, n: int, cities: list, city_p: list[float]) -> list[dict]:
    tax = get_taxonomy()
    interest_parents = sorted({c.parent for c in tax.leaves("interest")})
    by_parent = {p: [c.label for c in tax.leaves("interest") if c.parent == p] for p in interest_parents}
    genres = sorted(GENRE_ARTISTS)
    roles = list(ROLES)
    used: set[str] = set()
    out = []
    for i in range(n):
        while True:
            name = f"{FIRST[rng.integers(len(FIRST))]} {LAST[rng.integers(len(LAST))]}"
            if name not in used:
                used.add(name)
                break
        role = roles[rng.choice(len(roles), p=ROLE_P)]
        family, _headline, core, typical_needs, _langs = ROLES[role]
        seniority = int(rng.choice(3, p=[0.3, 0.45, 0.25]))
        k = int(rng.integers(3, min(len(core), 6) + 1))
        skills = {str(x) for x in rng.choice(core, size=k, replace=False)}
        if rng.random() < 0.35:  # a skill from another role
            other = ROLES[roles[rng.integers(len(roles))]][2]
            skills.add(other[rng.integers(len(other))])
        needs = {str(x) for x in rng.choice(typical_needs, size=int(rng.integers(2, min(4, len(typical_needs)) + 1)), replace=False)} - skills
        parents = [str(x) for x in rng.choice(interest_parents, size=int(rng.integers(2, 4)), replace=False)]
        interests: set[str] = set()
        for p in parents:
            pool = by_parent[p]
            interests.update(str(x) for x in rng.choice(pool, size=int(min(len(pool), rng.integers(1, 4))), replace=False))
        gs = {str(x) for x in rng.choice(genres, size=int(rng.integers(1, 4)), replace=False)}
        artists: set[str] = set()
        for g in sorted(gs):
            pool = GENRE_ARTISTS[g]
            artists.update(str(x) for x in rng.choice(pool, size=int(min(len(pool), rng.integers(1, 3))), replace=False))
        intents = []
        if rng.random() < 0.75:
            kind = PRO_INTENTS[rng.choice(len(PRO_INTENTS), p=PRO_P)]
            if kind == "mentor" and seniority == 2:
                kind = "mentee"  # seniors offer mentoring rather than seek it
            if kind in ("mentee", "hire") and seniority == 0:
                kind = "mentor"
            intents.append(kind)
        if rng.random() < 0.6 or not intents:
            intents.append(SOC_INTENTS[rng.choice(len(SOC_INTENTS), p=SOC_P)])
        city = int(rng.choice(len(cities), p=city_p))
        lat, lon = cities[city][1], cities[city][2]
        metro = cities[city][3] if len(cities[city]) > 3 else city
        out.append({
            "idx": i, "name": name, "role": role, "family": family, "seniority": seniority, "skills": skills, "needs": needs,
            "interests": interests, "genres": gs, "artists": artists, "intents": intents, "city": city, "metro": metro,
            "loc": (float(lat + rng.normal(0, 0.05)), float(lon + rng.normal(0, 0.07))), "remote": bool(rng.random() < 0.65),
            "slots": {str(x) for x in rng.choice(SLOTS, size=int(rng.integers(1, 5)), replace=False)},
            "values": rng.uniform(-1, 1, size=4) / 2 + rng.normal(0, 0.25, size=4),
            "reliability": float(np.clip(rng.normal(0.75, 0.15), 0.2, 1.0)),
        })
    return out


def _tie_pairs(rng: np.random.Generator, lat: list[dict]) -> list[tuple[int, int, float]]:
    ties = []
    n = len(lat)
    scale = min(1.0, 220 / max(n, 1))  # keep mean degree roughly stable as the population grows
    for i in range(n):
        a = lat[i]
        for j in range(i + 1, n):
            b = lat[j]
            if a["metro"] == b["metro"]:
                p = 0.035 + 0.08 * (a["family"] == b["family"]) + 0.12 * len(a["interests"] & b["interests"]) / 4
            else:
                p = 0.003 + 0.01 * (a["role"] == b["role"])
            if rng.random() < p * scale:
                ties.append((i, j, float(rng.uniform(0.35, 0.95))))
    return ties


def generate(
    db: Session, n: int = 200, seed: int = 7, *, connectors: bool = True, password_hash: str = "",
    email_domain: str = "synthetic.socialbrain.test", review_inferences: bool = True, native_share: float = 1.0,
    cities: list | None = None, city_p: list[float] | None = None,
) -> World:
    """Create `n` synthetic members and return their hidden truth.

    `native_share` scales how much of themselves members state natively (1.0 = the default
    population; lower values model people who sign up and fill in very little)."""
    rng = np.random.default_rng(seed)
    tax = get_taxonomy()
    if cities is None:
        cities, city_p = CITIES, CITY_P
    lat = _latent(rng, n, cities, city_p or [1 / len(cities)] * len(cities))
    ties = _tie_pairs(rng, lat)
    world = fixtures.get_world()
    svc = IntegrationService(db)
    people: dict[str, TruePerson] = {}
    users = []

    for p in lat:
        city_name = cities[p["city"]][0]
        handle = p["name"].lower().replace(" ", ".") + f".{p['idx']}"
        role = ROLES[p["role"]]
        area = sorted(p["skills"])[0]
        hobby = sorted(p["interests"])[0]
        genre = sorted(p["genres"])[0]
        u = auth.create_user(
            db, f"{handle}@{email_domain}", p["name"], password_hash=password_hash or "!", is_synthetic=True,
            headline=f"{['Junior', '', 'Senior'][p['seniority']]} {role[1].lower()}".strip().capitalize() + f" in {city_name}",
            bio="", city=city_name, lat=p["loc"][0], lon=p["loc"][1], remote_ok=p["remote"],
            max_distance_km=float(rng.choice([25, 50, 80])), email_verified=bool(rng.random() < 0.85),
            id=hashlib.sha256(f"{email_domain}|{seed}|{p['idx']}".encode()).hexdigest()[:32],  # reproducible runs
        )
        p["id"], p["handle"], p["email"] = u.id, handle, u.email
        users.append(u)
        if rng.random() < 0.55:
            consent.set_scope(db, u.id, "feature:path_discovery", True)
        if rng.random() < 0.5:
            consent.set_scope(db, u.id, "feature:outcome_learning", True)
        # --- native statements: a partial view of the truth
        for s in sorted(p["skills"]):
            if rng.random() < 0.7 * native_share:
                identity.add_attribute(db, u.id, "skill", s, weight=float(rng.choice([0.6, 0.8, 1.0])))
        for it in sorted(p["interests"]):
            if rng.random() < 0.55 * native_share:
                identity.add_attribute(db, u.id, "interest", it, confirm_sensitive=True)  # a personal one is their own choice
        for g in sorted(p["genres"]):
            if rng.random() < 0.45 * native_share:
                identity.add_attribute(db, u.id, "music", g)
        for slot in sorted(p["slots"]):
            identity.add_attribute(db, u.id, "availability", slot)
        for kind in p["intents"]:
            if rng.random() < 0.92:
                seeking = [s for s in sorted(p["needs"]) if rng.random() < 0.7] if kind in ("cofounder", "collaborator", "hire", "advice") else []
                offering = [s for s in sorted(p["skills"])[:3]] if kind in ("mentee", "helper", "job") else []
                goal = GOALS[kind][int(rng.integers(len(GOALS[kind])))].format(area=area, hobby=hobby, genre=genre)
                identity.set_intent(db, u.id, kind, goal, seeking, offering)
                identity.add_attribute(db, u.id, "goal", goal, confirm_sensitive=True)  # a personal one is their own choice

    # --- ties known to the network (first-party connections) and to external contact lists
    neighbours: dict[int, list[int]] = {}
    for i, j, strength in ties:
        a, b = sorted((lat[i]["id"], lat[j]["id"]))
        first_party = rng.random() < 0.6
        if first_party:
            pa = consent.allowed(db, a, "feature:path_discovery")
            pb = consent.allowed(db, b, "feature:path_discovery")
            # how long they have known each other: stronger ties tend to be older (stable per pair)
            years = (int(hashlib.sha256(f"{a}{b}".encode()).hexdigest()[:6], 16) % 1000) / 1000 * (0.5 + 12 * strength)
            db.add(Relationship(user_a=a, user_b=b, kind="connection", source="native", status="verified",
                                strength=round(strength, 2), a_allows_path=pa, b_allows_path=pb,
                                created_at=utcnow() - timedelta(days=round(years * 365.25))))
        neighbours.setdefault(i, []).append(j)
        neighbours.setdefault(j, []).append(i)
    db.flush()

    # --- connector data, through the real ingestion path
    if connectors:
        subreddit_for = {"climbing": "climbing", "coffee": "specialtycoffee", "chess": "chess", "running": "running", "cooking": "Cooking",
                         "photography": "photography", "hiking": "hiking", "cycling": "cycling", "video games": "gaming", "board games": "boardgames"}
        for p, u in zip(lat, users, strict=True):
            role = ROLES[p["role"]]
            technical = bool(role[4])
            nb = [lat[j] for j in neighbours.get(p["idx"], [])]
            if technical and rng.random() < 0.75:
                repos = []
                langs = role[4]
                for r in range(int(rng.integers(2, 7))):
                    skill = sorted(p["skills"])[r % len(p["skills"])]
                    topics = [skill.replace(" ", "-")]
                    if rng.random() < 0.15:  # noise: a topic that is not really theirs
                        topics.append(str(rng.choice(["blockchain", "game-development", "robotics"])))
                    repos.append({"name": f"{skill.replace(' ', '-')}-{r}", "language": langs[int(rng.integers(len(langs)))], "topics": topics,
                                  "description": f"Experiments with {skill}", "stars": int(rng.integers(0, 40)),
                                  "pushed_at": f"202{int(rng.integers(4, 7))}-0{int(rng.integers(1, 10))}-15T10:00:00Z"})
                world.github[p["handle"]] = {
                    "id": 100000 + p["idx"], "name": p["name"], "bio": f"{role[1]}. Into {', '.join(sorted(p['interests'])[:2])}.",
                    "location": cities[p["city"]][0], "company": None, "repos": repos,
                    "following": [x["handle"] for x in nb if ROLES[x["role"]][4] and rng.random() < 0.7], "orgs": [],
                }
                svc.connect_api(u, "github", p["handle"])
                svc.sync(u, "github")
            if rng.random() < 0.6:
                svc.import_export(u, "linkedin", fixtures.linkedin_export({
                    "first": p["name"].split()[0], "last": p["name"].split()[1], "headline": u.headline,
                    "summary": f"I work on {', '.join(sorted(p['skills'])[:3])}.", "industry": role[1], "city": u.city,
                    "skills": [s for s in sorted(p["skills"]) if rng.random() < 0.8],
                    "positions": [{"company": "Example Co", "title": u.headline.split(" in ")[0], "description": f"Working on {sorted(p['skills'])[0]}"}],
                    "connections": [{"first": x["name"].split()[0], "last": x["name"].split()[1], "email": x["email"] if rng.random() < 0.5 else "",
                                     "url": f"https://www.linkedin.com/in/{x['handle']}"} for x in nb if rng.random() < 0.7],
                }))
                # each member's own profile URL slug is a self identifier for contact matching
                svc.import_export(u, "manual", {"self.json": json.dumps({"self": [{"kind": "linkedin", "value": p["handle"]}]}).encode()}, scopes=["profile"])
            if rng.random() < 0.5:
                artists = {a.title(): int(rng.integers(8, 60)) for a in sorted(p["artists"])}
                if rng.random() < 0.3:
                    artists[str(rng.choice(list(ARTIST_GENRES))).title()] = int(rng.integers(3, 8))  # a passing listen
                svc.import_export(u, "spotify", fixtures.spotify_export({"artists": artists, "saved_artists": []}))
            if rng.random() < 0.5:
                topics = [t.title() for t in sorted(p["interests"]) if rng.random() < 0.6]
                if rng.random() < 0.4:
                    topics.append(str(rng.choice(["Fashion", "Travel", "Cooking", "Gym"])))  # Instagram's guess, possibly wrong
                svc.import_export(u, "instagram", fixtures.instagram_export({
                    "handle": p["handle"], "topics": topics, "following": [x["handle"] for x in nb if rng.random() < 0.5],
                }))
            if rng.random() < 0.3:
                subs = [subreddit_for[i] for i in sorted(p["interests"]) if i in subreddit_for]
                if subs:
                    svc.import_export(u, "reddit", fixtures.reddit_export({"subreddits": subs}))
        # contact lists were imported one member at a time; resolve again now that all exist
        for u in users:
            svc.resolve_mutuals(u)

    # --- some members review what was inferred about them
    if review_inferences:
        from sqlalchemy import select

        from ..models import Attribute

        for p, u in zip(lat, users, strict=True):
            if rng.random() > 0.6:
                continue
            truth = {tax.canonical(x, "interest")[0] for x in (*p["skills"], *p["interests"], *p["genres"])}
            pending = list(db.scalars(select(Attribute).where(Attribute.user_id == u.id, Attribute.review == "pending")))
            seen: set[str] = set()
            for a in pending:
                if a.concept in seen or a.review != "pending":
                    continue
                seen.add(a.concept)
                true = a.concept in truth
                if rng.random() < (0.8 if true else 0.15):
                    identity.review_inference(db, u.id, a.id, True)
                elif not true and rng.random() < 0.6:
                    identity.review_inference(db, u.id, a.id, False)

    # --- a few project groups (hyperedges)
    by_city: dict[int, list[dict]] = {}
    for p in lat:
        by_city.setdefault(p["city"], []).append(p)
    for city, members in by_city.items():
        for g in range(max(1, len(members) // 25)):
            size = int(rng.integers(3, 6))
            if len(members) < size:
                continue
            chosen = rng.choice(len(members), size=size, replace=False)
            grp = Group(name=f"{cities[city][0]} project circle {g + 1}", kind="project")
            db.add(grp)
            db.flush()
            for c in chosen:
                db.add(GroupMember(group_id=grp.id, user_id=members[int(c)]["id"]))
    db.flush()

    for p in lat:
        people[p["id"]] = TruePerson(
            id=p["id"], name=p["name"], role=p["role"], family=p["family"], seniority=p["seniority"], skills=p["skills"], needs=p["needs"],
            interests=p["interests"], genres=p["genres"], artists=p["artists"], intents=p["intents"], city=p["city"], loc=p["loc"],
            remote=p["remote"], slots=p["slots"], values=p["values"], reliability=p["reliability"],
        )
    for i, j, _ in ties:
        people[lat[i]["id"]].ties.add(lat[j]["id"])
        people[lat[j]["id"]].ties.add(lat[i]["id"])
    return World(people, seed)


def stable_int(s: str) -> int:
    return zlib.crc32(s.encode())
