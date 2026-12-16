import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.animal_records import BreedingRecord, HealthEvent, VaccinationRecord
from app.models.approval import Approval
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.record_change import RecordChange
from app.models.role import RoleAudit, UserRole, VetNote
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.models.transport import TransportOffer, TransportRequest
from app.models.vet_contact import VetContactAttempt

TABLES = (
    UserRole, RoleAudit,
    Household, Animal, Case, AgentRun, VetContactAttempt, Approval, User, HouseholdMember,
    OtpChallenge, AuthSession, Consent, SyncIdempotencyRecord, SyncConflict, RecordChange,
    VaccinationRecord, BreedingRecord, HealthEvent, VetNote, TransportRequest, TransportOffer,
)
VET_A, VET_B = uuid.uuid4(), uuid.uuid4()


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 't.db'}", connect_args={"check_same_thread": False}
    )
    for model in TABLES:
        model.__table__.create(bind=engine)
    with engine.begin() as conn:
        # The real table has a PostGIS column; only the names are read here.
        conn.execute(text("CREATE TABLE vets (vet_id CHAR(32) PRIMARY KEY, "
                          "name VARCHAR, user_id CHAR(32))"))
        for vet, name in ((VET_A, "Dr. A (SIMULATED)"), (VET_B, "Dr. B (SIMULATED)")):
            conn.execute(text("INSERT INTO vets (vet_id, name) VALUES (:i, :n)"),
                         {"i": vet.hex, "n": name})
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def override() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override
    aid, cid = uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=uuid.uuid4(), species="cattle"))
        db.flush()
        db.add(Case(case_id=cid, animal_id=aid, farmer_observations="Not eating",
                    triage_metadata={"urgency": "monitor", "rule_version": "x"}))
        db.commit()
    yield TestClient(app), factory, str(aid), str(cid)
    engine.dispose()


def _ask(client: TestClient, case_id: str, **extra) -> dict:
    body = {
        "case_id": case_id,
        "objective": "Send case details to the vet",
        "requested_action_type": "vet_request_send",
        "involves_personal_data": True,
        "vet_id": str(VET_A),
        **extra,
    }
    res = client.post("/api/v1/agent/runs", json=body)
    assert res.status_code == 201, res.text
    return res.json()


def _timeline(client: TestClient, case_id: str) -> dict:
    res = client.get(f"/api/v1/cases/{case_id}/timeline")
    assert res.status_code == 200, res.text
    return res.json()


def _kinds(timeline: dict) -> list[str]:
    return [e["kind"] for e in timeline["events"]]


def test_request_waits_for_approval_then_is_sent_only_as_simulated(env) -> None:
    client, _, _, cid = env
    assert _timeline(client, cid)["state"] == "none"
    run = _ask(client, cid)
    waiting = _timeline(client, cid)
    assert waiting["state"] == "approval_pending"
    assert _kinds(waiting) == ["recorded", "requested", "approval_pending"]
    assert waiting["events"][1]["vet_name"] == "Dr. A (SIMULATED)"
    base = f"/api/v1/agent/runs/{run['run_id']}"
    assert client.post(f"{base}/execute").status_code == 409  # not before approval

    action = waiting["action_id"]
    client.post(f"{base}/approval",
                json={"action_id": action, "approved": True, "approver_label": "Lakshmi"})
    assert _timeline(client, cid)["state"] == "approved_not_sent"
    assert client.post(f"{base}/execute").status_code == 200
    done = _timeline(client, cid)
    assert done["state"] == "sent_simulated"
    assert _kinds(done)[-2:] == ["approved", "sent_simulated"]
    assert done["events"][-2]["by"] == "Lakshmi" and done["events"][-2]["verified"] is False
    assert done["events"][-1]["simulated"] is True


def test_changing_the_recipient_after_approval_blocks_sending(env) -> None:
    client, factory, _, cid = env
    run = _ask(client, cid)
    base = f"/api/v1/agent/runs/{run['run_id']}"
    action = run["planned_action"]["action_id"]
    client.post(f"{base}/approval",
                json={"action_id": action, "approved": True, "approver_label": "L"})
    with factory() as db:
        row = db.get(AgentRun, uuid.UUID(run["run_id"]))
        row.planned_action = {**row.planned_action, "vet_id": str(VET_B)}
        db.commit()
    assert client.post(f"{base}/execute").status_code == 409


def test_urgent_case_asks_the_chosen_vet_and_shows_a_missing_reply(env) -> None:
    client, _, _, cid = env
    run = _ask(client, cid, urgent_warning_signs=True, retry_limit=0)
    waiting = _timeline(client, cid)
    assert waiting["state"] == "awaiting_vet"
    assert waiting["events"][-1] == {
        "at": waiting["events"][-1]["at"], "kind": "vet_asked",
        "vet_name": "Dr. A (SIMULATED)", "by": None, "verified": None, "simulated": True,
            "text": None,
    }
    client.post(f"/api/v1/agent/runs/{run['run_id']}/external-response",
                json={"action_id": waiting["action_id"], "response": "no_response"})
    ended = _timeline(client, cid)
    assert ended["state"] == "call_yourself"
    assert _kinds(ended)[-2:] == ["no_reply", "call_yourself"]


def test_unknown_vet_is_refused(env) -> None:
    client, _, _, cid = env
    res = client.post("/api/v1/agent/runs", json={
        "case_id": cid, "objective": "x", "requested_action_type": "vet_request_send",
        "vet_id": str(uuid.uuid4())})
    assert res.status_code == 404


def test_closing_a_case_stops_the_request_and_keeps_its_checklist(env) -> None:
    client, factory, aid, cid = env
    run = _ask(client, cid)
    item = {
        "queue_item_id": str(uuid.uuid4()), "idempotency_key": str(uuid.uuid4()),
        "action_type": "case.upsert", "entity_type": "case", "entity_id": cid,
        "base_version": 1, "created_at": "2026-12-14T10:00:00Z",
        "payload": {"animal_id": aid, "farmer_observations": "Not eating", "status": "closed"},
    }
    batch = {"batch_id": str(uuid.uuid4()), "schema_version": 1, "items": [item]}
    result = client.post("/api/v1/sync/batch", json=batch).json()["results"][0]
    assert result["status"] == "accepted"

    closed = _timeline(client, cid)
    assert closed["state"] == "closed"
    assert _kinds(closed)[-2:] == ["stopped", "closed"]
    res = client.post(f"/api/v1/agent/runs/{run['run_id']}/approval", json={
        "action_id": closed["action_id"], "approved": True, "approver_label": "L"})
    assert res.status_code == 409
    assert client.post("/api/v1/agent/runs", json={
        "case_id": cid, "objective": "x",
        "requested_action_type": "vet_request_send"}).status_code == 409
    with factory() as db:
        assert db.get(Case, uuid.UUID(cid)).triage_metadata["rule_version"] == "x"


def test_the_asked_vet_answers_and_the_family_sees_notes_and_the_vehicle(env) -> None:
    client, factory, _, cid = env
    _ask(client, cid, urgent_warning_signs=True, vet_id=str(VET_A))
    phone = "+919800000001"
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    vet = {"Authorization": f"Bearer {token['token']}"}
    with factory() as db:
        user = db.scalars(select(User).where(User.phone == phone)).one()
        db.add(UserRole(user_id=user.user_id, role="vet", status="active", source="operator"))
        db.execute(text("UPDATE vets SET user_id = :u WHERE vet_id = :v"),
                   {"u": user.user_id.hex, "v": VET_A.hex})
        case = db.get(Case, uuid.UUID(cid))
        animal = db.get(Animal, case.animal_id)
        db.add(VetNote(case_id=case.case_id, vet_user_id=user.user_id, kind="follow_up",
                       text="DEMO note"))
        db.add(TransportRequest(
            household_id=animal.household_id, animal_count=1, pickup_label="x", pickup_lat=0,
            pickup_lon=0, contact_phone="+910000000001", status="on_the_way",
        ))
        db.commit()
    res = client.get("/api/v1/vet/inbox", headers=vet)
    assert res.status_code == 200, res.text
    [item] = res.json()
    assert item["can_answer"] is True
    url = f"/api/v1/vet/requests/{item['run_id']}/answer"
    assert client.post(url, headers=vet, json={"accept": True}).status_code == 204
    assert client.post(url, headers=vet, json={"accept": True}).status_code == 409

    events = client.get(f"/api/v1/cases/{cid}/timeline").json()["events"]
    kinds = [e["kind"] for e in events]
    assert {"vet_asked", "vet_accepted", "vet_note", "trip_asked", "trip_on_the_way"} <= set(kinds)
    assert [e["text"] for e in events if e["kind"] == "vet_note"] == ["DEMO note"]
