import uuid
from collections.abc import Generator
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.animal_records import BreedingRecord, VaccinationRecord
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case

TABLES = (Animal, Case, VaccinationRecord, BreedingRecord, User, HouseholdMember, OtpChallenge,
          AuthSession)


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(f"sqlite:///{tmp_path / 'p.db'}",
                           connect_args={"check_same_thread": False})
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
    hid, other = uuid.uuid4(), uuid.uuid4()
    aid, oaid = uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="Gauri"))
        db.add(Animal(animal_id=oaid, household_id=other, species="cattle", name_or_label="Other"))
        db.flush()
        db.add(Case(case_id=uuid.uuid4(), animal_id=aid, farmer_observations="Not eating",
                    triage_metadata={"urgency": "urgent"}))
        db.add(Case(case_id=uuid.uuid4(), animal_id=oaid, farmer_observations="Secret"))
        db.add(VaccinationRecord(record_id=uuid.uuid4(), animal_id=aid, vaccine_name="FMD",
                                 given_on=date(2026, 6, 1)))
        db.add(BreedingRecord(record_id=uuid.uuid4(), animal_id=aid, event_type="heat",
                              event_on=date(2026, 9, 1)))
        db.commit()
    yield TestClient(app), hid, other
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {tok['token']}"}


def test_member_pulls_only_own_household(env) -> None:
    client, hid, other = env
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    mine = client.get("/api/v1/auth/households", headers=owner).json()
    assert mine == [{"household_id": str(hid), "role": "owner"}]
    body = client.get(f"/api/v1/sync/households/{hid}/records", headers=owner).json()
    assert [a["name_or_label"] for a in body["animals"]] == ["Gauri"]
    assert [c["farmer_observations"] for c in body["cases"]] == ["Not eating"]
    assert body["vaccinations"][0]["vaccine_name"] == "FMD"
    assert body["breedings"][0]["event_type"] == "heat"
    assert body["animals"][0]["version"] == 1
    assert "Secret" not in str(body)


def test_non_member_and_anonymous_refused(env) -> None:
    client, hid, other = env
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    assert client.get(f"/api/v1/sync/households/{other}/records", headers=owner).status_code == 403
    assert client.get(f"/api/v1/sync/households/{hid}/records").status_code == 401
