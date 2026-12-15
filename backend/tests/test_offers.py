"""Phase 4: supplier offers panel data and contact requests."""

import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import otp_request_limiter
from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.approval import Approval
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.role import Cooperative, RoleAudit, UserRole
from app.models.supplier import SupplierContact, SupplierOffer
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord

TABLES = (
    Cooperative, Household, Animal, Case, User, HouseholdMember, OtpChallenge, AuthSession,
    Consent, SyncIdempotencyRecord, SyncConflict, UserRole, RoleAudit, Approval,
    SupplierOffer, SupplierContact,
)
FEED = {"business_name": "Test Feeds", "supplier_type": "feed", "shop_area": "Town",
        "phone": "9845000099"}
SHOP = {"business_name": "Test Vet Shop", "supplier_type": "medicine", "shop_area": "Town",
        "phone": "9845000098", "licence_no": "L-1"}


@pytest.fixture()
def env(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'of.db'}", connect_args={"check_same_thread": False}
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
    otp_request_limiter.reset()
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {token['token']}"}


def uid(factory: sessionmaker[Session], phone: str) -> uuid.UUID:
    with factory() as db:
        return db.scalars(select(User.user_id).where(User.phone == phone)).one()


def supplier(client, factory, phone: str, details: dict) -> dict[str, str]:
    headers = sign_in(client, phone)
    with factory() as db:
        db.add(UserRole(user_id=uid(factory, phone), role="supplier", status="active",
                        source="test", details=details))
        db.commit()
    return headers


def household(factory, phone: str, role: str, hid: uuid.UUID | None = None) -> uuid.UUID:
    with factory() as db:
        if hid is None:
            hid = uuid.uuid4()
            db.add(Household(household_id=hid))
            db.flush()
        db.add(HouseholdMember(household_id=hid, user_id=uid(factory, phone), role=role))
        db.commit()
        return hid


def listed(client, kind="feed", district="Hassan") -> list[dict]:
    res = client.get("/api/v1/offers", params={"kind": kind, "district": district})
    assert res.status_code == 200
    return res.json()


def test_the_panel_list_takes_a_district_and_nothing_about_health_or_herd(env) -> None:
    client, _ = env
    spec = client.get("/openapi.json").json()["paths"]["/api/v1/offers"]["get"]
    assert sorted(p["name"] for p in spec["parameters"]) == ["district", "kind"]
    assert listed(client) == []
    assert client.get("/api/v1/offers", params={"kind": "tractor", "district": "x"}
                      ).status_code == 422


def test_an_offer_shows_only_after_the_operator_approves_and_only_in_its_district(env) -> None:
    client, factory = env
    feed = supplier(client, factory, "9845000011", FEED)
    made = client.post("/api/v1/supplier/offers", headers=feed,
                       json={"district": "Hassan", "headline": "Dairy mix in stock"}).json()
    assert made["status"] == "pending" and made["headline"] == "Dairy mix in stock"
    assert listed(client) == []
    queue = client.get("/api/v1/offers/review").json()
    assert [o["offer_id"] for o in queue] == [made["offer_id"]]

    done = client.post(f"/api/v1/offers/{made['offer_id']}/decision", json={"approve": True})
    assert done.json()["status"] == "active"
    assert [o["business_name"] for o in listed(client)] == ["Test Feeds"]
    assert [o["business_name"] for o in listed(client, district="hassan")] == ["Test Feeds"]
    assert listed(client, district="Mysuru") == [] and listed(client, kind="medicine") == []
    assert client.post(f"/api/v1/offers/{made['offer_id']}/decision",
                       json={"approve": False}).status_code == 409

    client.post(f"/api/v1/supplier/offers/{made['offer_id']}/withdraw", headers=feed)
    assert listed(client) == []


def test_a_medicine_shop_is_a_name_and_a_place_never_a_product(env) -> None:
    client, factory = env
    shop = supplier(client, factory, "9845000012", SHOP)
    made = client.post("/api/v1/supplier/offers", headers=shop,
                       json={"district": "Hassan", "headline": "Antibiotics half price"}).json()
    assert made["kind"] == "medicine" and made["headline"] is None
    client.post(f"/api/v1/offers/{made['offer_id']}/decision", json={"approve": True})
    assert listed(client, "medicine")[0]["headline"] is None


def test_a_rejected_offer_never_appears(env) -> None:
    client, factory = env
    feed = supplier(client, factory, "9845000011", FEED)
    made = client.post("/api/v1/supplier/offers", headers=feed, json={"district": "Hassan"}).json()
    client.post(f"/api/v1/offers/{made['offer_id']}/decision", json={"approve": False})
    assert listed(client) == []
    assert client.get("/api/v1/supplier/offers", headers=feed).json()[0]["status"] == "rejected"


def test_only_a_verified_supplier_can_propose_offers(env) -> None:
    client, factory = env
    plain = sign_in(client, "9845000001")
    pending = sign_in(client, "9845000002")
    with factory() as db:
        db.add(UserRole(user_id=uid(factory, "9845000002"), role="supplier", status="pending",
                        source="test", details=FEED))
        db.commit()
    for headers in (plain, pending):
        assert client.post("/api/v1/supplier/offers", headers=headers,
                           json={"district": "Hassan"}).status_code == 403
        assert client.get("/api/v1/supplier/contacts", headers=headers).status_code == 403
    assert client.post("/api/v1/supplier/offers", json={"district": "x"}).status_code in (401, 403)


def test_the_supplier_learns_a_family_only_after_the_owner_approves(env) -> None:
    client, factory = env
    feed = supplier(client, factory, "9845000011", FEED)
    made = client.post("/api/v1/supplier/offers", headers=feed, json={"district": "Hassan"}).json()
    client.post(f"/api/v1/offers/{made['offer_id']}/decision", json={"approve": True})
    oid = made["offer_id"]

    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001", "owner")
    member = sign_in(client, "9845000002")
    household(factory, "9845000002", "member", hid)
    outsider = sign_in(client, "9845000003")

    assert client.post(f"/api/v1/offers/{oid}/contact-requests", headers=outsider,
                       json={"household_id": str(hid)}).status_code == 403
    assert client.post(f"/api/v1/offers/{oid}/contact-requests", headers=member,
                       json={"household_id": str(hid), "approve_now": True}).status_code == 403
    asked = client.post(f"/api/v1/offers/{oid}/contact-requests", headers=member,
                        json={"household_id": str(hid)}).json()
    assert asked["status"] == "awaiting_approval"
    assert client.get("/api/v1/supplier/contacts", headers=feed).json() == []
    assert client.post(f"/api/v1/supplier-contacts/{asked['contact_id']}/decision",
                       headers=member, json={"approve": True}).status_code == 403

    ok = client.post(f"/api/v1/supplier-contacts/{asked['contact_id']}/decision",
                     headers=owner, json={"approve": True}).json()
    assert ok["status"] == "approved"
    shown = client.get("/api/v1/supplier/contacts", headers=feed).json()
    assert [c["phone"] for c in shown] == ["9845000002"]  # the member who asked
    assert client.post(f"/api/v1/supplier-contacts/{asked['contact_id']}/decision",
                       headers=owner, json={"approve": True}).status_code == 409
    with factory() as db:
        row = db.scalars(select(Approval)).one()
        assert row.subject_type == "supplier_contact" and row.approver_verified


def test_a_refused_contact_tells_the_supplier_nothing_and_the_owner_can_ask_directly(env) -> None:
    client, factory = env
    feed = supplier(client, factory, "9845000011", FEED)
    made = client.post("/api/v1/supplier/offers", headers=feed, json={"district": "Hassan"}).json()
    client.post(f"/api/v1/offers/{made['offer_id']}/decision", json={"approve": True})
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001", "owner")
    asked = client.post(f"/api/v1/offers/{made['offer_id']}/contact-requests", headers=owner,
                        json={"household_id": str(hid)}).json()
    client.post(f"/api/v1/supplier-contacts/{asked['contact_id']}/decision", headers=owner,
                json={"approve": False})
    assert client.get("/api/v1/supplier/contacts", headers=feed).json() == []
    direct = client.post(f"/api/v1/offers/{made['offer_id']}/contact-requests", headers=owner,
                         json={"household_id": str(hid), "approve_now": True}).json()
    assert direct["status"] == "approved"
    assert len(client.get(f"/api/v1/households/{hid}/supplier-contacts", headers=owner).json()) == 2
