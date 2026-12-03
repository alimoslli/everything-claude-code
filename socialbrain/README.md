# SocialBrain (prototype)

A platform-independent identity and compatibility network: it understands who a member is from
what they tell it, optionally enriches that from sources they authorize, and suggests
introductions that are valuable to **both** people, with reasons, and only with both people's
consent.

This is the overnight build of the *SocialBrain Master Project Blueprint v0.2*: a working
end-to-end prototype on synthetic members, plus the Phase 1 feasibility material. It is not
production software. [What is real and what is simulated](#what-is-real-and-what-is-simulated)
is spelled out below.

## Run it

Needs Python 3.11 or newer. No API keys, no other services, no network once installed.

```bash
cd socialbrain
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
socialbrain demo            # seeds 150 synthetic members, starts http://127.0.0.1:8000
```

Open http://127.0.0.1:8000 and choose **Enter as the demo member**
(`demo@socialbrain.test` / `demo-password`). Everyone in the demo is fabricated.

A ten-minute tour:

1. **My SocialBrain**: your native identity. Each item shows whether it is verified, something
   you said, inferred, or uncertain, and who may see it.
2. **Sources**: connect the sample GitHub account, import sample Spotify data. Go back to My
   SocialBrain: the new items sit in a review queue, not in your profile. Then press *simulate
   this provider shutting down* and see that everything else keeps working.
3. **Matches**: two-way value, reasons, caveats. Ask for an introduction.
4. **Missions**: run "Find a cofounder who is strong in sales". Open *What the agents did*.
   Nothing reaches the other person until you approve it.
5. **Introductions**: accept an incoming request, then *Let synthetic members answer*.
6. **Privacy**: switch matching off and watch Matches refuse; read the access history; download
   your data; issue a credential and reveal only part of it.
7. **Evidence**: the benchmark against simple interest matching, with its limits.

Other commands:

```bash
python -m pytest                 # 92 tests
socialbrain benchmark --learning # engine against baselines on fresh synthetic populations
socialbrain resilience           # what survives when providers disappear
socialbrain --help
```

Data lives in `./data` (SQLite file and the local development key store). Delete the folder to
start again. `SOCIALBRAIN_DATABASE_URL` switches to PostgreSQL.

## What it looks like

| Matches with explanations | An Intelligence Mission |
|---|---|
| ![Matches](docs/screenshots/matches.png) | ![Missions](docs/screenshots/missions.png) |

| Privacy and control | Evidence |
|---|---|
| ![Privacy](docs/screenshots/privacy.png) | ![Evidence](docs/screenshots/evidence.png) |

More in [docs/screenshots](docs/screenshots/).

## What is in here

| Blueprint section | Where | State |
|---|---|---|
| Native identity (Layer A) | `identity/`, `core/taxonomy.py` | Working. Status, provenance, visibility and review state on every item. |
| External enrichment (Layer B) | `integrations/` | Framework working. GitHub by API; LinkedIn, Spotify, Instagram, Reddit by the member's own export file; all against fixtures. |
| First-party network intelligence (Layer C) | `introductions/`, `learning/`, `graph/` | Working. Mutual-consent introductions, outcome feedback, a model trained only on consented outcomes. |
| Eight intelligence dimensions | `intelligence/`, `matching/`, `graph/` | All eight present; depth varies. See [architecture](docs/architecture.md). |
| Compatibility graph, bridges, hypergraphs | `graph/store.py` | Working in memory, with consent-aware introduction paths. |
| Hybrid AI + OR matching | `matching/` | Reciprocal scoring with explanations; CP-SAT selection and group formation. |
| Agent ecosystem (11 agents) | `agents/` | Working, with tool allowlists, consent checks, approvals and a full action log. Language understanding is rule-based offline; a Claude provider is included but untested. |
| Intelligence Missions | `agents/missions.py` | Working for the phrasings in the brief and close variants. |
| Identity protocol | `privacy/credentials.py`, [doc](docs/identity-protocol.md) | Prototype: SD-JWT selective disclosure with a did:key issuer. |
| Security and cryptography | `privacy/`, [doc](docs/security.md) | AES-256-GCM, envelope encryption, rotation, hybrid post-quantum key wrapping, crypto-shredding, tamper-evident audit log. |
| User controls | `privacy/`, API, web | Granular permissions, export, deletion, revocation, retention, access history. |
| Validation plan | [doc](docs/validation-plan.md) | Protocol for the 50–100 person study; the funnel metrics it needs are already recorded. |
| API permission audit | [doc](docs/feasibility/api-permission-audit.md) | Eight platforms plus ten more, with verdicts and sources. |

About 10,500 lines: Python package under `src/socialbrain`, a no-build web app under `web`,
tests under `tests`.

## Results

From `socialbrain benchmark --members 200 --seeds 21 22 23 --learning` and
`socialbrain resilience`, on populations that were not used while tuning the engine. Full
tables and how to read them: [docs/results.md](docs/results.md).

| Question | Result |
|---|---|
| Does it beat shared-interest matching? | Mutual value of the top 5 suggestions: **0.558** against 0.179 (about 3.1 times). |
| Does reciprocity matter? | Ranking by two-way value: 0.558. Ranking by value to the requester only: 0.546. A small but consistent gain. |
| Does optimisation help? | With three introductions per member, CP-SAT selection gives 161 expected successes and reaches all 200 members; best-score-first gives 157 and leaves one or two out; shared-interest matching gives 52. |
| Does learning from outcomes help? | On an unseen population: 0.540 to 0.556. |
| What if a provider disappears? | Losing any one source keeps 99–100% of matching quality. Losing all of them keeps 99% (97% for members with sparse profiles). |

**How far these numbers go.** They come from a simulation in which the "true" value of a
connection was written by the same author as the engine, with a different formula, hidden
variables and noise. They show the pipeline works and that the design beats simple baselines
under those assumptions. They do not show that real people get value from the suggestions.
That is what the user study is for.

One result cuts against the plan and should be weighed: in this simulation the external
sources add only one to three percent to matching quality. Native identity and stated intent
carry nearly all of it.

## What is real and what is simulated

Real, and exercised by tests: identity rules, consent enforcement, encryption and key
handling, the audit chain, the connector framework and its failure handling, export parsers,
graph and path logic, scoring, explanations, optimisation, introductions, agents and
approvals, the API and the web app.

Simulated or stubbed:

- **Members.** All synthetic. No real person's data was used.
- **Provider calls.** GitHub's API is replaced by a local fixture transport that mimics its
  responses, pagination and errors. Nothing was tested against the live API.
- **Export parsers.** Written to the file layouts the providers document, and tested on
  generated files of that shape. They have not been run on real exports, which drift.
- **Language understanding.** Rule-based. The Claude-backed provider (`agents/llm.py`) follows
  the documented SDK but has never been run: no key was available.
- **Embeddings.** A deterministic offline stand-in built from the taxonomy, not a learned model.
- **Key management.** A local file key store for development. Production needs a real KMS.

Not built: email verification, password reset, rate limiting, a messaging layer after an
introduction, mobile clients, deployment, CI, SLH-DSA signatures (the crypto library in use
does not offer them), zero-knowledge proofs, PostgreSQL testing, load testing.

## Where the code lives

This was meant to be its own private repository. Creating one was refused by the GitHub
integration in the build session, so it sits here as a self-contained folder on branch
`claude/modest-mendel-5bay5p`. Moving it out is `git subtree split --prefix=socialbrain`.

## Documents

- [Architecture and blueprint mapping](docs/architecture.md)
- [Results and how to read them](docs/results.md)
- [Security and cryptography](docs/security.md)
- [Identity protocol investigation](docs/identity-protocol.md)
- [Validation plan for real users](docs/validation-plan.md)
- [API permission audit](docs/feasibility/api-permission-audit.md)
- [Decision records](docs/adr/)
