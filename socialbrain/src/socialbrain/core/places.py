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
    "new york": "United States", "san francisco": "United States", "oakland": "United States", "san jose": "United States",
    "livermore": "United States", "berkeley": "United States", "palo alto": "United States", "los angeles": "United States", "chicago": "United States",
    "boston": "United States", "toronto": "Canada", "vancouver": "Canada", "montreal": "Canada",
    "são paulo": "Brazil", "sao paulo": "Brazil", "mexico city": "Mexico", "buenos aires": "Argentina",
    "seoul": "South Korea", "tokyo": "Japan", "singapore": "Singapore", "mumbai": "India", "bangalore": "India",
    "delhi": "India", "sydney": "Australia", "melbourne": "Australia",
}
# Where each city is, so a map can place people by the city they are based in and never by
# where they actually live. Unknown cities are not placed.
COORDS: dict[str, tuple[float, float]] = {
    "berlin": (52.52, 13.405), "munich": (48.137, 11.575), "hamburg": (53.551, 9.994), "cologne": (50.938, 6.96),
    "frankfurt": (50.11, 8.682), "stuttgart": (48.776, 9.183), "leipzig": (51.34, 12.375), "düsseldorf": (51.228, 6.774),
    "dusseldorf": (51.228, 6.774), "london": (51.507, -0.128), "manchester": (53.48, -2.242), "edinburgh": (55.953, -3.189),
    "paris": (48.857, 2.352), "lyon": (45.764, 4.836), "marseille": (43.296, 5.37), "amsterdam": (52.37, 4.895),
    "rotterdam": (51.924, 4.478), "utrecht": (52.091, 5.122), "lisbon": (38.722, -9.139), "porto": (41.158, -8.629),
    "madrid": (40.417, -3.704), "barcelona": (41.385, 2.173), "rome": (41.903, 12.496), "milan": (45.464, 9.19),
    "vienna": (48.208, 16.374), "zurich": (47.377, 8.542), "geneva": (46.204, 6.143), "copenhagen": (55.676, 12.568),
    "stockholm": (59.329, 18.069), "oslo": (59.914, 10.752), "helsinki": (60.17, 24.938), "warsaw": (52.23, 21.012),
    "prague": (50.076, 14.438), "istanbul": (41.008, 28.978), "athens": (37.984, 23.728), "dubai": (25.2, 55.27),
    "abu dhabi": (24.453, 54.377), "cairo": (30.044, 31.236), "nairobi": (-1.286, 36.817), "lagos": (6.524, 3.379),
    "cape town": (-33.925, 18.424), "johannesburg": (-26.204, 28.047), "new york": (40.713, -74.006),
    "san francisco": (37.775, -122.418), "oakland": (37.804, -122.271), "san jose": (37.338, -121.886),
    "livermore": (37.682, -121.768), "berkeley": (37.872, -122.273), "palo alto": (37.442, -122.143),
    "los angeles": (34.052, -118.244), "chicago": (41.878, -87.63), "boston": (42.36, -71.059), "toronto": (43.653, -79.383),
    "vancouver": (49.283, -123.121), "montreal": (45.502, -73.567), "são paulo": (-23.55, -46.633), "sao paulo": (-23.55, -46.633),
    "mexico city": (19.433, -99.133), "buenos aires": (-34.604, -58.382), "seoul": (37.566, 126.978), "tokyo": (35.676, 139.65),
    "singapore": (1.352, 103.82), "mumbai": (19.076, 72.878), "bangalore": (12.972, 77.595), "delhi": (28.704, 77.102),
    "sydney": (-33.869, 151.209), "melbourne": (-37.814, 144.963),
}
# Areas bigger than a city and smaller than a country.
REGIONS: dict[str, tuple[str, set[str]]] = {
    "bay area": ("Bay Area", {"san francisco", "oakland", "san jose", "livermore", "berkeley", "palo alto"}),
    "silicon valley": ("Silicon Valley", {"san jose", "palo alto"}),
    "california": ("California", {"san francisco", "oakland", "san jose", "livermore", "berkeley", "palo alto", "los angeles"}),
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


def coords_of(city: str | None) -> tuple[float, float] | None:
    """The middle of a city: where a member based there is drawn on a map."""
    return COORDS.get((city or "").strip().lower())


def pin(city: str | None) -> dict:
    """Where to draw someone: the city they are based in, its country, and the city's middle."""
    at = coords_of(city)
    return {"country": country_of(city), "lat": at[0] if at else None, "lon": at[1] if at else None}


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
        region = REGIONS.get(cand[4:] if cand.startswith("the ") else cand)
        if region:
            return {"kind": "region", "name": region[0], "cities": sorted(region[1])}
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
    if place["kind"] == "region":
        return (city or "").strip().lower() in place["cities"]
    return country_of(city) == place["name"]
