import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import create_app
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.approval import Approval
from app.models.case import Case
from app.models.claim import Claim
from app.models.household import Household
from app.models.role import RoleAudit, UserRole
from app.models.vet_contact import VetContactAttempt


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'ac.db'}", connect_args={"check_same_thread": False}
    )
    Household.__table__.create(bind=engine)
    for tbl in (
        Animal.__table__, Case.__table__, AgentRun.__table__, Approval.__table__, Claim.__table__,
        VetContactAttempt.__table__, UserRole.__table__, RoleAudit.__table__
    ):
        tbl.create(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def override() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override
    animal_id, case_id = uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=animal_id, household_id=uuid.uuid4(), species="cattle",
                      name_or_label="Gauri", gov_tag_id="KA001"))
        db.flush()
        db.add(Case(case_id=case_id, animal_id=animal_id, farmer_observations="Cannot stand",
                    triage_metadata={"urgency": "urgent"}))
        db.commit()
    yield TestClient(app), factory, str(case_id)
    engine.dispose()


FAMILY = {
    "insurer_name": "Demo Insurer",
    "policy_number": "POL-123",
    "incident_date": "2026-12-08",
    "incident_description": "Animal collapsed and could not stand.",
}


def _draft(client, case_id) -> dict:
    res = client.post("/api/v1/claims", json={"case_id": case_id})
    assert res.status_code == 201, res.text
    return res.json()


def _decide(client, cid, approved: bool, who: str, reason: str | None = None):
    body = {"approved": approved, "approver_label": who}
    if reason:
        body["reason"] = reason
    return client.post(f"/api/v1/claims/{cid}/approval", json=body)


def _agent_run_needing_approval(client, case_id) -> dict:
    res = client.post(
        "/api/v1/agent/runs",
        json={"case_id": case_id, "objective": "Prepare insurance claim",
              "requested_action_type": "claim_prepare", "involves_personal_data": True},
    )
    assert res.status_code == 201, res.text
    return res.json()


# ---- claims -----------------------------------------------------------------

def test_draft_is_built_from_case_and_animal_and_labelled(env) -> None:
    client, _, case_id = env
    claim = _draft(client, case_id)
    assert claim["is_draft"] is True and claim["status"] == "draft"
    assert claim["payload"]["animal"]["gov_tag_id"] == "KA001"
    assert claim["payload"]["case"]["triage_urgency"] == "urgent"
    assert "DRAFT" in claim["notice"]
    assert set(claim["missing_fields"]) == set(FAMILY)


def test_asking_twice_opens_the_same_draft(env) -> None:
    client, _, case_id = env
    assert _draft(client, case_id)["claim_id"] == _draft(client, case_id)["claim_id"]


def test_draft_for_missing_case_is_404(env) -> None:
    client, _, _ = env
    assert client.post("/api/v1/claims", json={"case_id": str(uuid.uuid4())}).status_code == 404


def test_untagged_animal_is_listed_as_missing_tag(env) -> None:
    client, factory, case_id = env
    with factory() as db:
        db.query(Animal).update({"gov_tag_id": None})
        db.commit()
    assert "animal.gov_tag_id" in _draft(client, case_id)["missing_fields"]


def test_only_known_family_fields_are_editable(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    ok = client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    assert ok.status_code == 200 and ok.json()["missing_fields"] == []
    # Unknown fields (e.g. trying to overwrite the animal block) are ignored, never stored.
    ignored = client.patch(
        f"/api/v1/claims/{cid}", json={"payload": {"animal": {"gov_tag_id": "HACKED"}}}
    )
    assert ignored.status_code == 200
    after = client.get(f"/api/v1/claims/{cid}").json()
    assert after["payload"]["animal"]["gov_tag_id"] == "KA001"
    assert after["payload"]["family_input"]["policy_number"] == "POL-123"


def test_cannot_submit_without_approval_even_when_complete(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    res = client.post(f"/api/v1/claims/{cid}/submit-simulated")
    assert res.status_code == 409 and "approve" in res.json()["detail"].lower()
    assert client.get(f"/api/v1/claims/{cid}").json()["status"] == "draft"


def test_cannot_approve_an_incomplete_claim(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    res = _decide(client, cid, True, "Asha")
    assert res.status_code == 409 and "Fill in" in res.json()["detail"]


def test_rejection_blocks_submission(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    _decide(client, cid, False, "Asha")
    assert client.post(f"/api/v1/claims/{cid}/submit-simulated").status_code == 409


def test_approved_claim_submits_as_simulated_only(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    _decide(client, cid, True, "Asha")
    done = client.post(f"/api/v1/claims/{cid}/submit-simulated").json()
    assert done["status"] == "submitted_simulated" and done["is_draft"] is False
    assert done["simulated_reference"].startswith("SIM-")
    assert "SIMULATED" in done["notice"] and "Nothing was sent" in done["notice"]
    # Finished claims cannot be edited, re-approved or re-submitted.
    assert client.patch(f"/api/v1/claims/{cid}", json={"policy_number": "X"}).status_code == 409
    assert client.post(f"/api/v1/claims/{cid}/submit-simulated").status_code == 409


def test_editing_after_approval_requires_reapproval(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    _decide(client, cid, True, "Asha")
    client.patch(f"/api/v1/claims/{cid}", json={"policy_number": "POL-999"})
    res = client.post(f"/api/v1/claims/{cid}/submit-simulated")
    assert res.status_code == 409 and "approve it again" in res.json()["detail"].lower()
    _decide(client, cid, True, "Asha")
    assert client.post(f"/api/v1/claims/{cid}/submit-simulated").status_code == 200


def test_claim_approval_history_records_every_decision_unverified(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    _decide(client, cid, False, "Ravi", "Not now")
    _decide(client, cid, True, "Asha")
    history = client.get(f"/api/v1/claims/{cid}/approvals").json()
    pairs = [(h["approver_label"], h["approved"]) for h in history]
    assert pairs == [("Ravi", False), ("Asha", True)]
    assert all(h["approver_verified"] is False for h in history)


def test_latest_decision_wins_after_approve_then_reject(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    _decide(client, cid, True, "Asha")
    _decide(client, cid, False, "Ravi")
    assert client.post(f"/api/v1/claims/{cid}/submit-simulated").status_code == 409


# ---- agent approvals --------------------------------------------------------

def test_pending_list_shows_action_and_case_context(env) -> None:
    client, _, case_id = env
    # urgent case would escalate first; clear urgency for this scenario
    _, factory, _ = env
    with factory() as db:
        db.query(Case).update({"triage_metadata": None})
        db.commit()
    run = _agent_run_needing_approval(client, case_id)
    pending = client.get("/api/v1/agent/approvals/pending").json()
    assert len(pending) == 1
    assert pending[0]["action_id"] == run["planned_action"]["action_id"]
    assert pending[0]["case_context"] == "Cannot stand"
    assert pending[0]["is_simulated"] is True


def test_agent_approval_is_recorded_with_hash_and_unverified_identity(env) -> None:
    client, factory, case_id = env
    with factory() as db:
        db.query(Case).update({"triage_metadata": None})
        db.commit()
    run = _agent_run_needing_approval(client, case_id)
    aid = run["planned_action"]["action_id"]
    client.post(f"/api/v1/agent/runs/{run['run_id']}/approval",
                json={"action_id": aid, "approved": True, "approver_label": "Asha"})
    history = client.get(f"/api/v1/agent/runs/{run['run_id']}/approvals").json()
    assert len(history) == 1 and history[0]["approver_label"] == "Asha"
    assert history[0]["approver_verified"] is False
    with factory() as db:
        rec = db.query(Approval).one()
        assert len(rec.action_hash) == 64


def test_action_changed_after_approval_blocks_execution(env) -> None:
    client, factory, case_id = env
    with factory() as db:
        db.query(Case).update({"triage_metadata": None})
        db.commit()
    run = _agent_run_needing_approval(client, case_id)
    aid = run["planned_action"]["action_id"]
    client.post(f"/api/v1/agent/runs/{run['run_id']}/approval",
                json={"action_id": aid, "approved": True, "approver_label": "Asha"})
    with factory() as db:  # someone alters the plan after approval
        stored = db.get(AgentRun, uuid.UUID(run["run_id"]))
        stored.planned_action = {**stored.planned_action, "action_type": "claim_submit_real"}
        db.commit()
    res = client.post(f"/api/v1/agent/runs/{run['run_id']}/outcome",
                      json={"action_id": aid, "outcome": "success"})
    assert res.status_code == 409 and "changed after approval" in res.json()["detail"]


def test_missing_approver_label_is_rejected(env) -> None:
    client, factory, case_id = env
    with factory() as db:
        db.query(Case).update({"triage_metadata": None})
        db.commit()
    run = _agent_run_needing_approval(client, case_id)
    res = client.post(f"/api/v1/agent/runs/{run['run_id']}/approval",
                      json={"action_id": run["planned_action"]["action_id"], "approved": True})
    assert res.status_code == 422


def test_document_checklist_tick_requires_reapproval(env) -> None:
    client, _, case_id = env
    claim = _draft(client, case_id)
    cid = claim["claim_id"]
    docs = client.get(f"/api/v1/claims/{cid}/documents").json()
    assert {d["key"] for d in docs} >= {"ear_tag_photo", "vet_certificate"}
    assert not any(d["provided"] for d in docs)
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    assert _decide(client, cid, True, "Owner").status_code == 200
    ticked = client.put(f"/api/v1/claims/{cid}/documents/vet_certificate", json={"provided": True})
    assert ticked.json()["payload"]["documents"]["vet_certificate"] is True
    # The claim changed after approval: simulated submission must be refused.
    assert client.post(f"/api/v1/claims/{cid}/submit-simulated").status_code == 409
    bad = client.put(f"/api/v1/claims/{cid}/documents/nope", json={"provided": True})
    assert bad.status_code == 404


def test_export_text_and_json_are_marked_draft(env) -> None:
    client, _, case_id = env
    cid = _draft(client, case_id)["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json={"insurer_name": "Demo Insurer"})
    text = client.get(f"/api/v1/claims/{cid}/export")
    assert text.status_code == 200 and "attachment" in text.headers["content-disposition"]
    body = text.text
    assert body.startswith("PASHUMITRA CLAIM DRAFT - NOT SUBMITTED")
    assert "Demo Insurer" in body and "Policy number: MISSING" in body
    assert "not a diagnosis" in body
    js = client.get(f"/api/v1/claims/{cid}/export?format=json").json()
    assert js["is_simulated"] is True and len(js["documents"]) == 5
    assert client.get(f"/api/v1/claims/{cid}/export?format=pdf").status_code == 422
