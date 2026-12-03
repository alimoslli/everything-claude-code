# 4. Agents as a permissioned tool runner with an explicit sequence

**Status:** accepted

## Context

The blueprint lists eleven agents with approved tools, auditable actions and approval for
anything external. An autonomous multi-agent loop would satisfy the diagram and make the
guarantees hard to state.

## Decision

Agents are named roles with tool allowlists. An orchestrator executes tool calls and
enforces, in order: the role may use the tool; the member has granted the permissions the
tool declares; if the tool affects another person, an approval request is created and the
call waits. Every attempt is recorded. A mission is an explicit, ordered sequence of these
calls, not a model deciding what to do next.

## Consequences

- "What can the system do without asking me?" has a precise answer that tests check.
- A mission's trace is readable by the member, step by step.
- Missions cannot improvise. A request outside the known shapes gets a narrower result.
- The eleven roles are thin: several wrap one or two tools.

## Revisit if

Missions need branching, retries across steps or long waits. A graph-based agent runtime can
replace the sequence while keeping the orchestrator as the only way to call a tool.
