"""Where places are: a world list of towns, enough to answer "who do I know in Germany?" and to
put people on a map by the city they are based in.

The list is every town of 15,000 people or more, from GeoNames (CC BY 4.0, www.geonames.org),
bundled in `data/places.tsv.gz` (see scripts/build_places.py). It runs offline: no lookups leave
the server. A member picks their city from it; the map draws them at the city's middle, never
where they live. A place it does not know is reported as unknown, never guessed.
"""

from __future__ import annotations

import gzip
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data" / "places.tsv.gz"


@dataclass(frozen=True)
class Place:
    id: int
    name: str
    region: str  # state or province, where known
    country: str
    country_code: str
    region_code: str
    lat: float
    lon: float
    population: int

    @property
    def label(self) -> str:
        return ", ".join(x for x in (self.name, self.region, self.country) if x)

    def as_dict(self) -> dict:
        return {"id": self.id, "name": self.name, "region": self.region, "country": self.country, "label": self.label,
                "lat": self.lat, "lon": self.lon}


def fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower().strip()


@dataclass
class _World:
    places: list[Place]
    by_id: dict[int, Place]
    by_name: dict[str, list[Place]]  # folded name -> places, most populous first
    countries: dict[str, str]  # code -> name
    regions: dict[str, str]  # "US.CA" -> "California"


@lru_cache(maxsize=1)
def _world() -> _World:
    countries: dict[str, str] = {}
    regions: dict[str, str] = {}
    rows: list[list[str]] = []
    for line in gzip.decompress(DATA.read_bytes()).decode().splitlines():
        if not line or line.startswith("#"):
            continue
        f = line.split("\t")
        if f[0] == "C":
            countries[f[1]] = f[2]
        elif f[0] == "R":
            regions[f[1]] = f[2]
        else:
            rows.append(f)
    out: list[Place] = []
    by_name: dict[str, list[Place]] = {}
    for f in rows:  # already most populous first
        cc = f[3]
        p = Place(int(f[0]), f[1], regions.get(f"{cc}.{f[2]}", ""), countries.get(cc, cc), cc, f[2], float(f[4]), float(f[5]), int(f[6]))
        out.append(p)
        by_name.setdefault(fold(p.name), []).append(p)
    for f, p in zip(rows, out, strict=True):  # everyday names count after every town's own name
        for alias in filter(None, f[7].split("|") if len(f) > 7 else []):
            by_name.setdefault(fold(alias), []).append(p)
    return _World(out, {p.id: p for p in out}, by_name, countries, regions)


def get(place_id: int | None) -> Place | None:
    return _world().by_id.get(place_id) if place_id else None


# Short names people use that the list does not carry.
NICKNAMES = {"nyc": "new york city", "sf": "san francisco", "la": "los angeles", "dc": "washington"}


def lookup(city: str | None) -> Place | None:
    """The most populous town with this name."""
    key = fold(city or "")
    found = _world().by_name.get(NICKNAMES.get(key, key))
    return found[0] if found else None


def search(q: str, limit: int = 8) -> list[dict]:
    """Towns whose name starts with what was typed, biggest first. For the city picker."""
    q = fold(q)
    if len(q) < 2:
        return []
    out = []
    for p in _world().places:
        if fold(p.name).startswith(q):
            out.append(p.as_dict())
            if len(out) >= limit:
                break
    return out


# Areas bigger than a town and smaller than a country. US states are areas too (see parse_place).
REGIONS: dict[str, tuple[str, set[str]]] = {
    "bay area": ("Bay Area", {"san francisco", "oakland", "san jose", "livermore", "berkeley", "palo alto", "fremont", "hayward",
                              "sunnyvale", "santa clara", "mountain view", "san mateo", "redwood city", "walnut creek", "pleasanton",
                              "dublin", "san leandro", "richmond", "concord", "daly city", "san rafael", "milpitas", "cupertino"}),
    "silicon valley": ("Silicon Valley", {"san jose", "palo alto", "sunnyvale", "santa clara", "mountain view", "cupertino", "milpitas"}),
}
# other names for countries -> the name GeoNames uses
COUNTRY_ALIASES: dict[str, str] = {
    "deutschland": "Germany", "uk": "United Kingdom", "britain": "United Kingdom", "great britain": "United Kingdom",
    "england": "United Kingdom", "scotland": "United Kingdom", "wales": "United Kingdom", "the uk": "United Kingdom",
    "holland": "Netherlands", "the netherlands": "Netherlands", "usa": "United States", "us": "United States",
    "the us": "United States", "the usa": "United States", "america": "United States", "the united states": "United States",
    "uae": "United Arab Emirates", "the uae": "United Arab Emirates", "korea": "South Korea",
}


def _country_names() -> dict[str, str]:
    names = {fold(n): n for n in _world().countries.values()}
    names |= {k[4:]: n for k, n in names.items() if k.startswith("the ")}
    return names | {k: names.get(fold(v), v) for k, v in COUNTRY_ALIASES.items()}


def _us_states() -> dict[str, tuple[str, str]]:
    return {fold(n): (k.split(".", 1)[1], n) for k, n in _world().regions.items() if k.startswith("US.")}


def country_of(city: str | None) -> str | None:
    p = lookup(city)
    return p.country if p else None


def coords_of(city: str | None, place_id: int | None = None) -> tuple[float, float] | None:
    """The middle of a town: where a member based there is drawn on a map."""
    p = get(place_id) or lookup(city)
    return (p.lat, p.lon) if p else None


def pin(city: str | None, place_id: int | None = None) -> dict:
    """Where to draw someone: the town they are based in, its country, and the town's middle."""
    p = get(place_id) or lookup(city)
    return {"country": p.country if p else None, "lat": p.lat if p else None, "lon": p.lon if p else None}


# Words that are also the names of towns but almost never mean them in a request.
NOT_PLACES = {"person", "general", "sales", "python", "design", "marketing", "music", "tech", "media", "progress", "time",
              "love", "mind", "touch", "need", "college", "school", "university", "the city", "town"}


def parse_place(text: str) -> dict | None:
    """'someone in Germany for sales' -> {'kind': 'country', 'name': 'Germany'}. Unknown -> {'kind': 'unknown', ...}."""
    m = re.search(r"\b(?:in|from|around|near|based in)\s+((?:the\s+)?[A-ZÀ-Ý][\w'À-ÿ-]*(?:\s+[A-ZÀ-Ý][\w'À-ÿ-]*){0,2})", text)
    if not m:
        return None
    words = m.group(1).split()
    countries, states = _country_names(), _us_states()
    for n in range(len(words), 0, -1):  # longest name first: "New York" before "New"
        cand = fold(" ".join(words[:n]))
        bare = cand[4:] if cand.startswith("the ") else cand
        if bare in REGIONS:
            return {"kind": "region", "name": REGIONS[bare][0], "cities": sorted(REGIONS[bare][1])}
        if cand in countries:
            return {"kind": "country", "name": countries[cand]}
        if bare in states and bare not in ("new york", "washington"):  # those two are cities first
            code, name = states[bare]
            return {"kind": "state", "name": name, "country": "United States", "code": code}
        if bare in _world().by_name and bare not in NOT_PLACES:
            p = _world().by_name[bare][0]
            typed = " ".join(words[:n])
            return {"kind": "city", "name": typed[4:] if typed.lower().startswith("the ") else typed, "country": p.country}
    first = words[0].lower()
    if first in NOT_PLACES | {"the", "my", "a", "an"}:
        return None
    return {"kind": "unknown", "name": m.group(1)}


def matches(place: dict | None, city: str | None) -> bool:
    if not place or place["kind"] == "unknown":
        return True
    if place["kind"] == "city":
        a, b = lookup(city), lookup(place["name"])
        return (a.id == b.id) if a and b else fold(city or "") == fold(place["name"])
    if place["kind"] == "region":
        return fold(city or "") in place["cities"]
    if place["kind"] == "state":
        p = lookup(city)
        return bool(p and p.country_code == "US" and p.region_code == place["code"])
    return country_of(city) == place["name"]
