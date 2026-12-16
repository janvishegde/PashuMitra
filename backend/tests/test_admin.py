"""Only an account granted from the server reaches the admin overview."""

from app.core.permissions import GRANTED_ONLY_ROLES, PERMISSIONS, ROUTE_PERMISSIONS


def test_admin_cannot_be_asked_for_and_is_never_open() -> None:
    assert "admin" in GRANTED_ONLY_ROLES
    permission = PERMISSIONS[ROUTE_PERMISSIONS[("GET", "/api/v1/admin/overview")]]
    assert permission.platform_role == "admin"
    assert permission.strict


def test_the_overview_refuses_someone_not_signed_in(client) -> None:
    assert client.get("/api/v1/admin/overview").status_code == 401
