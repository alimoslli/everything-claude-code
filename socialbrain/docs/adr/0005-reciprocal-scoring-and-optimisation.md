# 5. Per-intent reciprocal scoring, then constraint optimisation

**Status:** accepted

## Context

Similarity ("you both like climbing") is the usual recommendation basis and the blueprint's
baseline. The blueprint asks instead for mutual value, explanations, and a hybrid of learned
and operations-research methods.

## Decision

1. Score direction by direction and intent by intent: how well does B answer what A is
   looking for, given complementary skills, shared ground, feasibility and trust.
2. Combine the two directions with a harmonic mean, so a match that helps only one person
   scores low.
3. Build the explanation from the same features that produced the score.
4. Choose what to actually propose with constraint programming (CP-SAT): attention budgets,
   coverage, group composition.
5. Learn a re-ranker from consented outcomes once enough exist.

Weights are hand-set and readable. No learned model sits in the scoring path until there is
real outcome data to train it on.

## Consequences

- About three times the mutual value of interest overlap in simulation; reciprocity itself
  contributes a small part of that, intent and complementarity most of it.
- Every score can be explained and debugged.
- Hand-set weights encode the author's assumptions. The simulation shares those assumptions,
  so its agreement is weak evidence.
- CP-SAT is fast at this size; network-wide selection for many thousands of members needs
  decomposition.

## Revisit if

Real outcomes disagree with the weights (the learned model's coefficients are the first place
to look), or the harmonic mean proves too strict for asymmetric relationships such as
mentoring, where the two sides value different things.
