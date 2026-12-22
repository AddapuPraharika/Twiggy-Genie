"""Application settings, loaded from environment variables / .env files."""
from functools import lru_cache
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]  # repository root (Twiggy-Genie/)
DEV_JWT_SECRET = "dev-only-secret-change-me-dev-only-secret"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT / ".env"), ".env"), extra="ignore", case_sensitive=False
    )

    app_name: str = "Twiggy Commerce API"
    environment: str = "development"  # development | test | production

    database_url: str = "postgresql+psycopg://twiggy:twiggy@localhost:5432/twiggy"

    # Auth (the MCP server verifies tokens with the SAME secret)
    jwt_secret: str = DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "twiggy-commerce"
    access_token_minutes: int = 60 * 24
    eval_token_enabled: bool = True

    # Commerce rules
    confirmation_ttl_seconds: int = 300
    high_value_threshold: int = 2000  # rupees; above this needs a second confirmation
    max_item_quantity: int = 25
    max_delivery_km: float = 20.0
    courier_speed_kmph: float = 24.0
    accept_buffer_minutes: int = 2

    # Order simulator: one simulated minute lasts this many real seconds
    sim_seconds_per_minute: float = 1.5
    sim_background_enabled: bool = True
    sim_tick_seconds: float = 2.0

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    dataset_dir: str = str(ROOT / "dataset" / "twiggy_genie_v1")

    # Agent / LLM
    mcp_server_url: str = "http://localhost:8001/mcp"
    llm_provider: str = "gemini"
    llm_model: str = "gemini-2.5-flash"
    gemini_api_key: str = ""
    llm_temperature: float = 0.2
    llm_input_cost_per_mtok: float = 0.30  # USD, used only for cost *estimates*
    llm_output_cost_per_mtok: float = 2.50
    agent_max_steps: int = 14

    @model_validator(mode="after")
    def _normalise_db_url(self) -> "Settings":
        # Managed Postgres providers (Render, Heroku...) hand out postgres:// or postgresql:// URLs.
        for prefix in ("postgres://", "postgresql://"):
            if self.database_url.startswith(prefix):
                self.database_url = "postgresql+psycopg://" + self.database_url[len(prefix):]
        return self

    @model_validator(mode="after")
    def _guard_production(self) -> "Settings":
        if self.environment == "production" and (
            self.jwt_secret == DEV_JWT_SECRET or len(self.jwt_secret) < 32
        ):
            raise ValueError("JWT_SECRET must be set to a random value (>=32 chars) in production")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
