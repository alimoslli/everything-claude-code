"""Embedding providers.

The matching engine depends only on the `Embedder` protocol. The default `ConceptEmbedder`
is fully offline and deterministic: taxonomy concepts get a fixed random direction which is
blended with their parent and related concepts, and unknown text falls back to hashed
character n-grams. It is a stand-in for a learned sentence-embedding model, not a substitute.
"""

from __future__ import annotations

import hashlib
from functools import lru_cache
from typing import Protocol

import numpy as np

from .taxonomy import Taxonomy, get_taxonomy

DIM = 192


class Embedder(Protocol):
    dim: int

    def concept(self, concept_id: str) -> np.ndarray: ...
    def text(self, text: str) -> np.ndarray: ...


def _seed_vec(key: str, dim: int = DIM) -> np.ndarray:
    seed = int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "little")
    v = np.random.default_rng(seed).standard_normal(dim)
    return v / np.linalg.norm(v)


def _unit(v: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(v))
    return v / n if n > 0 else v


class ConceptEmbedder:
    dim = DIM

    def __init__(self, taxonomy: Taxonomy | None = None) -> None:
        self.tax = taxonomy or get_taxonomy()
        self._cache: dict[str, np.ndarray] = {}
        base = {cid: _seed_vec("c:" + cid) for cid in self.tax.concepts}
        for cid, c in self.tax.concepts.items():
            v = base[cid].copy()
            if c.parent:
                v += 0.55 * base[c.parent]
                v += 0.2 * _seed_vec("dim:" + c.dimension)
            if c.related:
                v += 0.45 * np.mean([base[r] for r in c.related], axis=0) * min(2.0, len(c.related) ** 0.5)
            self._cache[cid] = _unit(v)

    def concept(self, concept_id: str) -> np.ndarray:
        v = self._cache.get(concept_id)
        if v is None:
            # free-text concept: "<dimension>:~some_phrase"
            phrase = concept_id.split(":~", 1)[-1].replace("_", " ")
            v = self.text(phrase)
            self._cache[concept_id] = v
        return v

    def text(self, text: str) -> np.ndarray:
        text = text.lower().strip()
        if not text:
            return np.zeros(self.dim)
        v = np.zeros(self.dim)
        hits = self.tax.extract(text)
        for cid, _ in hits:
            v += 1.5 * self._cache[cid]
        for tok in text.replace("/", " ").replace("-", " ").split():
            if len(tok) < 3:
                continue
            v += 0.35 * _seed_vec("w:" + tok)
            for i in range(len(tok) - 2):
                v += 0.05 * _seed_vec("g:" + tok[i : i + 3])
        return _unit(v)

    def similarity(self, a: str, b: str) -> float:
        return float(self.concept(a) @ self.concept(b))


@lru_cache
def get_embedder() -> ConceptEmbedder:
    return ConceptEmbedder()


def weighted_centroid(embedder: Embedder, items: list[tuple[str, float]]) -> np.ndarray:
    """Unit-length weighted mean of concept vectors; zero vector when empty."""
    v = np.zeros(embedder.dim)
    for cid, w in items:
        v += w * embedder.concept(cid)
    return _unit(v)
