import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent

TABLES = (Animal, Case, User, HouseholdMember, OtpChallenge, AuthSession, Consent)


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'c.db'}", connect_args={"check_same_thread": False}
    )
    for m in TABLES:
        m.__table__.create(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def override() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override
    hid, aid, cid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="G"))
        db.flush()
        db.add(Case(case_id=cid, animal_id=aid, farmer_observations="Cannot stand"))
        db.commit()
    yield TestClient(app), app, factory, hid, cid
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()[
        "token"
    ]
    return {"Authorization": f"Bearer {token}"}


def test_consent_defaults_to_no_and_only_owner_changes_it(env) -> None:
    client, _, _, hid, _ = env
    owner = sign_in(client, "9845000001")
    other = sign_in(client, "9845000002")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    url = f"/api/v1/households/{hid}/consents"
    assert client.get(url, headers=owner).json()["location_sharing"] is False
    assert client.get(url, headers=other).status_code == 403
    assert (
        client.put(f"{url}/location_sharing", json={"granted": True}, headers=other).status_code
        == 403
    )
    assert (
        client.put(f"{url}/location_sharing", json={"granted": True}, headers=owner).json()[
            "location_sharing"
        ]
        is True
    )
    assert client.put(f"{url}/nonsense", json={"granted": True}, headers=owner).status_code == 404


def test_summary_shares_location_only_with_consent(env) -> None:
    client, _, _, hid, cid = env
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    q = f"/api/v1/cases/{cid}/summary?latitude=12.97&longitude=77.59"
    assert client.get(q, headers=owner).json()["location"] is None
    client.put(
        f"/api/v1/households/{hid}/consents/location_sharing", json={"granted": True}, headers=owner
    )
    body = client.get(q, headers=owner).json()
    assert body["location"] == {"latitude": 12.97, "longitude": 77.59}
    assert "Not a diagnosis" in body["disclaimer"]
    client.put(
        f"/api/v1/households/{hid}/consents/location_sharing",
        json={"granted": False},
        headers=owner,
    )
    assert client.get(q, headers=owner).json()["location"] is None


def test_summary_denied_to_other_household(env) -> None:
    client, _, _, hid, cid = env
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    stranger = sign_in(client, "9845000009")
    assert client.get(f"/api/v1/cases/{cid}/summary", headers=stranger).status_code == 403


def test_coop_summary_hides_small_groups_and_identifiers(env) -> None:
    client, app, factory, hid, _ = env
    with factory() as db:
        for _ in range(5):
            db.add(Animal(animal_id=uuid.uuid4(), household_id=uuid.uuid4(), species="buffalo"))
        db.commit()
    body = client.get("/api/v1/coop/summary").json()
    assert body["animals_by_species"]["buffalo"] == 5
    assert body["animals_by_species"]["cattle"] is None  # only 1: suppressed
    assert body["cases_by_status"]["open"] is None
    assert str(hid) not in client.get("/api/v1/coop/summary").text


def test_coop_requires_listed_viewer_when_configured(env) -> None:
    client, app, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(coop_admin_phones="9845000001")
    assert client.get("/api/v1/coop/summary").status_code == 401
    assert (
        client.get("/api/v1/coop/summary", headers=sign_in(client, "9845000002")).status_code == 403
    )
    assert (
        client.get("/api/v1/coop/summary", headers=sign_in(client, "9845000001")).status_code == 200
    )
