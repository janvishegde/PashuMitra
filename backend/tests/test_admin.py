"""Only an account granted from the server reaches the admin pages."""

from app.core.permissions import GRANTED_ONLY_ROLES, PERMISSIONS, ROUTE_PERMISSIONS
from app.models.auth import AuthSession, User
from app.services import roles as roles_service
from tests.test_permissions import env, sign_in  # noqa: F401  (env is a fixture)


def test_admin_cannot_be_asked_for_and_is_never_open() -> None:
    assert "admin" in GRANTED_ONLY_ROLES
    keys = {key for (_, path), key in ROUTE_PERMISSIONS.items() if path.startswith("/api/v1/admin")}
    assert keys == {"admin.view", "admin.manage"}
    for key in keys:
        assert PERMISSIONS[key].platform_role == "admin"
        assert PERMISSIONS[key].strict


def test_the_overview_refuses_someone_not_signed_in(client) -> None:
    assert client.get("/api/v1/admin/overview").status_code == 401


def test_an_admin_manages_others_but_not_admins(env) -> None:  # noqa: F811
    client, factory = env
    boss = sign_in(client, "+919845000101")
    other = sign_in(client, "+919845000102")
    with factory() as db:
        people = {u.phone: u for u in db.query(User).all()}
        admin, person = people["+919845000101"], people["+919845000102"]
        roles_service.grant_role(db, admin, "admin", actor=None, source="server")
        role = roles_service.grant_role(db, person, "driver", actor=None, source="server")
        admin_id, person_id, role_id = admin.user_id, person.user_id, role.role_id

    base = "/api/v1/admin"
    assert client.post(f"{base}/users/{person_id}/sign-out", headers=other).status_code == 403
    assert client.post(f"{base}/users/{admin_id}/sign-out", headers=boss).status_code == 403
    assert client.post(f"{base}/roles/{role_id}/suspend", headers=boss).status_code == 200
    assert client.post(f"{base}/roles/{role_id}/suspend", headers=boss).status_code == 409
    assert client.post(f"{base}/roles/{role_id}/restore", headers=boss).status_code == 200
    seen = client.get(f"{base}/users/{person_id}", headers=boss).json()
    assert seen["roles"][0]["status"] == "active" and seen["sessions"] == 1
    assert client.post(f"{base}/users/{person_id}/sign-out", headers=boss).status_code == 200
    with factory() as db:
        assert db.query(AuthSession).filter_by(user_id=person_id).count() == 0
