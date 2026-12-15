import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.api.photos import MAX_PHOTO_BYTES
from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.animal_photo import AnimalPhoto
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.role import RoleAudit, UserRole

TABLES = (UserRole,
    RoleAudit,
    Animal, Case, User, HouseholdMember, OtpChallenge, AuthSession, Consent, AnimalPhoto)
JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


@pytest.fixture()
def env(tmp_path: Path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'ph.db'}", connect_args={"check_same_thread": False}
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
    hid, aid = uuid.uuid4(), uuid.uuid4()
    with factory() as db:
        db.add(Animal(animal_id=aid, household_id=hid, species="cattle", name_or_label="G"))
        db.commit()
    client = TestClient(app)
    owner = sign_in(client, "9845000001")
    client.post("/api/v1/auth/households", json={"household_id": str(hid)}, headers=owner)
    yield client, factory, hid, aid, owner
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    tok = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {tok['token']}"}


def consent(client, hid, owner, granted=True):
    res = client.put(
        f"/api/v1/households/{hid}/consents/photo_backup", json={"granted": granted}, headers=owner
    )
    assert res.status_code == 200
    return res.json()


def put(client, aid, owner, data=JPEG, photo_id=None):
    pid = photo_id or uuid.uuid4()
    return pid, client.put(
        f"/api/v1/photos/{pid}", params={"animal_id": str(aid)}, content=data, headers=owner
    )


def test_upload_is_refused_without_consent_and_nothing_is_stored(env) -> None:
    client, factory, hid, aid, owner = env
    _, res = put(client, aid, owner)
    assert res.status_code == 403 and "NO_CONSENT" in res.text
    with factory() as db:
        assert db.query(AnimalPhoto).count() == 0


def test_upload_download_list_and_idempotency(env) -> None:
    client, _, hid, aid, owner = env
    consent(client, hid, owner)
    pid, res = put(client, aid, owner)
    assert res.status_code == 201 and res.json()["status"] == "stored"
    assert res.json()["content_type"] == "image/jpeg" and res.json()["size_bytes"] == len(JPEG)
    _, again = put(client, aid, owner, photo_id=pid)
    assert again.status_code == 200 and again.json()["status"] == "duplicate"
    _, clash = put(client, aid, owner, data=PNG, photo_id=pid)
    assert clash.status_code == 409
    got = client.get(f"/api/v1/photos/{pid}", headers=owner)
    assert got.content == JPEG and got.headers["content-type"] == "image/jpeg"
    assert got.headers["cache-control"] == "private, no-store"
    listed = client.get("/api/v1/photos", params={"animal_id": str(aid)}, headers=owner).json()
    assert [p["photo_id"] for p in listed] == [str(pid)]


def test_validation_uses_real_bytes_and_size(env) -> None:
    client, _, hid, aid, owner = env
    consent(client, hid, owner)
    assert put(client, aid, owner, data=b"GIF89a....")[1].status_code == 415
    assert put(client, aid, owner, data=b"<html>x</html>")[1].status_code == 415
    assert put(client, aid, owner, data=b"")[1].status_code == 422
    big = JPEG + b"0" * MAX_PHOTO_BYTES
    assert put(client, aid, owner, data=big)[1].status_code == 413
    assert put(client, aid, owner, data=PNG)[1].status_code == 201


def test_other_household_and_anonymous_are_refused(env) -> None:
    client, _, hid, aid, owner = env
    consent(client, hid, owner)
    pid, _ = put(client, aid, owner)
    stranger = sign_in(client, "9845000009")
    assert put(client, aid, stranger)[1].status_code == 403
    assert client.get(f"/api/v1/photos/{pid}", headers=stranger).status_code == 403
    assert (
        client.get("/api/v1/photos", params={"animal_id": str(aid)}, headers=stranger).status_code
        == 403
    )
    assert client.delete(f"/api/v1/photos/{pid}", headers=stranger).status_code == 403
    assert client.get(f"/api/v1/photos/{pid}").status_code == 401
    assert (
        client.put(
            f"/api/v1/photos/{uuid.uuid4()}", params={"animal_id": str(aid)}, content=JPEG
        ).status_code
        == 401
    )


def test_withdrawing_consent_deletes_stored_photos(env) -> None:
    client, factory, hid, aid, owner = env
    consent(client, hid, owner)
    put(client, aid, owner)
    put(client, aid, owner, data=PNG)
    with factory() as db:
        assert db.query(AnimalPhoto).count() == 2
    assert consent(client, hid, owner, granted=False)["photo_backup"] is False
    with factory() as db:
        assert db.query(AnimalPhoto).count() == 0
    assert put(client, aid, owner)[1].status_code == 403


def test_only_owner_can_delete_and_paravet_needs_assisted_consent(env) -> None:
    client, _, hid, aid, owner = env
    consent(client, hid, owner)
    pid, _ = put(client, aid, owner)
    member = sign_in(client, "9845000002")
    client.post(
        f"/api/v1/households/{hid}/members",
        json={"phone": "9845000002", "role": "member"},
        headers=owner,
    )
    assert client.get(f"/api/v1/photos/{pid}", headers=member).status_code == 200
    assert client.delete(f"/api/v1/photos/{pid}", headers=member).status_code == 403
    assert client.delete(f"/api/v1/photos/{pid}", headers=owner).status_code == 204
    assert client.get(f"/api/v1/photos/{pid}", headers=owner).status_code == 404
