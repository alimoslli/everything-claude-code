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
who list one as an interest. A fourth added a scoring term: when one person gains more from a
match and knows something the other does not (a skill, an interest, music), the other side's
value rises by up to 10%, never past parity. Every figure here was regenerated with the final
code. The second and third changes each moved the ranking figures by 0.002 at most; the
fourth moved the reciprocal ranking from 0.557 to 0.556 and the requester-only ranking from
0.545 to 0.547, both inside the spread between populations. The simulated experiments (timing,
exploration, the A/B check) are long chains of simulated decisions, so a small change to the
scores shifts their figures by more, and in one case changed a conclusion (see timing); the
text below describes the current run.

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
| SocialBrain, value to requester only | 0.547 ± 0.004 | 0.720 | 0.065 | 0.917 | 0.436 |
| **SocialBrain, reciprocal** | **0.556 ± 0.007** | **0.729** | **0.065** | **0.922** | **0.411** |

- The engine reaches about 3.1 times the mutual value of shared-interest matching.
- Most of that comes from scoring against intent and complementarity instead of similarity.
  Reciprocity adds a further 0.008, which is small, about one standard deviation, and not
  the same in every population: +0.017 and +0.010 in two, −0.002 in the third. Before the
  "something new" term it was +0.012 and positive in all three; that term already gives the
  requester-only ranking some of what reciprocity knows (it raises the value of a person who
  has something to give back). Ranking by two-way value still spreads attention more evenly
  (Gini 0.411 against 0.436).
- Similarity baselines barely beat random here. That is partly real (similar people are not
  necessarily useful to each other) and partly a property of this simulation, where intent
  dominates the hidden value.

## Choosing introductions for the whole network

Each member can take three introductions. Realised value is the hidden mutual value of the
pairs chosen.

| Strategy | Introductions | Expected successes | Members with at least one |
|---|---|---|---|
| Shared interests, best first | 282 | 52.3 | 196.7 / 200 |
| SocialBrain scores, best first | 283 | 156.0 | 198.3 / 200 |
| SocialBrain scores, CP-SAT | 300 | 161.5 | 200 / 200 |

Optimisation makes 6% more introductions, yields 4% more expected successes and leaves nobody
out. Its mean value per introduction is slightly lower (0.538 against 0.551): it trades a
little quality at the top for covering everyone, which is what the coverage term asks for.

## Learning from outcomes

A logistic model was trained on 1,251 simulated introduction outcomes in one population
(the member's top six plus two random people, accepted with probability equal to the hidden
mutual value) and used to re-rank in a different population.

| | Mutual value | nDCG | Correlation with hidden value |
|---|---|---|---|
| Engine alone | 0.538 | 0.710 | 0.604 |
| Engine + learned re-ranker | 0.553 | 0.730 | 0.659 |

A modest gain, from data that belongs to SocialBrain and survives any platform change. The
largest learned weights are on intent answer, distance, how much the person who gains more
gains, and experience gap, which says the hand-set engine under-weights those here.

## If a platform disappears

Worst case for each provider: it shuts down and everything derived from it must be purged,
except items the member had personally confirmed (by then those are the member's own
statements). One population of 200.

| Scenario | Accounts removed | Mutual value | Retained |
|---|---|---|---|
| All sources available | 0 | 0.545 | 100% |
| Without GitHub | 64 | 0.545 | 99.9% |
| Without LinkedIn | 125 | 0.549 | 100.7% |
| Without Spotify | 98 | 0.543 | 99.6% |
| Without Instagram | 96 | 0.545 | 100.0% |
| Without Reddit | 31 | 0.546 | 100.1% |
| No external source at all | 414 | 0.542 | 99.4% |
| Sparse native profiles, all sources | 0 | 0.540 | 100% |
| Sparse native profiles, no external source | 420 | 0.523 | 97.0% |

Differences of a few thousandths between single-provider rows are within noise.

Two readings, both true:

1. The platform-independence requirement holds in this prototype. No provider is a single
   point of failure, and the system does not break or stall when one goes.
2. External sources contribute very little here: under 1% for ordinary members and 3% for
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
| 1 | 0.398 | 0.428 (+8%) | 0.441 (+11%) |
| 2 | 0.563 | 0.652 (+16%) | 0.658 (+17%) |
| 3 | 0.644 | **0.730 (+13%)** | 0.712 (+11%) |

With three attempts, in detail:

| | Needs met | Introductions that worked | Introductions made | Wasted on busy or lapsed | Dated needs met in time |
|---|---|---|---|---|---|
| static | 68.1% | 37% | 186 | 55 | 63.8% |
| ready only | 78.1% | 49% | 158 | 0 | 72.6% |
| time aware | 77.0% | 49% | 158 | 0 | 74.2% |

**Which networks these are.** The planner was debugged against three other networks (seeds 41
to 43), so figures from those flatter it: every fix was judged on them. They are kept in
`latest.json` for the record and read 0.401 / 0.428 / 0.470 with one attempt, 0.561 / 0.624 /
0.646 with two and 0.644 / 0.696 / 0.713 with three: on those the planner still leads
everywhere. The table above is the honest one. It was first run once, after the planner was
frozen, and regenerated twice since: when the rule on personal topics changed a few synthetic
profiles, and when the "something new" term changed the scores. The planner was not touched in
between (`docs/benchmarks/timing-heldout.log`).

How to read it:

1. **Readiness is the reliable gain.** Not introducing people while they are busy or after
   their date is worth 8 to 16 percent, with fewer introductions made and none wasted. It
   holds in every network at every number of attempts. This needs no model at all, only
   members saying what is going on.
2. **Waiting for a better fit is not shown to help.** An earlier run of this table had the
   planner ahead of ready-only in eight of nine comparisons. In this run, with nothing changed
   but a small scoring term, it is ahead in four of nine: by 3 percent on average with one
   attempt (+0.049, −0.007, −0.004 across the three networks), by 1 percent with two, and
   behind by 2.5 percent with three (0.712 against 0.730, behind in two networks of three).
   The spread between runs is 0.02 to 0.035 on this measure, so both the earlier lead and
   this deficit are within what chance produces on three networks. The honest reading is that
   the cleverer part of the planner has no demonstrated value yet, and that the networks it
   was developed on (where it leads everywhere) overstate it.
3. **Dated needs still benefit.** Needs with a date are met in time 74% of the time against
   73% for ready-only and 64% for static with three attempts, 68% against 65% and 53% with
   two, and 46% against 42% and 39% with one, because the planner gives scarce attention to
   whoever loses most by waiting. This is the one part of its edge that kept its direction.
4. The first version of the planner treated every introduction as the member's only chance,
   waited too often, and scored below ready-only at three attempts. The number of attempts
   became an input to the model because of that run. The fresh networks now show the same
   weakness again at three attempts, so that fix was not enough.

So the claim that survives is narrower than before: respecting what members say about their
lives (busy, dates) is worth having and is robust. Waiting for a better fit is unproven, and
the product should not depend on it; the planner needs either more networks to measure it on
or a simpler rule. How many attempts real members tolerate is unknown and decides which row
of the table applies.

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
| Engine + model trained on who accepted | 0.583 | 0.266 (+4%) |
| Engine + model trained on follow-up answers | 0.582 | **0.279 (+9%)** |

The follow-up model beat the acceptance model in each of the three populations (0.265 against
0.255, 0.272 against 0.260, 0.300 against 0.282) and gave up almost nothing on acceptance. It
did it from about 320 answered follow-ups out of 1,260 introductions. Distance is its largest or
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
| Best guesses only | 0 | 0.517 | 0.663 | 0.576 |
| 12% of members explore each round | 80 | 0.514 | 0.676 | 0.578 |
| 30% explore | 188 | 0.512 | 0.674 | 0.579 |
| 30% explore, examples reweighted by propensity | 196 | 0.509 | 0.631 | 0.573 |

(The engine with no learned model scores 0.558 on the same new populations.)

Exploration cost between half a percent and one percent of the value members received while
it ran, and bought under half a percent on a new population afterwards. That later gain was
not consistent: with 30% exploring it was +0.004 and +0.007 in two populations and −0.004 in
the third. The model's accuracy improved in two populations and fell in one. In this
simulation exploration is close to a wash.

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
| Engine selection against shared interests | 15.0% accepted (428 introductions) | 62.2% (415) | +47.2 points | +37.3 to +56.7 | Treatment wins |
| A/A: the same policy in both arms | 52.3% (430) | 55.0% (429) | +2.7 points | −8.2 to +14.5 | No difference |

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
