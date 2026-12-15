import logging

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.request_log import install_request_log


@pytest.fixture
def client() -> TestClient:
    application = FastAPI()
    install_request_log(application, "INFO")

    @application.get("/things/{thing_id}")
    def thing(thing_id: str) -> dict[str, str]:
        return {"ok": thing_id}

    @application.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/broken")
    def broken() -> None:
        raise RuntimeError("boom")

    return TestClient(application, raise_server_exceptions=False)


def test_logs_the_route_without_ids_or_query(client, caplog):
    with caplog.at_level(logging.INFO, logger="pashumitra"):
        response = client.get("/things/secret-id-9?latitude=12.97&phone=9999999999")
    line = caplog.messages[-1]
    assert line.startswith("GET /things/{thing_id} 200 ")
    assert response.headers["x-request-id"] in line
    for private in ("secret-id-9", "12.97", "9999999999"):
        assert private not in caplog.text


def test_healthy_health_checks_are_not_logged(client, caplog):
    with caplog.at_level(logging.INFO, logger="pashumitra"):
        client.get("/health")
    assert not [r for r in caplog.records if r.name == "pashumitra.request"]


def test_a_crash_is_logged_with_its_id(client, caplog):
    with caplog.at_level(logging.INFO, logger="pashumitra"):
        assert client.get("/broken").status_code == 500
    assert "GET /broken failed id=" in caplog.text
    assert "boom" in caplog.text
