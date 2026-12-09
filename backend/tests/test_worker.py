import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from test_agent_extended import env, start  # noqa: F401  (fixture reused)

from app.core import worker
from app.core.config import Settings
from app.models.vet_contact import VetContactAttempt


def test_tick_advances_only_attempts_older_than_the_timeout(env) -> None:  # noqa: F811
    client, factory, _, cid = env
    run = start(client, cid, "vet_dispatch_simulated", urgent_warning_signs=True, retry_limit=1)
    assert worker.run_expiry_tick(factory, 30) == []  # just started: not stale
    with factory() as db:
        for a in db.query(VetContactAttempt).all():
            a.started_at = datetime.now(UTC) - timedelta(minutes=45)
        db.commit()
    assert worker.run_expiry_tick(factory, 30) == [uuid.UUID(run["run_id"])]
    attempts = client.get(f"/api/v1/agent/runs/{run['run_id']}/contact-attempts").json()
    assert [a["outcome"] for a in attempts] == ["no_response", "pending"]
    assert worker.run_expiry_tick(factory, 30) == []  # new attempt is fresh


def test_loop_survives_a_failing_tick(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[int] = []

    def flaky(_factory, _minutes):
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("database hiccup")
        return []

    monkeypatch.setattr(worker, "run_expiry_tick", flaky)

    async def main() -> None:
        task = asyncio.create_task(worker._loop(object(), 0, 30))  # type: ignore[arg-type]
        for _ in range(100):
            await asyncio.sleep(0.01)
            if len(calls) >= 3:
                break
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(main())
    assert len(calls) >= 3  # kept going after the exception


def _settings(enabled: bool) -> Settings:
    return Settings(vet_timeout_worker_enabled=enabled)


@pytest.mark.parametrize("enabled", [False, True])
def test_lifespan_starts_worker_only_when_enabled_and_stops_cleanly(
    monkeypatch: pytest.MonkeyPatch, enabled: bool
) -> None:
    started: list[int] = []

    async def fake_loop(*_args) -> None:
        started.append(1)
        await asyncio.sleep(3600)

    monkeypatch.setattr(worker, "get_settings", lambda: _settings(enabled))
    monkeypatch.setattr(worker, "get_session_factory", lambda: object())
    monkeypatch.setattr(worker, "_loop", fake_loop)

    async def main() -> None:
        async with worker.lifespan(FastAPI()):
            await asyncio.sleep(0.05)

    asyncio.run(main())
    assert started == ([1] if enabled else [])


def test_cors_allows_put_and_delete_for_the_configured_origin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from fastapi.testclient import TestClient

    from app.core.config import get_settings
    from app.main import create_app

    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173")
    get_settings.cache_clear()
    try:
        client = TestClient(create_app())
        for method in ("PUT", "DELETE"):
            res = client.options(
                "/api/v1/claims/x/documents/y",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": method,
                },
            )
            assert res.status_code == 200, method
            assert method in res.headers["access-control-allow-methods"]
    finally:
        get_settings.cache_clear()
