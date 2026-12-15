"""Sign-in is required outside development, and vet-response routes are not for households."""

import uuid

import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.main import create_app
from app.services.auth import AuthError, build_otp_provider


@pytest.mark.parametrize("env", ["production", "staging", "demo"])
def test_sign_in_is_required_outside_development(env: str) -> None:
    assert Settings(app_env=env).require_auth is True


@pytest.mark.parametrize("env", ["development", "test"])
def test_sign_in_stays_optional_in_development(env: str) -> None:
    assert Settings(app_env=env).require_auth is False


def test_sign_in_cannot_be_switched_off_outside_development() -> None:
    with pytest.raises(ValidationError):
        Settings(app_env="staging", require_auth=False)


@pytest.mark.parametrize("env", ["production", "staging"])
def test_mock_sign_in_never_runs_on_a_shared_server(env: str) -> None:
    with pytest.raises(AuthError):
        build_otp_provider(Settings(app_env=env))


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/agent/maintenance/expire-vet-attempts",
        f"/api/v1/agent/runs/{uuid.uuid4()}/outcome",
        f"/api/v1/agent/runs/{uuid.uuid4()}/external-response",
    ],
)
def test_operator_routes_are_closed_when_sign_in_is_on(path: str, tmp_path) -> None:
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.db.session import get_db
    from app.models.auth import User
    from app.models.role import RoleAudit, UserRole

    engine = create_engine(
        f"sqlite:///{tmp_path / 's.db'}", connect_args={"check_same_thread": False}
    )
    for model in (User, UserRole, RoleAudit):
        model.__table__.create(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(require_auth=True)
    app.dependency_overrides[get_db] = override
    body = {"action_id": "a", "outcome": "success", "response": "vet_accepted"}
    assert TestClient(app).post(path, json=body).status_code in (401, 403)
