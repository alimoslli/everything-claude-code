# 8. Timing, exploration, experiments and long-term outcomes as one loop

**Status:** accepted

## Context

Scoring answers "who fits whom". A product that makes one good connection per need, and then
gets out of the way, has four more questions to answer, and each has a known failure:

- **When?** Introducing two people while one is too busy to answer, or after the date a need
  mattered, wastes the introduction and some of both people's patience.
- **How does it find out it is wrong?** A system that only shows its best guesses never
  collects outcomes for anyone else, so its mistakes outside the top picks are invisible.
- **Did a change help?** Comparing this month with last month confuses the change with
  everything else that moved.
- **Did it last?** "Both said yes" is a first impression. Optimising for it rewards
  introductions that look good and go nowhere.

## Decision

Add four mechanisms and connect them in one weekly cycle (`introductions/cycle.py`).

1. **Timing** (`timing/`). Members state how patient they are about each need, an optional
   date, and life events (busy, away, new in town). For every good pair the planner compares
   the value of acting now with the value of waiting, using a search model with a deadline and
   a limited number of attempts, fed by the observed rate at which fitting people join. Busy,
   away and lapsed needs are held outright. Scarce attention goes to the pairs with most to
   gain from acting now.
2. **Controlled exploration** (`learning/explore.py`). A capped share of members (12% a cycle,
   one pick each) get one introduction from outside their top picks, above a quality floor,
   with both people's consent, labelled as less certain, and recorded with the probability it
   was drawn with.
3. **Experiments** (`experiments/`). Policies are compared by interleaving their proposals for
   the same members, or by deterministic assignment when that is impossible. Sample size is
   fixed before the start; intervals come from resampling members, not rows; a sample-ratio
   check guards the assignment.
4. **Long-term outcomes** (`introductions/followups.py`). Each person in an accepted
   introduction is asked after a week, a month and six months whether they are still in touch
   and whether it is still valuable. With consent, the answer replaces "both said yes" as the
   training label.

Nothing is inferred about a member's situation. Urgency, dates and life events are stated by
the member, and the other person is never told what they are.

## Consequences

- In simulation, respecting readiness is worth more than waiting for someone better, and
  waiting only pays when members have few attempts. See [results](../results.md). The planner
  therefore takes the number of attempts as an input instead of assuming waiting is good.
- Exploration costs a little value now for a slightly more accurate model later. In simulation
  both effects are small. It is kept because it is the only way to learn about pairs the
  engine would never propose, and because the logged propensities are what make later
  analysis of real data honest.
- The first version of the experiment analysis counted each introduction once per member and
  produced intervals that were too narrow; the A/A check exposed it. An A/A run is now part of
  the simulated study and should be part of any real experiment.
- Follow-ups add three small questions over six months per accepted introduction. Response
  rate is unknown until real people are asked; below roughly 30% the long-term label would be
  too sparse and too self-selected to train on.

## Revisit when

- Real members' stated patience turns out not to predict how they behave (then estimate the
  cost of waiting from behaviour, with consent).
- Arrival rates are high enough that candidates passed over are usually still there next week
  (then model recall instead of assuming they are gone).
- Enough exploration data exists to check whether inverse-propensity weighting helps; in
  simulation, with few picks, it made the model worse and is off.
