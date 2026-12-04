# Architecture and blueprint mapping

How the prototype is put together, and where each requirement of the Master Project Blueprint
v0.2 is implemented. Paths are relative to `src/socialbrain/`.

## Shape of the system

```
web app (web/, no build step)
        │  HTTP + bearer session
API (api/app.py)              thin: validates input, calls a service, commits
        │
services  identity/  integrations/  introductions/  agents/  search/  privacy/  learning/
        │         every write goes through consent checks and the audit log
read model  matching/profile.py  →  matching/engine.py  +  graph/store.py
        │         rebuilt lazily after any write
storage   SQLAlchemy models (models.py): SQLite by default, PostgreSQL by URL
```

The relational database is the source of truth. The matching engine and the graph are
in-memory read models built from it, so they can be replaced (a vector index, a graph
database) without touching the rules that govern what may be used.

## The three data layers

| Layer | Meaning | Implementation |
|---|---|---|
| A. Native identity | What the member tells SocialBrain. Works alone. | `identity/service.py`: attributes, intents, availability, location, free text. `source = "native"`. |
| B. External enrichment | Optional, authorized, replaceable. | `integrations/`: every connector normalises into the same records and signals; nothing downstream knows which provider a signal came from beyond its provenance label. |
| C. First-party network intelligence | What SocialBrain learns from its own activity. | `introductions/` (decisions, outcomes), `learning/outcomes.py` (model trained on consented outcomes), first-party ties in `models.Relationship`. |

Platform independence is enforced structurally: the engine reads `PersonProfile` items of the
form (dimension, concept, weight, status). No provider schema reaches it. Removing a provider
removes some items and nothing else, which the resilience experiment measures.

## The eight intelligence dimensions

| Dimension | Where | What exists |
|---|---|---|
| 1. Social graph | `graph/store.py` | Typed multigraph of people, concepts, intents and groups; person-to-person projection; mutuals; Adamic-Adar; consent-aware introduction paths; communities; cross-community bridges; group hyperedges. |
| 2. Interest | `core/taxonomy.py`, `core/embeddings.py` | About 175 canonical concepts with aliases, parents and related concepts; free text kept as its own concept; soft overlap weighted by rarity. |
| 3. Intent | `core/intents.py` | Twelve intent kinds, a compatibility table between them, per-intent feature emphasis. Scoring is per intent: the best-answered intent wins. |
| 4. Professional | `matching/engine.py` | Skill complementarity (does B have what A says they need), skill affinity, seniority and experience gap, project fit. |
| 5. Behavioural | `intelligence/behavioral.py` | Recency weighting of observed evidence with a floor; emerging and fading interests. Native statements do not decay. |
| 6. Context | `intelligence/context.py` | Distance against both people's stated radius, remote openness, shared free slots. Activities are treated as in-person only. |
| 7. Trust | `intelligence/trust.py` | A transparent additive score with named reasons (verified email, reciprocal ties, completeness, verified sources). It scales value and gates eligibility; it is shown to the member. |
| 8. Opportunity | `api/app.py` (`/insights`), `matching/optimize.py` | Opportunity radar (people whose needs you cover); group formation; network-wide selection of introductions. |

## Epistemic status

Every attribute carries `status` (verified, user_provided, inferred, uncertain), `confidence`,
`source`, `provenance`, `visibility` (private, matching, shareable) and `review`
(none, pending, accepted, rejected).

- A model output or connector interpretation enters only through `identity.propose_inference`,
  as `inferred` or `uncertain`, `review = pending`, visibility `matching`.
- It becomes `user_provided` only through `identity.review_inference` called by the member.
- While pending it counts at half weight in matching and is never named to another person.
- A rejection holds across sources: the concept is not proposed again.
- Special categories (political opinion, religion, health, sexuality, ethnicity) are never
  derived from a source. Only the member can state them.
- `verified` is reserved for facts an authorized source establishes directly (for example an
  artist that appears in the member's own listening export).

## Connector framework

`integrations/base.py` defines the contract. Each connector declares a `ConnectorSpec`: route
(API, export, manual), scopes with the capabilities each unlocks, data policy, retention,
what happens on termination, and the native fallback.

`integrations/service.py` owns everything around it: encrypted token storage, sync with
rate-limit waits, backoff on transient errors, token refresh, revocation handling, provider
outage handling, encrypted record storage with expiry, hashing of third-party identifiers,
permission changes (analysis, storage, sharing separately), disconnect with deletion, provider
shutdown, retention sweep, per-provider health, and a per-member capability report that says
which sources feed which capability and what remains if one is lost.

## Matching

1. **Candidates**: nearest by overall profile, by interest, by music, by needed skills, by
   compatible intent, plus second-degree connections (`Engine.shortlist`).
2. **Directional value**: for each of A's intents, value of B to A =
   intent answer × (prior + evidence of fit) × feasibility × trust and path adjustment.
3. **Reciprocal score**: harmonic mean of the two directions, so a one-sided match scores low.
4. **Explanation** (`matching/explain.py`): what each side gets, reasons with evidence,
   context, caveats, confidence. The other person's items are named only if they are shareable
   and confirmed.
5. **Selection** (`matching/optimize.py`): CP-SAT b-matching under per-member attention
   budgets with a coverage term; CP-SAT group formation over pairwise fit, skill coverage and
   a shared time slot; bipartite assignment for two-sided cases.
6. **Learning** (`learning/outcomes.py`): logistic re-ranker on consented outcomes, used only
   past a minimum number of examples.
7. **Timing, exploration, experiments, follow-ups**: see "The engine loop" below.

## The engine loop

Scoring says who fits whom. Four more mechanisms decide what actually happens, and they are
connected: each one's output is another's input. ADR 8 has the reasoning.

```
 members state                 engine                         outcomes
 ─────────────                 ──────                         ────────
 needs, urgency, dates   ┐
 busy / away / new here  ├─►  timing: now, wait or hold  ─┐
 attention left          ┘                                │
                                                          ├─► weekly selection ─► introductions
 uncertainty of the model ──►  exploration picks (capped) ┤     (CP-SAT, under        │
 experiment arms ──────────►   interleaved proposals     ─┘      attention budgets)   │
                                                                                      ▼
   outcome model  ◄── labels: lasting value ◄── follow-ups at 1 week, 1 month, 6 months
        │                                         answers + accept / decline
        └──► success estimates used by timing, ranking and exploration next week
```

| Step | Module | What it does |
|---|---|---|
| Timing | `timing/reservation.py`, `timing/service.py` | Value of acting now against value of waiting for each pair, from stated patience, an optional date, attempts left and the rate at which fitting people join. Busy, away (for in-person needs) and lapsed needs are held. |
| Exploration | `learning/explore.py` | For a capped share of consenting members, one pick from outside the top five, above a quality floor, drawn in proportion to predicted value plus model uncertainty; stored with its propensity and labelled. |
| Experiments | `experiments/` | Arms propose their own selections; proposals are interleaved and credited; analysis resamples members; sample size and sample-ratio checks. |
| Weekly cycle | `introductions/cycle.py` | Reads everyone's situation, takes exploration picks out of the attention budget, selects the rest by gain from acting now (or interleaves arms), and creates pending introductions that say why now. |
| Follow-ups | `introductions/followups.py` | Three private questions over six months per accepted introduction; retention per stage; a durability score per pair. |
| Learning | `learning/outcomes.py` | The label is lasting value where known, acceptance otherwise; declines are negatives; fractional labels and example weights supported. |

What a member can see of this: how urgent each need is and its date (My SocialBrain), a
"Right now" card for life events, a line on every match saying whether now is a good time and
why, a label on exploratory introductions, and the follow-up questions. What a member cannot
see: anything about the other person's urgency, dates or life events.

## Data zones and safety

Decided in [ADR 9](adr/0009-data-zones-and-safety.md); the full table is the
[data map](data-map.md).

| Piece | Where | What it does |
|---|---|---|
| Zones | `privacy/zones.py` | Places every stored field in one zone: engine, shown, vault, account, record, keys. `socialbrain datamap` prints it; tests enforce it. |
| Vault | `privacy/vault.py` | `Sealed` fields: a member's own words exist only as ciphertext under their key. The engine reads tags. |
| Personal choices | `identity/service.py`, `matching/engine.py` | Never inferred. Added only on explicit confirmation; a lift only when both people chose the same; never for hiring; outside the vectors, the learned model and the trust score. |
| Screening | `core/taxonomy.py`, `safety/service.py` | Word lists for personal topics (a notice, or the confirmation step) and for "I am under 18" (an immediate hold). |
| Adults and identity | `safety/verification.py` | Confirmation at sign-up; a provider-neutral check for a real adult and one account per person. Only the outcome and a keyed hash are kept. |
| Reports and holds | `safety/service.py` | Private reports, limited to people you were introduced to; permanent separation; holds; removal that blocks rejoining. |

## After the introduction

| Piece | Where | What it does |
|---|---|---|
| Staged profiles | `introductions/reveal.py` | Three stages: `suggested` (nothing to browse), `connected` (shareable items in the dimensions the match reasons point at, plus what each offers in return), `open` (all shareable items and the bio, once both set their flag on the `introduced` tie). Personal choices are in no slice. |
| Something in return | `models.Dimension.PERK`, `matching/engine.py` | A member's own short description of what they can give that is not a skill. If the person who gains more from a match offers one, the other side's value rises by 15%, capped at parity. Not applied when the one who gains more is looking for a friend, an activity partner or a music friend. |
| Something new | `matching/engine.py` (`_something_new`), `matching/explain.py` | For the side that gains less: up to three confirmed, shareable, non-personal skills, interests or music of the other person that they do not have themselves (nothing closer than 0.9 to something they already list). The best one raises their value by up to 10%, scaled by how well the other knows it and how near it is to what they already like, capped at parity, skipped when either side is hiring or job-hunting. The explanation says "ask them about X" to one and "what you could show them" to the other; the first message mentions it. |
| The search, in numbers | `matching/narrow.py` | `narrow(engine, member, mission)` returns four nested counts: everyone else; those who answer the request (skills cover at least half of what was asked, or the topic overlaps, or their need fits yours); those of them you could meet (in person, or both accept remote); those where each side's value is at least 0.2. Plus how many of the last group share each of your own items. It filters nobody and names nobody. Above 600 eligible people it counts within the engine's shortlist and says so. Served at `GET /api/matches/narrowing` and inside every mission result. |
| People you already know | `identity/known.py`, `/api/known` | A member makes a single-use code (sha256 stored, seven days); the other accepts it and both are connected with a `known` tie. Each states a private closeness level (0.3, 0.55, 0.75, 0.9); `build_graph` uses the lower of the two as the tie's strength. An `introduced` tie starts at 0.5 and moves +0.1 (to 0.85) or −0.15 (to 0.15) with each follow-up answer. |
| Warm mutuals | `graph/store.py` (`warm_mutuals`), `matching/engine.py` | Each shared contact x of a and b adds `s(a,x)·s(x,b)/log(max(deg x,2)+1)`; the path term is `1 − exp(−2·Σ)`, worth up to +35% on the score. Only ties both people opened to path discovery count. |
| Asking among people you know | `matching/within.py`, `core/places.py`, `agents/missions.py` | A mission reads a place and a scope (known, new or both) from the request. Known people are ranked by how well they answer, then closeness; new matches carry the names of their two warmest mutuals. The place filters both. |
| First message | `introductions/opener.py` | `draft(reason, name)` writes a short opening from the stored reasons (need, shared interests, common free time, what is offered in return). Returned with a mutual introduction; never sent by the system. The function is the seam for a language model. |

The structure of the product carries most of the safety: nobody can browse or search for
people, nobody can write to anyone before both said yes, and a no is never revealed.

## Agents

`agents/orchestrator.py` is a permissioned tool runner, not an autonomous loop. Each of the
eleven agents has an allowlist of tools. Each tool declares the member permissions it needs
and whether it affects someone else. Calls outside the allowlist raise; calls without the
member's permission are denied; calls that affect another person create an `ApprovalRequest`
and do nothing until the member approves. Every attempt, including denials, is written to
`AgentAction` and to the audit log.

`agents/missions.py` runs a mission as an explicit sequence: memory, identity (interpret),
interest or professional (ground in profile and taxonomy), integration (source health),
relationship (network and paths), matching, trust, optimization (diverse set or group),
introduction (draft, request approval), coordination (how and when to meet), memory.

The language-model boundary is `agents/llm.py`. Whatever provider is behind it, its output is
a proposal that is validated against the taxonomy and intent list.

## The fourteen principles

| # | Principle | Enforced by |
|---|---|---|
| 1 | Platform independence | Normalised signals; capability report; resilience experiment; native identity always a source. |
| 2 | User ownership | Export, deletion with crypto-shredding, per-item visibility, portable credentials. |
| 3 | Consent before use | `privacy/consent.py` checked in services, engine read model and agent tools. At signup: matching on; naming items to a match on for interests, music, skills and projects only; path discovery, outcome learning and network statistics off. These defaults are a product decision to revisit before real users. |
| 4 | Official routes only | Connectors use official APIs or the member's own export. No scraping code exists. |
| 5 | No silent inference-to-fact | `propose_inference` / `review_inference`; tests in `tests/test_identity.py`. |
| 6 | Reciprocal value | Harmonic aggregation; one-sided ablation in the benchmark. |
| 7 | Explainability | Every suggestion carries an explanation built from the same features that scored it. |
| 8 | Mutual consent for contact | Double opt-in introductions; contact revealed only on mutual yes; declines never disclosed. |
| 9 | Human approval for external actions | Orchestrator approvals; a direct request by the member is their own approval. |
| 10 | Data minimisation | Spotify keeps per-artist counts only; contacts stored as keyed hashes; retention on raw records. |
| 11 | Honest security claims | [security.md](security.md) lists what is and is not provided. |
| 12 | Auditability | Hash-chained audit log, per-member access history, agent trace. |
| 13 | Graceful degradation | Sync recovery paths; provider shutdown handling; missions continue and say what was lost. |
| 14 | Evidence over assertion | Benchmark with baselines and ablations on held-out populations; stated limits; a plan for the real study. |

## What would change for production

- A managed KMS behind `privacy/keys.py`; PostgreSQL with row-level security.
- A vector index and incremental updates in place of the rebuild-on-write read model, which is
  fine to a few thousand members and no further.
- A learned multilingual embedding model behind the `Embedder` protocol.
- Client-side or ephemeral-worker parsing of exports, as the audit recommends.
- Email verification, rate limiting, abuse reporting, moderation, session hardening.
- Background workers for sync, retention and expiry in place of on-request calls.
