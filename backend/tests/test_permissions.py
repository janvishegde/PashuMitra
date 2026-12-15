"""Role-based access, Phase 1: every route declares who may call it, and platform roles
come from the database with a full history."""

import importlib
import pkgutil
import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.api as api_package
from app.core.config import Settings, get_settings
from app.core.permissions import (
    ALL_ROLES,
    PERMISSIONS,
    PLATFORM_ROLE,
    PLATFORM_ROLES,
    ROUTE_PERMISSIONS,
)
from app.db.session import get_db
from app.main import create_app
from app.models.animal import Animal
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User
from app.models.case import Case
from app.models.consent import Consent
from app.models.household import Household
from app.models.role import RoleAudit, UserRole
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.services import roles as roles_service


def declared_routes() -> set[tuple[str, str]]:
    found: set[tuple[str, str]] = set()
    for module in pkgutil.iter_modules(api_package.__path__):
        mod = importlib.import_module(f"app.api.{module.name}")
        for name in ("router", "members_router"):
            router = getattr(mod, name, None)
            if router is None:
                continue
            for route in router.routes:
                if isinstance(route, APIRoute):
                    found.update((m, route.path) for m in route.methods)
    return found


def test_every_route_declares_a_permission_and_none_is_stale() -> None:
    routes = declared_routes()
    assert routes, "no routes found"
    missing = sorted(routes - set(ROUTE_PERMISSIONS))
    stale = sorted(set(ROUTE_PERMISSIONS) - routes)
    assert not missing, f"routes with no declared permission: {missing}"
    assert not stale, f"permissions declared for routes that do not exist: {stale}"


def test_every_route_permission_exists_and_platform_roles_are_real() -> None:
    for key in ROUTE_PERMISSIONS.values():
        assert key in PERMISSIONS, key
    for permission in PERMISSIONS.values():
        if permission.kind == PLATFORM_ROLE:
            assert permission.platform_role in PLATFORM_ROLES
        for role in permission.household_roles:
            assert role in ALL_ROLES


def test_the_permission_document_matches_the_code() -> None:
    from app.core.permissions_doc import render_markdown

    doc = Path(__file__).resolve().parents[2] / "docs" / "ROLES-AND-PERMISSIONS.md"
    assert doc.read_text() == render_markdown(), (
        "docs/ROLES-AND-PERMISSIONS.md is out of date: run scripts/export_permissions.py"
    )


TABLES = (
    Animal, Case, User, HouseholdMember, OtpChallenge, AuthSession, Consent,
    SyncIdempotencyRecord, SyncConflict, UserRole, RoleAudit,
)


@pytest.fixture()
def env(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'perm.db'}", connect_args={"check_same_thread": False}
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
    yield TestClient(app), factory
    engine.dispose()


def sign_in(client: TestClient, phone: str) -> dict[str, str]:
    code = client.post("/api/v1/auth/otp/request", json={"phone": phone}).json()["mock_code"]
    token = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code}).json()
    return {"Authorization": f"Bearer {token['token']}"}


def user_of(factory: sessionmaker[Session], phone_tail: str) -> User:
    with factory() as db:
        return db.scalars(select(User).where(User.phone.like(f"%{phone_tail}"))).one()


def test_a_route_with_no_declared_permission_is_refused(
    env, monkeypatch: pytest.MonkeyPatch
) -> None:
    client, _ = env
    assert client.get("/health").status_code == 200
    monkeypatch.delitem(ROUTE_PERMISSIONS, ("GET", "/health"))
    res = client.get("/health")
    assert res.status_code == 403
    assert "no declared permission" in res.json()["detail"]


def test_a_platform_role_is_open_in_development_until_someone_holds_it(env) -> None:
    client, factory = env
    assert client.get("/api/v1/coop/summary").status_code == 200  # nobody holds it: open
    headers = sign_in(client, "9845000001")
    with factory() as db:
        roles_service.grant_role(
            db, user_of(factory, "9845000001"), "cooperative_staff", actor=None, source="test"
        )
    assert client.get("/api/v1/coop/summary").status_code == 401  # now it is closed
    stranger = sign_in(client, "9845000002")
    assert client.get("/api/v1/coop/summary", headers=stranger).status_code == 403
    assert client.get("/api/v1/coop/summary", headers=headers).status_code == 200


def test_a_suspended_role_loses_access_and_is_recorded(env) -> None:
    client, factory = env
    headers = sign_in(client, "9845000001")
    me = user_of(factory, "9845000001")
    with factory() as db:
        row = roles_service.grant_role(db, me, "cooperative_staff", actor=None, source="test")
        assert client.get("/api/v1/coop/summary", headers=headers).status_code == 200
        operator = User(phone="+919845000099")
        db.add(operator)
        db.commit()
        roles_service.suspend_role(db, row.role_id, actor=operator, note="left the cooperative")
    # suspending the only holder closes the role; it does not reopen it
    assert client.get("/api/v1/coop/summary", headers=headers).status_code == 403
    assert client.get("/api/v1/coop/summary").status_code == 401
    with factory() as db:
        actions = [a.action for a in db.scalars(select(RoleAudit).order_by(RoleAudit.at)).all()]
    assert actions == ["granted", "suspended"]


def test_the_settings_allow_list_still_works_writes_a_row_and_a_suspension_beats_it(env) -> None:
    client, factory = env
    client.app.dependency_overrides[get_settings] = lambda: Settings(
        coop_admin_phones="9845000001"
    )
    headers = sign_in(client, "9845000001")
    assert client.get("/api/v1/coop/summary", headers=headers).status_code == 200
    stranger = sign_in(client, "9845000002")
    assert client.get("/api/v1/coop/summary", headers=stranger).status_code == 403
    with factory() as db:
        row = db.scalars(select(UserRole)).one()
        assert (row.role, row.status, row.source) == ("cooperative_staff", "active", "allow-list")
        audit = db.scalars(select(RoleAudit)).one()
        assert (audit.action, audit.source) == ("granted", "allow-list")
        roles_service.suspend_role(db, row.role_id, actor=user_of(factory, "9845000001"))
    assert client.get("/api/v1/coop/summary", headers=headers).status_code == 403


def test_signing_in_twice_does_not_repeat_the_allow_list_grant(env) -> None:
    client, factory = env
    client.app.dependency_overrides[get_settings] = lambda: Settings(
        operator_phones="9845000001"
    )
    sign_in(client, "9845000001")
    sign_in(client, "9845000001")
    with factory() as db:
        assert len(db.scalars(select(UserRole)).all()) == 1
        assert len(db.scalars(select(RoleAudit)).all()) == 1


def test_no_one_holds_the_role_and_sign_in_is_required_means_closed(env) -> None:
    client, _ = env
    client.app.dependency_overrides[get_settings] = lambda: Settings(require_auth=True)
    res = client.get("/api/v1/coop/summary", headers=sign_in(client, "9845000001"))
    assert res.status_code == 403
    assert "No cooperative viewers" in res.json()["detail"]


def test_asking_for_a_role_gives_no_access_until_an_operator_approves(env) -> None:
    _, factory = env
    with factory() as db:
        person = User(phone="+919845000010")
        operator = User(phone="+919845000011")
        db.add_all([person, operator])
        db.commit()
        row = roles_service.request_role(db, person, "vet", note="Council reg. 1234")
        assert row.status == "pending"
        assert roles_service.active_roles(db, person.user_id) == set()
        roles_service.decide_role(db, row.role_id, approve=True, actor=operator)
        assert roles_service.active_roles(db, person.user_id) == {"vet"}
        with pytest.raises(roles_service.RoleError) as again:
            roles_service.decide_role(db, row.role_id, approve=False, actor=operator)
        assert again.value.code == "NOT_PENDING"
        actions = [a.action for a in db.scalars(select(RoleAudit).order_by(RoleAudit.at)).all()]
        assert actions == ["requested", "approved"]


def test_a_rejected_request_can_be_reopened_and_asking_twice_is_harmless(env) -> None:
    _, factory = env
    with factory() as db:
        person = User(phone="+919845000010")
        operator = User(phone="+919845000011")
        db.add_all([person, operator])
        db.commit()
        row = roles_service.request_role(db, person, "driver")
        again = roles_service.request_role(db, person, "driver")
        assert again.role_id == row.role_id
        roles_service.decide_role(db, row.role_id, approve=False, actor=operator, note="no licence")
        assert roles_service.active_roles(db, person.user_id) == set()
        reopened = roles_service.request_role(db, person, "driver")
        assert reopened.status == "pending"
        assert len(db.scalars(select(UserRole)).all()) == 1


@pytest.mark.parametrize("role", ["operator", "knowledge_admin"])
def test_nobody_can_ask_for_an_administrator_role(env, role: str) -> None:
    _, factory = env
    with factory() as db:
        person = User(phone="+919845000010")
        db.add(person)
        db.commit()
        with pytest.raises(roles_service.RoleError) as err:
            roles_service.request_role(db, person, role)
        assert err.value.code == "NOT_REQUESTABLE"


def test_household_roles_are_not_platform_roles(env) -> None:
    _, factory = env
    with factory() as db:
        person = User(phone="+919845000010")
        db.add(person)
        db.commit()
        for role in ("owner", "member", "paravet", "farmer"):
            with pytest.raises(roles_service.RoleError):
                roles_service.request_role(db, person, role)


def test_revoking_deletes_the_role_but_keeps_the_history(env) -> None:
    _, factory = env
    with factory() as db:
        person = User(phone="+919845000010")
        operator = User(phone="+919845000011")
        db.add_all([person, operator])
        db.commit()
        row = roles_service.grant_role(db, person, "supplier", actor=operator, source="operator")
        roles_service.revoke_role(db, row.role_id, actor=operator, note="closed shop")
        assert roles_service.active_roles(db, person.user_id) == set()
        actions = [a.action for a in db.scalars(select(RoleAudit).order_by(RoleAudit.at)).all()]
        assert actions == ["granted", "revoked"]


def household_setup(client: TestClient, factory: sessionmaker[Session]) -> dict:
    """An owner with a household, a member, a paravet, and someone with no access."""
    owner = sign_in(client, "9845000001")
    hid = client.post("/api/v1/auth/households", headers=owner, json={}).json()["household_id"]
    member = sign_in(client, "9845000002")
    paravet = sign_in(client, "9845000003")
    outsider = sign_in(client, "9845000004")
    base = f"/api/v1/households/{hid}"
    assert client.post(f"{base}/members", headers=owner,
                       json={"phone": "9845000002", "role": "member"}).status_code == 201
    assert client.post(f"{base}/members", headers=owner,
                       json={"phone": "9845000003", "role": "paravet"}).status_code == 201
    return {"hid": hid, "base": base, "owner": owner, "member": member,
            "paravet": paravet, "outsider": outsider}


def test_household_matrix_matches_the_permission_table(env) -> None:
    client, factory = env
    h = household_setup(client, factory)

    def status(role: str, method: str, url: str, **kw) -> int:
        return client.request(method, url, headers=h[role], **kw).status_code

    records = f"/api/v1/sync/households/{h['hid']}/records"
    expected_read = set(PERMISSIONS["household.read"].household_roles)
    # a paravet sees nothing until the owner grants assisted entry
    assert status("paravet", "GET", records) == 403
    assert client.put(f"{h['base']}/consents/assisted_entry", headers=h["owner"],
                      json={"granted": True}).status_code == 200
    for role in ("owner", "member", "paravet", "outsider"):
        assert (status(role, "GET", records) == 200) == (role in expected_read), role

    members = PERMISSIONS["household.members"].household_roles
    for role in ("owner", "member", "paravet", "outsider"):
        assert (status(role, "GET", f"{h['base']}/members") == 200) == (role in members), role

    read = PERMISSIONS["household.consents.read"].household_roles
    change = PERMISSIONS["household.consents.change"].household_roles
    for role in ("owner", "member", "paravet", "outsider"):
        assert (status(role, "GET", f"{h['base']}/consents") == 200) == (role in read), role
        res = status(role, "PUT", f"{h['base']}/consents/location_sharing", json={"granted": True})
        assert (res == 200) == (role in change), role


def test_signed_in_routes_refuse_a_visitor_and_public_routes_do_not(env) -> None:
    client, _ = env
    assert client.get("/health").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/households").status_code == 401
    assert client.get(f"/api/v1/sync/households/{uuid.uuid4()}/records").status_code == 401
