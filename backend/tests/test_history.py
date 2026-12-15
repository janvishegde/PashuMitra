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
        f"sqlite:///{tmp_path / 'h.db'}", connect_args={"check_same_thread": False}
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
    client = TestClient(app)
    yield client, factory
    engine.dispose()


def sign_in(client: TestClient, phone: str, name: str | None = None) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    h = {"Authorization": f"Bearer {tok['token']}"}
    if name:
        client.post("/api/v1/auth/profile", json={"display_name": name}, headers=h)
    return h


def push(client, headers, action, entity, entity_id, payload, base_version=0):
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
                    "action_type": action,
                    "entity_type": entity,
                    "entity_id": str(entity_id),
                    "base_version": base_version,
                    "created_at": "2026-12-09T10:00:00Z",
                    "payload": payload,
                }
            ],
        },
    )
    return res.json()["results"][0]


def test_history_records_who_what_and_before_after(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001", "Asha")
    hid, aid, cid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    base = {"household_id": str(hid), "species": "cattle"}
    assert (
        push(client, owner, "animal.upsert", "animal", aid, {**base, "name_or_label": "Gauri"})[
            "status"
        ]
        == "accepted"
    )
    assert (
        push(
            client,
            owner,
            "animal.upsert",
            "animal",
            aid,
            {**base, "name_or_label": "Gauri II", "gov_tag_id": "ka 001"},
            base_version=1,
        )["status"]
        == "accepted"
    )
    assert (
        push(
            client,
            owner,
            "case.upsert",
            "case",
            cid,
            {"animal_id": str(aid), "farmer_observations": "Not eating"},
        )["status"]
        == "accepted"
    )
    history = client.get(f"/api/v1/animals/{aid}/history", headers=owner).json()
    assert [(h["entity_type"], h["kind"], h["version"]) for h in history] == [
        ("case", "created", 1),
        ("animal", "updated", 2),
        ("animal", "created", 1),
    ]
    update = next(h for h in history if h["kind"] == "updated")
    assert update["changes"] == {
        "name_or_label": ["Gauri", "Gauri II"],
        "gov_tag_id": [None, "KA001"],
    }
    assert update["changed_by"] == "Asha"
    created = next(h for h in history if h["entity_type"] == "animal" and h["kind"] == "created")
    assert created["changes"]["name_or_label"] == [None, "Gauri"]


def test_conflicts_and_unchanged_resubmits_leave_no_history(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid, aid = uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    payload = {"household_id": str(hid), "species": "cattle", "name_or_label": "G"}
    push(client, owner, "animal.upsert", "animal", aid, payload)
    stale = push(
        client,
        owner,
        "animal.upsert",
        "animal",
        aid,
        {**payload, "name_or_label": "Stale"},
        base_version=7,
    )
    assert stale["status"] == "conflict"
    same = push(client, owner, "animal.upsert", "animal", aid, payload, base_version=1)
    assert same["status"] == "accepted"  # version bumped, but no field changed
    with factory() as db:
        rows = db.query(RecordChange).filter_by(entity_id=aid).all()
    assert [r.kind for r in rows] == ["created"]


def test_history_is_household_scoped_and_labels_unnamed_users(env) -> None:
    client, _ = env
    owner = sign_in(client, "9845000001")  # no display name
    stranger = sign_in(client, "9845000009")
    hid, aid = uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    push(
        client,
        owner,
        "animal.upsert",
        "animal",
        aid,
        {"household_id": str(hid), "species": "cattle"},
    )
    mine = client.get(f"/api/v1/animals/{aid}/history", headers=owner).json()
    assert mine[0]["changed_by"] == "…0001"
    assert client.get(f"/api/v1/animals/{aid}/history", headers=stranger).status_code == 403
    assert client.get(f"/api/v1/animals/{aid}/history").status_code == 401
    assert client.get(f"/api/v1/animals/{uuid.uuid4()}/history", headers=owner).status_code == 404


def test_anonymous_development_sync_records_history_without_a_person(env) -> None:
    client, factory = env
    aid = uuid.uuid4()
    res = push(
        client,
        {},
        "animal.upsert",
        "animal",
        aid,
        {"household_id": str(uuid.uuid4()), "species": "cattle"},
    )
    assert res["status"] == "accepted"
    with factory() as db:
        row = db.query(RecordChange).filter_by(entity_id=aid).one()
    assert row.changed_by is None


def _animal(client, owner, tag=None):
    hid, aid = uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    payload = {"household_id": str(hid), "species": "cattle", "name_or_label": "Gauri"}
    if tag:
        payload["gov_tag_id"] = tag
    assert push(client, owner, "animal.upsert", "animal", aid, payload)["status"] == "accepted"
    return hid, aid, payload


def test_delete_is_soft_frees_the_tag_and_is_logged(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001", "Asha")
    hid, aid, payload = _animal(client, owner, tag="KA 123")
    res = push(client, owner, "animal.delete", "animal", aid, {}, base_version=1)
    assert res["status"] == "accepted" and res["version"] == 2
    with factory() as db:
        row = db.get(Animal, aid)
        assert row is not None and row.deleted_at is not None and row.gov_tag_id is None
    again = push(client, owner, "animal.delete", "animal", aid, {}, base_version=2)
    assert again["status"] == "accepted" and again["version"] == 2  # no second bump
    history = client.get(f"/api/v1/animals/{aid}/history", headers=owner).json()
    assert history[0]["kind"] == "deleted"
    assert history[0]["changes"]["gov_tag_id"] == ["KA123", None]
    assert [h["kind"] for h in history].count("deleted") == 1
    # the freed tag can be used by a new animal
    other = uuid.uuid4()
    reuse = push(
        client,
        owner,
        "animal.upsert",
        "animal",
        other,
        {**payload, "gov_tag_id": "KA123", "name_or_label": "New"},
    )
    assert reuse["status"] == "accepted"


def test_deleted_animals_cannot_be_edited_or_given_cases(env) -> None:
    client, _ = env
    owner = sign_in(client, "9845000001")
    hid, aid, payload = _animal(client, owner)
    push(client, owner, "animal.delete", "animal", aid, {}, base_version=1)
    edit = push(client, owner, "animal.upsert", "animal", aid, payload, base_version=2)
    assert edit["status"] == "permanent_error" and edit["error_code"] == "ANIMAL_DELETED"
    case = push(
        client,
        owner,
        "case.upsert",
        "case",
        uuid.uuid4(),
        {"animal_id": str(aid), "farmer_observations": "x"},
    )
    assert case["error_code"] == "ANIMAL_DELETED"


def test_stale_delete_is_a_conflict_and_strangers_are_refused(env) -> None:
    client, _ = env
    owner = sign_in(client, "9845000001")
    stranger = sign_in(client, "9845000009")
    hid, aid, payload = _animal(client, owner)
    push(
        client,
        owner,
        "animal.upsert",
        "animal",
        aid,
        {**payload, "name_or_label": "Edited"},
        base_version=1,
    )
    stale = push(client, owner, "animal.delete", "animal", aid, {}, base_version=1)
    assert stale["status"] == "conflict"
    assert (
        push(client, stranger, "animal.delete", "animal", aid, {}, base_version=2)["error_code"]
        == "FORBIDDEN"
    )
    missing = push(client, owner, "animal.delete", "animal", uuid.uuid4(), {})
    assert missing["error_code"] in ("ANIMAL_NOT_FOUND", "FORBIDDEN")


def test_records_pull_carries_the_deletion(env) -> None:
    client, _ = env
    owner = sign_in(client, "9845000001")
    hid, aid, _ = _animal(client, owner)
    push(client, owner, "animal.delete", "animal", aid, {}, base_version=1)
    body = client.get(f"/api/v1/sync/households/{hid}/records", headers=owner).json()
    row = next(a for a in body["animals"] if a["animal_id"] == str(aid))
    assert row["deleted_at"] is not None and row["version"] == 2
