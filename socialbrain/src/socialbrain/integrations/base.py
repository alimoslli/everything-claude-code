"""Layer B contract: what every external data source must provide.

A connector turns one provider's data into two provider-neutral things:

  NormalizedRecord  raw-ish items in a common envelope (stored encrypted, if storage is allowed)
  Signal            statements for the identity layer (dimension, concept, status, evidence)
  ContactRef        identifiers of people in the user's authorized contact list (hashed at once)

The matching engine never sees provider schemas. It reads attributes, which carry their source
as provenance only. Removing a connector therefore removes evidence, not functionality.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

import httpx


# ---- errors a connector may raise; the sync engine knows how to recover from each ---------
class ConnectorError(Exception):
    pass


class RateLimited(ConnectorError):
    def __init__(self, retry_after: float = 1.0) -> None:
        super().__init__(f"rate limited, retry after {retry_after}s")
        self.retry_after = retry_after


class TokenExpired(ConnectorError):
    pass


class TokenRevoked(ConnectorError):
    pass


class ProviderUnavailable(ConnectorError):
    """The provider is down, or has withdrawn the API."""


class TransientError(ConnectorError):
    pass


class InvalidExport(ConnectorError):
    pass


# ---- data shapes ---------------------------------------------------------------------------
@dataclass
class ScopeSpec:
    name: str
    description: str
    required: bool = False
    capabilities: tuple[str, ...] = ()


@dataclass
class ConnectorSpec:
    provider: str
    title: str
    route: Literal["api", "export", "manual"]
    summary: str
    scopes: list[ScopeSpec]
    capabilities: tuple[str, ...]  # which identity dimensions this source can enrich
    default_retention_days: int = 90
    # What must happen to stored raw data if the integration is terminated by the provider.
    on_termination: Literal["retain_until_expiry", "delete_raw"] = "retain_until_expiry"
    data_policy: str = ""
    fallback: str = ""
    export_help: str = ""
    feasibility: str = ""  # verdict from docs/feasibility/api-permission-audit.md

    def as_dict(self) -> dict:
        return {
            "provider": self.provider, "title": self.title, "route": self.route, "summary": self.summary,
            "scopes": [vars(s) | {"capabilities": list(s.capabilities)} for s in self.scopes],
            "capabilities": list(self.capabilities), "default_retention_days": self.default_retention_days,
            "on_termination": self.on_termination, "data_policy": self.data_policy,
            "fallback": self.fallback, "export_help": self.export_help, "feasibility": self.feasibility,
        }


@dataclass
class TokenSet:
    access_token: str
    refresh_token: str | None = None
    expires_at: datetime | None = None
    scopes: list[str] = field(default_factory=list)

    def to_json(self) -> dict:
        return {
            "access_token": self.access_token, "refresh_token": self.refresh_token,
            "expires_at": self.expires_at.isoformat() if self.expires_at else None, "scopes": self.scopes,
        }

    @classmethod
    def from_json(cls, d: dict) -> TokenSet:
        return cls(
            d["access_token"], d.get("refresh_token"),
            datetime.fromisoformat(d["expires_at"]) if d.get("expires_at") else None, d.get("scopes", []),
        )


@dataclass
class NormalizedRecord:
    record_type: str
    external_id: str
    data: dict
    observed_at: datetime | None = None


@dataclass
class Signal:
    dimension: str
    text: str  # phrase or concept id; resolved against the taxonomy downstream
    status: Literal["verified", "user_provided", "inferred"] = "inferred"
    confidence: float = 0.6
    weight: float = 1.0
    evidence: dict = field(default_factory=dict)
    observed_at: datetime | None = None


@dataclass
class ContactRef:
    kind: str  # email | github | instagram | linkedin
    value: str
    is_self: bool = False


@dataclass
class Interpretation:
    signals: list[Signal] = field(default_factory=list)
    contacts: list[ContactRef] = field(default_factory=list)
    communities: list[str] = field(default_factory=list)
    external_id: str = ""


class Connector(ABC):
    spec: ConnectorSpec

    @abstractmethod
    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        """Map this provider's records onto provider-neutral signals. Pure function."""


class ApiConnector(Connector):
    """OAuth 2.0 backed connector. The transport is injected so tests and the offline demo
    exercise the same pagination, error and token code paths as live traffic."""

    authorize_endpoint: str = ""
    client_id_setting: str = ""

    def __init__(self, client: httpx.Client) -> None:
        self.client = client

    @abstractmethod
    def exchange_code(self, code: str) -> TokenSet: ...

    def refresh(self, token: TokenSet) -> TokenSet:
        raise TokenExpired("this provider does not issue refresh tokens")

    def revoke(self, token: TokenSet) -> None:  # best effort
        return None

    @abstractmethod
    def fetch(self, token: TokenSet, scopes: set[str]) -> Iterable[NormalizedRecord]: ...


class ExportConnector(Connector):
    """Importer for a data export the user downloaded from the provider themselves."""

    @abstractmethod
    def parse(self, files: dict[str, bytes]) -> list[NormalizedRecord]:
        """`files` maps path inside the export to content. Raise InvalidExport if unusable."""
