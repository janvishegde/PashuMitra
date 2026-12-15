import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.animal_records import BreedingRecord, HealthEvent, VaccinationRecord
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.record_change import RecordChange
from app.models.role import RoleAudit, UserRole
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord

TABLES = (
    UserRole, RoleAudit,
    Animal,
    Case,
    User,
    HouseholdMember,
    OtpChallenge,
    AuthSession,
    Consent,
    SyncIdempotencyRecord,
    SyncConflict,
    RecordChange,
    VaccinationRecord,
    BreedingRecord,
    HealthEvent,
)


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'r.db'}", connect_args={"check_same_thread": False}
    )
    Household.__table__.create(bind=engine)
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
    hid, aid = uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="G"))
        db.commit()
    yield TestClient(app), hid, aid
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {tok['token']}"}


def push_animal(client: TestClient, headers: dict, hid: uuid.UUID, name: str) -> str:
    res = client.post(
        "/api/v1/sync/batch",
        headers=headers,
        json={
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                {
                    "queue_item_id": str(uuid.uuid4()),
                    "idempotency_key": str(uuid.uuid4()),
                    "action_type": "animal.upsert",
                    "entity_type": "animal",
                    "entity_id": str(uuid.uuid4()),
                    "base_version": 0,
                    "created_at": "2026-12-09T10:00:00Z",
                    "payload": {
                        "household_id": str(hid),
                        "species": "cattle",
                        "name_or_label": name,
                    },
                }
            ],
        },
    )
    r = res.json()["results"][0]
    return r.get("error_code") or r["status"]


def push_animal_id(client: TestClient, headers: dict, hid: uuid.UUID) -> str:
    """Registers an animal for the household and returns its id."""
    animal_id = str(uuid.uuid4())
    item = {
        "queue_item_id": str(uuid.uuid4()),
        "idempotency_key": str(uuid.uuid4()),
        "action_type": "animal.upsert",
        "entity_type": "animal",
        "entity_id": animal_id,
        "base_version": 0,
        "created_at": "2026-12-09T10:00:00Z",
        "payload": {"household_id": str(hid), "species": "cattle"},
    }
    batch = {"batch_id": str(uuid.uuid4()), "schema_version": 1, "items": [item]}
    res = client.post("/api/v1/sync/batch", headers=headers, json=batch)
    assert res.json()["results"][0]["status"] == "accepted"
    return animal_id


def test_paravet_has_no_access_until_owner_consents_and_loses_it_on_withdrawal(env) -> None:
    client, hid, _ = env
    owner = sign_in(client, "9845000001")
    paravet = sign_in(client, "9845000002")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    url = f"/api/v1/households/{hid}/members"
    assert (
        client.post(url, json={"phone": "9845000002", "role": "paravet"}, headers=owner).status_code
        == 201
    )
    assert push_animal(client, paravet, hid, "P1") == "FORBIDDEN"
    pull = f"/api/v1/sync/households/{hid}/records"
    assert client.get(pull, headers=paravet).status_code == 403
    client.put(
        f"/api/v1/households/{hid}/consents/assisted_entry", json={"granted": True}, headers=owner
    )
    assert push_animal(client, paravet, hid, "P2") == "accepted"
    assert client.get(pull, headers=paravet).status_code == 200
    client.put(
        f"/api/v1/households/{hid}/consents/assisted_entry", json={"granted": False}, headers=owner
    )
    assert push_animal(client, paravet, hid, "P3") == "FORBIDDEN"


def test_paravet_cannot_approve_or_change_consent_or_members(env) -> None:
    client, hid, _ = env
    owner = sign_in(client, "9845000001")
    paravet = sign_in(client, "9845000002")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    client.post(
        f"/api/v1/households/{hid}/members",
        json={"phone": "9845000002", "role": "paravet"},
        headers=owner,
    )
    client.put(
        f"/api/v1/households/{hid}/consents/assisted_entry", json={"granted": True}, headers=owner
    )
    c = f"/api/v1/households/{hid}/consents/location_sharing"
    assert client.put(c, json={"granted": True}, headers=paravet).status_code == 403
    assert client.get(f"/api/v1/households/{hid}/members", headers=paravet).status_code == 403
    assert (
        client.post(
            f"/api/v1/households/{hid}/members",
            json={"phone": "9845000002", "role": "member"},
            headers=paravet,
        ).status_code
        == 403
    )


def test_member_management_rules(env) -> None:
    client, hid, _ = env
    owner = sign_in(client, "9845000001")
    other = sign_in(client, "9845000002")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    url = f"/api/v1/households/{hid}/members"
    assert (
        client.post(url, json={"phone": "9845999999", "role": "member"}, headers=owner).status_code
        == 400
    )  # never signed in
    assert (
        client.post(url, json={"phone": "9845000002", "role": "owner"}, headers=owner).status_code
        == 400
    )
    assert (
        client.post(url, json={"phone": "9845000001", "role": "member"}, headers=owner).status_code
        == 400
    )  # the owner stays owner
    assert (
        client.post(url, json={"phone": "9845000002", "role": "member"}, headers=owner).status_code
        == 201
    )
    members = client.get(url, headers=owner).json()
    assert sorted(m["role"] for m in members) == ["member", "owner"]
    assert client.get(f"/api/v1/sync/households/{hid}/records", headers=other).status_code == 200
    other_id = next(m["user_id"] for m in members if m["role"] == "member")
    owner_id = next(m["user_id"] for m in members if m["role"] == "owner")
    assert client.delete(f"{url}/{owner_id}", headers=owner).status_code == 404
    assert client.delete(f"{url}/{other_id}", headers=owner).status_code == 204
    assert client.get(f"/api/v1/sync/households/{hid}/records", headers=other).status_code == 403


def _vaccination(
    client: TestClient, headers: dict, record_id: str, animal_id: str, name: str
) -> str:
    res = client.post(
        "/api/v1/sync/batch",
        headers=headers,
        json={
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                {
                    "queue_item_id": str(uuid.uuid4()),
                    "idempotency_key": str(uuid.uuid4()),
                    "action_type": "vaccination.upsert",
                    "entity_type": "vaccination",
                    "entity_id": record_id,
                    "base_version": 0 if name == "FMD" else 1,
                    "created_at": "2026-12-09T10:00:00Z",
                    "payload": {
                        "animal_id": animal_id,
                        "vaccine_name": name,
                        "given_on": "2026-12-01",
                    },
                }
            ],
        },
    )
    r = res.json()["results"][0]
    return r.get("error_code") or r["status"]


def test_another_household_cannot_take_over_a_record_by_its_id(env) -> None:
    client, hid, aid = env
    owner, outsider = sign_in(client, "9845000001"), sign_in(client, "9845000009")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    other = uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(other)}, headers=outsider)
    record_id = str(uuid.uuid4())
    assert _vaccination(client, owner, record_id, str(aid), "FMD") == "accepted"

    theirs = push_animal_id(client, outsider, other)
    assert _vaccination(client, outsider, record_id, theirs, "Changed") == "FORBIDDEN"
