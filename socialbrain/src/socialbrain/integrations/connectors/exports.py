"""Importers for data exports that users download from a provider themselves.

These are the resilient route: they depend on the user's legal right to their own data
(GDPR Art. 20 and similar), not on an API a provider may withdraw. Each importer reads only
the files it names and ignores everything else in the archive.
"""

from __future__ import annotations

import csv
import io
import json
from collections import Counter
from datetime import datetime

from ...core.taxonomy import get_taxonomy
from ..base import (
    ConnectorSpec,
    ContactRef,
    ExportConnector,
    Interpretation,
    InvalidExport,
    NormalizedRecord,
    ScopeSpec,
    Signal,
)

# Small illustrative artist->genre table so exports (which carry no genre data) can still be
# generalised. Exact shared artists always match, with or without this table.
ARTIST_GENRES: dict[str, str] = {
    "miles davis": "jazz", "john coltrane": "jazz", "nina simone": "jazz", "kamasi washington": "jazz",
    "b.b. king": "blues", "muddy waters": "blues", "bach": "classical", "max richter": "classical",
    "radiohead": "indie", "arctic monkeys": "indie", "tame impala": "indie", "the national": "indie",
    "led zeppelin": "rock", "pink floyd": "rock", "queen": "rock", "kendrick lamar": "hip hop",
    "j. cole": "hip hop", "tyler, the creator": "hip hop", "daft punk": "electronic", "four tet": "electronic",
    "bonobo": "electronic", "charlotte de witte": "techno", "amelie lens": "techno", "fred again..": "house",
    "disclosure": "house", "taylor swift": "pop", "dua lipa": "pop", "metallica": "metal", "tool": "metal",
    "bon iver": "folk", "phoebe bridgers": "folk", "frank ocean": "r&b", "sza": "r&b", "bob marley": "reggae",
    "bad bunny": "latin", "rosalia": "latin", "burna boy": "afrobeats", "wizkid": "afrobeats", "bts": "k-pop",
    "brian eno": "ambient", "aphex twin": "ambient", "the clash": "punk", "idles": "punk",
    "johnny cash": "country", "vulfpeck": "funk", "fairuz": "arabic music", "amr diab": "arabic music",
}


def _find(files: dict[str, bytes], *suffixes: str) -> list[tuple[str, bytes]]:
    out = []
    for path, content in files.items():
        p = path.lower().replace("\\", "/")
        if any(p.endswith(s.lower()) for s in suffixes):
            out.append((path, content))
    return out


def _csv_rows(content: bytes, header_must_contain: str) -> list[dict]:
    text = content.decode("utf-8-sig", errors="replace")
    lines = text.splitlines()
    # LinkedIn puts free-text notes above the header row in some files.
    start = next((i for i, ln in enumerate(lines[:10]) if header_must_contain.lower() in ln.lower()), 0)
    return list(csv.DictReader(io.StringIO("\n".join(lines[start:]))))


def _json(content: bytes):
    try:
        return json.loads(content.decode("utf-8-sig"))
    except (ValueError, UnicodeDecodeError) as e:
        raise InvalidExport("a file in the export is not valid JSON") from e


def _date(s: str | None, fmts: tuple[str, ...]) -> datetime | None:
    for f in fmts:
        try:
            return datetime.strptime((s or "").strip(), f)
        except ValueError:
            continue
    return None


# ---------------------------------------------------------------------------------------
class LinkedInExport(ExportConnector):
    spec = ConnectorSpec(
        provider="linkedin",
        title="LinkedIn (data export)",
        route="export",
        summary="Skills, positions and connections from the archive you download from LinkedIn.",
        scopes=[
            ScopeSpec("profile", "Your headline and summary.", True, ("profession",)),
            ScopeSpec("skills", "Skills you listed.", False, ("skill",)),
            ScopeSpec("positions", "Your work history.", False, ("profession",)),
            ScopeSpec("connections", "Your connections, kept only as keyed hashes to find mutual members.", False, ("social_graph",)),
        ],
        capabilities=("skill", "profession", "social_graph"),
        default_retention_days=30,
        on_termination="retain_until_expiry",
        data_policy="Connection names and emails are never stored: each identifier is replaced by a keyed hash at import.",
        fallback="Skills and work history can be stated natively.",
        export_help="LinkedIn > Settings > Data privacy > Get a copy of your data. Upload the ZIP or the CSV files.",
        feasibility="BUILD NOW (user export only)",
    )

    def parse(self, files: dict[str, bytes]) -> list[NormalizedRecord]:
        recs: list[NormalizedRecord] = []
        for _, c in _find(files, "Profile.csv"):
            for i, row in enumerate(_csv_rows(c, "First Name")):
                recs.append(NormalizedRecord("profile", f"profile-{i}", {
                    "headline": row.get("Headline", ""), "summary": row.get("Summary", ""),
                    "industry": row.get("Industry", ""), "location": row.get("Geo Location", ""),
                }))
        for _, c in _find(files, "Skills.csv"):
            for row in _csv_rows(c, "Name"):
                if row.get("Name"):
                    recs.append(NormalizedRecord("skill", row["Name"].lower(), {"name": row["Name"]}))
        for _, c in _find(files, "Positions.csv"):
            for i, row in enumerate(_csv_rows(c, "Company Name")):
                recs.append(NormalizedRecord("position", f"pos-{i}", {
                    "company": row.get("Company Name", ""), "title": row.get("Title", ""),
                    "description": row.get("Description", ""), "started": row.get("Started On", ""),
                    "finished": row.get("Finished On", ""),
                }))
        for _, c in _find(files, "Connections.csv"):
            for row in _csv_rows(c, "First Name"):
                url, email = (row.get("URL") or "").strip(), (row.get("Email Address") or "").strip()
                if url or email:
                    recs.append(NormalizedRecord("connection", url or email, {
                        "url": url, "email": email, "connected_on": row.get("Connected On", ""),
                    }))
        if not recs:
            raise InvalidExport("no LinkedIn files recognised (expected Profile.csv, Skills.csv, Positions.csv or Connections.csv)")
        return recs

    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        tax = get_taxonomy()
        out = Interpretation()
        for r in records:
            d = r.data
            if r.record_type == "profile" and "profile" in scopes:
                for cid, span in tax.extract(f"{d.get('headline', '')}. {d.get('summary', '')}"):
                    out.signals.append(Signal(tax.get(cid).dimension, cid, "inferred", 0.65, evidence={"from": "linkedin headline/summary", "matched_text": span}))
                if d.get("industry"):
                    out.signals.append(Signal("profession", d["industry"], "user_provided", 0.9, evidence={"from": "linkedin industry"}))
            elif r.record_type == "skill" and "skills" in scopes:
                # The user listed these themselves on LinkedIn: user-provided, via import.
                out.signals.append(Signal("skill", d["name"], "user_provided", 0.9, evidence={"from": "linkedin skills list"}))
            elif r.record_type == "position" and "positions" in scopes:
                when = _date(d.get("started"), ("%b %Y", "%Y"))
                if d.get("title"):
                    current = not d.get("finished")
                    out.signals.append(Signal("profession", d["title"], "user_provided", 0.9, weight=1.0 if current else 0.6,
                                              evidence={"from": "linkedin position", "company": d.get("company", "")}, observed_at=when))
                for cid, span in tax.extract(f"{d.get('title', '')}. {d.get('description', '')}"):
                    if tax.get(cid).dimension == "skill":
                        out.signals.append(Signal("skill", cid, "inferred", 0.6, evidence={"from": "linkedin position text", "matched_text": span}, observed_at=when))
            elif r.record_type == "connection" and "connections" in scopes:
                if d.get("email"):
                    out.contacts.append(ContactRef("email", d["email"]))
                if d.get("url"):
                    out.contacts.append(ContactRef("linkedin", d["url"].rstrip("/").rsplit("/", 1)[-1]))
        return out


# ---------------------------------------------------------------------------------------
class SpotifyExport(ExportConnector):
    spec = ConnectorSpec(
        provider="spotify",
        title="Spotify (data export)",
        route="export",
        summary="Artists you listen to most, from the account data file Spotify sends you.",
        scopes=[
            ScopeSpec("listening", "Your streaming history, reduced to artist play counts.", True, ("music",)),
            ScopeSpec("library", "Artists and tracks you saved.", False, ("music",)),
        ],
        capabilities=("music",),
        default_retention_days=30,
        data_policy="Only per-artist play counts are kept. Individual plays and timestamps are discarded at import.",
        fallback="Music taste can be stated natively as genres and artists.",
        export_help="Spotify > Account > Privacy > Download your data. Upload StreamingHistory*.json / YourLibrary.json.",
        feasibility="BUILD NOW (user export only). The Web API caps unreviewed apps at a handful of users.",
    )

    def parse(self, files: dict[str, bytes]) -> list[NormalizedRecord]:
        plays: Counter[str] = Counter()
        last: dict[str, str] = {}
        saved: set[str] = set()
        found = False
        for path, c in files.items():
            name = path.lower().rsplit("/", 1)[-1]
            if name.startswith(("streaminghistory", "streaming_history")) and name.endswith(".json"):
                found = True
                for row in _json(c):
                    artist = row.get("artistName") or row.get("master_metadata_album_artist_name")
                    ms = row.get("msPlayed", row.get("ms_played", 0)) or 0
                    if artist and ms >= 30_000:
                        plays[artist] += 1
                        ts = row.get("endTime") or row.get("ts") or ""
                        last[artist] = max(last.get(artist, ""), ts)
            elif name == "yourlibrary.json":
                found = True
                lib = _json(c)
                for t in lib.get("tracks", []):
                    if t.get("artist"):
                        saved.add(t["artist"])
                for a in lib.get("artists", []):
                    if a.get("name"):
                        saved.add(a["name"])
        if not found:
            raise InvalidExport("no Spotify files recognised (expected StreamingHistory*.json or YourLibrary.json)")
        recs = [NormalizedRecord("artist_plays", a.lower(), {"artist": a, "plays": n, "last": last.get(a, "")}) for a, n in plays.most_common(200)]
        recs += [NormalizedRecord("saved_artist", a.lower(), {"artist": a}) for a in sorted(saved)]
        return recs

    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        out = Interpretation()
        plays = [r for r in records if r.record_type == "artist_plays"]
        top = max((r.data["plays"] for r in plays), default=1)
        genres: Counter[str] = Counter()
        for r in plays[:40]:
            share = r.data["plays"] / top
            when = _date(r.data.get("last", "")[:10], ("%Y-%m-%d",))
            out.signals.append(Signal("music", r.data["artist"], "verified", 1.0, weight=round(0.3 + 0.7 * share, 2),
                                      evidence={"from": "spotify listening history", "plays": r.data["plays"]}, observed_at=when))
            g = ARTIST_GENRES.get(r.data["artist"].lower())
            if g:
                genres[g] += r.data["plays"]
        if "library" in scopes:
            for r in records:
                if r.record_type == "saved_artist":
                    out.signals.append(Signal("music", r.data["artist"], "verified", 1.0, weight=0.6, evidence={"from": "spotify library"}))
                    g = ARTIST_GENRES.get(r.data["artist"].lower())
                    if g:
                        genres[g] += 3
        total = sum(genres.values()) or 1
        for g, n in genres.items():
            out.signals.append(Signal("music", g, "inferred", confidence=min(0.9, 0.5 + n / total), weight=round(0.4 + 0.6 * n / total, 2),
                                      evidence={"from": "genres of artists in listening history", "plays": n}))
        return out


# ---------------------------------------------------------------------------------------
class InstagramExport(ExportConnector):
    spec = ConnectorSpec(
        provider="instagram",
        title="Instagram (data export)",
        route="export",
        summary="Topics Instagram associates with you and the accounts you follow, from your export.",
        scopes=[
            ScopeSpec("topics", "The 'Your topics' list Instagram derived for you.", True, ("interest",)),
            ScopeSpec("following", "Accounts you follow, kept only as keyed hashes to find mutual members.", False, ("social_graph",)),
        ],
        capabilities=("interest", "social_graph"),
        default_retention_days=30,
        data_policy="Messages, photos and comments in the export are never read. Followed handles are hashed at import.",
        fallback="Interests can be stated natively.",
        export_help="Instagram > Accounts Center > Your information and permissions > Download your information (JSON).",
        feasibility="BUILD NOW (user export only). The API serves professional accounts only.",
    )

    def parse(self, files: dict[str, bytes]) -> list[NormalizedRecord]:
        recs: list[NormalizedRecord] = []
        for _, c in _find(files, "your_topics.json"):
            for item in _json(c).get("topics_your_topics", []):
                name = item.get("string_map_data", {}).get("Name", {}).get("value")
                if name:
                    recs.append(NormalizedRecord("topic", name.lower(), {"name": name}))
        for _, c in _find(files, "following.json"):
            for item in _json(c).get("relationships_following", []):
                for s in item.get("string_list_data", []):
                    if s.get("value"):
                        recs.append(NormalizedRecord("following", s["value"].lower(), {"handle": s["value"]}))
        for _, c in _find(files, "personal_information.json"):
            for item in _json(c).get("profile_user", []):
                handle = item.get("string_map_data", {}).get("Username", {}).get("value")
                if handle:
                    recs.append(NormalizedRecord("profile", handle.lower(), {"handle": handle}))
        if not recs:
            raise InvalidExport("no Instagram files recognised (expected your_topics.json, following.json or personal_information.json)")
        return recs

    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        tax = get_taxonomy()
        out = Interpretation()
        for r in records:
            if r.record_type == "topic" and "topics" in scopes:
                cid = tax.resolve(r.data["name"]) or next((c for c, _ in tax.extract(r.data["name"])), None)
                if cid and tax.get(cid).dimension in ("interest", "music"):
                    # Instagram's own inference about the user: weak evidence, clearly labelled.
                    out.signals.append(Signal(tax.get(cid).dimension, cid, "inferred", 0.5, weight=0.7,
                                              evidence={"from": "instagram 'your topics' (derived by Instagram)", "topic": r.data["name"]}))
            elif r.record_type == "following" and "following" in scopes:
                out.contacts.append(ContactRef("instagram", r.data["handle"]))
            elif r.record_type == "profile":
                out.external_id = r.data["handle"]
                out.contacts.append(ContactRef("instagram", r.data["handle"], is_self=True))
        return out


# ---------------------------------------------------------------------------------------
class RedditExport(ExportConnector):
    spec = ConnectorSpec(
        provider="reddit",
        title="Reddit (data export)",
        route="export",
        summary="Communities you subscribe to, from your Reddit data request.",
        scopes=[ScopeSpec("subscriptions", "Subreddits you joined.", True, ("interest", "community"))],
        capabilities=("interest", "community"),
        default_retention_days=30,
        data_policy="Only subreddit names are read. Posts, comments, votes and messages are ignored.",
        fallback="Interests and communities can be stated natively.",
        export_help="reddit.com/settings/data-request. Upload subscribed_subreddits.csv.",
        feasibility="BUILD NOW (user export only). Public Data API access for new apps is closing.",
    )

    def parse(self, files: dict[str, bytes]) -> list[NormalizedRecord]:
        recs = []
        for _, c in _find(files, "subscribed_subreddits.csv"):
            for row in _csv_rows(c, "subreddit"):
                if row.get("subreddit"):
                    recs.append(NormalizedRecord("subreddit", row["subreddit"].lower(), {"name": row["subreddit"]}))
        if not recs:
            raise InvalidExport("no Reddit files recognised (expected subscribed_subreddits.csv)")
        return recs

    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        import re

        tax = get_taxonomy()
        out = Interpretation()
        for r in records:
            name = r.data["name"]
            out.communities.append(f"reddit:{name.lower()}")
            spaced = re.sub(r"(?<=[a-z])(?=[A-Z])|_", " ", name).lower()
            cid = tax.resolve(spaced) or tax.resolve(name.lower()) or next((c for c, _ in tax.extract(spaced)), None)
            if cid:
                out.signals.append(Signal(tax.get(cid).dimension, cid, "inferred", 0.6, weight=0.7,
                                          evidence={"from": "reddit subscription", "subreddit": name}))
        return out


# ---------------------------------------------------------------------------------------
class ManualImport(ExportConnector):
    """Provider-neutral JSON import, so any future source can be mapped without new code:

    {"interests": [...], "music": [...], "skills": [...], "projects": [...],
     "contacts": [{"kind": "email", "value": "..."}], "self": [{"kind": "email", "value": "..."}]}
    """

    spec = ConnectorSpec(
        provider="manual",
        title="Generic import (JSON)",
        route="manual",
        summary="Bring data from any other source in Social Print's open import format.",
        scopes=[
            ScopeSpec("profile", "Interests, music, skills and projects in the file.", True, ("interest", "music", "skill", "project")),
            ScopeSpec("contacts", "Contact identifiers in the file, kept only as keyed hashes.", False, ("social_graph",)),
        ],
        capabilities=("interest", "music", "skill", "project", "social_graph"),
        default_retention_days=30,
        data_policy="Stored encrypted; contact identifiers are hashed at import.",
        fallback="This is the fallback for every other connector.",
        feasibility="BUILD NOW",
    )

    def parse(self, files: dict[str, bytes]) -> list[NormalizedRecord]:
        recs = []
        for _path, c in files.items():
            doc = _json(c)
            if not isinstance(doc, dict):
                raise InvalidExport("import file must be a JSON object")
            for key, rtype in (("interests", "interest"), ("music", "music"), ("skills", "skill"), ("projects", "project")):
                for v in doc.get(key, []):
                    recs.append(NormalizedRecord(rtype, str(v).lower(), {"value": str(v)}))
            for key, is_self in (("contacts", False), ("self", True)):
                for cref in doc.get(key, []):
                    if isinstance(cref, dict) and cref.get("kind") and cref.get("value"):
                        recs.append(NormalizedRecord("self" if is_self else "contact", f"{cref['kind']}:{cref['value']}".lower(), cref))
        if not recs:
            raise InvalidExport("nothing importable found in the file")
        return recs

    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        out = Interpretation()
        for r in records:
            if r.record_type in ("interest", "music", "skill", "project") and "profile" in scopes:
                out.signals.append(Signal(r.record_type, r.data["value"], "user_provided", 0.9, evidence={"from": "manual import"}))
            elif r.record_type == "contact" and "contacts" in scopes:
                out.contacts.append(ContactRef(r.data["kind"], r.data["value"]))
            elif r.record_type == "self":
                out.contacts.append(ContactRef(r.data["kind"], r.data["value"], is_self=True))
        return out
