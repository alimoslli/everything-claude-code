# Results and how to read them

All numbers below are produced by code in this repository and can be regenerated:

```bash
socialbrain benchmark --members 200 --seeds 21 22 23 --learning --save
socialbrain resilience --members 200 --seed 21 --save
```

The engine loop (timing, long-term outcomes, exploration, experiments) has its own runs,
reported in the second half of this page:

```bash
socialbrain timeline --save      # seeds 41 42 43
socialbrain timeline --seeds 141 142 143   # the fresh networks reported below
socialbrain studies --save       # seeds 51-53, 61-63, 71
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
data. A third change came later: personal topics (faith, politics, health and the like) are
now saved only as something a member explicitly chose, which touched the few synthetic members
who list one as an interest. Every figure here was regenerated with the final code; the second
and third changes each moved the ranking figures by 0.002 at most. The simulated experiments
(timing, exploration, the A/B check) are long chains of simulated decisions, so a small change
to a few profiles shifts their figures by a little more; the text below describes the current
run.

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
| Shared interests (Jaccard) | 0.179 ± 0.009 | 0.230 | 0.153 | 0.955 | 0.391 |
| Profile embedding similarity | 0.188 ± 0.005 | 0.242 | 0.142 | 0.922 | 0.432 |
| SocialBrain, value to requester only | 0.545 ± 0.004 | 0.717 | 0.065 | 0.917 | 0.443 |
| **SocialBrain, reciprocal** | **0.557 ± 0.007** | **0.731** | **0.064** | **0.925** | **0.412** |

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
| Shared interests, best first | 282 | 52.3 | 196.7 / 200 |
| SocialBrain scores, best first | 285 | 156.1 | 198.7 / 200 |
| SocialBrain scores, CP-SAT | 300 | 161.1 | 200 / 200 |

Optimisation makes 5% more introductions, yields 3% more expected successes and leaves nobody
out. Its mean value per introduction is slightly lower (0.537 against 0.547): it trades a
little quality at the top for covering everyone, which is what the coverage term asks for.

## Learning from outcomes

A logistic model was trained on 1,241 simulated introduction outcomes in one population
(the member's top six plus two random people, accepted with probability equal to the hidden
mutual value) and used to re-rank in a different population.

| | Mutual value | nDCG | Correlation with hidden value |
|---|---|---|---|
| Engine alone | 0.539 | 0.710 | 0.604 |
| Engine + learned re-ranker | 0.558 | 0.739 | 0.659 |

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
| Without Instagram | 96 | 0.544 | 99.4% |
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

## Does timing matter?

`socialbrain timeline`. Two hundred people join over eight weeks (40% are there at the start).
Each states how much a week's delay costs them; 35% have a date after which the need is worth
nothing; 25% have a two-week stretch when they are too busy to answer. An introduction works
out with the pair's hidden mutual value, a fifth of that if either person is busy, and never
after a date has passed. A member whose need is met after waiting `w` weeks counts as
`discount ** w`. Sixteen weeks, three networks, three outcome draws each. All policies use the
same engine scores; none sees the hidden values.

- **static**: every week, the best set of introductions among whoever is free. Clocks ignored.
- **ready only**: the same, but nobody busy and no lapsed need.
- **time aware**: the timing planner. Ready only, plus waiting when a better fit is likely to
  join, plus giving scarce attention to whoever loses most by waiting.

Value per member (share of needs met, discounted for delay), on three networks that were not
used while the planner was being developed (seeds 141 to 143):

| Introductions a member has patience for | static | ready only | time aware |
|---|---|---|---|
| 1 | 0.394 | 0.444 (+13%) | **0.466 (+18%)** |
| 2 | 0.558 | 0.651 (+17%) | 0.663 (+19%) |
| 3 | 0.655 | 0.721 (+10%) | 0.733 (+12%) |

With three attempts, in detail:

| | Needs met | Introductions that worked | Introductions made | Wasted on busy or lapsed | Dated needs met in time |
|---|---|---|---|---|---|
| static | 69.3% | 38% | 185 | 54 | 65.0% |
| ready only | 77.2% | 49% | 157 | 0 | 72.5% |
| time aware | 78.9% | 51% | 154 | 0 | 76.2% |

**Which networks these are.** The planner was debugged against three other networks (seeds 41
to 43), so figures from those flatter it: every fix was judged on them. They are kept in
`latest.json` for the record and read 0.412 / 0.435 / 0.474 with one attempt, 0.566 / 0.648 /
0.652 with two and 0.661 / 0.709 / 0.714 with three. The table above is the honest one. It was
first run once, after the planner was frozen, and regenerated when the rule on personal topics
changed a few synthetic profiles; the planner was not touched in between
(`docs/benchmarks/timing-heldout.log`).

How to read it:

1. **Readiness is the reliable gain.** Not introducing people while they are busy or after
   their date is worth 10 to 17 percent, with fewer introductions made and none wasted. It
   holds in every network at every number of attempts. This needs no model at all, only
   members saying what is going on.
2. **Waiting for a better fit adds a little, and mostly when attention is scarce.** With one
   attempt per member the planner adds about 5 percent over ready-only (0.466 against 0.444).
   With two or three attempts it adds about 2 percent. The standard deviation between runs is
   0.02 to 0.035 on this measure, and with one attempt the planner's edge over ready-only was
   +0.045, +0.002 and +0.018 across the three. So: ahead in eight of nine comparisons, behind
   by 0.009 in the ninth, and not large enough to call settled on three networks.
3. **Dated needs benefit most.** Needs with a date are met in time 76% of the time against
   73% for ready-only and 65% for static, because the planner gives scarce attention to
   whoever loses most by waiting.
4. The first version of the planner treated every introduction as the member's only chance,
   waited too often, and scored below ready-only at three attempts. The number of attempts
   became an input to the model because of that run.

So the claim that survives is modest: timing is worth having, most of its value comes from
respecting what members say about their lives, and the cleverer part is a small extra that
matters most for people with dates or with little patience for introductions. How many
attempts real members tolerate is unknown and decides which row of the table applies.

## Does learning from what lasts beat learning from who said yes?

`socialbrain studies --only durable`. A second hidden function, `truth.durable_value`, says
whether an accepted introduction is still valuable months later. It depends on things
acceptance does not: overlapping free time, living in the same place, both people being
reliable, compatible values. Two models are trained on the same introductions in one
population, one on "both accepted", one on the follow-up answers (60% of accepted
introductions get an answer; the rest are filled in with the average of those that did). Both
re-rank a different population. Three populations.

Share of each member's top 5 that are both accepted and still valuable later:

| Ranking | Accepted | Accepted and lasting |
|---|---|---|
| Engine alone | 0.568 | 0.257 |
| Engine + model trained on who accepted | 0.588 | 0.266 (+3%) |
| Engine + model trained on follow-up answers | 0.586 | **0.278 (+8%)** |

The follow-up model beat the acceptance model in each of the three populations (0.264 against
0.253, 0.270 against 0.259, 0.299 against 0.284) and gave up nothing on acceptance. It did it
from about 320 answered follow-ups out of 1,260 introductions. Distance is its largest or
second-largest weight in every population, and in two of the three the acceptance model ranks
distance lower: in this simulation living in the same place matters more for whether a
connection lasts than for whether it starts, and only the follow-ups can reveal that.

The gain is real but small, and its size is set by how different "lasting" is from "accepted"
in the hidden formulas, which is a guess. What the result supports is the mechanism: when the
two differ, asking later and training on the answer moves the ranking toward what lasts.

## Is controlled exploration worth its cost?

`socialbrain studies --only exploration`. Four rounds of two introductions per member, with
the model retrained after each round. Without exploration every introduction is a current
best guess. With it, a share of members have one of their two replaced by a less certain pick
from outside their top five. The models are then compared on a different population. Three
populations.

| Policy | Exploratory picks (of 1,600) | Value of what members were shown | Model's correlation with hidden value | Value of top 5 on a new population |
|---|---|---|---|---|
| Best guesses only | 0 | 0.518 | 0.663 | 0.575 |
| 12% of members explore each round | 76 | 0.515 | 0.672 | 0.577 |
| 30% explore | 180 | 0.513 | 0.675 | 0.578 |
| 30% explore, examples reweighted by propensity | 182 | 0.508 | 0.628 | 0.569 |

(The engine with no learned model scores 0.559 on the same new populations.)

Exploration cost between half a percent and one percent of the value members received while
it ran, and bought about half a percent on a new population afterwards. That later gain came
from one of the three populations (0.558 to 0.567); the other two did not move. The model's
accuracy improved in two populations and fell in one. In this simulation exploration is close
to a wash.

That is an honest result about this simulated world, where the engine's scores are already a
good guide and the model has little to discover outside the top picks. Exploration is kept,
at the low rate, for a reason the simulation cannot price: with real people the engine's
assumptions will be wrong in ways nobody has listed, and without exploratory picks there is
no data from which to find out. It should be judged again on real outcomes.

Reweighting examples by their inverse propensity, the textbook correction for how the data
was collected, made the model clearly worse here: a few rare picks got large weights and
added noise. It is implemented and switched off.

## Do the experiment tools tell a real difference from none?

`socialbrain studies --only ab false_positive`. Both run through the product's own code: the
weekly cycle interleaves the arms, synthetic members answer from the hidden values, and
`experiments.results` is read once at the end.

| Experiment (200 members, 3 weeks) | Control | Treatment | Difference | 95% interval | Verdict |
|---|---|---|---|---|---|
| Engine selection against shared interests | 14.8% accepted (432 introductions) | 61.4% (417) | +46.6 points | +36.4 to +55.9 | Treatment wins |
| A/A: the same policy in both arms | 54.0% (430) | 53.3% (428) | −0.7 points | −11.6 to +11.5 | No difference |

The A/A row is the important one: two identical arms, and the analysis says it cannot tell
them apart. The width of that interval is deliberate. In an earlier run of this same check the
two identical arms happened to differ by 4.7 points, and the first version of the analysis,
which counted every introduction once for each of its two members, gave that difference an
interval of −0.3 to +9.4: a hair from declaring a winner where there was none. Counting each
introduction once and resampling members, so that both people of a shared outcome move
together, gives intervals like the one above. It is conservative: wider than a simple test
would give.

Why resample members at all: in 400 simulated experiments with no real difference, where
members differ in how readily they accept and each contributes four observations, a test that
treats rows as independent declared a winner 12.8% of the time at the 5% level. Resampling
members did so 5.8% of the time.

## What these results cannot show

- Whether real people find the suggestions valuable. The hidden value function is a model.
- Whether real profiles are as informative as synthetic ones. Real members may state less,
  state it less consistently, and want things the twelve intents do not capture.
- Whether explanations build trust, whether people accept introductions, whether meetings
  happen. These are behavioural and need the study in [validation-plan.md](validation-plan.md).
- Whether members state their urgency truthfully, keep "busy" up to date, or answer follow-up
  questions at all. The timing and long-term results assume they do.
- Whether lasting value depends on the practical things the simulation says it does. That
  formula is a guess; the follow-up questions exist to replace it with data.
- Behaviour at scale. 200 members is a functional test, not a performance test.
- Robustness to adversaries: fake profiles, intent spam, collusion.
