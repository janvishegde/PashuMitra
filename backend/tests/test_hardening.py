import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.security import RateLimiter
from app.main import create_app
from tests.test_auth import auth, env, sign_in  # noqa: F401  (fixture reuse)


def test_security_headers_on_every_response(client: TestClient) -> None:
    res = client.get("/health")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["cache-control"] == "no-store"


def test_no_cross_origin_access_by_default(client: TestClient) -> None:
    res = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in res.headers


def test_cors_allow_list_only_allows_listed_origin(monkeypatch) -> None:
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "https://app.example")
    get_settings.cache_clear()
    try:
        c = TestClient(create_app())
        ok = c.get("/health", headers={"Origin": "https://app.example"})
        bad = c.get("/health", headers={"Origin": "https://evil.example"})
        assert ok.headers["access-control-allow-origin"] == "https://app.example"
        assert "access-control-allow-origin" not in bad.headers
    finally:
        monkeypatch.delenv("CORS_ALLOWED_ORIGINS")
        get_settings.cache_clear()


def test_rate_limiter_window() -> None:
    limiter = RateLimiter(limit=2, window=10)
    assert limiter.check("a", 0) and limiter.check("a", 1)
    assert not limiter.check("a", 2)
    assert limiter.check("b", 2)  # separate key
    assert limiter.check("a", 12)  # window passed


def test_otp_requests_are_rate_limited(env) -> None:  # noqa: F811
    client, *_ = env
    codes = [
        client.post("/api/v1/auth/otp/request", json={"phone": "9845012345"}).status_code
        for _ in range(6)
    ]
    assert codes == [200] * 5 + [429]


@pytest.mark.parametrize("method,path", [
    ("post", "/api/v1/agent/runs"),
    ("post", "/api/v1/claims"),
    ("get", "/api/v1/agent/approvals/pending"),
    ("post", "/api/v1/rag/answer"),
])
def test_write_endpoints_need_sign_in_when_required(env, method, path) -> None:  # noqa: F811
    client, app, *_ = env
    app.dependency_overrides[get_settings] = lambda: Settings(require_auth=True)
    res = getattr(client, method)(path, **({} if method == "get" else {"json": {}}))
    assert res.status_code == 401


def test_knowledge_admin_rules(env) -> None:  # noqa: F811
    client, app, *_ = env
    body = {"title": "T", "publisher": "P"}
    # Development (no auth required, no admins): open.
    assert client.post("/api/v1/knowledge/sources", json=body).status_code != 403
    # Auth required but no admins configured: closed to everyone.
    app.dependency_overrides[get_settings] = lambda: Settings(require_auth=True)
    token = sign_in(client, "9845000001")
    assert client.post("/api/v1/knowledge/sources", json=body,
                       headers=auth(token)).status_code == 403
    # Admin list set: only listed numbers; others are refused, anonymous gets 401.
    app.dependency_overrides[get_settings] = lambda: Settings(
        require_auth=True, knowledge_admin_phones="9845000001")
    assert client.post("/api/v1/knowledge/sources", json=body).status_code == 401
    other = sign_in(client, "9845000002")
    assert client.post("/api/v1/knowledge/sources", json=body,
                       headers=auth(other)).status_code == 403
    assert client.post("/api/v1/knowledge/sources/" + str(uuid.uuid4()) + "/review",
                       json={"status": "VERIFIED", "reviewer": "x"},
                       headers=auth(other)).status_code == 403
