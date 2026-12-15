import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.agents import (
    AgentState,
    AgentTransitionError,
    validate_transition,
)
from app.db.session import get_db
from app.main import create_app
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.approval import Approval
from app.models.case import Case
from app.models.household import Household
from app.models.role import RoleAudit, UserRole
from app.models.vet_contact import VetContactAttempt


@pytest.fixture()
def agent_env(tmp_path: Path):
    db_file = tmp_path / "test_agent.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Household.__table__.create(bind=engine)
    for tbl in (Animal.__table__, Case.__table__, AgentRun.__table__, Approval.__table__,
                VetContactAttempt.__table__, UserRole.__table__, RoleAudit.__table__):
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

    animal_id = uuid.uuid4()
    case_id = uuid.uuid4()
    with TestingSessionLocal() as db:
        db.add(
            Animal(
                animal_id=animal_id,
                household_id=uuid.uuid4(),
                species="cattle",
                name_or_label="Gauri",
            )
        )
        db.flush()
        db.add(
            Case(
                case_id=case_id,
                animal_id=animal_id,
                status="open",
                farmer_observations="Refusing feed since morning",
                family_approval_status="not_required",
            )
        )
        db.commit()

    yield client, TestingSessionLocal, str(case_id), str(animal_id)

    app.dependency_overrides.clear()
    engine.dispose()


def test_valid_state_transitions() -> None:
    assert validate_transition(AgentState.UNDERSTAND, AgentState.PLAN) == AgentState.PLAN
    assert (
        validate_transition(AgentState.PLAN, AgentState.WAITING_FOR_APPROVAL)
        == AgentState.WAITING_FOR_APPROVAL
    )
    assert (
        validate_transition(AgentState.WAITING_FOR_APPROVAL, AgentState.ACT)
        == AgentState.ACT
    )
    assert validate_transition(AgentState.ACT, AgentState.CHECK) == AgentState.CHECK
    assert validate_transition(AgentState.CHECK, AgentState.COMPLETED) == AgentState.COMPLETED


def test_invalid_state_transitions_and_terminal_states() -> None:
    with pytest.raises(AgentTransitionError):
        validate_transition(AgentState.UNDERSTAND, AgentState.ACT)

    for terminal in (
        AgentState.COMPLETED,
        AgentState.ESCALATED,
        AgentState.FAILED,
    ):
        with pytest.raises(AgentTransitionError):
            validate_transition(terminal, AgentState.PLAN)


def test_start_run_for_existing_case_and_persist_retrieve(agent_env) -> None:
    client, _, case_id, animal_id = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Prepare case summary for review",
            "requested_action_type": "prepare_case_summary",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["case_id"] == case_id
    assert data["animal_id"] == animal_id
    assert data["current_state"] == "ACT"
    assert data["planned_action"]["is_simulated"] is True

    fetched = client.get(f"/api/v1/agent/runs/{data['run_id']}")
    assert fetched.status_code == 200
    assert fetched.json()["run_id"] == data["run_id"]


def test_missing_case_returns_404(agent_env) -> None:
    client, _, _, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": str(uuid.uuid4()),
            "objective": "Check missing case",
            "requested_action_type": "prepare_case_summary",
        },
    )
    assert res.status_code == 404


def test_approval_required_action_and_unapproved_execution_blocked(
    agent_env,
) -> None:
    client, _, case_id, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Draft and submit insurance claim",
            "requested_action_type": "insurance_claim_submit",
            "involves_money": True,
            "involves_legal_commitment": True,
        },
    )
    assert res.status_code == 201
    run = res.json()
    assert run["current_state"] == "WAITING_FOR_APPROVAL"
    assert run["approval_required"] is True
    assert run["approval_status"] == "pending"

    action_id = run["planned_action"]["action_id"]

    # Unapproved action cannot execute
    blocked = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/outcome",
        json={"action_id": action_id, "outcome": "success"},
    )
    assert blocked.status_code == 409

    # Approval with wrong action_id is rejected
    wrong_approval = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/approval",
        json={
            "action_id": "unrelated-action-id",
            "approved": True,
            "approver_label": "Test Family",
        },
    )
    assert wrong_approval.status_code == 409

    # Approval for specific action_id authorizes ACT
    approved = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/approval",
        json={"action_id": action_id, "approved": True, "approver_label": "Test Family"},
    )
    assert approved.status_code == 200
    assert approved.json()["current_state"] == "ACT"
    assert approved.json()["approved_action_id"] == action_id


def test_rejection_of_approval_moves_to_failed(agent_env) -> None:
    client, _, case_id, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Share farmer phone number with external party",
            "requested_action_type": "personal_data_share",
            "involves_personal_data": True,
        },
    )
    run = res.json()
    action_id = run["planned_action"]["action_id"]

    rejected = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/approval",
        json={
            "action_id": action_id,
            "approved": False,
            "approver_label": "Test Family",
            "reason": "Family declined sharing",
        },
    )
    assert rejected.status_code == 200
    data = rejected.json()
    assert data["current_state"] == "FAILED"
    assert data["approval_status"] == "rejected"
    assert data["executed_action_ids"] == []


def test_urgent_warning_signs_trigger_veterinary_escalation(agent_env) -> None:
    client, _, case_id, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Animal collapsed with severe breathing distress",
            "requested_action_type": "triage_check",
            "urgent_warning_signs": True,
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["current_state"] == "WAITING_FOR_EXTERNAL_RESPONSE"
    assert data["external_response_status"] == "awaiting_vet"
    assert data["planned_action"]["action_type"] == "vet_escalation_prepare"
    assert data["planned_action"]["is_simulated"] is True


def test_prohibited_diagnosis_and_prescription_rejected(agent_env) -> None:
    client, _, case_id, _ = agent_env
    for bad_type, bad_obj in (
        ("diagnose_disease", "Diagnose the illness"),
        ("prescribe_medicine", "Prescribe antibiotics and dosage"),
    ):
        res = client.post(
            "/api/v1/agent/runs",
            json={
                "case_id": case_id,
                "objective": bad_obj,
                "requested_action_type": bad_type,
            },
        )
        assert res.status_code == 400
        assert "never diagnose or prescribe" in res.json()["detail"].lower()


def test_successful_action_completion_and_duplicate_prevention(agent_env) -> None:
    client, _, case_id, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Prepare case summary",
            "requested_action_type": "prepare_case_summary",
        },
    )
    run = res.json()
    action_id = run["planned_action"]["action_id"]

    done = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/outcome",
        json={"action_id": action_id, "outcome": "success"},
    )
    assert done.status_code == 200
    assert done.json()["current_state"] == "COMPLETED"
    assert action_id in done.json()["executed_action_ids"]

    # Duplicate / retry of completed action is rejected
    dup = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/outcome",
        json={"action_id": action_id, "outcome": "success"},
    )
    assert dup.status_code == 409


def test_retryable_failure_preserves_action_id_and_escalates_at_limit(
    agent_env,
) -> None:
    client, _, case_id, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={
            "case_id": case_id,
            "objective": "Prepare vet dispatch",
            "requested_action_type": "vet_dispatch_simulated",
            "retry_limit": 1,
        },
    )
    run = res.json()
    action_id = run["planned_action"]["action_id"]

    # First retryable failure -> retries with same action_id
    r1 = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/outcome",
        json={
            "action_id": action_id,
            "outcome": "failure",
            "retryable": True,
            "error_message": "Vet no-response timeout (SIMULATED)",
        },
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["current_state"] == "ACT"
    assert d1["retry_count"] == 1
    assert d1["planned_action"]["action_id"] == action_id

    # Second retryable failure -> retry limit reached -> ESCALATED
    r2 = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/outcome",
        json={
            "action_id": action_id,
            "outcome": "failure",
            "retryable": True,
            "error_message": "Retry limit exceeded",
        },
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["current_state"] == "ESCALATED"
    assert d2["retry_count"] == 1


# --- Phase 6 additions -------------------------------------------------------


def _start(client, case_id: str, **overrides) -> dict:
    body = {
        "case_id": case_id,
        "objective": "Prepare vet dispatch",
        "requested_action_type": "vet_dispatch_simulated",
        **overrides,
    }
    res = client.post("/api/v1/agent/runs", json=body)
    assert res.status_code == 201, res.text
    return res.json()


def _respond(client, run: dict, response: str):
    return client.post(
        f"/api/v1/agent/runs/{run['run_id']}/external-response",
        json={"action_id": run["planned_action"]["action_id"], "response": response},
    )


@pytest.mark.parametrize(
    "action,objective",
    [
        ("dosage_lookup", "Tell me the dosage"),
        ("medication_dosage", "x"),
        ("triage_check", "Please diagnose the cow"),
        ("triage_check", "Prescribe something for fever"),
        ("triage_check", "What dose of antibiotic?"),
    ],
)
def test_guard_blocks_plain_dosage_and_paraphrases(agent_env, action, objective) -> None:
    client, _, case_id, _ = agent_env
    res = client.post(
        "/api/v1/agent/runs",
        json={"case_id": case_id, "objective": objective, "requested_action_type": action},
    )
    assert res.status_code == 400


def test_guard_does_not_block_harmless_words_containing_terms(agent_env) -> None:
    client, _, case_id, _ = agent_env
    run = _start(client, case_id, objective="Record that the cause is undiagnosed; find a vet")
    assert run["current_state"] == "ACT"


def test_urgency_is_derived_from_case_triage_metadata(agent_env) -> None:
    client, session_factory, case_id, _ = agent_env
    with session_factory() as db:
        case = db.get(Case, uuid.UUID(case_id))
        case.triage_metadata = {"kind": "warning_sign_checklist", "urgency": "urgent"}
        db.commit()
    run = _start(client, case_id)  # no urgent flag supplied by the caller
    assert run["planned_action"]["action_type"] == "vet_escalation_prepare"
    assert run["current_state"] == "WAITING_FOR_EXTERNAL_RESPONSE"


def test_non_urgent_triage_does_not_force_escalation(agent_env) -> None:
    client, session_factory, case_id, _ = agent_env
    with session_factory() as db:
        case = db.get(Case, uuid.UUID(case_id))
        case.triage_metadata = {"urgency": "monitor"}
        db.commit()
    assert _start(client, case_id)["current_state"] == "ACT"


def test_vet_declines_then_next_vet_accepts(agent_env) -> None:
    client, _, case_id, _ = agent_env
    run = _start(client, case_id, urgent_warning_signs=True, retry_limit=2)
    declined = _respond(client, run, "vet_declined").json()
    assert declined["current_state"] == "WAITING_FOR_EXTERNAL_RESPONSE"
    assert declined["retry_count"] == 1
    done = _respond(client, run, "vet_accepted").json()
    assert done["current_state"] == "COMPLETED"
    assert run["planned_action"]["action_id"] in done["executed_action_ids"]
    # Every history entry about the vet action must be labelled simulated.
    assert all(h["is_simulated"] for h in done["action_history"] if h["action_id"])


def test_vet_attempts_exhausted_escalates_to_farmer(agent_env) -> None:
    client, _, case_id, _ = agent_env
    run = _start(client, case_id, urgent_warning_signs=True, retry_limit=1)
    assert _respond(client, run, "no_response").json()["retry_count"] == 1
    final = _respond(client, run, "no_response").json()
    assert final["current_state"] == "ESCALATED"
    assert final["external_response_status"] == "no_vet_available"
    assert "call a vet directly" in final["last_error"]


def test_external_response_rejected_when_not_waiting_or_wrong_action(agent_env) -> None:
    client, _, case_id, _ = agent_env
    plain = _start(client, case_id)  # ACT, not waiting
    assert _respond(client, plain, "vet_accepted").status_code == 409


def test_wrong_action_id_for_vet_response_rejected(agent_env) -> None:
    client, _, case_id, _ = agent_env
    run = _start(client, case_id, urgent_warning_signs=True)
    bad = client.post(
        f"/api/v1/agent/runs/{run['run_id']}/external-response",
        json={"action_id": "not-the-plan", "response": "vet_accepted"},
    )
    assert bad.status_code == 409


def test_second_active_run_for_same_case_is_refused_until_first_finishes(agent_env) -> None:
    client, _, case_id, _ = agent_env
    first = _start(client, case_id)
    dup = client.post(
        "/api/v1/agent/runs",
        json={"case_id": case_id, "objective": "again", "requested_action_type": "x"},
    )
    assert dup.status_code == 409
    client.post(
        f"/api/v1/agent/runs/{first['run_id']}/outcome",
        json={"action_id": first["planned_action"]["action_id"], "outcome": "success"},
    )
    assert _start(client, case_id)["current_state"] == "ACT"


def test_run_survives_restart_and_can_resume(agent_env) -> None:
    client, session_factory, case_id, _ = agent_env
    run = _start(client, case_id, urgent_warning_signs=True)
    # "Restart": a fresh session reads the persisted run and continues it.
    with session_factory() as db:
        stored = db.get(AgentRun, uuid.UUID(run["run_id"]))
        assert stored is not None and stored.current_state == "WAITING_FOR_EXTERNAL_RESPONSE"
    assert _respond(client, run, "vet_accepted").json()["current_state"] == "COMPLETED"


# --- Contact-attempt log (ADR-016 safeguard 3) -------------------------------


def _attempts(client, run: dict) -> list[dict]:
    res = client.get(f"/api/v1/agent/runs/{run['run_id']}/contact-attempts")
    assert res.status_code == 200
    return res.json()


def test_every_vet_contact_attempt_and_outcome_is_recorded(agent_env) -> None:
    client, _, case_id, _ = agent_env
    run = _start(client, case_id, urgent_warning_signs=True, retry_limit=2)
    first = _attempts(client, run)
    assert [(a["attempt_number"], a["outcome"]) for a in first] == [(1, "pending")]
    assert first[0]["is_simulated"] is True and first[0]["finished_at"] is None

    _respond(client, run, "no_response")
    _respond(client, run, "vet_declined")
    done = _respond(client, run, "vet_accepted")
    assert done.json()["current_state"] == "COMPLETED"
    rows = _attempts(client, run)
    assert [(a["attempt_number"], a["outcome"]) for a in rows] == [
        (1, "no_response"), (2, "vet_declined"), (3, "vet_accepted")]
    assert all(a["finished_at"] and a["is_simulated"] for a in rows)


def test_exhausted_attempts_are_all_logged_and_run_hands_back_to_farmer(agent_env) -> None:
    client, _, case_id, _ = agent_env
    run = _start(client, case_id, urgent_warning_signs=True, retry_limit=1)
    _respond(client, run, "no_response")
    last = _respond(client, run, "no_response")
    assert last.json()["current_state"] == "ESCALATED"
    assert [a["outcome"] for a in _attempts(client, run)] == ["no_response", "no_response"]
    assert all(a["outcome"] != "pending" for a in _attempts(client, run))


def test_non_urgent_run_has_no_vet_contact_attempts(agent_env) -> None:
    client, factory, case_id, _ = agent_env
    with factory() as db:
        db.query(Case).update({"triage_metadata": None})
        db.commit()
    run = _start(client, case_id)
    assert _attempts(client, run) == []


def test_contact_attempts_for_unknown_run_is_404(agent_env) -> None:
    client, *_ = agent_env
    res = client.get(f"/api/v1/agent/runs/{uuid.uuid4()}/contact-attempts")
    assert res.status_code == 404
