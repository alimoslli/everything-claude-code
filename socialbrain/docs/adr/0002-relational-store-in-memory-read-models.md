# 2. Relational store as source of truth, graph and vectors in memory

**Status:** accepted for the prototype

## Context

The blueprint describes a compatibility graph with hyperedges and vector similarity. Graph
databases and vector indexes are the obvious tools, and each is another service to run,
secure and keep consistent with consent and deletion.

## Decision

One relational database (SQLite by default, PostgreSQL by URL) holds everything. The graph
(`networkx`) and the vectors (`numpy`) are read models rebuilt from it after writes. Consent,
visibility and blocking are applied while building the read model, so nothing downstream can
see data it may not use.

## Consequences

- Deletion and revocation are single-store operations and take effect on the next rebuild.
- One command runs the whole system; tests need no services.
- Rebuild-on-write costs seconds at 200 members and will not hold past a few thousand.
- No concurrent-writer story beyond what the database gives.

## Revisit if

Membership passes roughly 2,000, or rebuild time shows up in request latency. Next step:
incremental updates and pgvector in the same PostgreSQL instance, before any separate graph
database.
