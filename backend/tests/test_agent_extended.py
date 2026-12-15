import uuid
from collections.abc import Generator
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.agents import expire_stale_vet_attempts
from app.db.session import get_db
from app.main import create_app
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.animal_records import BreedingRecord, HealthEvent, VaccinationRecord
from app.models.approval import Approval
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.claim import Claim
from app.models.consent import Consent
from app.models.household import Household
from app.models.role import RoleAudit, UserRole
from app.models.vet_contact import VetContactAttempt

TABLES = (
    UserRole, RoleAudit,
    Animal,
    Case,
    AgentRun,
    Approval,
    VetContactAttempt,
    VaccinationRecord,
    BreedingRecord,
    HealthEvent,
    Claim,
    User,
    HouseholdMember,
    OtpChallenge,
    AuthSession,
    Consent,
)


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'ax.db'}", connect_args={"check_same_thread": False}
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
    hid, aid, old_cid, cid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="Gauri"))
        db.flush()
        db.add(
            Case(
                case_id=old_cid,
                animal_id=aid,
                farmer_observations="Limping last month",
                created_at=datetime.now(UTC) - timedelta(days=30),
            )
        )
        db.add(Case(case_id=cid, animal_id=aid, farmer_observations="Not eating"))
        db.add(
            VaccinationRecord(
                record_id=uuid.uuid4(),
                animal_id=aid,
                vaccine_name="FMD",
                given_on=date(2026, 6, 1),
                next_due_on=date(2026, 12, 1),
            )
        )
        db.add(
            BreedingRecord(
                record_id=uuid.uuid4(),
                animal_id=aid,
                event_type="insemination",
                event_on=date(2026, 10, 1),
            )
        )
        db.commit()
    yield TestClient(app), factory, hid, str(cid)
    engine.dispose()


def start(client: TestClient, case_id: str, action: str, **extra) -> dict:
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "help",
            "requested_action_type": action,
            **extra,
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_understand_step_captures_case_memory(env) -> None:
    client, _, _, cid = env
    ctx = start(client, cid, "prepare_case_summary")["context"]
    assert ctx["animal"]["name_or_label"] == "Gauri"
    assert ctx["prior_cases"][0]["observations"] == "Limping last month"
    assert ctx["vaccinations"][0]["vaccine_name"] == "FMD"
    assert ctx["breeding"][0]["event_type"] == "insemination"
    assert "Not a diagnosis" in ctx["note"]


def test_registered_executor_runs_and_records_simulated_result(env) -> None:
    client, _, _, cid = env
    run = start(client, cid, "prepare_case_summary")
    assert run["current_state"] == "ACT"
    done = client.post(f"/api/v1/agent/runs/{run['run_id']}/execute").json()
    assert done["current_state"] == "COMPLETED"
    result = done["context"]["results"][run["planned_action"]["action_id"]]
    assert result["is_simulated"] is True
    assert result["summary"]["farmer_observations"] == "Not eating"
    again = client.post(f"/api/v1/agent/runs/{run['run_id']}/execute")
    assert again.status_code == 409


def test_unregistered_action_type_cannot_execute(env) -> None:
    client, _, _, cid = env
    run = start(client, cid, "something_new")
    res = client.post(f"/api/v1/agent/runs/{run['run_id']}/execute")
    assert res.status_code == 422


def test_execute_refuses_before_approval(env) -> None:
    client, _, _, cid = env
    run = start(client, cid, "claim_prepare", involves_personal_data=True)
    assert run["current_state"] == "WAITING_FOR_APPROVAL"
    assert client.post(f"/api/v1/agent/runs/{run['run_id']}/execute").status_code == 409
    client.post(
        f"/api/v1/agent/runs/{run['run_id']}/approval",
        json={
            "action_id": run["planned_action"]["action_id"],
            "approved": True,
            "approver_label": "Owner",
        },
    )
    done = client.post(f"/api/v1/agent/runs/{run['run_id']}/execute").json()
    assert done["current_state"] == "COMPLETED"
    assert done["context"]["results"][run["planned_action"]["action_id"]]["claim_id"]


def test_location_without_consent_is_not_used(env) -> None:
    client, _, _, cid = env
    run = start(
        client,
        cid,
        "vet_dispatch_simulated",
        urgent_warning_signs=True,
        latitude=12.97,
        longitude=77.59,
    )
    cands = run["context"]["vet_candidates"]
    assert cands["location_used"] is False and cands["reason"] == "no_location_consent"


def test_no_response_timeout_moves_to_next_attempt_then_escalates(env) -> None:
    client, factory, _, cid = env
    run = start(client, cid, "vet_dispatch_simulated", urgent_warning_signs=True, retry_limit=1)
    later = datetime.now(UTC) + timedelta(minutes=31)
    with factory() as db:
        assert expire_stale_vet_attempts(db, timeout_minutes=30, now=later) == [
            uuid.UUID(run["run_id"])
        ]
    attempts = client.get(f"/api/v1/agent/runs/{run['run_id']}/contact-attempts").json()
    assert [a["outcome"] for a in attempts] == ["no_response", "pending"]
    with factory() as db:
        assert expire_stale_vet_attempts(db, timeout_minutes=30, now=later + timedelta(hours=1))
    final = client.get(f"/api/v1/agent/runs/{run['run_id']}").json()
    assert final["current_state"] == "ESCALATED"
    with factory() as db:  # nothing pending: nothing to advance
        assert (
            expire_stale_vet_attempts(db, timeout_minutes=30, now=later + timedelta(hours=2)) == []
        )


def test_recent_attempts_are_not_expired(env) -> None:
    client, factory, _, cid = env
    start(client, cid, "vet_dispatch_simulated", urgent_warning_signs=True)
    with factory() as db:
        assert expire_stale_vet_attempts(db, timeout_minutes=30) == []


def _sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {tok['token']}"}


def test_other_household_cannot_read_or_act_on_runs(env) -> None:
    client, _, hid, cid = env
    owner = _sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    run = start(client, cid, "prepare_case_summary")
    stranger = _sign_in(client, "9845000002")
    rid = run["run_id"]
    assert client.get(f"/api/v1/agent/runs/{rid}", headers=stranger).status_code == 403
    assert client.post(f"/api/v1/agent/runs/{rid}/execute", headers=stranger).status_code == 403
    assert (
        client.get(f"/api/v1/agent/runs/{rid}/contact-attempts", headers=stranger).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/agent/runs",
            headers=stranger,
            json={
                "case_id": cid,
                "objective": "x",
                "requested_action_type": "prepare_case_summary",
            },
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/agent/runs/{rid}", headers=owner).status_code == 200
