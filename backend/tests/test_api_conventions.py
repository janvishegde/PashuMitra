import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.permissions import ROUTE_PERMISSIONS
from app.main import create_app


@pytest.fixture(autouse=True)
def _declare_test_routes(monkeypatch: pytest.MonkeyPatch) -> None:
    # Every route must declare who may call it; these throwaway ones are open.
    for path in ("/_test/conflict", "/_test/boom"):
        monkeypatch.setitem(ROUTE_PERMISSIONS, ("GET", path), "health.read")


def _client() -> TestClient:
    app = create_app()

    @app.get("/_test/conflict")
    def conflict() -> None:
        raise HTTPException(status_code=409, detail="Already exists.")

    @app.get("/_test/boom")
    def boom() -> None:
        raise RuntimeError("secret internal detail postgres://user:pw@host/db")

    return TestClient(app, raise_server_exceptions=False)


def test_unknown_route_uses_error_envelope() -> None:
    res = _client().get("/api/v1/does-not-exist")
    assert res.status_code == 404
    body = res.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["error"]["details"] is None
    assert "detail" in body  # legacy field kept for existing clients


def test_http_exception_keeps_legacy_detail_and_adds_code() -> None:
    res = _client().get("/_test/conflict")
    assert res.status_code == 409
    body = res.json()
    assert body["error"] == {"code": "CONFLICT", "message": "Already exists.", "details": None}
    assert body["detail"] == "Already exists."


def test_validation_error_lists_fields_without_echoing_input() -> None:
    res = _client().post("/api/v1/sync/batch", json={"batch_id": "not-a-uuid-SECRET-VALUE"})
    assert res.status_code == 422
    body = res.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert body["error"]["details"], "expected field-level details"
    assert all({"loc", "msg", "type"} == set(d) for d in body["error"]["details"])
    assert "SECRET-VALUE" not in res.text


def test_unhandled_exception_returns_generic_500_without_internals() -> None:
    res = _client().get("/_test/boom")
    assert res.status_code == 500
    body = res.json()
    assert body["error"]["code"] == "INTERNAL_ERROR"
    assert body["error"]["message"] == "Internal server error."
    assert "postgres://" not in res.text
    assert "RuntimeError" not in res.text


def test_method_not_allowed_uses_error_envelope() -> None:
    res = _client().post("/health")
    assert res.status_code == 405
    assert res.json()["error"]["code"] == "METHOD_NOT_ALLOWED"
