import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.main import create_app
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.approval import Approval
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.claim import Claim
from app.models.household import Household
from app.models.knowledge import KnowledgeChunk, KnowledgeSource
from app.models.record_change import RecordChange
from app.models.role import RoleAudit, UserRole
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.models.vet_contact import VetContactAttempt

TABLES = (
    UserRole, RoleAudit,
    Animal, Case, AgentRun, Approval, Claim, User, HouseholdMember, OtpChallenge, AuthSession,
    VetContactAttempt, SyncIdempotencyRecord, SyncConflict, RecordChange, KnowledgeSource,
    KnowledgeChunk,
)
FAMILY = {
    "insurer_name": "Demo Insurer", "policy_number": "POL-1", "incident_date": "2026-12-09",
    "incident_description": "Collapsed.",
}


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'auth.db'}", connect_args={"check_same_thread": False}
    )
    Household.__table__.create(bind=engine)
    for model in TABLES:
        model.__table__.create(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def override() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override
    household_id, animal_id, case_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=animal_id, household_id=household_id, species="cattle",
                      name_or_label="Gauri", gov_tag_id="KA001"))
        db.flush()
        db.add(Case(case_id=case_id, animal_id=animal_id, farmer_observations="Cannot stand",
                    triage_metadata={"urgency": "urgent"}))
        db.commit()
    yield TestClient(app), app, factory, str(household_id), str(case_id)
    engine.dispose()


def sign_in(client: TestClient, phone: str, name: str | None = None) -> str:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    res = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code})
    assert res.status_code == 200, res.text
    token = res.json()["token"]
    if name:
        client.post("/api/v1/auth/profile", json={"display_name": name},
                    headers={"Authorization": f"Bearer {token}"})
    return token


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_otp_flow_is_labelled_mock_and_sends_nothing(env) -> None:
    client, *_ = env
    res = client.post("/api/v1/auth/otp/request", json={"phone": "+91 98450 12345"})
    body = res.json()
    assert body["provider"] == "MOCK" and "no SMS" in body["notice"]
    assert len(body["mock_code"]) == 6
    token = sign_in(client, "+919845012345")
    assert client.get("/api/v1/auth/me", headers=auth(token)).json()["phone"] == "+919845012345"


def test_code_is_stored_hashed_only(env) -> None:
    client, _, factory, *_ = env
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"}).json()["mock_code"]
    with factory() as db:
        row = db.query(OtpChallenge).one()
        assert code not in row.code_hash and len(row.code_hash) == 64 and row.provider == "MOCK"


def test_wrong_code_then_lockout(env) -> None:
    client, *_ = env
    client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"})
    for _ in range(5):
        r = client.post("/api/v1/auth/otp/verify", json={"phone": "9845012345", "code": "000000"})
        assert r.status_code == 400
    locked = client.post("/api/v1/auth/otp/verify", json={"phone": "9845012345", "code": "000000"})
    assert locked.status_code == 429


def test_code_cannot_be_reused_and_bad_phone_is_rejected(env) -> None:
    client, *_ = env
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"}).json()["mock_code"]
    ok = {"phone": "9845012345", "code": code}
    assert client.post("/api/v1/auth/otp/verify", json=ok).status_code == 200
    assert client.post("/api/v1/auth/otp/verify", json=ok).status_code == 400
    assert client.post("/api/v1/auth/otp/request", json={"phone": "12345abcde"}).status_code == 400


def test_expired_code_is_refused(env) -> None:
    client, app, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(otp_ttl_seconds=-1)
    code = client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"}).json()["mock_code"]
    res = client.post("/api/v1/auth/otp/verify", json={"phone": "9845012345", "code": code})
    assert res.status_code == 400 and "expired" in res.json()["error"]["message"]


def test_mock_provider_refuses_to_run_in_production(env) -> None:
    client, app, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(app_env="production")
    res = client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"})
    assert res.status_code == 503


def test_unknown_provider_is_unavailable_not_silently_mock(env) -> None:
    client, app, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(otp_provider="sms")
    assert client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"}).status_code == 503


def test_bad_token_is_401_not_anonymous(env) -> None:
    client, *_ = env
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers=auth("nope")).status_code == 401


def test_household_has_one_owner_and_cannot_be_claimed_twice(env) -> None:
    client, _, _, household_id, _ = env
    a = sign_in(client, "9845000001")
    b = sign_in(client, "9845000002")
    first = client.post("/api/v1/auth/households", json={"household_id": household_id},
                        headers=auth(a))
    assert first.status_code == 201 and first.json()["role"] == "owner"
    again = client.post("/api/v1/auth/households", json={"household_id": household_id},
                        headers=auth(b))
    assert again.status_code == 409


def _draft_claim(client, case_id) -> str:
    cid = client.post("/api/v1/claims", json={"case_id": case_id}).json()["claim_id"]
    client.patch(f"/api/v1/claims/{cid}", json=FAMILY)
    return cid


def test_typed_name_approval_stays_unverified(env) -> None:
    client, _, factory, _, case_id = env
    cid = _draft_claim(client, case_id)
    client.post(f"/api/v1/claims/{cid}/approval", json={"approved": True, "approver_label": "Asha"})
    with factory() as db:
        row = db.query(Approval).one()
        assert row.approver_verified is False and row.approver_user_id is None


def test_only_owner_can_approve_and_it_is_marked_verified(env) -> None:
    client, _, factory, household_id, case_id = env
    owner = sign_in(client, "9845000001", "Asha")
    member = sign_in(client, "9845000002", "Ravi")
    client.post("/api/v1/auth/households", json={"household_id": household_id},
                headers=auth(owner))
    cid = _draft_claim(client, case_id)
    body = {"approved": True, "approver_label": "ignored"}
    denied = client.post(f"/api/v1/claims/{cid}/approval", json=body, headers=auth(member))
    assert denied.status_code == 403
    with factory() as db:
        assert db.query(Approval).count() == 0  # a refused attempt records nothing
    ok = client.post(f"/api/v1/claims/{cid}/approval", json=body, headers=auth(owner))
    assert ok.status_code == 200
    with factory() as db:
        row = db.query(Approval).one()
        assert row.approver_verified is True and row.approver_label == "Asha"
        assert row.approver_user_id is not None


def test_agent_approval_requires_household_owner_when_signed_in(env) -> None:
    client, _, factory, household_id, case_id = env
    owner = sign_in(client, "9845000001", "Asha")
    stranger = sign_in(client, "9845000003")
    client.post("/api/v1/auth/households", json={"household_id": household_id},
                headers=auth(owner))
    with factory() as db:  # a non-urgent case goes straight to approval (no vet loop first)
        db.query(Case).update({"triage_metadata": None})
        db.commit()
    run = client.post("/api/v1/agent/runs", json={
        "case_id": case_id, "objective": "Draft and submit insurance claim",
        "requested_action_type": "insurance_claim_submit", "involves_money": True,
        "involves_legal_commitment": True}).json()
    assert run["current_state"] == "WAITING_FOR_APPROVAL"
    path = f"/api/v1/agent/runs/{run['run_id']}/approval"
    body = {"action_id": run["planned_action"]["action_id"], "approved": True,
            "approver_label": "x"}
    assert client.post(path, json=body, headers=auth(stranger)).status_code == 403
    assert client.post(path, json=body, headers=auth(owner)).status_code == 200
    with factory() as db:
        row = db.query(Approval).one()
        assert row.approver_verified is True and row.approver_label == "Asha"


# ---- sync authorization (BL-11.2) -------------------------------------------


def _animal_item(entity_id: str, household_id: str, label: str, base: int = 0) -> dict:
    return {
        "queue_item_id": str(uuid.uuid4()), "idempotency_key": str(uuid.uuid4()),
        "action_type": "animal.upsert", "entity_type": "animal", "entity_id": entity_id,
        "payload": {"household_id": household_id, "species": "cattle", "name_or_label": label},
        "created_at": "2026-12-09T10:00:00Z", "base_version": base,
    }


def _sync(client, items, token: str | None = None):
    headers = auth(token) if token else {}
    return client.post(
        "/api/v1/sync/batch",
        json={"batch_id": str(uuid.uuid4()), "schema_version": 1, "items": items},
        headers=headers,
    )


def test_sync_requires_sign_in_only_when_configured(env) -> None:
    client, app, *_ = env
    item = _animal_item(str(uuid.uuid4()), str(uuid.uuid4()), "A")
    assert _sync(client, [item]).status_code == 200  # default: development, no sign-in
    app.dependency_overrides[get_settings] = lambda: Settings(require_auth=True)
    blocked = _sync(client, [_animal_item(str(uuid.uuid4()), str(uuid.uuid4()), "B")])
    assert blocked.status_code == 401


def test_signed_in_member_can_sync_own_household_but_not_others(env) -> None:
    client, app, factory, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(require_auth=True)
    asha = sign_in(client, "9845000001")
    ravi = sign_in(client, "9845000002")
    asha_home = client.post("/api/v1/auth/households", json={}, headers=auth(asha)).json()[
        "household_id"]
    ravi_home = client.post("/api/v1/auth/households", json={}, headers=auth(ravi)).json()[
        "household_id"]
    mine = str(uuid.uuid4())
    ok = _sync(client, [_animal_item(mine, asha_home, "Mine")], asha).json()["results"][0]
    assert ok["status"] == "accepted"
    # Writing into someone else's household is refused and creates nothing.
    other = str(uuid.uuid4())
    bad = _sync(client, [_animal_item(other, ravi_home, "Sneaky")], asha).json()["results"][0]
    assert (bad["status"], bad["error_code"]) == ("permanent_error", "FORBIDDEN")
    # Moving or editing an existing animal of another household is refused too.
    hijack = _sync(client, [_animal_item(mine, ravi_home, "Moved", 1)], ravi).json()["results"][0]
    assert hijack["error_code"] == "FORBIDDEN"
    with factory() as db:
        assert db.get(Animal, uuid.UUID(other)) is None
        kept = db.get(Animal, uuid.UUID(mine))
        assert kept is not None and str(kept.household_id) == asha_home and kept.version == 1


def test_unclaimed_household_is_refused_for_signed_in_user(env) -> None:
    client, *_ = env
    token = sign_in(client, "9845000001")
    res = _sync(client, [_animal_item(str(uuid.uuid4()), str(uuid.uuid4()), "X")], token)
    assert res.json()["results"][0]["error_code"] == "FORBIDDEN"


def test_case_in_another_household_is_refused(env) -> None:
    client, _, _, household_id, case_id = env  # fixture animal belongs to household_id
    stranger = sign_in(client, "9845000009")
    client.post("/api/v1/auth/households", json={}, headers=auth(stranger))
    item = {
        "queue_item_id": str(uuid.uuid4()), "idempotency_key": str(uuid.uuid4()),
        "action_type": "case.upsert", "entity_type": "case", "entity_id": str(uuid.uuid4()),
        "payload": {"animal_id": str(uuid.uuid4()), "farmer_observations": "x"},
        "created_at": "2026-12-09T10:00:00Z", "base_version": 0,
    }
    from app.models.animal import Animal as A

    with env[2]() as db:
        animal_id = db.query(A).first().animal_id
    item["payload"]["animal_id"] = str(animal_id)
    res = _sync(client, [item], stranger).json()["results"][0]
    assert res["error_code"] == "FORBIDDEN"


def test_claims_and_pending_approvals_are_household_scoped(env) -> None:
    client, _, _, household_id, case_id = env
    owner = sign_in(client, "+919845000001")
    client.post("/api/v1/auth/households", json={"household_id": household_id}, headers=auth(owner))
    claim = client.post("/api/v1/claims", json={"case_id": case_id}, headers=auth(owner)).json()
    run = client.post("/api/v1/agent/runs", headers=auth(owner), json={
        "case_id": case_id, "objective": "claim", "requested_action_type": "claim_prepare",
        "involves_money": True,
    })
    assert run.status_code in (201, 409), run.text
    stranger = sign_in(client, "+919845000009")
    cid = claim["claim_id"]
    assert client.get(f"/api/v1/claims/{cid}", headers=auth(stranger)).status_code == 403
    assert client.get(f"/api/v1/claims/{cid}/export", headers=auth(stranger)).status_code == 403
    assert client.patch(f"/api/v1/claims/{cid}", json=FAMILY,
                        headers=auth(stranger)).status_code == 403
    assert client.post("/api/v1/claims", json={"case_id": case_id},
                       headers=auth(stranger)).status_code == 403
    assert client.get("/api/v1/agent/approvals/pending", headers=auth(stranger)).json() == []
    assert client.get(f"/api/v1/claims/{cid}", headers=auth(owner)).status_code == 200
