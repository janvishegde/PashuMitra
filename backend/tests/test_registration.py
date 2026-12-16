"""First-time details are optional on the server, validated, and kept only with consent."""

from collections.abc import Generator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import otp_request_limiter
from app.db.session import get_db
from app.main import create_app
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.role import Cooperative, RoleAudit, UserRole


@pytest.fixture()
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'reg.db'}", connect_args={"check_same_thread": False}
    )
    for model in (Cooperative, User, HouseholdMember, OtpChallenge, AuthSession, UserRole,
                  RoleAudit):
        model.__table__.create(bind=engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    def override() -> Generator[Session, None, None]:
        with factory() as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_db] = override
    with TestClient(app) as test_client:
        yield test_client


def _sign_in(client: TestClient, phone: str) -> tuple[dict[str, str], dict[str, Any]]:
    otp_request_limiter.reset()
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    body = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {body['token']}"}, body["user"]


DETAILS = {"display_name": "Asha", "village": "Kalpanapura", "district": "DEMO District",
           "pin_code": "560001", "language": "kn", "animals_count": 3}


def test_a_new_person_registers_once_and_is_known_after(client: TestClient) -> None:
    headers, user = _sign_in(client, "+919800000101")
    assert user["registered"] is False
    res = client.post("/api/v1/auth/profile", json={**DETAILS, "consent": True}, headers=headers)
    assert res.status_code == 200 and res.json()["registered"] is True
    assert _sign_in(client, "+919800000101")[1]["registered"] is True


def test_details_need_consent_and_a_real_pin(client: TestClient) -> None:
    headers, _ = _sign_in(client, "+919800000102")
    assert client.post("/api/v1/auth/profile", json=DETAILS, headers=headers).status_code == 400
    bad = {**DETAILS, "pin_code": "12", "consent": True}
    assert client.post("/api/v1/auth/profile", json=bad, headers=headers).status_code == 422
    assert _sign_in(client, "+919800000102")[1]["registered"] is False


def test_password_accounts(client: TestClient) -> None:
    body = {"username": "Asha@Example.com", "password": "long-enough-1", "phone": "9800000201"}
    first = client.post("/api/v1/auth/register", json=body)
    assert first.status_code == 201 and first.json()["user"]["registered"] is False
    assert client.post("/api/v1/auth/register", json=body).status_code == 409
    good = {"username": "asha@example.com", "password": "long-enough-1"}
    assert client.post("/api/v1/auth/login", json=good).status_code == 200
    bad = {**good, "password": "wrong-password"}
    codes = [client.post("/api/v1/auth/login", json=bad).status_code for _ in range(9)]
    assert codes == [401] * 8 + [429]


def test_a_phone_with_an_account_cannot_be_taken_over(client: TestClient) -> None:
    _sign_in(client, "+919800000202")
    body = {"username": "intruder", "password": "long-enough-1", "phone": "+919800000202"}
    assert client.post("/api/v1/auth/register", json=body).status_code == 409
