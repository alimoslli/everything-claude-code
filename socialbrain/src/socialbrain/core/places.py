"""Where places are: enough to answer "who do I know in Germany?".

A small gazetteer, not a geocoder. Members give a city; this maps it to a country so a request
can name either. A place it does not know is reported as unknown, never guessed.
"""

from __future__ import annotations

import re

# city -> country
CITIES: dict[str, str] = {
    "berlin": "Germany", "munich": "Germany", "hamburg": "Germany", "cologne": "Germany", "frankfurt": "Germany",
    "stuttgart": "Germany", "leipzig": "Germany", "düsseldorf": "Germany", "dusseldorf": "Germany",
    "london": "United Kingdom", "manchester": "United Kingdom", "edinburgh": "United Kingdom",
    "paris": "France", "lyon": "France", "marseille": "France",
    "amsterdam": "Netherlands", "rotterdam": "Netherlands", "utrecht": "Netherlands",
    "lisbon": "Portugal", "porto": "Portugal", "madrid": "Spain", "barcelona": "Spain",
    "rome": "Italy", "milan": "Italy", "vienna": "Austria", "zurich": "Switzerland", "geneva": "Switzerland",
    "copenhagen": "Denmark", "stockholm": "Sweden", "oslo": "Norway", "helsinki": "Finland",
    "warsaw": "Poland", "prague": "Czechia", "istanbul": "Turkey", "athens": "Greece",
    "dubai": "United Arab Emirates", "abu dhabi": "United Arab Emirates", "cairo": "Egypt",
    "nairobi": "Kenya", "lagos": "Nigeria", "cape town": "South Africa", "johannesburg": "South Africa",
    "new york": "United States", "san francisco": "United States", "los angeles": "United States", "chicago": "United States",
    "boston": "United States", "toronto": "Canada", "vancouver": "Canada", "montreal": "Canada",
    "são paulo": "Brazil", "sao paulo": "Brazil", "mexico city": "Mexico", "buenos aires": "Argentina",
    "seoul": "South Korea", "tokyo": "Japan", "singapore": "Singapore", "mumbai": "India", "bangalore": "India",
    "delhi": "India", "sydney": "Australia", "melbourne": "Australia",
}
# other names for countries -> the name used above
COUNTRY_NAMES: dict[str, str] = {c.lower(): c for c in set(CITIES.values())} | {
    "deutschland": "Germany", "uk": "United Kingdom", "britain": "United Kingdom", "great britain": "United Kingdom",
    "england": "United Kingdom", "scotland": "United Kingdom", "holland": "Netherlands", "the netherlands": "Netherlands",
    "usa": "United States", "us": "United States", "the us": "United States", "the usa": "United States", "america": "United States",
    "the united states": "United States", "uae": "United Arab Emirates", "the uae": "United Arab Emirates",
    "korea": "South Korea", "the uk": "United Kingdom",
}


def country_of(city: str | None) -> str | None:
    return CITIES.get((city or "").strip().lower())


def parse_place(text: str) -> dict | None:
    """'someone in Germany for sales' -> {'kind': 'country', 'name': 'Germany'}. Unknown -> {'kind': 'unknown', ...}."""
    m = re.search(r"\b(?:in|from|around|near|based in)\s+((?:the\s+)?[A-ZÀ-Ý][\w'À-ÿ-]*(?:\s+[A-ZÀ-Ý][\w'À-ÿ-]*){0,2})", text)
    if not m:
        return None
    words = m.group(1).split()
    for n in range(len(words), 0, -1):  # longest name first: "New York" before "New"
        cand = " ".join(words[:n]).lower()
        if cand in CITIES:
            return {"kind": "city", "name": cand.title() if cand != "são paulo" else "São Paulo", "country": CITIES[cand]}
        if cand in COUNTRY_NAMES:
            return {"kind": "country", "name": COUNTRY_NAMES[cand]}
    first = words[0].lower()
    if first in {"the", "person", "my", "a", "an", "general", "sales", "python"}:
        return None
    return {"kind": "unknown", "name": m.group(1)}


def matches(place: dict | None, city: str | None) -> bool:
    if not place or place["kind"] == "unknown":
        return True
    if place["kind"] == "city":
        return (city or "").strip().lower() == place["name"].lower()
    return country_of(city) == place["name"]
