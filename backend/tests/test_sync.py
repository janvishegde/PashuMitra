import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.animal_records import BreedingRecord, HealthEvent, VaccinationRecord
from app.models.case import Case
from app.models.household import Household
from app.models.record_change import RecordChange
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.schemas.sync import MAX_SYNC_BATCH_SIZE
from app.services.sync_service import ACTION_HANDLERS


@pytest.fixture()
def sync_env(tmp_path: Path):
    db_file = tmp_path / "test_sync.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    tables = [
        Household.__table__,
        Animal.__table__,
        Case.__table__,
        SyncIdempotencyRecord.__table__,
        SyncConflict.__table__,
        RecordChange.__table__,
        VaccinationRecord.__table__,
        BreedingRecord.__table__,
        HealthEvent.__table__,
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

    monkeypatch.setitem(ACTION_HANDLERS, "animal.upsert", failing_upsert)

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


def _animal_item(
    entity_id: str, household_id: str, label: str, base_version: int | None = None
) -> dict:
    item = _make_item(
        action_type="animal.upsert",
        entity_type="animal",
        entity_id=entity_id,
        payload={"household_id": household_id, "species": "cattle", "name_or_label": label},
    )
    if base_version is not None:
        item["base_version"] = base_version
    return item


def _post(client, items: list[dict]) -> list[dict]:
    resp = client.post(
        "/api/v1/sync/batch",
        json={"batch_id": str(uuid.uuid4()), "schema_version": 1, "items": items},
    )
    assert resp.status_code == 200
    return resp.json()["results"]


def test_create_starts_at_version_1_and_each_update_adds_one(sync_env) -> None:
    client, session_factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    created = _post(client, [_animal_item(aid, hid, "A", base_version=0)])[0]
    assert (created["status"], created["version"]) == ("accepted", 1)
    updated = _post(client, [_animal_item(aid, hid, "B", base_version=1)])[0]
    assert (updated["status"], updated["version"]) == ("accepted", 2)
    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(aid))
        assert animal is not None and (animal.name_or_label, animal.version) == ("B", 2)


def test_stale_update_is_a_conflict_that_does_not_overwrite(sync_env) -> None:
    client, session_factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    _post(client, [_animal_item(aid, hid, "Original", base_version=0)])
    _post(client, [_animal_item(aid, hid, "PhoneA", base_version=1)])  # now version 2
    res = _post(client, [_animal_item(aid, hid, "PhoneB", base_version=1)])[0]  # stale
    assert res["status"] == "conflict" and res["error_code"] == "VERSION_CONFLICT"
    assert res["server_version"] == 2
    assert res["server_record"]["name_or_label"] == "PhoneA"
    assert res["conflict_id"]
    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(aid))
        assert animal is not None and animal.name_or_label == "PhoneA" and animal.version == 2


def test_conflict_preserves_the_losing_change(sync_env) -> None:
    from app.models.sync_conflict import SyncConflict

    client, session_factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    _post(client, [_animal_item(aid, hid, "Original", base_version=0)])
    _post(client, [_animal_item(aid, hid, "PhoneA", base_version=1)])
    _post(client, [_animal_item(aid, hid, "PhoneB", base_version=1)])
    with session_factory() as db:
        rows = db.query(SyncConflict).all()
        assert len(rows) == 1
        c = rows[0]
        assert c.client_payload["name_or_label"] == "PhoneB"
        assert (c.base_version, c.server_version, c.status) == (1, 2, "open")
        assert c.server_snapshot is not None and c.server_snapshot["name_or_label"] == "PhoneA"


def test_missing_base_version_on_existing_record_is_a_conflict(sync_env) -> None:
    client, session_factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    _post(client, [_animal_item(aid, hid, "One")])  # create without base: allowed
    res = _post(client, [_animal_item(aid, hid, "Two")])[0]  # update without base: not allowed
    assert res["status"] == "conflict"
    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(aid))
        assert animal is not None and animal.name_or_label == "One"


def test_base_version_ahead_of_server_is_a_conflict(sync_env) -> None:
    client, _ = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    res = _post(client, [_animal_item(aid, hid, "Ghost", base_version=5)])[0]
    assert res["status"] == "conflict" and res["server_version"] == 0
    assert res["server_record"] is None


def test_same_batch_chained_updates_apply_in_order(sync_env) -> None:
    client, session_factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    results = _post(client, [
        _animal_item(aid, hid, "v1", base_version=0),
        _animal_item(aid, hid, "v2", base_version=1),
        _animal_item(aid, hid, "v3", base_version=2),
    ])
    assert [(r["status"], r["version"]) for r in results] == [
        ("accepted", 1), ("accepted", 2), ("accepted", 3)]
    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(aid))
        assert animal is not None and animal.name_or_label == "v3"


def test_conflict_replay_is_still_a_conflict_not_a_duplicate(sync_env) -> None:
    from app.models.sync_conflict import SyncConflict

    client, session_factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    _post(client, [_animal_item(aid, hid, "Original", base_version=0)])
    _post(client, [_animal_item(aid, hid, "PhoneA", base_version=1)])
    stale = _animal_item(aid, hid, "PhoneB", base_version=1)
    first = _post(client, [stale])[0]
    again = _post(client, [stale])[0]
    assert again["status"] == "conflict" and again["conflict_id"] == first["conflict_id"]
    with session_factory() as db:
        assert db.query(SyncConflict).count() == 1  # replay does not duplicate the record


def test_case_conflicts_too(sync_env) -> None:
    client, _ = sync_env
    aid, hid, cid = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    _post(client, [_animal_item(aid, hid, "A", base_version=0)])

    def case_item(text: str, base: int) -> dict:
        item = _make_item(
            action_type="case.upsert", entity_type="case", entity_id=cid,
            payload={"animal_id": aid, "farmer_observations": text},
        )
        item["base_version"] = base
        return item

    assert _post(client, [case_item("first", 0)])[0]["version"] == 1
    assert _post(client, [case_item("second", 1)])[0]["version"] == 2
    res = _post(client, [case_item("stale", 1)])[0]
    assert res["status"] == "conflict" and res["server_record"]["farmer_observations"] == "second"


def test_action_registry_matches_supported_actions() -> None:
    from app.services.sync_service import SUPPORTED_ACTIONS

    assert SUPPORTED_ACTIONS == {
        "animal.upsert", "animal.delete", "case.upsert", "vaccination.upsert",
        "breeding.upsert", "health.upsert"}
    assert set(ACTION_HANDLERS) == SUPPORTED_ACTIONS


def test_duplicate_gov_tag_on_another_animal_is_permanent_error(sync_env) -> None:
    client, session_factory = sync_env
    household_id = str(uuid.uuid4())

    def tagged(entity_id: str, tag: str, base: int | None = None) -> dict:
        item = _animal_item(entity_id, household_id, "x", base)
        item["payload"]["gov_tag_id"] = tag
        return item

    first, second = str(uuid.uuid4()), str(uuid.uuid4())
    assert _post(client, [tagged(first, "ka-001")])[0]["status"] == "accepted"
    result = _post(client, [tagged(second, "KA 001")])[0]
    assert result["status"] == "permanent_error"
    assert result["error_code"] == "DUPLICATE_TAG"
    # Re-sending the same animal with its own tag is not a clash.
    assert _post(client, [tagged(first, "KA001", 1)])[0]["status"] == "accepted"
    with session_factory() as db:
        animal = db.get(Animal, uuid.UUID(first))
        assert animal is not None and animal.gov_tag_id == "KA001"
        assert db.get(Animal, uuid.UUID(second)) is None


# --- vaccination and breeding records ----------------------------------------


def _record_item(action: str, entity_id: str, payload: dict, base: int = 0) -> dict:
    item = _make_item(action_type=action, entity_type=action.split(".")[0],
                      entity_id=entity_id, payload=payload)
    item["base_version"] = base
    return item


def _animal_in_db(client) -> str:
    aid = str(uuid.uuid4())
    assert _post(client, [_animal_item(aid, str(uuid.uuid4()), "A", 0)])[0]["status"] == "accepted"
    return aid


def test_vaccination_and_breeding_records_sync_with_versions(sync_env) -> None:
    from app.models.animal_records import BreedingRecord, VaccinationRecord

    client, session_factory = sync_env
    aid = _animal_in_db(client)
    vid, bid = str(uuid.uuid4()), str(uuid.uuid4())
    vac = {"animal_id": aid, "vaccine_name": "Test vaccine", "given_on": "2026-12-01",
           "next_due_on": "2027-06-01"}
    assert _post(client, [_record_item("vaccination.upsert", vid, vac)])[0]["version"] == 1
    again = _post(client, [_record_item("vaccination.upsert", vid, {**vac, "notes": "n"}, 1)])[0]
    assert again["version"] == 2
    stale = _post(client, [_record_item("vaccination.upsert", vid, vac, 1)])[0]
    assert stale["status"] == "conflict" and stale["server_record"]["version"] == 2
    breed = {"animal_id": aid, "event_type": "insemination", "event_on": "2026-11-20"}
    assert _post(client, [_record_item("breeding.upsert", bid, breed)])[0]["status"] == "accepted"
    with session_factory() as db:
        assert db.get(VaccinationRecord, uuid.UUID(vid)).notes == "n"  # type: ignore[union-attr]
        assert db.get(BreedingRecord, uuid.UUID(bid)).event_type == "insemination"  # type: ignore[union-attr]


def test_record_validation(sync_env) -> None:
    client, _ = sync_env
    aid = _animal_in_db(client)
    ok = {"animal_id": aid, "vaccine_name": "V", "given_on": "2026-12-01"}
    cases = [
        ("vaccination.upsert", {**ok, "given_on": "01/12/2026"}),
        ("vaccination.upsert", {**ok, "vaccine_name": " "}),
        ("vaccination.upsert", {**ok, "animal_id": str(uuid.uuid4())}),
        ("breeding.upsert", {"animal_id": aid, "event_type": "magic", "event_on": "2026-12-01"}),
        ("breeding.upsert", {"animal_id": aid, "event_type": "heat", "event_on": "nope"}),
    ]
    for action, payload in cases:
        res = _post(client, [_record_item(action, str(uuid.uuid4()), payload)])[0]
        assert res["status"] == "permanent_error", (action, payload, res)


def _save(client, animal_id: str, household_id: str, seen: int, **details) -> dict:
    item = _animal_item(animal_id, household_id, details.pop("label", "A"), base_version=seen)
    item["payload"].update(details)
    return _post(client, [item])[0]


def test_animal_details_are_stored_and_an_older_app_does_not_blank_them(sync_env) -> None:
    client, factory = sync_env
    aid, hid = str(uuid.uuid4()), str(uuid.uuid4())
    details = {"breed": " Hallikar ", "sex": "female", "birth_date": "2022-03-01"}
    assert _save(client, aid, hid, 0, **details)["status"] == "accepted"
    # A phone that does not know these fields only renames the animal.
    assert _save(client, aid, hid, 1, label="Ganga")["status"] == "accepted"
    with factory() as db:
        row = db.get(Animal, uuid.UUID(aid))
        assert (row.breed, row.sex, str(row.birth_date)) == ("Hallikar", "female", "2022-03-01")
    # Sending null clears a value on purpose.
    assert _save(client, aid, hid, 2, breed=None)["status"] == "accepted"
    with factory() as db:
        assert db.get(Animal, uuid.UUID(aid)).breed is None


@pytest.mark.parametrize(
    "bad",
    [
        {"sex": "unknown"},
        {"birth_date": "2999-01-01"},
        {"birth_date": "last year"},
        {"breed": "x" * 81},
    ],
)
def test_impossible_animal_details_are_refused(sync_env, bad) -> None:
    client, _ = sync_env
    result = _save(client, str(uuid.uuid4()), str(uuid.uuid4()), 0, **bad)
    assert result["status"] == "permanent_error"


def _health(animal_id: str, record_id: str, base_version: int = 0, **fields) -> dict:
    item = _make_item(
        action_type="health.upsert",
        entity_type="health",
        entity_id=record_id,
        payload={
            "animal_id": animal_id,
            "event_type": "not_eating",
            "observed_on": "2026-12-10",
            **fields,
        },
    )
    item["base_version"] = base_version
    return item


def test_health_event_is_saved_updated_and_conflicts_are_complete(sync_env) -> None:
    client, factory = sync_env
    aid, rid = str(uuid.uuid4()), str(uuid.uuid4())
    _post(client, [_animal_item(aid, str(uuid.uuid4()), "A", base_version=0)])
    first = _health(aid, rid, notes="Left the feed", follow_up_on="2026-12-12")
    assert _post(client, [first])[0]["status"] == "accepted"
    done = _health(aid, rid, 1, follow_up_on="2026-12-12", follow_up_done_on="2026-12-12")
    assert _post(client, [done])[0]["version"] == 2
    stale = _post(client, [_health(aid, rid, 1, notes="Old phone")])[0]
    assert stale["status"] == "conflict"
    assert stale["server_record"]["follow_up_done_on"] == "2026-12-12"
    with factory() as db:
        row = db.get(HealthEvent, uuid.UUID(rid))
        assert str(row.follow_up_done_on) == "2026-12-12" and row.version == 2


@pytest.mark.parametrize(
    "bad",
    [
        {"event_type": "mastitis"},  # a diagnosis is not something a farmer records here
        {"observed_on": "2999-01-01"},
        {"follow_up_on": "2026-12-01"},
        {"case_id": str(uuid.uuid4())},
        {"notes": "x" * 501},
    ],
)
def test_impossible_health_events_are_refused(sync_env, bad) -> None:
    client, _ = sync_env
    aid = str(uuid.uuid4())
    _post(client, [_animal_item(aid, str(uuid.uuid4()), "A", base_version=0)])
    result = _post(client, [_health(aid, str(uuid.uuid4()), **bad)])[0]
    assert result["status"] == "permanent_error"

