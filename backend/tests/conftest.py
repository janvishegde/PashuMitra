import os

import pytest
from fastapi.testclient import TestClient

# Isolate test configuration before importing app modules
os.environ.setdefault("APP_ENV", "test")
# The older sign-in by code stays covered by tests although it is off in the running app.
os.environ.setdefault("ENABLE_OTP_SIGN_IN", "true")
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test:test@localhost:5432/pashumitra_test",
)

from app.main import create_app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    app = create_app()
    return TestClient(app)


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    from app.core.security import otp_request_limiter, sign_up_limiter, wrong_password_limiter

    for limiter in (otp_request_limiter, sign_up_limiter, wrong_password_limiter):
        limiter.reset()
    yield
