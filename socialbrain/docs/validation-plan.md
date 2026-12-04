# Validation plan for real users

The simulation shows the system is consistent with its own assumptions. This plan tests the
assumptions. It follows the blueprint: 50 to 100 consenting people, compared against basic
interest-based recommendations.

## The question

Do people judge SocialBrain's suggested connections as more worth meeting than suggestions
based on shared interests, and do more of them lead to a real conversation?

## Participants

- 60 to 100 people from one or two dense communities (a university cohort, a co-working
  space, a founder programme). Density matters: matching 80 strangers spread across the world
  tests nothing.
- Informed consent for: profile data use, being suggested to other participants, outcome
  tracking, and analysis of results. Withdrawal at any time with deletion.
- If run through a university, ethics review first.

## Design

Within-subject, blind, two rounds over four weeks.

Each round, each participant receives up to six suggestions, shown identically:

- three from SocialBrain's reciprocal engine,
- three from an interest-overlap ranking (the Jaccard baseline already in the code),
- order randomised; the participant is not told which is which.

A pair can only be introduced by one method per round. Half of the participants see
explanations and half see only the profile, to measure what explanations add.

Sources stay optional. Record who connects what, so the result can be split by "native only"
and "with sources".

## Measures

All of these are already recorded by the prototype (introductions, decisions, feedback).

| Stage | Measure |
|---|---|
| Interest | Rating of each suggestion before deciding (1 to 5: "would this be worth 30 minutes?"). |
| Request | Share of suggestions the participant asks to be introduced to. |
| Mutual acceptance | Share where both say yes. **Primary outcome.** |
| Meeting | Share of accepted introductions where a conversation happened (self-report from both). |
| Value | Rating after meeting, from both sides; "would you talk again?" |
| Lasting value | The follow-up questions after one week and one month (and six months if the study runs on): still in touch, still valuable. **The outcome the product is built for.** |
| Balance | Difference between the two sides' ratings (tests the reciprocity claim). |
| Trust | "Did the explanation match your experience?"; any report of a suggestion feeling intrusive. |
| Inference quality | Share of proposed inferences accepted, rejected, ignored. |

Also collected: a short interview with 10 to 15 participants, including some who dropped out.

## Decision rules, fixed before the study

- **Continue as designed** if mutual acceptance for the engine is at least 1.5 times the
  baseline, with the confidence interval excluding 1, and post-meeting value is not lower.
- **Rework matching** if the engine wins on pre-decision ratings and loses or ties on mutual
  acceptance: the scores look good and do not predict behaviour.
- **Rethink the premise** if neither method produces meetings at a useful rate (for example
  under 10% of suggestions). Then the problem is motivation or logistics, not ranking.
- **Cut connector investment** if participants with sources connected do no better than
  those without, which is what the simulation predicts.

With 80 participants, two rounds and three suggestions per arm there are about 480 suggestions
per arm. Treated as independent, that is enough to detect a difference such as 15% against
25% mutual acceptance. Suggestions are not independent (the same people decide many times, and
each acceptance involves two participants), so the real power is lower. It is not enough to
compare subgroups reliably.

The machinery for this is built (`experiments/`): the two methods run as arms of one
interleaved experiment, each introduction is counted once, and intervals come from resampling
participants so that one person's many decisions and each shared outcome are handled. Before
the real run, an A/A experiment (two identical arms) on the same participants should show no
difference; in simulation that check is what caught an earlier version of the analysis
producing intervals that were too narrow.

Timing and exploration should be switched off for the first round, so the comparison is
about who is suggested and nothing else, and switched on as a second experiment only if the
first one supports continuing.

## Known threats to the result

- **Novelty**: any suggestion from a new app gets attention. The within-subject comparison
  controls for this between arms, not in absolute rates.
- **Community effect**: participants may already know each other. Record prior acquaintance
  and exclude or analyse separately.
- **Thin profiles**: if onboarding yields little, both arms degrade toward random. Measure
  profile completeness and report results by it.
- **Self-report**: meetings and value are self-reported. Ask both sides.
- **Small-network ceiling**: with 80 people there may be few good matches for some intents
  (a co-founder, a specific mentor). Report by intent.

## What has to be built before the study

Email verification; rate limiting; a reporting and blocking flow with a human responder;
hosted deployment with a managed database and key service; export parsing moved off the
server; a consent screen written for the study; an operator view for the metrics above.
Estimated at two to four weeks of engineering on top of this prototype.

## What can be tested sooner

A "concierge" version needs none of that: collect 30 profiles with a form, run the engine and
the baseline offline, send suggestions by hand, and ask for ratings. It answers the
pre-decision half of the question in a week.
