# 7. Web app without a build step

**Status:** accepted for the prototype

## Context

The goal was a system someone can run with one command and click through. A conventional
front-end toolchain adds a second language runtime, a dependency tree and a build to that
command.

## Decision

The interface is plain ES modules served by the API process, using Preact with `htm`
templates from one vendored file. No bundler, no package manager, no network access at run
time.

## Consequences

- `socialbrain demo` is the entire setup.
- The UI was checked in a real browser (all nine pages and ten interactive journeys) but has
  no automated UI tests in the repository.
- No type checking, no component library, no accessibility audit, limited mobile layout.

## Revisit if

The product goes in front of real users. Then: a typed front-end project, automated browser
tests, and an accessibility pass.
