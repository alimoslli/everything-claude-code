# Results and how to read them

All numbers below are produced by code in this repository and can be regenerated:

```bash
socialbrain benchmark --members 200 --seeds 21 22 23 --learning --save
socialbrain resilience --members 200 --seed 21 --save
```

The raw output is in [benchmarks/latest.json](benchmarks/latest.json).

## Method

`simulation/population.py` generates synthetic members with latent traits: role, seniority,
skills, needs, interests, music, intents, city, availability, a hidden "values" vector and a
reliability trait. Each member then states only part of this natively and, at random, connects
sources. Source data passes through the real ingestion code, including noise (a repository
topic that is not really theirs, a passing listen, an advertising topic that is wrong). Some
members review their inferences, imperfectly.

`simulation/truth.py` defines the hidden value of a connection between two members. It uses
exact overlaps of the latent sets, the hidden values vector, reliability and per-pair noise.
The engine never sees any of it. It sees only what a real deployment would: the partial,
noisy profiles.

The engine's constants were tuned on seeds 11 and 12. The figures below are from seeds 21, 22
and 23 (and 121, 122 for learning), generated afterwards. Two changes were made after the
first held-out run: the engine stopped suggesting activity partners in other cities, and
ingestion stopped deriving sensitive categories (for example political interest) from imported
data. Every figure here was regenerated with the final code; the second change moved no
figure by more than 0.002.

Metrics, per member, over the top 5 suggestions:

- **Mutual value**: mean hidden two-way value of the suggested people (0 to 1).
- **nDCG**: ranking quality against the ideal ordering.
- **One-sided share**: suggestions good for one person and poor for the other.
- **Members reached**: share of members who appear in anyone's top 5.
- **Gini**: concentration of attention (0 even, 1 a few people get everything).

## Ranking

200 members, mean of three populations, ± one standard deviation.

| Method | Mutual value | nDCG | One-sided | Reached | Gini |
|---|---|---|---|---|---|
| Random | 0.159 ± 0.007 | 0.204 | 0.127 | 0.993 | 0.248 |
| Most popular | 0.158 ± 0.015 | 0.215 | 0.129 | 0.040 | 0.974 |
| Shared interests (Jaccard) | 0.179 ± 0.008 | 0.230 | 0.153 | 0.955 | 0.392 |
| Profile embedding similarity | 0.189 ± 0.005 | 0.243 | 0.142 | 0.923 | 0.431 |
| SocialBrain, value to requester only | 0.546 ± 0.004 | 0.718 | 0.065 | 0.918 | 0.444 |
| **SocialBrain, reciprocal** | **0.558 ± 0.008** | **0.731** | **0.064** | **0.925** | **0.413** |

- The engine reaches about 3.1 times the mutual value of shared-interest matching.
- Most of that comes from scoring against intent and complementarity instead of similarity.
  Reciprocity adds a further 0.012, which is small, about one and a half standard deviations,
  and in the same direction in every population. It also spreads attention slightly more
  evenly.
- Similarity baselines barely beat random here. That is partly real (similar people are not
  necessarily useful to each other) and partly a property of this simulation, where intent
  dominates the hidden value.

## Choosing introductions for the whole network

Each member can take three introductions. Realised value is the hidden mutual value of the
pairs chosen.

| Strategy | Introductions | Expected successes | Members with at least one |
|---|---|---|---|
| Shared interests, best first | 283 | 52.0 | 197 / 200 |
| SocialBrain scores, best first | 285 | 156.6 | 198.7 / 200 |
| SocialBrain scores, CP-SAT | 300 | 161.0 | 200 / 200 |

Optimisation makes 5% more introductions, yields 3% more expected successes and leaves nobody
out. Its mean value per introduction is slightly lower (0.537 against 0.549): it trades a
little quality at the top for covering everyone, which is what the coverage term asks for.

## Learning from outcomes

A logistic model was trained on 1,258 simulated introduction outcomes in one population
(the member's top six plus two random people, accepted with probability equal to the hidden
mutual value) and used to re-rank in a different population.

| | Mutual value | nDCG | Correlation with hidden value |
|---|---|---|---|
| Engine alone | 0.540 | 0.712 | 0.604 |
| Engine + learned re-ranker | 0.556 | 0.736 | 0.675 |

A modest gain, from data that belongs to SocialBrain and survives any platform change. The
largest learned weights are on intent answer, distance and experience gap, which says the
hand-set engine under-weights those here.

## If a platform disappears

Worst case for each provider: it shuts down and everything derived from it must be purged,
except items the member had personally confirmed (by then those are the member's own
statements). One population of 200.

| Scenario | Accounts removed | Mutual value | Retained |
|---|---|---|---|
| All sources available | 0 | 0.547 | 100% |
| Without GitHub | 64 | 0.546 | 99.7% |
| Without LinkedIn | 125 | 0.550 | 100.4% |
| Without Spotify | 98 | 0.544 | 99.4% |
| Without Instagram | 96 | 0.545 | 99.5% |
| Without Reddit | 31 | 0.548 | 100.1% |
| No external source at all | 414 | 0.542 | 99.1% |
| Sparse native profiles, all sources | 0 | 0.540 | 100% |
| Sparse native profiles, no external source | 420 | 0.523 | 96.9% |

Differences of a few thousandths between single-provider rows are within noise.

Two readings, both true:

1. The platform-independence requirement holds in this prototype. No provider is a single
   point of failure, and the system does not break or stall when one goes.
2. External sources contribute very little here: about 1% for ordinary members and 3% for
   members who state only a third as much about themselves. In this simulation native identity
   and stated intent carry the product.

The second reading matters for the roadmap. Connectors are the most expensive, most fragile
and most legally exposed part of the plan (see the audit). If the real study shows the same
pattern, the right move is to invest in the native onboarding conversation and first-party
graph, and treat connectors as a convenience for filling in a profile faster.

## What these results cannot show

- Whether real people find the suggestions valuable. The hidden value function is a model.
- Whether real profiles are as informative as synthetic ones. Real members may state less,
  state it less consistently, and want things the twelve intents do not capture.
- Whether explanations build trust, whether people accept introductions, whether meetings
  happen. These are behavioural and need the study in [validation-plan.md](validation-plan.md).
- Behaviour at scale. 200 members is a functional test, not a performance test.
- Robustness to adversaries: fake profiles, intent spam, collusion.
