"""Offline stand-ins for external providers.

`FixtureWorld` serves the GitHub REST API through an httpx MockTransport, so the connector's
real request, pagination, rate-limit and token code runs unchanged without network access.
The export builders produce files in the same layout as real provider exports.

Nothing here is real personal data: personas come from the synthetic population generator.
"""

from __future__ import annotations

import csv
import io
import json
import zlib
from collections import deque
from urllib.parse import parse_qs

import httpx


class FixtureWorld:
    def __init__(self) -> None:
        self.github: dict[str, dict] = {}  # login -> persona
        self.faults: dict[str, deque[str]] = {}  # provider -> queued faults
        self.down: set[str] = set()
        self.revoked_tokens: set[str] = set()
        self.requests: list[str] = []

    def queue_fault(self, provider: str, *faults: str) -> None:
        """faults: '429', '500', '401', 'timeout'. Consumed one per request."""
        self.faults.setdefault(provider, deque()).extend(faults)

    # ---- GitHub -------------------------------------------------------------------------
    def github_transport(self) -> httpx.MockTransport:
        def handler(request: httpx.Request) -> httpx.Response:
            self.requests.append(f"{request.method} {request.url.path}")
            if "github" in self.down:
                raise httpx.ConnectError("github is unreachable", request=request)
            q = self.faults.get("github")
            if q:
                fault = q.popleft()
                if fault == "429":
                    return httpx.Response(429, headers={"retry-after": "2", "x-ratelimit-remaining": "0"}, json={"message": "rate limit"})
                if fault == "500":
                    return httpx.Response(502, json={"message": "bad gateway"})
                if fault == "401":
                    return httpx.Response(401, json={"message": "Bad credentials"})
                if fault == "timeout":
                    raise httpx.ReadTimeout("timed out", request=request)
            path = request.url.path
            if path == "/login/oauth/access_token":
                code = parse_qs(request.content.decode()).get("code", [""])[0]
                if code not in self.github:
                    return httpx.Response(200, json={"error": "bad_verification_code", "error_description": "The code is incorrect or expired."})
                return httpx.Response(200, json={"access_token": f"fx-{code}", "scope": "read:user", "token_type": "bearer"})
            token = request.headers.get("authorization", "").removeprefix("Bearer ")
            login = token.removeprefix("fx-")
            if token in self.revoked_tokens or login not in self.github:
                return httpx.Response(401, json={"message": "Bad credentials"})
            p = self.github[login]
            page = int(request.url.params.get("page", "1"))
            per = int(request.url.params.get("per_page", "30"))

            def paged(items: list[dict]) -> httpx.Response:
                chunk = items[(page - 1) * per : page * per]
                headers = {}
                if page * per < len(items):
                    nxt = request.url.copy_merge_params({"page": str(page + 1), "per_page": str(per)})
                    headers["link"] = f'<{nxt}>; rel="next"'
                return httpx.Response(200, json=chunk, headers=headers)

            if path == "/user":
                return httpx.Response(200, json={
                    "id": p["id"], "login": login, "name": p.get("name"), "bio": p.get("bio"), "location": p.get("location"),
                    "company": p.get("company"), "created_at": p.get("created_at", "2019-01-01T00:00:00Z"),
                    "followers": len(p.get("following", [])), "public_repos": len(p.get("repos", [])),
                })
            if path == "/user/repos":
                return paged([
                    {"id": p["id"] * 1000 + i, "name": r["name"], "description": r.get("description", ""), "language": r.get("language"),
                     "topics": r.get("topics", []), "stargazers_count": r.get("stars", 0), "pushed_at": r.get("pushed_at"),
                     "private": False, "fork": r.get("fork", False)}
                    for i, r in enumerate(p.get("repos", []))
                ])
            if path == "/user/following":
                return paged([{"id": zlib.crc32(f.encode()), "login": f} for f in p.get("following", [])])
            if path == "/user/orgs":
                return paged([{"id": zlib.crc32(o.encode()), "login": o} for o in p.get("orgs", [])])
            if path == "/applications/grant":
                return httpx.Response(204)
            return httpx.Response(404, json={"message": "Not Found"})

        return httpx.MockTransport(handler)


_world: FixtureWorld | None = None


def get_world() -> FixtureWorld:
    global _world
    if _world is None:
        _world = FixtureWorld()
    return _world


def reset_world() -> FixtureWorld:
    global _world
    _world = FixtureWorld()
    return _world


# ---- export builders (same file layout as the real exports) --------------------------------
def _csv(header: list[str], rows: list[list[str]], preamble: str = "") -> bytes:
    buf = io.StringIO()
    if preamble:
        buf.write(preamble + "\n\n")
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return buf.getvalue().encode()


def linkedin_export(p: dict) -> dict[str, bytes]:
    return {
        "Profile.csv": _csv(
            ["First Name", "Last Name", "Headline", "Summary", "Industry", "Geo Location"],
            [[p.get("first", ""), p.get("last", ""), p.get("headline", ""), p.get("summary", ""), p.get("industry", ""), p.get("city", "")]],
        ),
        "Skills.csv": _csv(["Name"], [[s] for s in p.get("skills", [])]),
        "Positions.csv": _csv(
            ["Company Name", "Title", "Description", "Location", "Started On", "Finished On"],
            [[x["company"], x["title"], x.get("description", ""), p.get("city", ""), x.get("started", "Jan 2022"), x.get("finished", "")] for x in p.get("positions", [])],
        ),
        "Connections.csv": _csv(
            ["First Name", "Last Name", "URL", "Email Address", "Company", "Position", "Connected On"],
            [[c.get("first", ""), c.get("last", ""), c.get("url", ""), c.get("email", ""), "", "", "01 Mar 2024"] for c in p.get("connections", [])],
            preamble="Notes:\n\"When exporting your connection data, you may notice that some of the email addresses are missing.\"",
        ),
    }


def spotify_export(p: dict) -> dict[str, bytes]:
    rows = []
    for artist, plays in p.get("artists", {}).items():
        for i in range(plays):
            rows.append({"endTime": f"2026-{(i % 11) + 1:02d}-{(i % 27) + 1:02d} 20:15", "artistName": artist, "trackName": f"Track {i % 7}", "msPlayed": 185000})
    return {
        "Spotify Account Data/StreamingHistory_music_0.json": json.dumps(rows).encode(),
        "Spotify Account Data/YourLibrary.json": json.dumps({"tracks": [], "artists": [{"name": a} for a in p.get("saved_artists", [])]}).encode(),
    }


def instagram_export(p: dict) -> dict[str, bytes]:
    return {
        "preferences/your_topics/your_topics.json": json.dumps({
            "topics_your_topics": [{"title": "", "string_map_data": {"Name": {"value": t}}} for t in p.get("topics", [])]
        }).encode(),
        "connections/followers_and_following/following.json": json.dumps({
            "relationships_following": [{"title": "", "string_list_data": [{"href": f"https://www.instagram.com/{h}", "value": h, "timestamp": 1700000000}]} for h in p.get("following", [])]
        }).encode(),
        "personal_information/personal_information/personal_information.json": json.dumps({
            "profile_user": [{"string_map_data": {"Username": {"value": p.get("handle", "")}}}]
        }).encode(),
    }


def reddit_export(p: dict) -> dict[str, bytes]:
    return {"subscribed_subreddits.csv": _csv(["subreddit"], [[s] for s in p.get("subreddits", [])])}


SAMPLE_PERSONA = {
    "github": {
        "id": 424242, "name": "Sample Member", "bio": "Backend engineer. Into distributed systems, climbing and jazz.",
        "location": "Berlin", "company": "@example-co",
        "repos": [
            {"name": "event-pipeline", "language": "Python", "topics": ["data-engineering", "etl"], "description": "Streaming ETL for analytics", "stars": 12, "pushed_at": "2026-10-02T10:00:00Z"},
            {"name": "raft-notes", "language": "Rust", "topics": ["distributed-systems"], "description": "Notes and experiments with Raft consensus", "stars": 31, "pushed_at": "2026-11-12T10:00:00Z"},
            {"name": "boulder-log", "language": "TypeScript", "topics": ["react"], "description": "Tiny app to log climbing sessions", "stars": 2, "pushed_at": "2025-06-01T10:00:00Z"},
        ],
        "following": [], "orgs": ["example-co"],
    },
    "linkedin": {
        "first": "Sample", "last": "Member", "headline": "Backend engineer building data pipelines", "summary": "I like distributed systems and mentoring.",
        "industry": "Software Development", "city": "Berlin", "skills": ["Python", "PostgreSQL", "Distributed Systems", "Mentoring"],
        "positions": [{"company": "Example Co", "title": "Senior Backend Engineer", "description": "APIs and data pipelines", "started": "Mar 2023"}],
        "connections": [],
    },
    "spotify": {"artists": {"Miles Davis": 40, "Kamasi Washington": 22, "Bonobo": 18, "Radiohead": 9}, "saved_artists": ["Nina Simone"]},
    "instagram": {"handle": "sample.member", "topics": ["Rock Climbing", "Coffee", "Travel", "Photography"], "following": []},
    "reddit": {"subreddits": ["climbing", "rust", "Jazz", "specialtycoffee", "dataengineering"]},
}
