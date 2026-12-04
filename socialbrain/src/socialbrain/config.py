"""Runtime configuration. Everything has a safe local default so the system runs offline."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SOCIALBRAIN_", env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./data/socialbrain.db"
    data_dir: Path = Path("./data")

    # Key management. "local" keeps a KEK in data_dir (development only).
    kms_provider: str = "local"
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


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.data_dir.mkdir(parents=True, exist_ok=True)
    return s
