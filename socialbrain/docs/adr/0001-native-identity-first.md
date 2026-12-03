# 1. Native identity first; sources are optional enrichment

**Status:** accepted

## Context

The blueprint's first principle is that no outside platform may be a single point of failure.
The permission audit found that most platforms offer little through official routes: no
connection lists, no interests, short-lived or review-gated access, and terms that restrict
profiling. Of the eight platforms examined, one (GitHub) is usable through its API today and
one (YouTube) after a verification process. Five work only through export files the member
downloads themselves, and one offers nothing suitable.

## Decision

A member's own statements are the primary data. Every connector normalises into the same
attribute form, tagged with source and epistemic status. The matching engine reads only that
form. Each connector declares a native fallback, and the product must be complete with zero
sources connected.

## Consequences

- Removing a provider deletes rows and nothing else. Measured: 99% of match quality retained
  with every source removed, 97% for sparse profiles (simulation).
- Onboarding quality becomes the main lever. A weak onboarding conversation cannot be rescued
  by connectors.
- Connector work can be sequenced by demand instead of being a launch dependency.

## Revisit if

The real-user study shows members with sources connected get clearly better outcomes, or
members refuse to describe themselves and expect import to do it.
