"""Build src/socialbrain/data/places.tsv.gz: every town of 15,000 people or more, from GeoNames.

Usage: python scripts/build_places.py <dir containing cities15000.json, countries.json, us_states.json>

The input files are the GeoNames extracts shipped in the `geonamescache` package (MIT; the data
is GeoNames, CC BY 4.0, https://www.geonames.org). Only what a map and a city picker need is
kept: id, name, region, country, the city's middle, and population. Nothing here is about people.
"""

from __future__ import annotations

import gzip
import json
import re
import sys
import unicodedata
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "src" / "socialbrain" / "data" / "places.tsv.gz"


def fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower()


def aliases(c: dict) -> str:
    """Other everyday names of bigger towns in Latin letters ("New York" for New York City, "Cologne" for Köln)."""
    if c["population"] < 100_000:
        return ""
    seen, out = {fold(c["name"])}, []
    name = fold(c["name"])
    # names that share a start with the town's own name first ("New York" for "New York City")
    alts = sorted(c.get("alternatenames", []), key=lambda a: not (name.startswith(fold(a)) or fold(a).startswith(name)))
    for a in alts:
        if re.fullmatch(r"[A-Za-z][A-Za-z .'-]{2,28}", a) and fold(a) not in seen and a[0].isupper() and not a.isupper():
            seen.add(fold(a))
            out.append(a)
        if len(out) >= 4:
            break
    return "|".join(out)


def main(src: str) -> None:
    d = Path(src)
    cities = json.loads((d / "cities15000.json").read_text())
    countries = json.loads((d / "countries.json").read_text())
    states = json.loads((d / "us_states.json").read_text())
    rows = ["# GeoNames (CC BY 4.0, https://www.geonames.org) via geonamescache. id name region country lat lon population aliases"]
    for code, c in sorted(countries.items()):
        rows.append(f"C\t{code}\t{c['name']}")
    for code, s in sorted(states.items()):
        rows.append(f"R\tUS.{code}\t{s['name']}")
    for c in sorted(cities.values(), key=lambda c: -c["population"]):
        name = c["name"].replace("\t", " ")
        rows.append("\t".join(map(str, (c["geonameid"], name, c["admin1code"], c["countrycode"],
                                        round(c["latitude"], 3), round(c["longitude"], 3), c["population"], aliases(c)))))
    OUT.write_bytes(gzip.compress(("\n".join(rows) + "\n").encode(), mtime=0))
    print(f"{len(cities)} places -> {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main(sys.argv[1])
