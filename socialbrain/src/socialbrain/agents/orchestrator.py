"""Permission-aware agent orchestration.

Every agent action is a tool call routed through `Orchestrator.call`, which enforces, in order:

1. the agent's own allowlist (an agent can only use the tools its role needs);
2. the user's current permissions for the scopes that tool touches;
3. the approval rule: a tool with effects on other people does not run. It becomes an
   ApprovalRequest the user must explicitly approve.

Each call, allowed or not, is written to the agent action log and the user's audit trail.

The orchestrator is a small explicit state machine rather than a framework dependency. Its
shape (typed state passed through named steps, tools with declared permissions) maps directly
onto LangGraph if graph-style branching or checkpointing is needed later; see
docs/adr/0004-agent-orchestration.md.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from ..models import AgentAction, ApprovalRequest, User
from ..privacy import audit, consent


@dataclass
class Tool:
    name: str
    fn: Callable[..., Any]
    description: str
    scopes: tuple[str, ...] = ()  # user permissions required
    external: bool = False  # affects someone other than the user -> needs approval
    summarize: Callable[[Any], str] = lambda r: ""


@dataclass
class ToolResult:
    outcome: str  # ok | denied | needs_approval | error
    value: Any = None
    reason: str = ""
    approval_id: str | None = None

    @property
    def ok(self) -> bool:
        return self.outcome == "ok"


class ToolNotAllowed(PermissionError):
    pass


@dataclass
class Orchestrator:
    db: Session
    user: User
    mission_id: str | None = None
    tools: dict[str, Tool] = field(default_factory=dict)
    allow: dict[str, set[str]] = field(default_factory=dict)  # agent -> tool names
    step: int = 0

    def register(self, tool: Tool) -> None:
        self.tools[tool.name] = tool

    def grant(self, agent: str, *tool_names: str) -> None:
        self.allow.setdefault(agent, set()).update(tool_names)

    def _log(self, agent: str, tool: str, outcome: str, summary: str, detail: dict | None = None) -> None:
        self.step += 1
        self.db.add(AgentAction(
            mission_id=self.mission_id, user_id=self.user.id, step=self.step, agent=agent, tool=tool,
            outcome=outcome, summary=summary[:500], detail=detail or {},
        ))
        audit.record(self.db, self.user.id, f"agent:{agent}", f"agent.{tool}", self.mission_id or "", {"outcome": outcome})

    def call(self, agent: str, tool_name: str, **kwargs) -> ToolResult:
        tool = self.tools.get(tool_name)
        if tool is None or tool_name not in self.allow.get(agent, ()):
            self._log(agent, tool_name, "denied", "tool is not on this agent's allowlist")
            raise ToolNotAllowed(f"agent '{agent}' may not use tool '{tool_name}'")
        for scope in tool.scopes:
            if not consent.allowed(self.db, self.user.id, scope):
                self._log(agent, tool_name, "denied", f"permission '{scope}' is not granted", {"scope": scope})
                return ToolResult("denied", reason=f"permission '{scope}' is not granted")
        if tool.external:
            summary = kwargs.pop("_summary", tool.description)
            req = ApprovalRequest(
                user_id=self.user.id, mission_id=self.mission_id, agent=agent, action=tool_name,
                payload={k: v for k, v in kwargs.items() if not k.startswith("_")}, summary=summary,
            )
            self.db.add(req)
            self.db.flush()
            self._log(agent, tool_name, "needs_approval", summary, {"approval_id": req.id})
            return ToolResult("needs_approval", approval_id=req.id, reason="waiting for your approval")
        try:
            value = tool.fn(**kwargs)
        except Exception as e:  # noqa: BLE001 - one failing tool must not take the mission down
            self._log(agent, tool_name, "error", f"{type(e).__name__}: {e}")
            return ToolResult("error", reason=str(e))
        self._log(agent, tool_name, "ok", tool.summarize(value))
        return ToolResult("ok", value)
