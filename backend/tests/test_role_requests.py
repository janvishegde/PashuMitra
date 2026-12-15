"""Phase 2: asking for a role, the operator's decision, cooperative scoping."""

import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.role import Cooperative, RoleAudit, UserRole, VetNote
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord

TABLES = (
    Cooperative, Household, Animal, Case, User, HouseholdMember, OtpChallenge, AuthSession,
    Consent, SyncIdempotencyRecord, SyncConflict, UserRole, RoleAudit, VetNote,
)
DRIVER = {"vehicle_type": "Pickup", "capacity_animals": "2", "service_area": "Kalpanapura"}


@pytest.fixture()
def env(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'rr.db'}", connect_args={"check_same_thread": False}
    )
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
    yield TestClient(app), factory
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {token['token']}"}


def operator_settings(client: TestClient, phone: str) -> None:
    client.app.dependency_overrides[get_settings] = lambda: Settings(operator_phones=phone)


def test_forms_come_from_the_server_and_hide_administrator_roles(env) -> None:
    client, _ = env
    headers = sign_in(client, "9845000001")
    body = client.get("/api/v1/roles/forms", headers=headers).json()
    roles = {f["role"] for f in body["forms"]}
    assert {"paravet", "vet", "cooperative_staff", "insurer", "supplier", "driver"} <= roles
    assert not {"operator", "knowledge_admin", "owner"} & roles
    assert body["reserved"] == ["janai_helper"]
    assert body["notice_version"]


def test_a_request_needs_the_notice_valid_details_and_gives_no_access(env) -> None:
    client, factory = env
    me = sign_in(client, "9845000001")
    def post(role: str, details: dict, accepted: bool = True):
        body = {"role": role, "details": details, "accepted_notice": accepted}
        return client.post("/api/v1/roles/requests", headers=me, json=body)

    assert post("driver", DRIVER, accepted=False).status_code == 400
    assert post("driver", {}).status_code == 400
    assert post("driver", {**DRIVER, "aadhaar": "1"}).status_code == 400
    assert post("driver", {**DRIVER, "capacity_animals": "many"}).status_code == 400
    assert post("operator", {}).status_code == 400
    assert post("janai_helper", {}).status_code == 400
    ok = post("driver", DRIVER)
    assert ok.status_code == 201 and ok.json()["status"] == "pending"
    mine = client.get("/api/v1/roles/mine", headers=me).json()
    assert [(r["role"], r["status"]) for r in mine] == [("driver", "pending")]
    with factory() as db:
        row = db.scalars(select(UserRole)).one()
        assert row.consented_at is not None and row.notice_version == "draft-1"


def test_a_medicine_shop_needs_its_licence_number(env) -> None:
    client, _ = env
    me = sign_in(client, "9845000001")
    base = {"business_name": "DEMO Vet Store", "supplier_type": "medicine",
            "shop_area": "Kalpanapura", "phone": "+910000020001"}
    body = {"role": "supplier", "accepted_notice": True}
    assert client.post("/api/v1/roles/requests", headers=me,
                       json={**body, "details": base}).status_code == 400
    licensed = {**base, "licence_no": "DEMO-1"}
    res = client.post("/api/v1/roles/requests", headers=me, json={**body, "details": licensed})
    assert res.status_code == 201


def test_only_an_operator_sees_and_decides_requests(env) -> None:
    client, factory = env
    operator_settings(client, "9845000099")
    person = sign_in(client, "9845000001")
    admin = sign_in(client, "9845000099")
    body = {"role": "driver", "details": DRIVER, "accepted_notice": True}
    created = client.post("/api/v1/roles/requests", headers=person, json=body).json()
    assert client.get("/api/v1/roles/requests", headers=person).status_code == 403
    assert client.post(f"/api/v1/roles/{created['role_id']}/decision", headers=person,
                       json={"approve": True}).status_code == 403
    pending = client.get("/api/v1/roles/requests", headers=admin).json()
    assert [(p["role"], p["phone"]) for p in pending] == [("driver", "9845000001")]
    assert pending[0]["details"]["vehicle_type"] == "Pickup"
    res = client.post(f"/api/v1/roles/{created['role_id']}/decision", headers=admin,
                      json={"approve": True, "note": "checked by phone"})
    assert res.status_code == 200 and res.json()["status"] == "active"
    assert client.post(f"/api/v1/roles/{created['role_id']}/decision", headers=admin,
                       json={"approve": False}).status_code == 409
    actions = [a["action"] for a in client.get("/api/v1/roles/audit", headers=admin).json()]
    assert actions[:2] == ["approved", "requested"]
    assert client.get("/api/v1/roles/audit", headers=person).status_code == 403


def test_rejecting_keeps_the_person_without_access(env) -> None:
    client, _ = env
    operator_settings(client, "9845000099")
    person = sign_in(client, "9845000001")
    admin = sign_in(client, "9845000099")
    body = {"role": "driver", "details": DRIVER, "accepted_notice": True}
    made = client.post("/api/v1/roles/requests", headers=person, json=body).json()
    client.post(f"/api/v1/roles/{made['role_id']}/decision", headers=admin,
                json={"approve": False, "note": "no licence"})
    assert client.get("/api/v1/roles/mine", headers=person).json()[0]["status"] == "rejected"
    assert client.get("/api/v1/roles/requests", headers=admin).json() == []


def test_vet_routes_never_open_even_in_development(env) -> None:
    client, _ = env
    me = sign_in(client, "9845000001")
    assert client.get("/api/v1/vet/inbox", headers=me).status_code == 403
    assert client.post(f"/api/v1/cases/{uuid.uuid4()}/vet-notes", headers=me,
                       json={"kind": "diagnosis", "text": "x"}).status_code == 403


def household_with_animal(client, factory, headers, coop_id=None):
    hid = client.post("/api/v1/auth/households", headers=headers, json={}).json()["household_id"]
    with factory() as db:
        for _ in range(5):
            db.add(Animal(household_id=uuid.UUID(hid), species="cattle", name_or_label="C"))
        db.commit()
    if coop_id:
        res = client.put(f"/api/v1/households/{hid}/cooperative", headers=headers,
                         json={"cooperative_id": coop_id})
        assert res.status_code == 200
    return hid


def test_cooperative_staff_see_only_households_that_chose_their_cooperative(env) -> None:
    client, factory = env
    operator_settings(client, "9845000099")
    admin = sign_in(client, "9845000099")
    mine = client.post("/api/v1/cooperatives", headers=admin,
                       json={"name": "DEMO Dairy Cooperative"}).json()["cooperative_id"]
    other = client.post("/api/v1/cooperatives", headers=admin,
                        json={"name": "DEMO Other Cooperative"}).json()["cooperative_id"]
    owner1 = sign_in(client, "9845000001")
    owner2 = sign_in(client, "9845000002")
    staff = sign_in(client, "9845000003")
    household_with_animal(client, factory, owner1, mine)
    household_with_animal(client, factory, owner2, other)
    assert client.get("/api/v1/cooperatives", headers=owner1).status_code == 200
    made = client.post("/api/v1/roles/requests", headers=staff, json={
        "role": "cooperative_staff", "accepted_notice": True,
        "details": {"cooperative_name": "DEMO Dairy", "district": "Demo", "designation": "Clerk"},
    }).json()
    # approval needs the cooperative
    assert client.post(f"/api/v1/roles/{made['role_id']}/decision", headers=admin,
                       json={"approve": True}).status_code == 400
    assert client.post(f"/api/v1/roles/{made['role_id']}/decision", headers=admin,
                       json={"approve": True, "cooperative_id": mine}).status_code == 200
    summary = client.get("/api/v1/coop/summary", headers=staff).json()
    assert summary["animals_by_species"] == {"cattle": 5}  # one household, not both
    assert client.get("/api/v1/coop/summary", headers=owner1).status_code == 403


def test_only_the_owner_chooses_a_cooperative(env) -> None:
    client, _ = env
    operator_settings(client, "9845000099")
    admin = sign_in(client, "9845000099")
    coop = client.post("/api/v1/cooperatives", headers=admin,
                       json={"name": "DEMO Dairy Cooperative"}).json()["cooperative_id"]
    owner, stranger = sign_in(client, "9845000001"), sign_in(client, "9845000002")
    hid = client.post("/api/v1/auth/households", headers=owner, json={}).json()["household_id"]
    url = f"/api/v1/households/{hid}/cooperative"
    assert client.put(url, headers=stranger, json={"cooperative_id": coop}).status_code == 403
    assert client.put(url, headers=owner, json={"cooperative_id": coop}).status_code == 200
    assert client.put(url, headers=owner, json={"cooperative_id": None}).json() == {
        "cooperative_id": None}
    assert client.post("/api/v1/cooperatives", headers=owner,
                       json={"name": "Mine"}).status_code == 403


def test_nobody_can_approve_their_own_request(env) -> None:
    client, _ = env
    operator_settings(client, "9845000099")
    admin = sign_in(client, "9845000099")
    body = {"role": "driver", "details": DRIVER, "accepted_notice": True}
    mine = client.post("/api/v1/roles/requests", headers=admin, json=body).json()
    res = client.post(f"/api/v1/roles/{mine['role_id']}/decision", headers=admin,
                      json={"approve": True})
    assert res.status_code == 403
    assert "own request" in res.json()["detail"]
