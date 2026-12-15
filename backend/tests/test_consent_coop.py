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
from app.models.animal import Animal
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.record_change import RecordChange
from app.models.role import RoleAudit, UserRole
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord

TABLES = (
    UserRole, RoleAudit,
    Animal,
    Case,
    User,
    HouseholdMember,
    OtpChallenge,
    AuthSession,
    Consent,
    SyncIdempotencyRecord,
    SyncConflict,
    RecordChange,
)


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'c.db'}", connect_args={"check_same_thread": False}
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
    hid, aid, cid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="G"))
        db.flush()
        db.add(Case(case_id=cid, animal_id=aid, farmer_observations="Cannot stand"))
        db.commit()
    yield TestClient(app), app, factory, hid, cid
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()[
        "token"
    ]
    return {"Authorization": f"Bearer {token}"}


def test_consent_defaults_to_no_and_only_owner_changes_it(env) -> None:
    client, _, _, hid, _ = env
    owner = sign_in(client, "9845000001")
    other = sign_in(client, "9845000002")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    url = f"/api/v1/households/{hid}/consents"
    assert client.get(url, headers=owner).json()["location_sharing"] is False
    assert client.get(url, headers=other).status_code == 403
    assert (
        client.put(f"{url}/location_sharing", json={"granted": True}, headers=other).status_code
        == 403
    )
    assert (
        client.put(f"{url}/location_sharing", json={"granted": True}, headers=owner).json()[
            "location_sharing"
        ]
        is True
    )
    assert client.put(f"{url}/nonsense", json={"granted": True}, headers=owner).status_code == 404


def test_summary_shares_location_only_with_consent(env) -> None:
    client, _, _, hid, cid = env
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    q = f"/api/v1/cases/{cid}/summary?latitude=12.97&longitude=77.59"
    assert client.get(q, headers=owner).json()["location"] is None
    client.put(
        f"/api/v1/households/{hid}/consents/location_sharing", json={"granted": True}, headers=owner
    )
    body = client.get(q, headers=owner).json()
    assert body["location"] == {"latitude": 12.97, "longitude": 77.59}
    assert "Not a diagnosis" in body["disclaimer"]
    client.put(
        f"/api/v1/households/{hid}/consents/location_sharing",
        json={"granted": False},
        headers=owner,
    )
    assert client.get(q, headers=owner).json()["location"] is None


def test_summary_denied_to_other_household(env) -> None:
    client, _, _, hid, cid = env
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    stranger = sign_in(client, "9845000009")
    assert client.get(f"/api/v1/cases/{cid}/summary", headers=stranger).status_code == 403


def test_coop_summary_hides_small_groups_and_identifiers(env) -> None:
    client, app, factory, hid, _ = env
    with factory() as db:
        for _ in range(5):
            db.add(Animal(animal_id=uuid.uuid4(), household_id=uuid.uuid4(), species="buffalo"))
        db.commit()
    body = client.get("/api/v1/coop/summary").json()
    assert body["animals_by_species"]["buffalo"] == 5
    assert body["animals_by_species"]["cattle"] is None  # only 1: suppressed
    assert body["cases_by_status"]["open"] is None
    assert str(hid) not in client.get("/api/v1/coop/summary").text


def test_coop_requires_listed_viewer_when_configured(env) -> None:
    client, app, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(coop_admin_phones="9845000001")
    assert client.get("/api/v1/coop/summary").status_code == 401
    assert (
        client.get("/api/v1/coop/summary", headers=sign_in(client, "9845000002")).status_code == 403
    )
    assert (
        client.get("/api/v1/coop/summary", headers=sign_in(client, "9845000001")).status_code == 200
    )


def test_outbreak_cells_need_consent_and_minimum_count(env) -> None:
    from app.models.case import Case as CaseModel

    client, app, factory, hid, cid = env
    with factory() as db:
        aid = db.get(CaseModel, cid).animal_id
        for _ in range(3):
            db.add(
                CaseModel(
                    case_id=uuid.uuid4(),
                    animal_id=aid,
                    farmer_observations="x",
                    triage_metadata={"urgency": "urgent"},
                    area_lat=13.0,
                    area_lon=77.6,
                )
            )
        db.add(
            CaseModel(
                case_id=uuid.uuid4(),
                animal_id=aid,
                farmer_observations="y",
                area_lat=12.5,
                area_lon=77.0,
            )
        )
        db.commit()
    body = client.get("/api/v1/coop/outbreak").json()
    assert body["cells"] == [{"lat": 13.0, "lon": 77.6, "cases": 3, "urgent": 3}]
    assert body["hidden_cells"] == 1
    assert client.get("/api/v1/coop/outbreak?days=0").status_code == 422


def test_sync_stores_coarse_area_only_with_consent(env) -> None:
    from app.models.case import Case as CaseModel
    from app.services.consent import set_consent

    client, app, factory, hid, cid = env
    with factory() as db:
        aid = str(db.get(CaseModel, cid).animal_id)

    def push(case_id: uuid.UUID) -> None:
        res = client.post(
            "/api/v1/sync/batch",
            json={
                "batch_id": str(uuid.uuid4()),
                "schema_version": 1,
                "items": [
                    {
                        "queue_item_id": str(uuid.uuid4()),
                        "idempotency_key": str(uuid.uuid4()),
                        "action_type": "case.upsert",
                        "entity_type": "case",
                        "entity_id": str(case_id),
                        "base_version": 0,
                            "created_at": "2026-12-09T10:00:00Z",
                        "payload": {
                            "animal_id": aid,
                            "farmer_observations": "Not eating",
                            "latitude": 12.97123,
                            "longitude": 77.59456,
                        },
                    }
                ],
            },
        )
        assert res.json()["results"][0]["status"] == "accepted", res.text

    first, second = uuid.uuid4(), uuid.uuid4()
    push(first)
    with factory() as db:
        set_consent(db, hid, "location_sharing", True, None)
    push(second)
    with factory() as db:
        no = db.get(CaseModel, first)
        yes = db.get(CaseModel, second)
        assert (no.area_lat, no.area_lon) == (None, None)
        assert (yes.area_lat, yes.area_lon) == (13.0, 77.6)
