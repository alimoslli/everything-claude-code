"""A small curated concept taxonomy for interests, music and skills.

This gives the offline system a shared vocabulary: connectors and the identity layer map free
text onto concepts, and the embedder uses the tree (parent / related links) so that related
concepts are close. It is deliberately modest; a production system would learn or license a far
larger ontology (see docs/adr/0003-embeddings.md).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import lru_cache


@dataclass(frozen=True)
class Concept:
    id: str
    label: str
    dimension: str  # interest | music | skill | profession
    parent: str | None = None
    aliases: tuple[str, ...] = ()
    related: tuple[str, ...] = field(default=())


# Compact definition: dimension -> parent -> [ "label|alias|alias", ... ]
_TREE: dict[str, dict[str, list[str]]] = {
    "interest": {
        "sports": [
            "football|soccer", "basketball|hoops", "tennis", "padel", "running|jogging|marathon",
            "cycling|biking|road cycling", "swimming", "climbing|bouldering|rock climbing",
            "hiking|trekking", "yoga", "martial arts|bjj|jiu jitsu|boxing|muay thai", "skiing|snowboarding",
            "surfing", "volleyball", "gym|weightlifting|strength training|crossfit", "chess",
            "table tennis|ping pong", "golf",
        ],
        "arts": [
            "photography", "film|cinema|movies", "painting|drawing|illustration", "theatre|theater",
            "creative writing|fiction writing|poetry", "design|graphic design", "architecture",
            "dance|salsa|bachata", "ceramics|pottery", "fashion",
        ],
        "outdoors": ["camping", "travel|backpacking", "gardening", "sailing", "birdwatching|birding", "fishing"],
        "food": ["cooking", "baking", "coffee|specialty coffee", "wine", "vegan cooking|plant based"],
        "games": ["video games|gaming", "board games|tabletop", "esports", "dungeons and dragons|d&d|dnd|ttrpg"],
        "ideas": [
            "philosophy", "history", "economics", "psychology", "astronomy|space", "science fiction|sci-fi|scifi",
            "reading|books|literature", "politics", "languages|language learning", "meditation|mindfulness",
            "effective altruism", "climate|sustainability|climate action", "volunteering", "investing|personal finance",
            "startups|entrepreneurship", "open source|oss", "podcasts", "education",
        ],
        "making": ["woodworking", "3d printing", "electronics|arduino|raspberry pi", "robotics", "diy", "cars|motorsport|f1|formula 1"],
    },
    "music": {
        "music": [
            "jazz", "blues", "classical|classical music", "rock|classic rock", "indie|indie rock|indie pop",
            "hip hop|rap|hip-hop", "electronic|edm|electronica", "techno", "house|deep house", "pop",
            "metal|heavy metal", "folk|singer-songwriter", "r&b|rnb|soul", "reggae", "latin|reggaeton|salsa music",
            "afrobeats", "k-pop|kpop", "ambient", "punk", "country", "funk", "arabic music|arabic pop",
            "playing guitar|guitar", "playing piano|piano", "music production|beatmaking", "singing|choir", "djing|dj",
            "live music|concerts|gigs",
        ],
    },
    "skill": {
        "engineering": [
            "python", "javascript|js", "typescript|ts", "rust", "golang|go lang", "java", "c++|cpp", "swift|ios development",
            "kotlin|android development", "react|react.js|reactjs", "backend engineering|backend|apis|api design",
            "frontend engineering|frontend|front-end", "mobile development|mobile apps", "devops|kubernetes|k8s|docker|ci/cd",
            "cloud infrastructure|aws|gcp|azure", "databases|sql|postgresql|postgres", "distributed systems",
            "security engineering|cybersecurity|infosec|appsec", "cryptography", "embedded systems|firmware",
            "hardware engineering|pcb design", "game development|unity|unreal", "blockchain|smart contracts|solidity",
        ],
        "data": [
            "machine learning|ml|deep learning", "data science|statistics", "data engineering|etl|data pipelines",
            "nlp|natural language processing|llms|large language models", "computer vision", "operations research|optimization",
            "graph algorithms|graph theory|network science", "analytics|business intelligence",
        ],
        "product": [
            "product management|product strategy", "ux design|ui design|ux|ui|product design", "user research",
            "technical writing|documentation", "project management|agile|scrum",
        ],
        "business": [
            "sales|b2b sales|enterprise sales", "marketing|growth marketing|growth", "content marketing|copywriting|seo",
            "fundraising|venture capital|vc", "finance|accounting|financial modeling", "operations|supply chain|logistics",
            "business development|partnerships", "legal|law|contracts", "recruiting|hiring|talent", "community building|community management",
            "public speaking", "leadership|people management|management", "strategy|consulting", "customer success|customer support",
        ],
        "science": [
            "biology|biotech|bioinformatics", "chemistry", "physics", "medicine|healthcare|clinical", "neuroscience",
            "mechanical engineering", "electrical engineering", "civil engineering", "research|academic research",
            "teaching|tutoring|mentoring",
        ],
        "creative": [
            "video production|video editing|filmmaking", "audio engineering|sound design", "animation|motion design",
            "branding|brand design", "journalism|editing", "translation",
        ],
    },
}

# Cross links between branches (symmetric). Used by the embedder and by complement reasoning.
_RELATED: list[tuple[str, str]] = [
    ("jazz", "blues"), ("techno", "house"), ("electronic", "techno"), ("electronic", "house"),
    ("electronic", "ambient"), ("rock", "indie"), ("rock", "metal"), ("rock", "punk"), ("hip hop", "r&b"),
    ("folk", "country"), ("funk", "r&b"), ("music production", "electronic"), ("djing", "techno"),
    ("djing", "house"), ("music production", "audio engineering"), ("playing guitar", "rock"),
    ("playing piano", "classical"), ("live music", "indie"),
    ("climbing", "hiking"), ("hiking", "camping"), ("running", "cycling"), ("cycling", "swimming"),
    ("tennis", "padel"), ("skiing", "hiking"), ("surfing", "sailing"), ("yoga", "meditation"),
    ("photography", "film"), ("photography", "travel"), ("film", "video production"),
    ("design", "ux design"), ("design", "branding"), ("painting", "design"),
    ("video games", "game development"), ("video games", "esports"), ("board games", "dungeons and dragons"),
    ("chess", "board games"), ("science fiction", "reading"), ("astronomy", "physics"),
    ("startups", "fundraising"), ("startups", "product management"), ("investing", "finance"),
    ("open source", "backend engineering"), ("electronics", "embedded systems"), ("robotics", "embedded systems"),
    ("robotics", "computer vision"), ("3d printing", "hardware engineering"),
    ("python", "machine learning"), ("python", "data science"), ("python", "backend engineering"),
    ("javascript", "typescript"), ("typescript", "react"), ("react", "frontend engineering"),
    ("swift", "mobile development"), ("kotlin", "mobile development"), ("golang", "backend engineering"),
    ("rust", "distributed systems"), ("devops", "cloud infrastructure"), ("databases", "backend engineering"),
    ("databases", "data engineering"), ("security engineering", "cryptography"),
    ("machine learning", "nlp"), ("machine learning", "computer vision"), ("machine learning", "data science"),
    ("data science", "analytics"), ("operations research", "graph algorithms"),
    ("operations research", "operations"), ("ux design", "user research"), ("ux design", "frontend engineering"),
    ("product management", "user research"), ("sales", "business development"), ("marketing", "content marketing"),
    ("marketing", "branding"), ("fundraising", "finance"), ("leadership", "strategy"),
    ("teaching", "education"), ("research", "data science"), ("biology", "medicine"), ("neuroscience", "psychology"),
    ("neuroscience", "medicine"), ("climate", "volunteering"), ("economics", "finance"), ("economics", "politics"),
    ("philosophy", "effective altruism"), ("cooking", "baking"), ("coffee", "baking"), ("wine", "cooking"),
    ("creative writing", "reading"), ("creative writing", "journalism"), ("languages", "translation"),
    ("languages", "travel"), ("community building", "volunteering"), ("public speaking", "teaching"),
    ("blockchain", "cryptography"), ("cars", "mechanical engineering"), ("woodworking", "diy"),
]

# Skills that typically complement each other in a founding team or project.
COMPLEMENTS: list[tuple[str, str]] = [
    ("backend engineering", "sales"), ("backend engineering", "product management"),
    ("backend engineering", "ux design"), ("backend engineering", "frontend engineering"),
    ("machine learning", "product management"), ("machine learning", "backend engineering"),
    ("machine learning", "sales"), ("frontend engineering", "ux design"),
    ("product management", "marketing"), ("sales", "marketing"), ("fundraising", "backend engineering"),
    ("fundraising", "machine learning"), ("operations", "backend engineering"), ("biology", "machine learning"),
    ("medicine", "machine learning"), ("hardware engineering", "embedded systems"),
    ("hardware engineering", "operations"), ("data engineering", "data science"),
    ("legal", "fundraising"), ("branding", "frontend engineering"), ("content marketing", "ux design"),
    ("community building", "marketing"), ("research", "product management"),
    ("security engineering", "backend engineering"), ("mobile development", "ux design"),
    ("video production", "marketing"), ("finance", "operations"), ("business development", "machine learning"),
]


def _slug(label: str) -> str:
    return re.sub(r"[^a-z0-9+&#]+", "_", label.lower()).strip("_")


_SENSITIVE_IDS = frozenset({"interest:politics"})
# Special categories. The system never derives these; a member may choose to be matched on one
# (models.Dimension.IDENTITY), and then only with people who chose the same.
SENSITIVE_CATEGORIES: dict[str, str] = {
    "faith": r"religio|christian|catholic|muslim|islam|jewish|judaism|hindu|buddhis|sikh|atheis",
    "politics": r"politic",
    "health": r"disab|depress|anxiety|\badhd\b|autis|cancer|diabet|\bhiv\b|mental health|pregnan|addict|neurodiver",
    "sexuality": r"lgbt|\bgay\b|lesbian|queer|transgender|\btrans\b|bisexual|sexual",
    "origin": r"ethnic|immigra|asylum|refugee",
}
_SENSITIVE_RE = re.compile("|".join(SENSITIVE_CATEGORIES.values()))
_CATEGORY_RE = {name: re.compile(rx) for name, rx in SENSITIVE_CATEGORIES.items()}

# Different words for the same choice meet each other.
_IDENTITY_SYNONYMS: dict[str, str] = {
    "islam": "muslim", "islamic": "muslim", "muslims": "muslim", "christianity": "christian", "christians": "christian",
    "judaism": "jewish", "jew": "jewish", "jews": "jewish", "hinduism": "hindu", "buddhism": "buddhist", "sikhism": "sikh",
    "atheism": "atheist", "lgbt": "lgbtq", "lgbtq+": "lgbtq", "lgbtqia": "lgbtq", "queer": "lgbtq", "adhd": "adhd",
    "autism": "autistic", "neurodivergent": "neurodivergent", "neurodiverse": "neurodivergent", "immigrant": "immigrant",
    "immigrants": "immigrant", "refugees": "refugee",
}
_IDENTITY_FILLER = re.compile(r"\b(other|fellow|people|person|founders?|community|i am|i'm|a|an|the)\b")

# A coarse net for someone saying they are under 18. A hit holds the account for review.
_MINOR_RE = re.compile(
    r"\b(i am|i'm|im|aged?)\s+1[0-7]\b(?!\s*(years?\s+(of\s+)?(experience|into|in)\b|%|x\b|k\b))"
    r"|\b1[0-7]\s*(years?\s+old|yo\b|y/o)|\bunder\s?18\b|\bunderage\b|\bin\s+(9th|10th|11th)\s+grade\b"
)


def sensitive_categories(text: str) -> list[str]:
    """Which special categories a piece of free text touches (coarse, by wording)."""
    t = (text or "").lower()
    return [name for name, rx in _CATEGORY_RE.items() if rx.search(t)]


def says_minor(text: str) -> bool:
    return bool(_MINOR_RE.search((text or "").lower()))


def identity_concept(text: str) -> tuple[str, str]:
    """Canonical id and label for something a member chose to be matched on."""
    clean = re.sub(r"\s+", " ", _IDENTITY_FILLER.sub(" ", text.strip().lower())).strip() or text.strip().lower()
    clean = _IDENTITY_SYNONYMS.get(clean, clean)
    label = clean.upper() if clean in {"lgbtq", "adhd", "hiv"} else clean.capitalize()
    return f"identity:{_slug(clean)}", label


class Taxonomy:
    def __init__(self) -> None:
        self.concepts: dict[str, Concept] = {}
        self._alias: dict[str, str] = {}
        related: dict[str, set[str]] = {}
        label_to_id: dict[str, str] = {}
        for dim, branches in _TREE.items():
            for parent, items in branches.items():
                pid = f"{dim}:{_slug(parent)}"
                if pid not in self.concepts:
                    self.concepts[pid] = Concept(pid, parent.title(), dim, None)
                for item in items:
                    label, *aliases = item.split("|")
                    cid = f"{dim}:{_slug(label)}"
                    if cid == pid:
                        cid = f"{dim}:{_slug(label)}_general"
                    self.concepts[cid] = Concept(cid, label, dim, pid, tuple(aliases))
                    label_to_id[label] = cid
                    for a in (label, *aliases):
                        self._alias.setdefault(a.lower(), cid)
        for a, b in _RELATED:
            ia, ib = label_to_id[a], label_to_id[b]
            related.setdefault(ia, set()).add(ib)
            related.setdefault(ib, set()).add(ia)
        for cid, rel in related.items():
            c = self.concepts[cid]
            self.concepts[cid] = Concept(c.id, c.label, c.dimension, c.parent, c.aliases, tuple(sorted(rel)))
        self.complements: dict[str, set[str]] = {}
        for a, b in COMPLEMENTS:
            ia, ib = label_to_id[a], label_to_id[b]
            self.complements.setdefault(ia, set()).add(ib)
            self.complements.setdefault(ib, set()).add(ia)
        self._label_to_id = label_to_id
        # Longest aliases first so "machine learning" wins over "learning".
        keys = sorted(self._alias, key=len, reverse=True)
        self._pattern = re.compile(
            r"(?<![a-z0-9])(" + "|".join(re.escape(k) for k in keys) + r")(?![a-z0-9+#])"
        )

    # ---- lookup -------------------------------------------------------------------------
    def get(self, cid: str) -> Concept | None:
        return self.concepts.get(cid)

    def label(self, cid: str) -> str:
        c = self.concepts.get(cid)
        return c.label if c else cid.split(":", 1)[-1].lstrip("~").replace("_", " ")

    def is_sensitive(self, cid: str, label: str = "") -> bool:
        """Special categories (political opinion, religion, health, sexuality, ethnicity). A member
        may state these about themselves; the system never derives them from behaviour or
        imported data. The pattern is a coarse net over labels, not a guarantee."""
        return cid in _SENSITIVE_IDS or bool(_SENSITIVE_RE.search(f"{cid} {label}".lower()))

    def resolve(self, text: str, dimension: str | None = None) -> str | None:
        """Map a single phrase to a concept id, or None when unknown."""
        t = text.strip().lower()
        if t in self.concepts:
            return t
        cid = self._alias.get(t)
        if cid and dimension and self.concepts[cid].dimension != dimension:
            # allow interest<->music crossover, but not interest->skill silently
            if {dimension, self.concepts[cid].dimension} != {"interest", "music"}:
                return None
        return cid

    def canonical(self, text: str, dimension: str) -> tuple[str, str]:
        """Return (concept_id, label). Unknown phrases get a stable free-text id."""
        cid = self.resolve(text, None)
        if cid:
            return cid, self.concepts[cid].label
        clean = re.sub(r"\s+", " ", text.strip().lower())
        return f"{dimension}:~{_slug(clean)}", clean

    def extract(self, text: str) -> list[tuple[str, str]]:
        """Find known concepts mentioned in free text. Returns (concept_id, matched_span)."""
        out: list[tuple[str, str]] = []
        seen: set[str] = set()
        for m in self._pattern.finditer(text.lower()):
            cid = self._alias[m.group(1)]
            if cid not in seen:
                seen.add(cid)
                out.append((cid, m.group(1)))
        return out

    def leaves(self, dimension: str | None = None) -> list[Concept]:
        return [
            c for c in self.concepts.values()
            if c.parent is not None and (dimension is None or c.dimension == dimension)
        ]

    def are_complementary(self, a: str, b: str) -> bool:
        return b in self.complements.get(a, ())


@lru_cache
def get_taxonomy() -> Taxonomy:
    return Taxonomy()
