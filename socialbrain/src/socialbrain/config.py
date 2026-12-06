"""Runtime configuration. Everything has a safe local default so the system runs offline."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SOCIALBRAIN_", env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./data/socialbrain.db"
    data_dir: Path = Path("./data")

    # Key management. "local" keeps a KEK in data_dir (development only). On a hosted deployment
    # set SOCIALBRAIN_KMS_JSON (the key store, base64 JSON) so every server instance shares it.
    kms_provider: str = "local"
    kms_json: str = ""
    # Server-side pepper for contact-hash matching. Generated on first run when empty.
    contact_pepper: str = ""

    # LLM provider: "offline" (deterministic, no network) or "anthropic".
    llm_provider: str = "offline"
    llm_model: str = "claude-opus-5-5"

    # Connectors run against bundled fixtures unless live mode is switched on per deployment.
    connectors_live: bool = False

    session_ttl_hours: int = 24 * 14
    demo_mode: bool = True
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Matching defaults
    max_intros_per_user_per_cycle: int = 3
    min_trust_for_matching: float = 0.25

    # Safety: when true, only members who passed an identity check (real person, adult) are matched.
    require_id_check: bool = False


def hosted() -> bool:
    """Running on Vercel (serverless: read-only disk except /tmp, many short-lived instances)."""
    return bool(os.environ.get("VERCEL"))


def postgres_url(url: str) -> str:
    """Neon and Vercel hand out postgres:// URLs; SQLAlchemy wants the psycopg driver named."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if "SOCIALBRAIN_DATABASE_URL" not in os.environ:
        found = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
        if found:
            s.database_url = postgres_url(found)
    else:
        s.database_url = postgres_url(s.database_url)
    if hosted() and "SOCIALBRAIN_DATA_DIR" not in os.environ:
        s.data_dir = Path("/tmp/socialbrain")
    if hosted() and s.database_url.startswith("sqlite:///./"):
        # No hosted database connected yet: a throwaway one per server instance, seeded on start.
        s.database_url = "sqlite:////tmp/socialbrain/socialbrain.db"
    s.data_dir.mkdir(parents=True, exist_ok=True)
    return s
