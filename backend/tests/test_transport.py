"""Phase 3: asking for a vehicle, finding nearby drivers, first accept wins."""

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
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.models.transport import DriverProfile, TransportOffer, TransportRequest

TABLES = (
    Cooperative, Household, Animal, Case, User, HouseholdMember, OtpChallenge, AuthSession,
    Consent, SyncIdempotencyRecord, SyncConflict, UserRole, RoleAudit, Approval,
    DriverProfile, TransportRequest, TransportOffer,
)
LAT, LON = 12.97, 77.59
PICKUP = {"animal_count": 2, "pickup_label": "Near the temple, Kalpanapura",
          "latitude": LAT, "longitude": LON}


@pytest.fixture()
def env(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'tr.db'}", connect_args={"check_same_thread": False}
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
    otp_request_limiter.reset()  # one test signs in many people from one address
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {token['token']}"}


def user_id(factory: sessionmaker[Session], phone: str) -> uuid.UUID:
    with factory() as db:
        return db.scalars(select(User.user_id).where(User.phone == phone)).one()


def household(factory: sessionmaker[Session], phone: str, role: str = "owner") -> uuid.UUID:
    uid = user_id(factory, phone)
    with factory() as db:
        existing = db.scalars(select(Household.household_id)).first()
        hid = existing if (existing and role != "owner") else uuid.uuid4()
        if hid != existing:
            db.add(Household(household_id=hid))
            db.flush()
        db.add(HouseholdMember(household_id=hid, user_id=uid, role=role))
        db.commit()
        return hid


def make_driver(
    client: TestClient, factory: sessionmaker[Session], phone: str, dlat: float = 0.0,
    *, available: bool = True, verified: bool = True, listed: bool = False,
) -> dict[str, str]:
    headers = sign_in(client, phone)
    uid = user_id(factory, phone)
    with factory() as db:
        db.add(UserRole(user_id=uid, role="driver", status="active" if verified else "pending",
                        source="test"))
        db.commit()
    if verified:
        body = {"latitude": LAT + dlat, "longitude": LON, "location_consent": True,
                "is_available": available, "share_on_call_list": listed}
        res = client.put("/api/v1/driver/profile", headers=headers, json=body)
        assert res.status_code == 200, res.text
    return headers


def approved_request(client, owner, hid) -> dict:
    res = client.post(f"/api/v1/households/{hid}/transport-requests", headers=owner,
                      json={**PICKUP, "approve_now": True})
    assert res.status_code == 201, res.text
    return res.json()


def test_nothing_reaches_a_driver_until_the_owner_approves(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    make_driver(client, factory, "9845000011", 0.02)

    res = client.post(f"/api/v1/households/{hid}/transport-requests", headers=owner, json=PICKUP)
    body = res.json()
    assert res.status_code == 201 and body["status"] == "awaiting_approval"
    assert body["offers_sent"] == 0
    with factory() as db:
        assert db.scalars(select(TransportOffer)).all() == []

    approved = client.post(f"/api/v1/transport-requests/{body['request_id']}/decision",
                           headers=owner, json={"approve": True}).json()
    assert approved["status"] == "searching" and approved["radius_km"] == 5
    assert approved["offers_sent"] == 1
    with factory() as db:
        row = db.scalars(select(Approval)).one()
        assert row.approved and row.approver_verified and row.subject_type == "transport_request"
    again = client.post(f"/api/v1/transport-requests/{body['request_id']}/decision",
                        headers=owner, json={"approve": True})
    assert again.status_code == 409


def test_a_refusal_cancels_and_tells_nobody(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    make_driver(client, factory, "9845000011", 0.02)
    rid = client.post(f"/api/v1/households/{hid}/transport-requests", headers=owner,
                      json=PICKUP).json()["request_id"]
    res = client.post(f"/api/v1/transport-requests/{rid}/decision", headers=owner,
                      json={"approve": False}).json()
    assert res["status"] == "cancelled" and res["offers_sent"] == 0


def test_only_the_owner_approves_and_outsiders_see_nothing(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    member = sign_in(client, "9845000002")
    household(factory, "9845000002", "member")
    outsider = sign_in(client, "9845000003")

    rid = client.post(f"/api/v1/households/{hid}/transport-requests", headers=member,
                      json=PICKUP).json()["request_id"]
    assert client.post(f"/api/v1/households/{hid}/transport-requests", headers=member,
                       json={**PICKUP, "approve_now": True}).status_code == 403
    assert client.post(f"/api/v1/transport-requests/{rid}/decision", headers=member,
                       json={"approve": True}).status_code == 403
    for headers in (outsider, {}):
        got = client.get(f"/api/v1/transport-requests/{rid}", headers=headers)
        assert got.status_code in (401, 403)
    assert client.post(f"/api/v1/households/{hid}/transport-requests", headers=outsider,
                       json=PICKUP).status_code == 403
    assert client.post(f"/api/v1/transport-requests/{rid}/decision", headers=owner,
                       json={"approve": True}).status_code == 200


def test_distance_verification_and_availability_decide_who_is_asked(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    near = make_driver(client, factory, "9845000011", 0.027)       # about 3 km
    mid = make_driver(client, factory, "9845000012", 0.072)        # about 8 km
    far = make_driver(client, factory, "9845000013", 0.27)         # about 30 km
    make_driver(client, factory, "9845000014", 0.01, available=False)
    make_driver(client, factory, "9845000015", 0.01, verified=False)

    req = approved_request(client, owner, hid)
    assert req["offers_sent"] == 1
    assert len(client.get("/api/v1/driver/offers", headers=near).json()) == 1
    assert client.get("/api/v1/driver/offers", headers=mid).json() == []

    wider = client.post(f"/api/v1/transport-requests/{req['request_id']}/widen",
                        headers=owner).json()
    assert wider["radius_km"] == 10 and wider["offers_sent"] == 2
    assert len(client.get("/api/v1/driver/offers", headers=mid).json()) == 1
    client.post(f"/api/v1/transport-requests/{req['request_id']}/widen", headers=owner)
    last = client.post(f"/api/v1/transport-requests/{req['request_id']}/widen", headers=owner)
    assert last.status_code == 409
    assert client.get("/api/v1/driver/offers", headers=far).json() == []


def test_a_driver_sees_only_distance_and_count_until_they_accept(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    driver = make_driver(client, factory, "9845000011", 0.027)
    approved_request(client, owner, hid)

    offer = client.get("/api/v1/driver/offers", headers=driver).json()[0]
    assert offer["animal_count"] == 2 and offer["distance_km"] > 0 and offer["simulated"]
    assert offer["pickup_label"] is None and offer["contact_phone"] is None
    assert "pickup_latitude" not in str(offer.get("note"))

    won = client.post(f"/api/v1/driver/offers/{offer['offer_id']}/accept", headers=driver).json()
    assert won["status"] == "accepted" and won["pickup_label"] == PICKUP["pickup_label"]
    assert won["contact_phone"] == "9845000001"
    seen = client.get(f"/api/v1/transport-requests/{offer['request_id']}", headers=owner).json()
    assert seen["status"] == "assigned" and seen["driver"]["phone"] == "9845000011"


def test_first_to_accept_wins_and_the_rest_are_withdrawn(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    first = make_driver(client, factory, "9845000011", 0.01)
    second = make_driver(client, factory, "9845000012", 0.02)
    approved_request(client, owner, hid)
    o1 = client.get("/api/v1/driver/offers", headers=first).json()[0]["offer_id"]
    o2 = client.get("/api/v1/driver/offers", headers=second).json()[0]["offer_id"]

    assert client.post(f"/api/v1/driver/offers/{o1}/accept", headers=first).status_code == 200
    late = client.post(f"/api/v1/driver/offers/{o2}/accept", headers=second)
    assert late.status_code == 409
    assert client.get("/api/v1/driver/offers", headers=second).json()[0]["status"] == "withdrawn"
    with factory() as db:
        req = db.scalars(select(TransportRequest)).one()
        assert req.assigned_driver_id == user_id(factory, "9845000011")


def test_a_stale_version_cannot_win(env) -> None:
    """The conditional update, not the status check alone, decides the winner."""
    from app.services import transport as svc

    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    make_driver(client, factory, "9845000011", 0.01)
    approved_request(client, owner, hid)
    with factory() as db, factory() as other:
        offer = db.scalars(select(TransportOffer)).one()
        rival = other.get(TransportRequest, offer.request_id)
        assert rival is not None
        rival.version += 5  # someone changed the request after this driver read it
        other.commit()
        # The driver's session still holds the old version in memory.
        stale = db.get(TransportRequest, offer.request_id)
        assert stale is not None
        stale.version -= 5
        assert svc.accept(db, offer) is False


def test_trip_steps_go_in_order_and_only_for_the_winner(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    winner = make_driver(client, factory, "9845000011", 0.01)
    other = make_driver(client, factory, "9845000012", 0.02)
    req = approved_request(client, owner, hid)
    offer = client.get("/api/v1/driver/offers", headers=winner).json()[0]["offer_id"]
    client.post(f"/api/v1/driver/offers/{offer}/accept", headers=winner)

    def step(headers, status):
        return client.post(f"/api/v1/driver/trips/{req['request_id']}/status", headers=headers,
                           json={"status": status})

    assert step(other, "on_the_way").status_code == 403
    assert step(winner, "delivered").status_code == 409
    for status in ("on_the_way", "picked_up", "delivered"):
        assert step(winner, status).status_code == 200
    done = client.get(f"/api/v1/transport-requests/{req['request_id']}", headers=owner).json()
    assert done["status"] == "delivered"
    assert client.post(f"/api/v1/transport-requests/{req['request_id']}/cancel",
                       headers=owner).status_code == 409


def test_cancelling_withdraws_the_offers_and_hides_the_pickup(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    driver = make_driver(client, factory, "9845000011", 0.01)
    req = approved_request(client, owner, hid)
    offer = client.get("/api/v1/driver/offers", headers=driver).json()[0]["offer_id"]
    client.post(f"/api/v1/driver/offers/{offer}/accept", headers=driver)
    client.post(f"/api/v1/transport-requests/{req['request_id']}/cancel", headers=owner)
    seen = client.get("/api/v1/driver/offers", headers=driver).json()[0]
    assert seen["status"] == "withdrawn" and seen["pickup_label"] is None


def test_call_list_only_has_drivers_who_chose_it_and_only_after_approval(env) -> None:
    client, factory = env
    owner = sign_in(client, "9845000001")
    hid = household(factory, "9845000001")
    make_driver(client, factory, "9845000011", 0.01, listed=True)
    make_driver(client, factory, "9845000012", 0.02, listed=False)
    make_driver(client, factory, "9845000013", 0.5, listed=True)  # too far

    waiting = client.post(f"/api/v1/households/{hid}/transport-requests", headers=owner,
                          json=PICKUP).json()
    assert client.get(f"/api/v1/transport-requests/{waiting['request_id']}/call-list",
                      headers=owner).status_code == 409
    client.post(f"/api/v1/transport-requests/{waiting['request_id']}/decision", headers=owner,
                json={"approve": True})
    calls = client.get(f"/api/v1/transport-requests/{waiting['request_id']}/call-list",
                       headers=owner).json()
    assert [c["phone"] for c in calls] == ["9845000011"]


def test_a_drivers_place_needs_consent_is_rounded_and_can_be_removed(env) -> None:
    client, factory = env
    headers = sign_in(client, "9845000011")
    with factory() as db:
        db.add(UserRole(user_id=user_id(factory, "9845000011"), role="driver", status="active",
                        source="test"))
        db.commit()
    put = lambda body: client.put("/api/v1/driver/profile", headers=headers, json=body)  # noqa: E731
    assert put({"latitude": 12.9, "longitude": 77.5}).status_code == 400
    assert put({"is_available": True}).status_code == 400
    ok = put({"latitude": 12.97654, "longitude": 77.59321, "location_consent": True}).json()
    assert (ok["latitude"], ok["longitude"]) == (12.98, 77.59)
    assert put({"is_available": True}).json()["is_available"] is True
    gone = put({"clear_location": True}).json()
    assert not gone["has_location"] and gone["is_available"] is False and gone["latitude"] is None


def test_driver_routes_are_closed_to_everyone_who_is_not_a_verified_driver(env) -> None:
    client, factory = env
    plain = sign_in(client, "9845000001")
    pending = make_driver(client, factory, "9845000014", verified=False)
    for headers in (plain, pending):
        assert client.get("/api/v1/driver/offers", headers=headers).status_code == 403
        assert client.get("/api/v1/driver/profile", headers=headers).status_code == 403
    assert client.get("/api/v1/driver/offers").status_code in (401, 403)
