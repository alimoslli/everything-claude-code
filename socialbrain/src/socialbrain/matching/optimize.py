"""Operations-research layer: choosing *sets* of introductions and forming groups.

Ranking answers "who is best for this person". These solvers answer the system-level question:
given everyone's candidates and the fact that each person only has attention for a few
introductions, which set creates the most reciprocal value, without leaving people out?
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

import numpy as np
from ortools.sat.python import cp_model
from scipy.optimize import linear_sum_assignment

SCALE = 10_000


@dataclass
class Selection:
    pairs: list[tuple[str, str, float]]
    objective: float
    covered: int
    status: str


def greedy_introductions(scores: dict[frozenset[str], float], capacity: int | dict[str, int]) -> Selection:
    """Baseline: take the best remaining pair while both people still have room."""
    cap: dict[str, int] = defaultdict(lambda: capacity if isinstance(capacity, int) else 0)
    if isinstance(capacity, dict):
        cap.update(capacity)
    used: dict[str, int] = defaultdict(int)
    chosen = []
    for pair, s in sorted(scores.items(), key=lambda t: (-t[1], sorted(t[0]))):
        a, b = sorted(pair)
        if used[a] < cap[a] and used[b] < cap[b]:
            used[a] += 1
            used[b] += 1
            chosen.append((a, b, s))
    return Selection(chosen, sum(s for *_, s in chosen), sum(1 for n in used.values() if n), "greedy")


def optimize_introductions(
    scores: dict[frozenset[str], float], capacity: int | dict[str, int], *, coverage_bonus: float = 0.15,
    time_limit: float = 10.0,
) -> Selection:
    """Maximum-weight b-matching with a coverage term, solved exactly with CP-SAT.

    maximise   sum(score_e * x_e) + coverage_bonus * sum(y_u)
    subject to sum(x_e for e touching u) <= capacity_u      (attention budget)
               y_u <= sum(x_e for e touching u)             (y_u = "u gets at least one")

    The coverage term is what stops the solution from spending every slot on the people who
    are everyone's first choice while others receive nothing.
    """
    if not scores:
        return Selection([], 0.0, 0, "empty")
    model = cp_model.CpModel()
    edges = sorted(scores.items(), key=lambda t: sorted(t[0]))
    x = [model.NewBoolVar(f"x{i}") for i in range(len(edges))]
    incident: dict[str, list] = defaultdict(list)
    for i, (pair, _) in enumerate(edges):
        for u in pair:
            incident[u].append(x[i])
    y = {}
    for u, vars_ in incident.items():
        c = capacity if isinstance(capacity, int) else capacity.get(u, 0)
        model.Add(sum(vars_) <= c)
        y[u] = model.NewBoolVar(f"y_{u}")
        model.Add(y[u] <= sum(vars_))
    model.Maximize(
        sum(int(round(s * SCALE)) * x[i] for i, (_, s) in enumerate(edges))
        + int(round(coverage_bonus * SCALE)) * sum(y.values())
    )
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_search_workers = 4
    solver.parameters.random_seed = 1
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return greedy_introductions(scores, capacity)
    chosen = []
    covered = set()
    for i, (pair, s) in enumerate(edges):
        if solver.Value(x[i]):
            a, b = sorted(pair)
            chosen.append((a, b, s))
            covered.update(pair)
    chosen.sort(key=lambda t: -t[2])
    return Selection(chosen, sum(s for *_, s in chosen), len(covered), "optimal" if status == cp_model.OPTIMAL else "feasible")


def bipartite_assignment(left: list[str], right: list[str], score) -> list[tuple[str, str, float]]:
    """One-to-one assignment between two sides (mentors and mentees, roles and candidates)."""
    if not left or not right:
        return []
    m = np.array([[score(a, b) for b in right] for a in left])
    rows, cols = linear_sum_assignment(-m)
    return [(left[r], right[c], float(m[r, c])) for r, c in zip(rows, cols, strict=True) if m[r, c] > 0]


@dataclass
class GroupResult:
    members: list[str]
    objective: float
    pair_value: float
    covered_skills: list[str]
    common_slots: list[str]
    status: str


def form_group(
    seed: str, candidates: list[str], size: int, pair_score, *, skills: dict[str, set[str]] | None = None,
    required_skills: list[str] | None = None, availability: dict[str, set[str]] | None = None,
    require_common_slot: bool = False, prefer_common_slot: bool = False, slot_bonus: float = 0.3, skill_bonus: float = 0.5,
    time_limit: float = 10.0,
) -> GroupResult:
    """Pick `size` people including `seed` who work as a group, not just as pairs with the seed.

    maximise   sum of pairwise compatibility inside the group  (every pair, not only seed pairs)
               + skill_bonus * number of required skills someone in the group has
               + slot_bonus if everyone shares a free time slot (with prefer_common_slot)
    subject to exactly `size` members, seed included; optionally a time slot everyone shares
               as a hard rule (require_common_slot).

    This is the hyperedge problem: a group that is pairwise-fine with the organiser can still
    be a bad group if its members have nothing for each other.
    """
    people = [seed] + [c for c in candidates if c != seed]
    size = min(size, len(people))
    n = len(people)
    model = cp_model.CpModel()
    x = [model.NewBoolVar(f"x{i}") for i in range(n)]
    model.Add(x[0] == 1)
    model.Add(sum(x) == size)
    terms = []
    pair_vals: dict[tuple[int, int], float] = {}
    for i in range(n):
        for j in range(i + 1, n):
            v = float(pair_score(people[i], people[j]))
            if v <= 0:
                continue
            pair_vals[(i, j)] = v
            z = model.NewBoolVar(f"z{i}_{j}")
            model.Add(z <= x[i])
            model.Add(z <= x[j])
            terms.append(int(round(v * SCALE)) * z)
    covered_vars = {}
    for sk in required_skills or []:
        holders = [x[i] for i in range(n) if skills and sk in skills.get(people[i], ())]
        c = model.NewBoolVar(f"c_{sk}")
        if holders:
            model.Add(c <= sum(holders))
        else:
            model.Add(c == 0)
        covered_vars[sk] = c
        terms.append(int(round(skill_bonus * SCALE)) * c)
    slot_vars = {}
    if (require_common_slot or prefer_common_slot) and availability:
        slots = sorted(set().union(*availability.values())) if availability else []
        for t in slots:
            s = model.NewBoolVar(f"s_{t}")
            for i in range(n):
                if t not in availability.get(people[i], set()):
                    model.Add(x[i] + s <= 1)
            slot_vars[t] = s
        if slot_vars and require_common_slot:
            model.Add(sum(slot_vars.values()) >= 1)
        elif slot_vars:
            shared = model.NewBoolVar("shared_slot")
            model.Add(shared <= sum(slot_vars.values()))
            terms.append(int(round(slot_bonus * SCALE)) * shared)
    model.Maximize(sum(terms))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_search_workers = 4
    solver.parameters.random_seed = 1
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        if require_common_slot:  # relax and report honestly that no shared slot exists
            res = form_group(seed, candidates, size, pair_score, skills=skills, required_skills=required_skills,
                             availability=availability, require_common_slot=False, prefer_common_slot=False,
                             skill_bonus=skill_bonus, time_limit=time_limit)
            res.status = "no_common_slot"
            return res
        return GroupResult([seed], 0.0, 0.0, [], [], "infeasible")
    chosen = [i for i in range(n) if solver.Value(x[i])]
    members = [people[i] for i in chosen]
    pv = sum(v for (i, j), v in pair_vals.items() if i in chosen and j in chosen)
    common = sorted(set.intersection(*(availability.get(m, set()) for m in members))) if availability else []
    state = "optimal" if status == cp_model.OPTIMAL else "feasible"
    if prefer_common_slot and availability and not common:
        state = "no_common_slot"
    return GroupResult(members, solver.ObjectiveValue() / SCALE, pv, [sk for sk, c in covered_vars.items() if solver.Value(c)], common, state)
