"""Application configuration via pydantic-settings. No production secrets in code."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "ACADION API"
    app_version: str = "1.0.0"
    environment: Literal["development", "production", "test"] = "development"

    # Database (PostgreSQL in Docker/prod; SQLite allowed for local dev)
    database_url: str = "sqlite:///./acadion.db"

    # CORS
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Auth & JWT
    jwt_secret_key: str = Field(
        default="dev-only-change-me-before-production-32bytes!",
        min_length=32,
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

    # Refresh cookie settings
    refresh_cookie_name: str = "acadion_refresh_token"
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_domain: str | None = None

    # Login rate limiting
    login_rate_limit_max_attempts: int = 10
    login_rate_limit_window_seconds: int = 300

    # Request & CSV upload limits
    max_request_body_bytes: int = 12 * 1024 * 1024
    max_csv_size_bytes: int = 10 * 1024 * 1024
    max_csv_rows: int = 10_000

    # ML configuration
    default_model: str = "lightgbm"
    model_version: str = "1.0.0"
    model_artifacts_dir: str | None = None

    # Email / SMTP configuration (test-safe dry-run when smtp_host is empty)
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str = "advising@acadion.edu"
    smtp_use_tls: bool = True
    email_allow_real_send: bool = False

    # LLM Assistant providers (backend-only; keys must live ONLY in .env / platform secrets)
    groq_api_key: str | None = None
    groq_model: str = "openai/gpt-oss-120b"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-4-hydrogen"
    openrouter_api_key: str | None = None
    openrouter_model: str = "google/gemma-4-26b-a4b-it:free"
    llm_timeout_seconds: float = 20.0
    llm_rate_limit_per_hour: int = 30

    @field_validator(
        "cookie_domain",
        "model_artifacts_dir",
        "groq_api_key",
        "gemini_api_key",
        "openrouter_api_key",
        mode="before",
    )
    @classmethod
    def _empty_str_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        raw = self.cors_origins.strip()
        if raw.startswith("["):
            import json

            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    return [str(o).strip().rstrip("/") for o in parsed if str(o).strip()]
            except json.JSONDecodeError:
                pass
        return [o.strip().strip('"').strip("'").rstrip("/") for o in raw.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
