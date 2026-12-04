# SocialBrain (prototype)

A platform-independent identity and compatibility network: it understands who a member is from
what they tell it, optionally enriches that from sources they authorize, and suggests
introductions that are valuable to **both** people, with reasons, and only with both people's
consent.

This started as the overnight build of the *SocialBrain Master Project Blueprint v0.2*: a
working end-to-end prototype on synthetic members, plus the Phase 1 feasibility material. It
has since gained the engine loop: timing decisions, controlled exploration, experiments and
long-term outcome tracking, and then the safety rules: a [data map](docs/data-map.md) that keeps
members' own words out of the engine, adults only, and reporting. It is not production software. New to the project? Start with the
[developer brief](docs/developer-brief.md). [What is real and what is simulated](#what-is-real-and-what-is-simulated)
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
   you said, inferred, or uncertain, and who may see it. Set how soon you need each thing,
   and under *Right now* say you are busy for a while. Under *Things I choose to be matched
   on*, add something personal: it asks before saving, and only people who chose the same
   ever see it. Under *What I can offer in return*, add something that is not a skill (a
   staff discount, a spare ticket).
2. **Sources**: connect the sample GitHub account, import sample Spotify data. Go back to My
   SocialBrain: the new items sit in a review queue, not in your profile. Then press *simulate
   this provider shutting down* and see that everything else keeps working.
3. **Matches**: two-way value, reasons, caveats, and whether now is a good time. Look for
   *Something new for you* (what to ask them about) or *What you could show them*. Ask for
   an introduction.
4. **Missions**: run "Find a cofounder who is strong in sales". Open *What the agents did*.
   Nothing reaches the other person until you approve it.
5. **Introductions**: press *Run this week's cycle* to let the engine choose introductions for
   the whole network, accept one, then *Let synthetic members answer*. Use *Ask the 1w
   question now* to see the follow-up a member gets a week later. *Report* someone: they
   are not told, and you are never matched with them again. On an accepted introduction you
   get a suggested first message and the part of their profile that relates to why you met;
   press *Open my full profile to them*, let the synthetic members answer again, and the rest
   opens on both sides.
6. **Privacy**: switch matching off and watch Matches refuse; read the access history; download
   your data; issue a credential and reveal only part of it.
7. **Evidence**: the benchmark against simple interest matching, with its limits.

Other commands:

```bash
python -m pytest                 # 153 tests
socialbrain benchmark --learning # engine against baselines on fresh synthetic populations
socialbrain resilience           # what survives when providers disappear
socialbrain timeline             # weeks of joins, dates and busy periods: does timing matter?
socialbrain studies              # exploration, long-term outcomes and experiments, simulated
socialbrain cycle --dry-run      # what this week's cycle would propose on the local database
socialbrain datamap              # every stored field and the zone it belongs to
socialbrain experiment ranker --create interest_overlap timing --baseline 0.3 --lift 0.15
socialbrain --help
```

Data lives in `./data` (SQLite file and the local development key store). Delete the folder to
start again; do that after pulling a version that adds tables or columns, because there are no
migrations yet. `SOCIALBRAIN_DATABASE_URL` switches to PostgreSQL.

## What it looks like

| Matches with explanations | An Intelligence Mission |
|---|---|
| ![Matches](docs/screenshots/matches.png) | ![Missions](docs/screenshots/missions.png) |

| Needs with urgency, and "Right now" | Introductions and the follow-up question |
|---|---|
| ![My SocialBrain](docs/screenshots/me.png) | ![Introductions](docs/screenshots/introductions.png) |

| Personal choices and identity check | Reporting someone |
|---|---|
| ![Safety](docs/screenshots/safety.png) | ![Report](docs/screenshots/report.png) |

| Connected: the part that relates to why you met | Open: both chose to show everything |
|---|---|
| ![Connected](docs/screenshots/connected.png) | ![Open](docs/screenshots/profile-open.png) |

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
| Warm mutuals | `graph/store.py`, `matching/engine.py`, [decision](docs/adr/0011-mutuals-closeness-and-people-you-know.md) | Working. A shared contact counts more the closer each of you is to them, and less if they know everyone. Mutuals are named in explanations in that order. |
| People you already know | `identity/known.py`, `/api/known` | Working. Added by a single-use code, never by search or address book. Each side privately says how close they are (met, friend, close friend, best friend); the tie counts at the lower one. Introductions grow warmer each time a follow-up says they still matter. |
| Hybrid AI + OR matching | `matching/` | Reciprocal scoring with explanations; CP-SAT selection and group formation. |
| Timing decisions | `timing/` | Working. Introduce now, wait or hold, from stated urgency, dates, life events, attention left and the rate at which fitting people join. |
| Weekly cycle | `introductions/cycle.py` | Working. Timing, exploration and experiments turned into introductions for the whole network under attention budgets. |
| Controlled exploration | `learning/explore.py` | Working. Capped, consented, labelled, logged with propensities. |
| Experiments | `experiments/` | Working. Interleaving or assignment, planned sample size, member-level resampling, A/A check. |
| Long-term outcomes | `introductions/followups.py` | Working. Private questions at one week, one month and six months; lasting value becomes the training label. |
| Agent ecosystem (11 agents) | `agents/` | Working, with tool allowlists, consent checks, approvals and a full action log. Language understanding is rule-based offline; a Claude provider is included but untested. |
| Intelligence Missions | `agents/missions.py` | Working for the phrasings in the brief and close variants, including plain ones: "a gym partner", "a tutor for statistics", "somebody for sales". A request for a romantic partner is answered plainly (not switched on yet) and searches nobody. A request can name a place ("in Germany") and ask only among people you know, only for someone new, or both: people you know come first. |
| Identity protocol | `privacy/credentials.py`, [doc](docs/identity-protocol.md) | Prototype: SD-JWT selective disclosure with a did:key issuer. |
| Security and cryptography | `privacy/`, [doc](docs/security.md) | AES-256-GCM, envelope encryption, rotation, hybrid post-quantum key wrapping, crypto-shredding, tamper-evident audit log. |
| User controls | `privacy/`, API, web | Granular permissions, export, deletion, revocation, retention, access history. |
| Data map | `privacy/zones.py`, `privacy/vault.py`, [doc](docs/data-map.md) | Working. Every stored field has a zone. A member's own words are stored only as ciphertext under their own key; the engine reads tags. Enforced by tests. |
| Personal choices | `identity/`, `matching/engine.py` | Working. Faith, health, orientation, origin: never inferred; used only when the member confirmed it and the other person chose the same; never for hiring. |
| Staged profiles | `introductions/reveal.py` | Working. Before both said yes: a name and the reasons. After: the part of each profile that relates to why the two met. Everything only when both chose to open up. |
| Something in return | `matching/engine.py`, `identity/` | Working. A member can list what they offer that is not a skill. It evens out an exchange of help, up to parity at most; it never applies to friendship or activities. |
| Something new | `matching/engine.py`, `matching/explain.py` | Working. The person who gains more from a match usually knows something the other does not (a skill, an interest, music). The engine finds it, raises the other side's value by up to 10% (never past parity, never for hiring) and tells them what to ask about. |
| The search, in numbers | `matching/narrow.py`, `GET /api/matches/narrowing` | Working. How many people there are, how many answer what you asked, how many of those you could actually meet, and for how many it is worth it both ways. Counts only: nobody who is not suggested is named. Also returned with every "Ask". Not yet shown in the test web app. |
| First message | `introductions/opener.py` | Working, from templates. Drafted from the reasons for the introduction, shown only after both said yes; the member edits and sends it. |
| Safety | `safety/` | Working. Adults only, a slot for an identity check (real person, one account), private reports, account holds, removal with no way back. The identity check itself is simulated. |
| Validation plan | [doc](docs/validation-plan.md) | Protocol for the 50–100 person study; the funnel metrics it needs are already recorded. |
| API permission audit | [doc](docs/feasibility/api-permission-audit.md) | Eight platforms plus ten more, with verdicts and sources. |

About 15,000 lines: Python package under `src/socialbrain`, a no-build web app under `web`,
tests under `tests`.

## Results

From `socialbrain benchmark --members 200 --seeds 21 22 23 --learning`,
`socialbrain resilience`, `socialbrain timeline` and `socialbrain studies`, on synthetic
populations. Full
tables and how to read them: [docs/results.md](docs/results.md).

| Question | Result |
|---|---|
| Does it beat shared-interest matching? | Mutual value of the top 5 suggestions: **0.556** against 0.179 (about 3.1 times). |
| Does reciprocity matter? | A little. Ranking by two-way value: 0.556. Ranking by value to the requester only: 0.547. Ahead in two populations of three, and attention is spread more evenly. |
| Does optimisation help? | With three introductions per member, CP-SAT selection gives 161 expected successes and reaches all 200 members; best-score-first gives 156 and leaves one or two out; shared-interest matching gives 52. |
| Does learning from outcomes help? | On an unseen population: 0.538 to 0.553. |
| What if a provider disappears? | Losing any one source keeps 99–100% of matching quality. Losing all of them keeps 99% (97% for members with sparse profiles). |
| Does timing matter? | On networks not used during development: not introducing people while they are busy or past their date gives 8 to 16% more value, in every network. Waiting for a better fit on top of that is not shown to help: +3% with one introduction per member, +1% with two, −2.5% with three, all within the spread between runs. An earlier run had it ahead in eight of nine comparisons; this one has four of nine. |
| Does learning from what lasts help? | Yes, modestly. Share of top suggestions that are accepted and still valuable later: 0.257 with the engine alone, 0.266 when the model learns from who said yes, **0.279** when it learns from the follow-up answers. Same direction in all three populations. |
| Is exploration worth it? | Close to a wash here: it cost 0.5 to 1% of value while running and returned under 0.5% afterwards, in two populations of three. Kept at a low rate because it is the only way to find mistakes outside the engine's top picks. |
| Do the experiment tools work? | A real difference is found (62.2% against 15.0% accepted, interval +37 to +57 points). Two identical arms show none (interval −8 to +15). An earlier version of the analysis nearly called a winner between identical arms; the A/A check caught it. |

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
approvals, timing decisions, the weekly cycle, exploration, experiment assignment and analysis,
follow-ups, the data map and the vault, personal choices, reports and holds, the API and the
web app.

Simulated or stubbed:

- **Members.** All synthetic. No real person's data was used.
- **Outcomes.** Whether an introduction is accepted and whether it lasts are drawn from hidden
  formulas in `simulation/truth.py`. In the demo, synthetic members answer from the engine's
  own estimate, so demo funnels and demo experiment results say nothing about quality.
- **Time.** The timing simulation moves a clock forward week by week. Nothing has run for
  real weeks, and no real member has stated a date or been asked a follow-up question.
- **Provider calls.** GitHub's API is replaced by a local fixture transport that mimics its
  responses, pagination and errors. Nothing was tested against the live API.
- **Export parsers.** Written to the file layouts the providers document, and tested on
  generated files of that shape. They have not been run on real exports, which drift.
- **Language understanding.** Rule-based. The Claude-backed provider (`agents/llm.py`) follows
  the documented SDK but has never been run: no key was available.
- **Embeddings.** A deterministic offline stand-in built from the taxonomy, not a learned model.
- **Key management.** A local file key store for development. Production needs a real KMS.
- **Identity check.** The slot is real; the provider behind it is a stand-in that always
  answers as told. Being 18 or older is the member's own confirmation until one is wired in.
- **Spotting personal topics and minors in text.** A list of words. It misses things and
  flags harmless ones.

Not built: email verification, password reset, rate limiting, a messaging layer after an
introduction, mobile clients, deployment, CI, SLH-DSA signatures (the crypto library in use
does not offer them), zero-knowledge proofs, PostgreSQL testing, load testing.

## Where the code lives

This was meant to be its own private repository. Creating one was refused by the GitHub
integration in the build session, so it sits here as a self-contained folder on branch
`claude/modest-mendel-5bay5p`. Moving it out is `git subtree split --prefix=socialbrain`.

## Documents

- [Brief for a developer joining the project](docs/developer-brief.md)
- [Architecture and blueprint mapping](docs/architecture.md)
- [Data map: what goes where](docs/data-map.md)
- [Results and how to read them](docs/results.md)
- [Security and cryptography](docs/security.md)
- [Identity protocol investigation](docs/identity-protocol.md)
- [Validation plan for real users](docs/validation-plan.md)
- [API permission audit](docs/feasibility/api-permission-audit.md)
- [Decision records](docs/adr/)
