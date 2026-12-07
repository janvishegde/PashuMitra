from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Generator
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.case import Case
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.schemas.sync import MAX_SYNC_BATCH_SIZE


@pytest.fixture()
def sync_env(tmp_path: Path):
    db_file = tmp_path / "test_sync.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    tables = [
        Animal.__table__,
        Case.__table__,
        SyncIdempotencyRecord.__table__,
    ]
    for tbl in tables:
        tbl.create(bind=engine)

    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    yield client, TestingSessionLocal

    app.dependency_overrides.clear()
    engine.dispose()


def _make_item(
    *,
    action_type: str,
    entity_type: str,
    entity_id: str,
    payload: dict,
    idempotency_key: str | None = None,
) -> dict:
    return {
        "queue_item_id": str(uuid.uuid4()),
        "idempotency_key": idempotency_key or str(uuid.uuid4()),
        "action_type": action_type,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "payload": payload,
        "created_at": "2026-12-07T09:00:00Z",
    }


def test_valid_batch_accepted(sync_env) -> None:
    client, session_factory = sync_env
    animal_id = str(uuid.uuid4())
    household_id = str(uuid.uuid4())
    case_id = str(uuid.uuid4())

    batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            _make_item(
                action_type="animal.upsert",
                entity_type="animal",
                entity_id=animal_id,
                payload={
                    "household_id": household_id,
                    "species": "cattle",
                    "name_or_label": "Gauri",
                    "gov_tag_id": None,
                },
            ),
            _make_item(
                action_type="case.upsert",
                entity_type="case",
                entity_id=case_id,
                payload={
                    "animal_id": animal_id,
                    "farmer_observations": "Refusing feed since morning",
                    "status": "open",
                    "family_approval_status": "not_required",
                },
            ),
        ],
    }

    resp = client.post("/api/v1/sync/batch", json=batch)
    assert resp.status_code == 200
    data = resp.json()
    assert [r["status"] for r in data["results"]] == ["accepted", "accepted"]

    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(animal_id))
        case = db.get(Case, uuid.UUID(case_id))
        assert animal is not None and animal.name_or_label == "Gauri"
        assert case is not None and case.farmer_observations == "Refusing feed since morning"


def test_duplicate_idempotency_key_returns_original_result(sync_env) -> None:
    client, session_factory = sync_env
    animal_id = str(uuid.uuid4())
    household_id = str(uuid.uuid4())
    idem_key = str(uuid.uuid4())

    first_batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            _make_item(
                action_type="animal.upsert",
                entity_type="animal",
                entity_id=animal_id,
                payload={
                    "household_id": household_id,
                    "species": "cattle",
                    "name_or_label": "Original",
                },
                idempotency_key=idem_key,
            )
        ],
    }
    second_batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            _make_item(
                action_type="animal.upsert",
                entity_type="animal",
                entity_id=animal_id,
                payload={
                    "household_id": household_id,
                    "species": "cattle",
                    "name_or_label": "Original",
                },
                idempotency_key=idem_key,
            )
        ],
    }

    r1 = client.post("/api/v1/sync/batch", json=first_batch)
    r2 = client.post("/api/v1/sync/batch", json=second_batch)
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["results"][0]["status"] == "accepted"
    assert r2.json()["results"][0]["status"] == "duplicate"
    assert r2.json()["results"][0]["entity_id"] == animal_id

    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(animal_id))
        assert animal is not None and animal.name_or_label == "Original"


def test_concurrent_duplicate_requests_do_not_execute_twice(sync_env) -> None:
    client, session_factory = sync_env
    animal_id = str(uuid.uuid4())
    household_id = str(uuid.uuid4())
    idem_key = str(uuid.uuid4())

    def send_once() -> str:
        payload = {
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                _make_item(
                    action_type="animal.upsert",
                    entity_type="animal",
                    entity_id=animal_id,
                    payload={"household_id": household_id, "species": "goat"},
                    idempotency_key=idem_key,
                )
            ],
        }
        res = client.post("/api/v1/sync/batch", json=payload)
        assert res.status_code == 200
        return res.json()["results"][0]["status"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(lambda _: send_once(), range(2)))

    # Exactly one request is accepted; the concurrent duplicate either returns
    # "duplicate" or "retryable_error" (SQLite write lock) and never executes twice.
    assert statuses.count("accepted") == 1
    assert all(s in {"accepted", "duplicate", "retryable_error"} for s in statuses)

    with session_factory() as db:
        assert db.query(Animal).count() == 1
        assert db.query(SyncIdempotencyRecord).count() == 1

    # Re-sending after commit deterministically returns "duplicate"
    assert send_once() == "duplicate"


def test_invalid_item_receives_permanent_error(sync_env) -> None:
    client, _ = sync_env
    batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            {
                "queue_item_id": str(uuid.uuid4()),
                "idempotency_key": str(uuid.uuid4()),
                "action_type": "animal.upsert",
                "entity_type": "animal",
                "entity_id": "not-a-uuid",
                "payload": {},
                "created_at": "2026-12-07T09:00:00Z",
            }
        ],
    }

    resp = client.post("/api/v1/sync/batch", json=batch)
    assert resp.status_code == 200
    result = resp.json()["results"][0]
    assert result["status"] == "permanent_error"
    assert result["error_code"] == "VALIDATION_ERROR"


def test_unsupported_action_receives_permanent_error(sync_env) -> None:
    client, _ = sync_env
    batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            _make_item(
                action_type="vet.delete",
                entity_type="vet",
                entity_id=str(uuid.uuid4()),
                payload={},
            )
        ],
    }

    resp = client.post("/api/v1/sync/batch", json=batch)
    assert resp.status_code == 200
    result = resp.json()["results"][0]
    assert result["status"] == "permanent_error"
    assert result["error_code"] == "UNSUPPORTED_ACTION"


def test_mixed_success_and_failure_in_one_batch(sync_env) -> None:
    client, session_factory = sync_env
    valid_animal_id = str(uuid.uuid4())
    invalid_case_id = str(uuid.uuid4())

    batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            _make_item(
                action_type="animal.upsert",
                entity_type="animal",
                entity_id=valid_animal_id,
                payload={
                    "household_id": str(uuid.uuid4()),
                    "species": "cattle",
                },
            ),
            _make_item(
                action_type="case.upsert",
                entity_type="case",
                entity_id=invalid_case_id,
                payload={
                    "animal_id": str(uuid.uuid4()),  # non-existent animal
                    "farmer_observations": "Limping",
                },
            ),
        ],
    }

    resp = client.post("/api/v1/sync/batch", json=batch)
    assert resp.status_code == 200
    statuses = [r["status"] for r in resp.json()["results"]]
    assert statuses == ["accepted", "permanent_error"]

    with session_factory() as db:
        assert db.get(Animal, uuid.UUID(valid_animal_id)) is not None
        assert db.get(Case, uuid.UUID(invalid_case_id)) is None


def test_oversized_batch_rejected_safely(sync_env) -> None:
    client, _ = sync_env
    items = [
        _make_item(
            action_type="animal.upsert",
            entity_type="animal",
            entity_id=str(uuid.uuid4()),
            payload={"household_id": str(uuid.uuid4()), "species": "cattle"},
        )
        for _ in range(MAX_SYNC_BATCH_SIZE + 1)
    ]

    resp = client.post(
        "/api/v1/sync/batch",
        json={"batch_id": str(uuid.uuid4()), "schema_version": 1, "items": items},
    )
    assert resp.status_code == 422


def test_database_rollback_does_not_record_false_acceptance(
    sync_env, monkeypatch
) -> None:
    client, session_factory = sync_env
    animal_id = str(uuid.uuid4())
    idem_key = str(uuid.uuid4())

    def failing_upsert(_session, _item):
        raise OperationalError("SELECT 1", {}, Exception("simulated db error"))

    monkeypatch.setattr("app.services.sync_service._upsert_animal", failing_upsert)

    resp = client.post(
        "/api/v1/sync/batch",
        json={
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                _make_item(
                    action_type="animal.upsert",
                    entity_type="animal",
                    entity_id=animal_id,
                    payload={
                        "household_id": str(uuid.uuid4()),
                        "species": "cattle",
                    },
                    idempotency_key=idem_key,
                )
            ],
        },
    )
    assert resp.status_code == 200
    result = resp.json()["results"][0]
    assert result["status"] == "retryable_error"

    with session_factory() as db:
        assert db.get(Animal, uuid.UUID(animal_id)) is None
        assert db.get(SyncIdempotencyRecord, idem_key) is None


def test_conflicting_payload_with_same_idempotency_key_rejected(sync_env) -> None:
    client, session_factory = sync_env
    animal_id = str(uuid.uuid4())
    household_id = str(uuid.uuid4())
    idem_key = str(uuid.uuid4())

    r1 = client.post(
        "/api/v1/sync/batch",
        json={
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                _make_item(
                    action_type="animal.upsert",
                    entity_type="animal",
                    entity_id=animal_id,
                    payload={
                        "household_id": household_id,
                        "species": "cattle",
                        "name_or_label": "Original",
                    },
                    idempotency_key=idem_key,
                )
            ],
        },
    )
    assert r1.json()["results"][0]["status"] == "accepted"

    r2 = client.post(
        "/api/v1/sync/batch",
        json={
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                _make_item(
                    action_type="animal.upsert",
                    entity_type="animal",
                    entity_id=animal_id,
                    payload={
                        "household_id": household_id,
                        "species": "cattle",
                        "name_or_label": "ConflictingPayload",
                    },
                    idempotency_key=idem_key,
                )
            ],
        },
    )
    assert r2.status_code == 200
    res2 = r2.json()["results"][0]
    assert res2["status"] == "permanent_error"
    assert res2["error_code"] == "IDEMPOTENCY_CONFLICT"

    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(animal_id))
        assert animal is not None and animal.name_or_label == "Original"


def test_arbitrary_payload_fields_cannot_overwrite_protected_attributes(
    sync_env,
) -> None:
    client, session_factory = sync_env
    entity_id = str(uuid.uuid4())
    spoofed_id = str(uuid.uuid4())

    resp = client.post(
        "/api/v1/sync/batch",
        json={
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                _make_item(
                    action_type="animal.upsert",
                    entity_type="animal",
                    entity_id=entity_id,
                    payload={
                        "animal_id": spoofed_id,
                        "created_at": "1999-01-01T00:00:00Z",
                        "household_id": str(uuid.uuid4()),
                        "species": "cattle",
                    },
                )
            ],
        },
    )
    assert resp.status_code == 200
    assert resp.json()["results"][0]["status"] == "accepted"

    with session_factory() as db:
        assert db.get(Animal, uuid.UUID(spoofed_id)) is None
        saved = db.get(Animal, uuid.UUID(entity_id))
        assert saved is not None
        assert saved.created_at.year >= 2026
