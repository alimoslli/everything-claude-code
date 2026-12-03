# 3. Language model and embedder behind interfaces, offline by default

**Status:** accepted

## Context

The overnight build ran without API keys. Beyond that constraint, tests and benchmarks need
to be deterministic, and member text should not go to a third party without a decision about
it.

## Decision

Two interfaces: `LLM` (interpret a request, extract profile statements, draft an
introduction) and `Embedder` (text and concept vectors). The defaults are a rule-based
interpreter and a deterministic concept-hash embedder that uses the taxonomy for relatedness.
A hosted-model provider exists behind the same interface and is selected by configuration.
Whatever the provider, model output is validated against the taxonomy and the intent list and
enters the profile only as a pending inference.

## Consequences

- The system runs and is testable anywhere, with identical results.
- The offline interpreter understands a narrow range of phrasing. The offline embedder knows
  only what the taxonomy tells it. Both are stand-ins.
- The hosted-model path is written and has never been executed. Treat it as untested.

## Revisit if

Never as a structure. Replace the defaults as soon as keys and a data-processing decision
exist, and re-run the benchmark: the engine's numbers do not depend on a language model, the
mission and onboarding experience does.
