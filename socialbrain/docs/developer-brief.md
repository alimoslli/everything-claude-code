# SocialBrain: brief for a developer joining the project

Read this first. It says what we are building, what already exists, what is proven and what
is not, and where help is needed. It takes about ten minutes.

## What we are building

A place people go to get one thing: the right person for something real in their life, at the
right moment. A cofounder, a mentor, someone to learn with, someone to climb with, later a
partner. You say what you need and what you offer. The system knows the same about everyone
else, and introduces two people when it is good for both. Each is told why, and why now. Both
answer privately. If both say yes they are connected, and the app steps back.

It is the opposite of a feed. There is nothing to post to look good, no follower counts, no
browsing of faces, no engagement to maximise. The product has a single output: an
introduction with a reason. Success is measured by whether the connection was still valuable
months later, not by time spent in the app.

Two ways in, same engine underneath:

- **Standing needs.** You keep a short list of what you are looking for; the system brings
  you someone when there is a good fit and the timing is right.
- **Ask.** You type "find me a mentor in product management" and it searches for you now.

## Product rules

These are decisions, not preferences. Code that breaks one is a bug.

1. **Adults only, real people.** Everyone confirms they are 18 or older; an identity check
   slot exists for one real person, one account. Nobody can browse, search for or message a
   person before both said yes. Anyone can privately report someone they were introduced to.
2. **Both sides must benefit.** A match that is great for one person and useless for the
   other scores low on purpose.
3. **Nothing is inferred silently.** Every fact about a member is marked as verified, stated
   by them, inferred, or uncertain. Inferences wait for the member's approval. Political
   views, religion, health, sexuality and ethnicity are never derived from anything. A member
   may choose to be matched on one: it then counts only with people who chose the same, is
   shown to nobody else, never filters anyone out and is never used for hiring.
4. **Only people who joined exist.** No profiles of non-members, no scraping of other
   platforms, no "people you may know" built from someone else's address book.
5. **A no is never revealed.** If one person declines, the other simply never hears back.
6. **The engine reads tags, not words.** Anything a member writes in their own words is
   stored encrypted under their own key and never reaches matching. The
   [data map](data-map.md) places every stored field in a zone, and a test enforces it.
7. **The member's situation is private.** Urgency, dates and "I am busy" change the timing.
   The other person is never told what they are.
8. **Every introduction says why.** The explanation is built from the same numbers that
   produced the score.
9. **Consent per feature and per kind of information**, changeable at any time, with a
   tamper-evident history of everything that touched the member's data.
10. **A profile opens in stages.** Before both said yes: a name and why you might matter to
   each other. After: only the part of each profile that relates to why you met. The whole
   profile only when both chose to open it to each other. Nobody browses anybody.
11. **No advertising model.** The system knows a lot about people. That only works if it has
   no reason to use it against them.

## How the engine works

Six steps, each a small module. The last four form a loop: what happens after an introduction
changes the next one.

1. **Identity** (`identity/`, `core/taxonomy.py`). What a member offers, needs and cares
   about, as items with a status and a source. Works with no other platform connected.
2. **Scoring** (`matching/engine.py`). For each need of person A: how well does B answer it,
   given skills, shared ground, distance, free time and trust. Then the same from B's side.
   The pair's score is the harmonic mean of the two.
3. **Timing** (`timing/`). For each good pair: introduce now, wait, or hold. Inputs are how
   patient each person is about the need, any date on it, life events, how many more
   introductions they have patience for, and how fast people who fit are joining. The maths
   is a search model with a deadline (dynamic programming).
4. **Selection** (`matching/optimize.py`, `introductions/cycle.py`). Once a week, for the
   whole network: which set of introductions is best, when each person only has attention
   for a few? Solved exactly with a constraint solver (OR-Tools CP-SAT). A capped share is
   deliberately drawn from outside the top picks so the system can find out where it is
   wrong (`learning/explore.py`).
5. **Outcomes** (`introductions/`). Accept or decline, optional feedback, then three private
   questions after a week, a month and six months: still in touch, still valuable?
6. **Learning** (`learning/outcomes.py`). A small, readable model trained on those outcomes,
   with lasting value as the target. Its estimates feed back into steps 3 and 4. Changes to
   any step are compared with controlled experiments (`experiments/`).

The diagram is in [architecture.md](architecture.md), section "The engine loop".

## What exists today

A working prototype of about 15,000 lines: a Python package, an HTTP API, a small web app and
153 tests. It runs offline on a laptop with synthetic members.

| Area | State |
|---|---|
| Identity with status, source and visibility on every item | Working |
| Twelve kinds of need, including both sides of mentoring | Working |
| Reciprocal scoring with explanations | Working |
| Timing, weekly selection, exploration, experiments, follow-ups | Working, tested, proven only in simulation |
| Mutual-consent introductions | Working |
| "Ask" in plain language | Working with rules for a set of phrasings; no language model yet |
| Privacy: per-member encryption keys, consent, export, deletion, audit chain | Working; key storage is development-grade |
| Data map and vault: members' own words encrypted and kept out of the engine | Working, enforced by tests |
| Profiles that open in stages; offers in return; a suggested first message | Working; the message is written from templates |
| Safety: adults only, reports, holds, removal, identity-check slot | Working; the identity check provider is a stand-in |
| Importing from other platforms | Framework only, against fixtures. One usable API (GitHub); the rest are the member's own export files |
| Interface | A functional web app for testing the engine. Not the product design |

Stack: Python 3.13, FastAPI, SQLAlchemy (SQLite locally), NumPy, OR-Tools, a no-build
Preact web app. Run instructions are in the [README](../README.md).

## What is proven, and what is not

Everything below comes from simulation: synthetic people with a hidden "true" compatibility
that the engine never sees. Exact figures and method are in [results.md](results.md).

- The engine finds about three times as much mutual value as matching on shared interests.
- Choosing introductions for the whole network at once reaches every member; picking the
  best scores first leaves some people out.
- Not introducing people while they are busy or past their date is a clear gain, in every
  network tested. Waiting for a better fit on top of that is not shown to help: its edge
  changed sign between two runs of the same test.
- Learning from "still valuable later" produces more lasting connections than learning from
  "both said yes".
- Exploration and the learning model each help a little. Neither is a large effect.
- The experiment tooling detects a real difference and stays quiet when there is none.

What this does not show: that real people get value. The hidden compatibility was written by
the same author as the engine. No real member has used this. Nothing has run against a live
platform API, a real export file or a real language model. That gap is the project's main
risk, and closing it is the next milestone.

## What comes next

1. **A real pilot.** Fifty to a hundred people in one dense group (one university year, one
   accelerator cohort), with consent, measured by the follow-up answers. The protocol is in
   [validation-plan.md](validation-plan.md).
2. **A language model behind "Ask" and onboarding.** The interface is provider-neutral
   (`agents/llm.py`); the plan is an open-source model trained for this job. It reads what a
   member says and proposes profile items and needs; it never decides who meets whom.
3. **The real interface.** Not built and not decided. The explorations so far, with what was
   rejected and why, are in [design/](design/README.md). The engine already returns the real
   counts of a search (`matching/narrow.py`) so an interface can show it working.
4. **Production basics.** PostgreSQL, a managed key service, email verification, rate
   limiting, abuse reporting, messaging after an introduction, mobile.

## Open decisions

- Where to launch first. A single dense group beats a thin spread: the engine needs enough
  people with matching needs in one place.
- Romantic introductions. Designed for, switched off. They raise the stakes on safety and
  should come after the model is trusted for lower-stakes needs. Today a request for one
  ("find my soulmate") is answered with exactly that and searches nobody. Whether the word
  belongs in the front-door line is open; see [design/](design/README.md).
- Business model. Not advertising. Candidates: members pay, or organisations pay for their
  cohort. Working idea for members paying (not decided, not built): the three-minute
  conversation and the first connection are free; continuing after that, and attaching
  outside data, is paid. Only once the network is large enough to be worth paying for.
  Answering an introduction stays free for everyone, so a paying member is never matched
  with someone who cannot reply.

## Who would help most

- **Backend and data**: PostgreSQL, background jobs for the weekly cycle, observability.
- **Applied machine learning**: the outcome model, calibration, evaluation on real data, the
  language model for onboarding and "Ask".
- **Optimisation**: the selection and timing models at tens of thousands of members.
- **Product design and front end**: the real interface.
- **Trust and safety, privacy law**: before any real member joins.

## Reading order

1. [README](../README.md): run it, click through it.
2. [architecture.md](architecture.md): the modules and how they connect.
   [data-map.md](data-map.md): what is stored where, and why.
3. [results.md](results.md): what the numbers say and how far they go.
4. [adr/](adr/): nine short records of the decisions that shaped it, each with what would
   make us change it.
5. Code, in this order: `matching/engine.py`, `timing/`, `introductions/cycle.py`,
   `learning/`, `experiments/`, then `tests/test_engine_loop.py`, which reads as a
   specification: change one variable, and the output must move.
