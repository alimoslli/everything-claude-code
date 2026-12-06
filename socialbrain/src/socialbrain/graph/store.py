"""The Human Compatibility Graph.

A typed property graph: people, concepts (interests, music, skills), intents and groups are
nodes; relationships between them are typed edges. Groups, projects and communities are
hyperedges, represented as a node connected to all of its members (incidence form), which
keeps multi-person structure intact instead of flattening it into pairs.

The store is an in-process NetworkX graph rebuilt from the relational source of truth. The
`CompatibilityGraph` API is the seam where Neo4j (or Postgres + Apache AGE) plugs in once
size demands it; see docs/adr/0002-graph-store.md for the evaluation.

Privacy rule enforced here: a tie between X and B may be used to tell A "X can introduce you
to B" only if both X and B allow path discovery, on that tie and as a current permission.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime

import networkx as nx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Attribute, Block, Group, GroupMember, Intent, Relationship, TieCloseness, User
from ..privacy import consent

PERSON, CONCEPT, GROUP, INTENT = "person", "concept", "group", "intent"
ATTRIBUTE_EDGE = {
    "interest": "INTERESTED_IN", "music": "LISTENS_TO", "skill": "HAS_SKILL", "goal": "AIMS_FOR",
    "project": "WORKS_ON", "profession": "WORKS_AS", "community": "PART_OF",
}


@dataclass
class IntroPath:
    nodes: list[str]  # person ids from requester to target
    strength: float  # product of tie strengths along the path, in (0, 1]
    hops: int

    @property
    def bridges(self) -> list[str]:
        return self.nodes[1:-1]


@dataclass
class CompatibilityGraph:
    g: nx.MultiGraph = field(default_factory=nx.MultiGraph)
    ties: nx.Graph = field(default_factory=nx.Graph)  # person-person projection
    blocks: set[tuple[str, str]] = field(default_factory=set)
    path_ok: set[str] = field(default_factory=set)  # users currently allowing path discovery
    hyperedges: dict[str, set[str]] = field(default_factory=dict)
    hyperedge_meta: dict[str, dict] = field(default_factory=dict)

    # ---- direct structure ---------------------------------------------------------------
    def connected(self, a: str, b: str) -> bool:
        return self.ties.has_edge(a, b)

    def blocked(self, a: str, b: str) -> bool:
        return (a, b) in self.blocks or (b, a) in self.blocks

    def neighbors(self, a: str) -> set[str]:
        return set(self.ties[a]) if a in self.ties else set()

    def _usable(self, u: str, v: str, viewer: str) -> bool:
        """May `viewer` learn about / traverse the tie u-v when looking for introductions?"""
        d = self.ties[u][v]
        if viewer in (u, v):
            return True  # the viewer's own tie
        return d["path_allowed"] and u in self.path_ok and v in self.path_ok

    def mutuals(self, a: str, b: str) -> list[str]:
        """People who know both, whose tie to `b` may be disclosed to `a`."""
        if a not in self.ties or b not in self.ties:
            return []
        return sorted(
            x for x in set(self.ties[a]) & set(self.ties[b])
            if self._usable(x, b, a) and not self.blocked(a, x) and not self.blocked(b, x)
        )

    def adamic_adar(self, a: str, b: str) -> float:
        """Mutual-connection evidence, discounting very well connected mutuals."""
        return sum(1.0 / math.log(max(self.ties.degree(x), 2) + 1) for x in self.mutuals(a, b))

    def warmth(self, a: str, b: str, x: str) -> float:
        """How much mutual x says about a and b: how close a is to x, times how close x is to b,
        discounted when x knows a great many people."""
        return self.ties[a][x]["strength"] * self.ties[x][b]["strength"] / math.log(max(self.ties.degree(x), 2) + 1)

    def warm_mutuals(self, a: str, b: str) -> list[tuple[str, float]]:
        """Mutuals ordered by warmth: a best friend of yours who is close to them comes first."""
        return sorted(((x, self.warmth(a, b, x)) for x in self.mutuals(a, b)), key=lambda t: (-t[1], t[0]))

    # ---- bridge finding -------------------------------------------------------------------
    def introduction_paths(self, a: str, b: str, *, max_hops: int = 3, k: int = 3) -> list[IntroPath]:
        """Best introduction paths from a to b through consenting bridges.

        Edge cost is -log(strength), so the cheapest path is the one with the highest product
        of tie strengths: a chain is only as warm as its weakest links.
        """
        if a not in self.ties or b not in self.ties or a == b:
            return []
        view = nx.Graph()
        frontier, seen = {a}, {a}
        for _ in range(max_hops):
            nxt = set()
            for u in frontier:
                for v, d in self.ties[u].items():
                    if not self._usable(u, v, a) or self.blocked(a, v) or self.blocked(b, v) or self.blocked(u, v):
                        continue
                    view.add_edge(u, v, cost=-math.log(max(min(d["strength"], 0.999), 1e-3)), strength=d["strength"])
                    if v not in seen:
                        seen.add(v)
                        nxt.add(v)
            frontier = nxt
        if b not in view or a not in view:
            return []
        out: list[IntroPath] = []
        try:
            for nodes in nx.shortest_simple_paths(view, a, b, weight="cost"):
                hops = len(nodes) - 1
                if hops > max_hops:
                    # paths come in increasing cost, not length: skip long ones but keep looking a little
                    if len(out) >= 1 or hops > max_hops + 2:
                        break
                    continue
                if hops < 2:
                    continue  # direct tie is not an introduction path
                strength = math.prod(view[u][v]["strength"] for u, v in zip(nodes, nodes[1:], strict=False))
                out.append(IntroPath(list(nodes), round(strength, 4), hops))
                if len(out) >= k:
                    break
        except nx.NetworkXNoPath:
            return []
        return out

    def distance(self, a: str, b: str, cutoff: int = 3) -> int | None:
        if self.connected(a, b):
            return 1
        paths = self.introduction_paths(a, b, max_hops=cutoff, k=1)
        return paths[0].hops if paths else None

    def second_degree(self, a: str) -> dict[str, int]:
        """People two hops away through disclosable ties -> number of mutuals."""
        out: dict[str, int] = defaultdict(int)
        if a not in self.ties:
            return {}
        direct = set(self.ties[a])
        for x in direct:
            for y in self.ties[x]:
                if y != a and y not in direct and self._usable(x, y, a) and not self.blocked(a, y):
                    out[y] += 1
        return dict(out)

    # ---- communities ----------------------------------------------------------------------
    def affinity_projection(self) -> nx.Graph:
        """Person-person graph from ties plus shared hyperedges (clique expansion, 1/(n-1))."""
        p = nx.Graph()
        p.add_nodes_from(n for n, d in self.g.nodes(data=True) if d.get("kind") == PERSON)
        for u, v, d in self.ties.edges(data=True):
            p.add_edge(u, v, weight=d["strength"])
        for _hid, members in self.hyperedges.items():
            ms = sorted(members)
            if not 2 <= len(ms) <= 60:
                continue
            w = 1.0 / (len(ms) - 1)
            for i, u in enumerate(ms):
                for v in ms[i + 1 :]:
                    if p.has_edge(u, v):
                        p[u][v]["weight"] += w
                    else:
                        p.add_edge(u, v, weight=w)
        return p

    def communities(self, seed: int = 7) -> list[set[str]]:
        p = self.affinity_projection()
        if p.number_of_edges() == 0:
            return []
        comms = nx.community.louvain_communities(p, weight="weight", seed=seed)
        return sorted((c for c in comms if len(c) >= 3), key=len, reverse=True)

    def cross_community_bridges(self, top: int = 10) -> list[tuple[str, int]]:
        """People whose ties span the most distinct communities (natural introducers)."""
        comms = self.communities()
        where = {u: i for i, c in enumerate(comms) for u in c}
        spans = []
        for u in self.ties.nodes:
            touched = {where[v] for v in self.ties[u] if v in where} | ({where[u]} if u in where else set())
            if len(touched) >= 2 and u in self.path_ok:
                spans.append((u, len(touched)))
        return sorted(spans, key=lambda t: (-t[1], t[0]))[:top]

    # ---- typed neighbourhood (for the UI and for explanations) ----------------------------
    def ego(self, a: str, limit: int = 60) -> dict:
        nodes, edges = {}, []
        if a not in self.g:
            return {"nodes": [], "edges": []}
        nodes[a] = {"id": a, **self.g.nodes[a]}
        for _, v, d in list(self.g.edges(a, data=True))[: limit * 2]:
            kind = self.g.nodes[v].get("kind")
            if kind == PERSON and not self._usable(a, v, a):
                continue
            nodes[v] = {"id": v, **self.g.nodes[v]}
            edges.append({"source": a, "target": v, "type": d.get("type"), "status": d.get("status"), "weight": d.get("weight", 1.0)})
        for y, _n in sorted(self.second_degree(a).items(), key=lambda t: -t[1])[:15]:
            nodes[y] = {"id": y, **self.g.nodes[y], "degree": 2}
            for x in self.mutuals(a, y)[:2]:
                edges.append({"source": x, "target": y, "type": "KNOWS", "status": "via_consent", "weight": 0.5})
        return {"nodes": list(nodes.values())[: limit + 20], "edges": edges}

    def stats(self) -> dict:
        kinds: dict[str, int] = defaultdict(int)
        for _, d in self.g.nodes(data=True):
            kinds[d.get("kind", "?")] += 1
        types: dict[str, int] = defaultdict(int)
        for _, _, d in self.g.edges(data=True):
            types[d.get("type", "?")] += 1
        return {"nodes": dict(kinds), "edges": dict(types), "hyperedges": len(self.hyperedges)}


def build_graph(db: Session, *, as_of: datetime | None = None) -> CompatibilityGraph:
    """Materialize the graph from the database. `as_of` gives a past snapshot (temporal view)."""
    cg = CompatibilityGraph()
    g = cg.g
    users = {u.id: u for u in db.scalars(select(User).where(User.deleted_at.is_(None)))}
    for u in users.values():
        if as_of and u.created_at > as_of:
            continue
        g.add_node(u.id, kind=PERSON, label=u.display_name)
        cg.ties.add_node(u.id)
    cg.path_ok = consent.users_allowing(db, "feature:path_discovery") & set(g.nodes)

    for a in db.scalars(select(Attribute).where(Attribute.review != "rejected", Attribute.visibility != "private")):
        etype = ATTRIBUTE_EDGE.get(a.dimension)
        if etype is None or a.user_id not in g or (as_of and a.observed_at > as_of):
            continue
        if a.concept not in g:
            g.add_node(a.concept, kind=CONCEPT, label=a.label, dimension=a.dimension)
        g.add_edge(a.user_id, a.concept, key=f"{etype}:{a.source}", type=etype, status=a.status,
                   weight=a.weight * a.confidence, source=a.source, at=a.observed_at, pending=a.review == "pending")

    for i in db.scalars(select(Intent).where(Intent.active.is_(True))):
        if i.user_id not in g or (as_of and i.created_at > as_of):
            continue
        nid = f"intent:{i.kind}"
        if nid not in g:
            g.add_node(nid, kind=INTENT, label=i.kind)
        g.add_edge(i.user_id, nid, key="HAS_INTENT", type="HAS_INTENT", status=i.status)
        for c in i.seeking:
            if c not in g:
                g.add_node(c, kind=CONCEPT, label=c.split(":", 1)[-1].replace("_", " "), dimension="skill")
            g.add_edge(i.user_id, c, key=f"SEEKS:{i.kind}", type="SEEKS", status=i.status)
        for c in i.offering:
            if c not in g:
                g.add_node(c, kind=CONCEPT, label=c.split(":", 1)[-1].replace("_", " "), dimension="skill")
            g.add_edge(i.user_id, c, key=f"OFFERS:{i.kind}", type="OFFERS", status=i.status)

    for r in db.scalars(select(Relationship)):
        if r.user_a not in g or r.user_b not in g or (as_of and r.created_at > as_of):
            continue
        allowed = r.a_allows_path and r.b_allows_path
        g.add_edge(r.user_a, r.user_b, key=f"KNOWS:{r.kind}", type="KNOWS", status=r.status, weight=r.strength, source=r.source, at=r.created_at)
        if cg.ties.has_edge(r.user_a, r.user_b):
            d = cg.ties[r.user_a][r.user_b]
            d["strength"] = max(d["strength"], r.strength)
            d["path_allowed"] = d["path_allowed"] and allowed
            d["since"] = min(d["since"], r.created_at)
        else:
            cg.ties.add_edge(r.user_a, r.user_b, strength=r.strength, path_allowed=allowed, status=r.status, since=r.created_at)

    # Stated closeness: a tie counts at the lower of the two levels its people gave it.
    levels: dict[frozenset, list[str]] = defaultdict(list)
    for c in db.scalars(select(TieCloseness)):
        levels[frozenset((c.user_id, c.other_id))].append(c.level)
    from ..identity.known import tie_strength, with_duration, years_since

    for u, v, d in cg.ties.edges(data=True):
        got = levels.get(frozenset((u, v)))
        if got:
            d["strength"] = tie_strength(d["strength"], got)
        # and how long the tie has lasted: older ties carry more
        d["strength"] = with_duration(d["strength"], years_since(d["since"], as_of))

    groups = {grp.id: grp for grp in db.scalars(select(Group))}
    for m in db.scalars(select(GroupMember)):
        grp = groups.get(m.group_id)
        if grp is None or m.user_id not in g or (as_of and grp.created_at > as_of):
            continue
        hid = f"group:{grp.id}"
        if hid not in g:
            g.add_node(hid, kind=GROUP, label=grp.name, group_kind=grp.kind)
            cg.hyperedge_meta[hid] = {"name": grp.name, "kind": grp.kind}
        g.add_edge(m.user_id, hid, key="MEMBER_OF", type="MEMBER_OF", status="user_provided", role=m.role)
        cg.hyperedges.setdefault(hid, set()).add(m.user_id)

    cg.blocks = {(b.user_id, b.blocked_id) for b in db.scalars(select(Block))}
    return cg
