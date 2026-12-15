"""Live PostgreSQL/PostGIS checks (BL-1.5).

Skipped unless TEST_DATABASE_URL points at a database whose name ends with
``_test``. The schema is DROPPED and rebuilt with Alembic, so never point this
at real data. Local run::

    docker compose up -d      # from backend/
    docker compose exec postgres psql -U pashumitra -c "CREATE DATABASE pashumitra_test"
    TEST_DATABASE_URL=postgresql+psycopg://pashumitra:<password>@localhost:5432/pashumitra_test \\
        ../pashumitra/bin/pytest -m postgres -v
"""

import os
import subprocess
import sys
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, inspect, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.household import Household
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.services.households import ensure_household
from app.services.seed_vets import SIMULATED_VET_SEEDS, seed_simulated_vets

pytestmark = pytest.mark.postgres

BACKEND_DIR = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def pg_engine() -> Generator[Engine, None, None]:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not set; live PostgreSQL tests skipped.")

    engine = create_engine(url)
    database_name = engine.url.database or ""
    if not database_name.endswith("_test"):
        engine.dispose()
        pytest.fail(
            "Refusing to run: TEST_DATABASE_URL database name must end with '_test' "
            f"(got '{database_name}'). The schema is dropped by these tests."
        )

    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))

    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": url},
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr

    yield engine
    engine.dispose()


def test_migrations_reach_head_and_postgis_is_available(pg_engine: Engine) -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "app/db/migrations"))
    expected_head = ScriptDirectory.from_config(config).get_current_head()

    with pg_engine.connect() as conn:
        current = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
        assert current == expected_head
        assert conn.execute(text("SELECT postgis_version()")).scalar()

    tables = set(inspect(pg_engine).get_table_names())
    assert {"animals", "cases", "vets", "agent_runs"} <= tables


def test_vet_seed_is_idempotent_on_postgis(pg_engine: Engine) -> None:
    with Session(pg_engine) as session:
        first = seed_simulated_vets(session)
        second = seed_simulated_vets(session)
    assert first in (0, len(SIMULATED_VET_SEEDS))
    assert second == 0

    with pg_engine.connect() as conn:
        count = conn.execute(text("SELECT count(*) FROM vets WHERE is_simulated")).scalar()
    assert count == len(SIMULATED_VET_SEEDS)


def test_geography_distance_query_ranks_nearest_first(pg_engine: Engine) -> None:
    with Session(pg_engine) as session:
        seed_simulated_vets(session)

    here = "SRID=4326;POINT(77.5946 12.9716)"  # central Bengaluru
    with pg_engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT name, ST_Distance(location, ST_GeogFromText(:here)) AS metres "
                "FROM vets WHERE ST_DWithin(location, ST_GeogFromText(:here), 5000) "
                "ORDER BY metres"
            ),
            {"here": here},
        ).all()

    assert len(rows) == 3  # only the three central-Bengaluru seeds are within 5 km
    assert rows[0][0].startswith("Dr. Asha Demo")
    assert rows[0][1] < 1.0
    assert [r[1] for r in rows] == sorted(r[1] for r in rows)


def test_concurrent_duplicate_sync_executes_once_on_postgres(pg_engine: Engine) -> None:
    factory = sessionmaker(
        bind=pg_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    entity_id = str(uuid.uuid4())
    idem_key = str(uuid.uuid4())
    queue_item_id = str(uuid.uuid4())
    household_id = str(uuid.uuid4())  # identical payload on every attempt

    def send_once() -> str:
        body = {
            "batch_id": str(uuid.uuid4()),
            "schema_version": 1,
            "items": [
                {
                    "queue_item_id": queue_item_id,
                    "idempotency_key": idem_key,
                    "action_type": "animal.upsert",
                    "entity_type": "animal",
                    "entity_id": entity_id,
                    "payload": {
                        "household_id": household_id,
                        "species": "cattle",
                        "name_or_label": "Gauri",
                    },
                    "created_at": "2026-12-08T09:00:00Z",
                }
            ],
        }
        res = client.post("/api/v1/sync/batch", json=body)
        assert res.status_code == 200
        return res.json()["results"][0]["status"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(lambda _: send_once(), range(2)))

    assert statuses.count("accepted") == 1
    assert all(s in {"accepted", "duplicate", "retryable_error"} for s in statuses)

    # Once committed, replaying the same request must deterministically be a duplicate.
    assert send_once() == "duplicate"

    with factory() as db:
        assert db.query(Animal).filter(Animal.animal_id == uuid.UUID(entity_id)).count() == 1
        assert (
            db.query(SyncIdempotencyRecord)
            .filter(SyncIdempotencyRecord.idempotency_key == idem_key)
            .count()
            == 1
        )

    app.dependency_overrides.clear()


def test_vet_pull_endpoint_returns_coordinates_on_postgis(pg_engine: Engine) -> None:
    factory = sessionmaker(
        bind=pg_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    with factory() as session:
        seed_simulated_vets(session)

    def override_get_db() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    res = TestClient(app).get("/api/v1/sync/vets")
    app.dependency_overrides.clear()

    assert res.status_code == 200
    vets = res.json()["vets"]
    assert len(vets) >= len(SIMULATED_VET_SEEDS)
    first = vets[0]
    assert 11 < first["latitude"] < 14 and 76 < first["longitude"] < 79
    assert first["is_simulated"] is True


def _pg_client(pg_engine: Engine):
    factory = sessionmaker(
        bind=pg_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    return app, TestClient(app), factory


def _make_case(factory, urgent: bool = False) -> str:
    from app.models.case import Case

    animal_id, case_id = uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        household_id = uuid.uuid4()
        ensure_household(db, household_id)
        db.add(Animal(animal_id=animal_id, household_id=household_id, species="cattle"))
        db.flush()
        db.add(
            Case(
                case_id=case_id,
                animal_id=animal_id,
                farmer_observations="Cannot stand",
                triage_metadata={"urgency": "urgent"} if urgent else None,
            )
        )
        db.commit()
    return str(case_id)


def test_agent_vet_loop_and_resume_on_postgres(pg_engine: Engine) -> None:
    app, client, factory = _pg_client(pg_engine)
    case_id = _make_case(factory, urgent=True)
    run = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Get a vet",
            "requested_action_type": "vet_dispatch_simulated",
            "retry_limit": 1,
        },
    ).json()
    assert run["current_state"] == "WAITING_FOR_EXTERNAL_RESPONSE"
    action_id = run["planned_action"]["action_id"]
    url = f"/api/v1/agent/runs/{run['run_id']}/external-response"
    declined = client.post(url, json={"action_id": action_id, "response": "vet_declined"}).json()
    assert declined["retry_count"] == 1
    fetched = client.get(f"/api/v1/agent/runs/{run['run_id']}").json()
    assert fetched["current_state"] == "WAITING_FOR_EXTERNAL_RESPONSE"
    done = client.post(url, json={"action_id": action_id, "response": "vet_accepted"}).json()
    assert done["current_state"] == "COMPLETED"
    app.dependency_overrides.clear()


def test_one_active_run_per_case_enforced_by_postgres_index(pg_engine: Engine) -> None:
    app, client, factory = _pg_client(pg_engine)
    case_id = _make_case(factory)
    body = {"case_id": case_id, "objective": "a", "requested_action_type": "x"}
    assert client.post("/api/v1/agent/runs", json=body).status_code == 201
    assert client.post("/api/v1/agent/runs", json=body).status_code == 409

    # The database itself must refuse a second unfinished run even if the app check is bypassed.
    from sqlalchemy.exc import IntegrityError

    from app.models.agent_run import AgentRun

    with factory() as db:
        existing = db.query(AgentRun).filter(AgentRun.case_id == uuid.UUID(case_id)).one()
        db.add(
            AgentRun(
                run_id=uuid.uuid4(),
                case_id=existing.case_id,
                animal_id=existing.animal_id,
                current_state="PLAN",
                objective="raw",
                executed_action_ids=[],
                action_history=[],
                approval_required=False,
                approval_status="not_required",
                retry_count=0,
                retry_limit=1,
                external_response_status="none",
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
    app.dependency_overrides.clear()


def test_nearby_vets_ranked_filtered_and_bounded_on_postgis(pg_engine: Engine) -> None:
    app, client, factory = _pg_client(pg_engine)
    with factory() as session:
        seed_simulated_vets(session)
    here = {"lat": 12.9716, "lon": 77.5946}

    near = client.get("/api/v1/vets/nearby", params={**here, "radius_km": 10})
    assert near.status_code == 200
    vets = near.json()["vets"]
    assert [v["name"].split(" ")[0] for v in vets][0] == "Dr."
    distances = [v["distance_km"] for v in vets]
    assert distances == sorted(distances) and distances[0] < 0.1
    assert all(d <= 10 for d in distances) and len(vets) == 3

    wide = client.get(
        "/api/v1/vets/nearby", params={**here, "radius_km": 200, "limit": 50}
    )
    names = {v["name"] for v in wide.json()["vets"]}
    assert len(names) == len(SIMULATED_VET_SEEDS)  # every district seed is reachable

    paravets = client.get(
        "/api/v1/vets/nearby",
        params={**here, "radius_km": 200, "role": "paravet"},
    ).json()["vets"]
    assert paravets and all(v["role"] == "paravet" for v in paravets)

    limited = client.get(
        "/api/v1/vets/nearby", params={**here, "radius_km": 200, "limit": 2}
    )
    assert len(limited.json()["vets"]) == 2

    # Unavailable vets are hidden by default and shown on request.
    with factory() as session:
        session.execute(text("UPDATE vets SET is_available = false WHERE name LIKE 'Dr. Asha%'"))
        session.commit()
    url = "/api/v1/vets/nearby"
    hidden = client.get(url, params={**here, "radius_km": 10}).json()["vets"]
    assert all("Asha" not in v["name"] for v in hidden)
    shown = client.get(
        "/api/v1/vets/nearby",
        params={**here, "radius_km": 10, "available_only": "false"},
    ).json()["vets"]
    assert any("Asha" in v["name"] for v in shown)
    with factory() as session:
        session.execute(text("UPDATE vets SET is_available = true"))
        session.commit()
    app.dependency_overrides.clear()



def test_claim_flow_with_reapproval_on_postgres(pg_engine: Engine) -> None:
    app, client, factory = _pg_client(pg_engine)
    case_id = _make_case(factory)
    cid = client.post("/api/v1/claims", json={"case_id": case_id}).json()["claim_id"]
    fields = {
        "insurer_name": "Demo Insurer",
        "policy_number": "POL-1",
        "incident_date": "2026-12-08",
        "incident_description": "Collapsed",
    }
    # The animal has no ear tag here, so the draft must say so and block approval.
    assert "animal.gov_tag_id" in client.get(f"/api/v1/claims/{cid}").json()["missing_fields"]
    with factory() as db:
        db.execute(text("UPDATE animals SET gov_tag_id = 'KA9' WHERE animal_id IN "
                        "(SELECT animal_id FROM cases WHERE case_id = :c)"), {"c": case_id})
        db.commit()
    # Draft payload was built before the tag existed; a new draft picks it up.
    cid = client.post("/api/v1/claims", json={"case_id": case_id}).json()["claim_id"]
    assert client.patch(f"/api/v1/claims/{cid}", json=fields).status_code == 200
    ok = {"approved": True, "approver_label": "Asha"}
    assert client.post(f"/api/v1/claims/{cid}/approval", json=ok).status_code == 200
    client.patch(f"/api/v1/claims/{cid}", json={"policy_number": "POL-2"})
    assert client.post(f"/api/v1/claims/{cid}/submit-simulated").status_code == 409
    assert client.post(f"/api/v1/claims/{cid}/approval", json=ok).status_code == 200
    done = client.post(f"/api/v1/claims/{cid}/submit-simulated").json()
    assert done["status"] == "submitted_simulated"
    assert done["payload"]["family_input"]["policy_number"] == "POL-2"
    app.dependency_overrides.clear()


def test_urgent_run_assigns_nearest_vets_only_with_consent_on_postgis(pg_engine: Engine) -> None:
    from app.models.case import Case
    from app.services.consent import set_consent

    app, client, factory = _pg_client(pg_engine)
    with factory() as session:
        seed_simulated_vets(session)
    case_id = _make_case(factory, urgent=True)
    with factory() as db:
        case = db.get(Case, uuid.UUID(case_id))
        animal = db.get(Animal, case.animal_id)
        set_consent(db, animal.household_id, "location_sharing", True, None)
    run = client.post("/api/v1/agent/runs", json={
        "case_id": case_id, "objective": "Get a vet", "requested_action_type": "vet_request_send",
        "retry_limit": 2, "latitude": 12.97, "longitude": 77.59,
    }).json()
    cands = run["context"]["vet_candidates"]
    assert cands["location_used"] is True and cands["vets"]
    distances = [v["distance_km"] for v in cands["vets"]]
    assert distances == sorted(distances)
    action_id = run["planned_action"]["action_id"]
    client.post(f"/api/v1/agent/runs/{run['run_id']}/external-response",
                json={"action_id": action_id, "response": "no_response"})
    attempts = client.get(f"/api/v1/agent/runs/{run['run_id']}/contact-attempts").json()
    assert [a["vet_id"] for a in attempts] == [v["vet_id"] for v in cands["vets"][:2]]
    app.dependency_overrides.clear()


def test_background_tick_expires_old_vet_request_on_postgres(pg_engine: Engine) -> None:
    from datetime import UTC, datetime, timedelta

    from app.core.worker import run_expiry_tick
    from app.models.vet_contact import VetContactAttempt

    app, client, factory = _pg_client(pg_engine)
    case_id = _make_case(factory, urgent=True)
    run = client.post("/api/v1/agent/runs", json={
        "case_id": case_id, "objective": "Get a vet", "requested_action_type": "vet_request_send",
        "retry_limit": 1,
    }).json()
    assert run_expiry_tick(factory, 30) == []
    with factory() as db:
        for a in db.query(VetContactAttempt).filter_by(run_id=uuid.UUID(run["run_id"])):
            a.started_at = datetime.now(UTC) - timedelta(minutes=45)
        db.commit()
    assert run_expiry_tick(factory, 30) == [uuid.UUID(run["run_id"])]
    attempts = client.get(f"/api/v1/agent/runs/{run['run_id']}/contact-attempts").json()
    assert attempts[0]["outcome"] == "no_response"
    app.dependency_overrides.clear()


def test_incremental_records_pull_on_postgres(pg_engine: Engine) -> None:
    from datetime import UTC, datetime, timedelta

    from app.models.animal_records import VaccinationRecord

    app, client, factory = _pg_client(pg_engine)
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": "9845012345", "code": code}).json()
    headers = {"Authorization": f"Bearer {tok['token']}"}
    hid = uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=headers)
    aid = uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="PG"))
        db.flush()
        db.add(VaccinationRecord(record_id=uuid.uuid4(), animal_id=aid, vaccine_name="FMD",
                                 given_on=datetime(2026, 6, 1).date()))
        db.commit()
    url = f"/api/v1/sync/households/{hid}/records"
    full = client.get(url, headers=headers).json()
    assert len(full["animals"]) == 1 and len(full["vaccinations"]) == 1
    with factory() as db:
        old = datetime.now(UTC) - timedelta(days=1)
        for m in (Animal, VaccinationRecord):
            for row in db.query(m).filter(m.animal_id == aid if m is VaccinationRecord
                                          else m.animal_id == aid):
                row.updated_at = old
        db.commit()
    quiet = client.get(url, params={"since": full["server_time"]}, headers=headers).json()
    assert quiet["incremental"] is True and quiet["animals"] == [] and quiet["vaccinations"] == []
    with factory() as db:
        v = db.query(VaccinationRecord).filter_by(animal_id=aid).one()
        v.notes = "booster"
        v.version += 1
        db.commit()
    changed = client.get(url, params={"since": full["server_time"]}, headers=headers).json()
    assert [x["notes"] for x in changed["vaccinations"]] == ["booster"] and changed["animals"] == []
    app.dependency_overrides.clear()


def test_photo_backup_round_trip_and_purge_on_postgres(pg_engine: Engine) -> None:
    from app.models.animal_photo import AnimalPhoto

    app, client, factory = _pg_client(pg_engine)
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845054321"}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": "9845054321", "code": code}).json()
    headers = {"Authorization": f"Bearer {tok['token']}"}
    hid, aid = uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=headers)
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="PH"))
        db.commit()
    jpeg = b"\xff\xd8\xff\xe0" + bytes(range(256)) * 4  # includes NUL and high bytes
    url = f"/api/v1/photos/{uuid.uuid4()}"
    refused = client.put(url, params={"animal_id": str(aid)}, content=jpeg, headers=headers)
    assert refused.status_code == 403
    client.put(f"/api/v1/households/{hid}/consents/photo_backup", json={"granted": True},
               headers=headers)
    ok = client.put(url, params={"animal_id": str(aid)}, content=jpeg, headers=headers)
    assert ok.status_code == 201
    assert client.get(url, headers=headers).content == jpeg  # binary survives BYTEA
    client.put(f"/api/v1/households/{hid}/consents/photo_backup", json={"granted": False},
               headers=headers)
    with factory() as db:
        assert db.query(AnimalPhoto).filter_by(household_id=hid).count() == 0
    app.dependency_overrides.clear()


def test_simultaneous_claim_edits_do_not_lose_fields_on_postgres(pg_engine: Engine) -> None:
    from concurrent.futures import ThreadPoolExecutor

    app, client, factory = _pg_client(pg_engine)
    case_id = _make_case(factory, urgent=False)
    claim_id = client.post("/api/v1/claims", json={"case_id": case_id}).json()["claim_id"]
    edits = [
        {"insurer_name": "Demo Insurer"},
        {"policy_number": "POL-1"},
        {"incident_date": "2026-12-08"},
        {"incident_description": "Collapsed."},
    ]
    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(
            lambda body: client.patch(f"/api/v1/claims/{claim_id}", json=body).status_code, edits
        ))
    assert codes == [200, 200, 200, 200]
    saved = client.get(f"/api/v1/claims/{claim_id}").json()["payload"]["family_input"]
    assert saved == {
        "insurer_name": "Demo Insurer", "policy_number": "POL-1",
        "incident_date": "2026-12-08", "incident_description": "Collapsed.",
    }
    app.dependency_overrides.clear()


def test_edit_history_on_postgres(pg_engine: Engine) -> None:
    app, client, factory = _pg_client(pg_engine)
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845067890"}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": "9845067890", "code": code}).json()
    headers = {"Authorization": f"Bearer {tok['token']}"}
    hid, aid = uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=headers)

    def push(name: str, base: int) -> str:
        res = client.post("/api/v1/sync/batch", headers=headers, json={
            "batch_id": str(uuid.uuid4()), "schema_version": 1, "items": [{
                "queue_item_id": str(uuid.uuid4()), "idempotency_key": str(uuid.uuid4()),
                "action_type": "animal.upsert", "entity_type": "animal", "entity_id": str(aid),
                "base_version": base, "created_at": "2026-12-09T10:00:00Z",
                "payload": {"household_id": str(hid), "species": "cattle", "name_or_label": name},
            }]})
        return res.json()["results"][0]["status"]

    assert push("A", 0) == "accepted" and push("B", 1) == "accepted"
    history = client.get(f"/api/v1/animals/{aid}/history", headers=headers).json()
    assert [h["kind"] for h in history] == ["updated", "created"]
    assert history[0]["changes"] == {"name_or_label": ["A", "B"]}
    app.dependency_overrides.clear()


def test_soft_delete_on_postgres(pg_engine: Engine) -> None:
    app, client, factory = _pg_client(pg_engine)
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845067891"}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": "9845067891", "code": code}).json()
    headers = {"Authorization": f"Bearer {tok['token']}"}
    hid, aid = uuid.uuid4(), uuid.uuid4()
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=headers)

    def push(action: str, base: int, payload: dict) -> dict:
        res = client.post("/api/v1/sync/batch", headers=headers, json={
            "batch_id": str(uuid.uuid4()), "schema_version": 1, "items": [{
                "queue_item_id": str(uuid.uuid4()), "idempotency_key": str(uuid.uuid4()),
                "action_type": action, "entity_type": "animal", "entity_id": str(aid),
                "base_version": base, "created_at": "2026-12-10T10:00:00Z", "payload": payload,
            }]})
        return res.json()["results"][0]

    mine = {"household_id": str(hid), "species": "cattle", "gov_tag_id": "PG9"}
    assert push("animal.upsert", 0, mine)["status"] == "accepted"
    assert push("animal.delete", 1, {})["status"] == "accepted"
    assert push("animal.upsert", 2, mine)["error_code"] == "ANIMAL_DELETED"
    pulled = client.get(f"/api/v1/sync/households/{hid}/records", headers=headers).json()
    assert pulled["animals"][0]["deleted_at"] is not None
    app.dependency_overrides.clear()


def test_every_household_reference_is_a_real_household(pg_engine: Engine) -> None:
    with Session(pg_engine) as db:
        db.add(Animal(animal_id=uuid.uuid4(), household_id=uuid.uuid4(), species="cattle"))
        with pytest.raises(IntegrityError):
            db.flush()


def test_first_synced_animal_creates_its_household(pg_engine: Engine) -> None:
    app = create_app()
    factory = sessionmaker(bind=pg_engine, expire_on_commit=False)

    def _db() -> Generator[Session, None, None]:
        with factory() as session:
            yield session

    app.dependency_overrides[get_db] = _db
    household_id, animal_id = uuid.uuid4(), uuid.uuid4()
    batch = {
        "batch_id": str(uuid.uuid4()),
        "schema_version": 1,
        "items": [
            {
                "queue_item_id": str(uuid.uuid4()),
                "idempotency_key": str(uuid.uuid4()),
                "action_type": "animal.upsert",
                "entity_type": "animal",
                "entity_id": str(animal_id),
                "payload": {"household_id": str(household_id), "species": "cattle"},
                "created_at": "2026-12-14T10:00:00Z",
                "base_version": 0,
            }
        ],
    }
    result = TestClient(app).post("/api/v1/sync/batch", json=batch).json()["results"][0]
    assert result["status"] == "accepted"
    with factory() as db:
        assert db.get(Household, household_id) is not None


def test_households_migration_keeps_existing_rows(pg_engine: Engine) -> None:
    """Data written before households existed must survive the upgrade."""
    url = pg_engine.url.render_as_string(hide_password=False)

    def alembic(*args: str) -> None:
        done = subprocess.run(
            [sys.executable, "-m", "alembic", *args],
            cwd=BACKEND_DIR,
            env={**os.environ, "DATABASE_URL": url},
            capture_output=True,
            text=True,
        )
        assert done.returncode == 0, done.stderr

    alembic("downgrade", "20261210_0019")
    household_id = uuid.uuid4()
    with pg_engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO animals (animal_id, household_id, species, version,"
                " created_at, updated_at) VALUES (:a, :h, 'cattle', 1, now(), now())"
            ),
            {"a": uuid.uuid4(), "h": household_id},
        )
    alembic("upgrade", "head")
    with Session(pg_engine) as db:
        assert db.get(Household, household_id) is not None


def test_demo_data_seeds_resets_and_moves_past_a_silent_vet_on_postgres(pg_engine: Engine) -> None:
    """The whole demo against real foreign keys, PostGIS vet search and the one-run index."""
    from sqlalchemy import select

    from app.models.agent_run import AgentRun
    from app.services import seed_demo as demo

    with sessionmaker(bind=pg_engine, expire_on_commit=False)() as db:
        demo.reset_demo(db)  # also the first seed
        assert demo.seed_demo(db) == 0
        assert demo.vet_does_not_answer(db) == 1
        run = db.scalar(select(AgentRun).where(AgentRun.case_id.in_(demo.DEMO_CASE_IDS),
                                               AgentRun.retry_count == 1))
        assert run is not None
        tried = [v["vet_id"] for v in run.context["vet_candidates"]["vets"]]
        assert len(set(tried)) == len(tried) and len(tried) > 1
        demo.reset_demo(db)
        demo.reset_demo(db)
        assert demo.seed_demo(db) == 0


def test_roles_tables_unique_scope_and_platform_check_on_postgres(pg_engine: Engine) -> None:
    from sqlalchemy import select

    from app.core.config import Settings
    from app.models.auth import User
    from app.models.role import Cooperative, RoleAudit, UserRole
    from app.services import roles as roles_service

    assert {"user_roles", "role_audit", "cooperatives"} <= set(inspect(pg_engine).get_table_names())
    factory = sessionmaker(bind=pg_engine, autoflush=False, expire_on_commit=False)
    tag = uuid.uuid4().hex[:8]
    with factory() as db:
        person = User(phone=f"+9100{tag}")
        operator = User(phone=f"+9101{tag}")
        coop = Cooperative(name=f"DEMO Coop {tag}", district="Demo")
        db.add_all([person, operator, coop])
        db.commit()
        settings = Settings(app_env="test", require_auth=True)

        # nobody holds the role yet and sign-in is required: closed
        with pytest.raises(roles_service.AccessDenied) as closed:
            roles_service.authorize_platform_role(db, person, settings, "operator")
        assert closed.value.status_code == 403

        roles_service.grant_role(db, operator, "operator", actor=None, source="test")
        assert roles_service.authorize_platform_role(db, operator, settings, "operator") is operator
        with pytest.raises(roles_service.AccessDenied):
            roles_service.authorize_platform_role(db, person, settings, "operator")

        # a role asked for is pending, then active once decided; the scope is kept apart
        scoped = roles_service.request_role(
            db, person, "cooperative_staff", scope_id=coop.cooperative_id, scope_type="cooperative"
        )
        assert scoped.status == "pending"
        roles_service.decide_role(db, scoped.role_id, approve=True, actor=operator)
        assert roles_service.active_roles(db, person.user_id) == {"cooperative_staff"}

        # the database refuses the same role in the same scope twice
        db.add(UserRole(user_id=person.user_id, role="cooperative_staff", status="active",
                        scope_id=coop.cooperative_id, scope_key=str(coop.cooperative_id),
                        source="test"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        history = db.scalars(
            select(RoleAudit.action).where(RoleAudit.target_user_id == person.user_id)
            .order_by(RoleAudit.at)
        ).all()
        assert list(history) == ["requested", "approved"]

        # deleting the user removes their roles but keeps the audit history
        db.delete(person)
        db.commit()
        assert db.scalars(select(UserRole).where(UserRole.user_id == person.user_id)).all() == []
        assert db.scalars(
            select(RoleAudit).where(RoleAudit.target_user_id == person.user_id)
        ).all()
        db.delete(operator)
        db.delete(coop)
        db.commit()


def test_vet_inbox_and_notes_follow_the_case_on_postgres(pg_engine: Engine) -> None:
    """A vet the urgent demo case was sent to sees it and can record a note; another vet
    cannot; the family can read the note. Real foreign keys and the real vets table."""
    from sqlalchemy import select

    from app.core.config import Settings, get_settings
    from app.models.vet import Vet
    from app.models.vet_contact import VetContactAttempt
    from app.services import seed_demo as demo

    app, client, factory = _pg_client(pg_engine)
    digits = str(uuid.uuid4().int)[:8]  # phone numbers are digits only
    operator_phone = f"+9102{digits}"
    app.dependency_overrides[get_settings] = lambda: Settings(
        app_env="test", operator_phones=operator_phone
    )

    def sign_in(phone: str) -> dict[str, str]:
        from app.core.security import otp_request_limiter

        otp_request_limiter.reset()  # this test signs in more than the per-address limit
        code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
        tok = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
        return {"Authorization": f"Bearer {tok['token']}"}

    with factory() as db:
        demo.reset_demo(db)
        db.execute(update(Vet).values(user_id=None))  # the demo vet is linked too; start clean
        db.commit()
        from app.models.agent_run import AgentRun

        attempt = db.scalars(
            select(VetContactAttempt)
            .join(AgentRun, AgentRun.run_id == VetContactAttempt.run_id)
            .where(AgentRun.case_id.in_(demo.DEMO_CASE_IDS), VetContactAttempt.vet_id.is_not(None))
            .order_by(VetContactAttempt.started_at)
        ).first()
        assert attempt is not None and attempt.vet_id is not None
        other_vet = db.scalars(select(Vet.vet_id).where(Vet.vet_id != attempt.vet_id)).first()
        case_id = db.get(AgentRun, attempt.run_id).case_id
        vet_id = attempt.vet_id

    admin = sign_in(operator_phone)
    details = {"council_reg_no": "DEMO-1", "clinic_name": "DEMO Clinic", "clinic_place": "Demo"}

    def make_vet(phone: str, directory_id) -> dict[str, str]:
        headers = sign_in(phone)
        role = client.post("/api/v1/roles/requests", headers=headers, json={
            "role": "vet", "details": details, "accepted_notice": True}).json()
        res = client.post(f"/api/v1/roles/{role['role_id']}/decision", headers=admin,
                          json={"approve": True, "vet_id": str(directory_id)})
        assert res.status_code == 200, res.text
        return headers

    tag = digits
    asked = make_vet(f"+9103{tag}", vet_id)
    not_asked = make_vet(f"+9104{tag}", other_vet)
    inbox = client.get("/api/v1/vet/inbox", headers=asked).json()
    assert any(i["case_id"] == str(case_id) and i["simulated"] for i in inbox)
    assert all(i["summary"]["location"] is None for i in inbox)
    assert client.get("/api/v1/vet/inbox", headers=not_asked).json() == []

    note = {"kind": "treatment", "text": "DEMO: fictional note recorded by a fictional vet."}
    url = f"/api/v1/cases/{case_id}/vet-notes"
    assert client.post(url, headers=not_asked, json=note).status_code == 403
    written = client.post(url, headers=asked, json=note)
    assert written.status_code == 201 and written.json()["recorded_by"].startswith("Recorded by")
    family = sign_in(demo.PRESENTER_PHONE)
    seen = client.get(url, headers=family).json()
    assert [n["text"] for n in seen] == [note["text"]]
    assert client.get(url, headers=sign_in(f"+9105{tag}")).status_code == 403

    # the directory entry cannot be linked to a second person
    extra = sign_in(f"+9106{tag}")
    again = client.post("/api/v1/roles/requests", headers=extra, json={
        "role": "vet", "details": details, "accepted_notice": True}).json()
    res = client.post(f"/api/v1/roles/{again['role_id']}/decision", headers=admin,
                      json={"approve": True, "vet_id": str(vet_id)})
    assert res.status_code == 400
    with factory() as db:
        demo.reset_demo(db)
