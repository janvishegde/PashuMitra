from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env."""

    app_name: str = "PashuMitra Backend"
    app_env: str = "development"
    log_level: str = "INFO"

    database_url: str = (
        "postgresql+psycopg://pashumitra:replace_with_local_dev_password"
        "@localhost:5432/pashumitra"
    )

    # Answer model (ADR-018). "none" = no model: answers are extractive quotes of verified
    # sources. "mock" is for tests/demos. "openai_compatible" calls any server exposing
    # /chat/completions. The key comes only from the environment and is never logged.
    llm_provider: str = "none"
    llm_api_base: str = ""
    llm_api_key: SecretStr = SecretStr("")
    llm_model: str = ""
    llm_timeout_seconds: float = 20.0

    # Authentication (ADR-020). "mock" never sends an SMS: in development the code is returned
    # in the API response. Real SMS needs a provider, credentials and budget the owner has not
    # approved. "mock" is refused when app_env is "production".
    # When true, /sync/batch needs a signed-in household member (BL-11.2). Off by default so
    # local development and the existing tests work without signing in; turn it on for any
    # shared deployment. A signed-in caller is always checked, whatever this is set to.
    require_auth: bool = False
    otp_provider: str = "mock"
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    session_ttl_seconds: int = 60 * 60 * 24 * 14

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
