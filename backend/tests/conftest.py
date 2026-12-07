import os

import pytest
from fastapi.testclient import TestClient

# Isolate test configuration before importing app modules
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test:test@localhost:5432/pashumitra_test",
)

from app.main import create_app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    app = create_app()
    return TestClient(app)
