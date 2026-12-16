from functools import lru_cache

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Only these environments may run without sign-in or with the mock OTP provider.
DEVELOPMENT_ENVS = frozenset({"development", "test"})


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
    # Sign-in requirement (BL-11.2). Off by default only in development and test, so local work
    # and the tests run without signing in. In every other APP_ENV it is on, and turning it off
    # is refused. A signed-in caller is always checked, whatever this is set to.
    require_auth: bool = False
    # Comma-separated phone numbers of operators: the only people who may run maintenance
    # tasks or record what a vet answered. Empty means open only while REQUIRE_AUTH is off.
    operator_phones: str = ""
    # Comma-separated browser origins allowed to call the API (e.g. the hosted PWA). Empty =
    # no cross-origin access. Local development uses the Vite proxy and needs none.
    # Comma-separated phone numbers allowed to register, upload and VERIFY knowledge sources.
    # Verifying is the veterinary-review decision (MV-5.7): never leave this open in a shared
    # deployment. Empty means open only while REQUIRE_AUTH is off (development).
    knowledge_admin_phones: str = ""
    coop_admin_phones: str = ""
    # Background check for vet requests nobody answered (BL-6.5, 7.7). Off by default so tests
    # and local runs start nothing in the background; one process should run it.
    vet_timeout_worker_enabled: bool = False
    vet_timeout_interval_seconds: int = 60
    vet_timeout_minutes: int = 30
    cors_allowed_origins: str = ""
    # Code-by-phone sign-in is switched off: there is no SMS service. Tests turn it on.
    enable_otp_sign_in: bool = False
    # Password of the made-up demo accounts (development only, see services/seed_demo.py).
    demo_password: str = "pashu-demo-1"
    sign_up_per_window: int = 30
    otp_provider: str = "mock"
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    # Sign-in codes one network address may ask for in ten minutes. Raise it for a shared
    # connection, such as a cooperative's Wi-Fi, or for automated browser tests.
    otp_requests_per_window: int = 5
    # The furthest a driver may be from a pickup, in kilometres. Searches widen 5, 10, 20.
    transport_max_radius_km: int = 20
    session_ttl_seconds: int = 60 * 60 * 24 * 14

    @property
    def is_development(self) -> bool:
        return self.app_env.strip().lower() in DEVELOPMENT_ENVS

    @model_validator(mode="after")
    def _sign_in_required_outside_development(self) -> "Settings":
        if not self.is_development:
            if "require_auth" not in self.model_fields_set:
                self.require_auth = True
            elif not self.require_auth:
                raise ValueError(
                    "REQUIRE_AUTH=false is only allowed when APP_ENV is development or test."
                )
        return self

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
