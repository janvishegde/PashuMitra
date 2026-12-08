from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.models import Animal, Case, Vet
from app.schemas.health import AppHealthResponse, DatabaseHealthResponse
from app.services.seed_vets import SIMULATED_VET_SEEDS


def test_app_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "service" in body
    assert "environment" in body


def test_db_health_endpoint_when_connected(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(
        "app.api.health.check_database_health",
        lambda: (True, "Database connection healthy"),
    )
    response = client.get("/health/db")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "database": "connected",
        "detail": "Database connection healthy",
    }


def test_db_health_endpoint_when_unreachable(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(
        "app.api.health.check_database_health",
        lambda: (False, "Database is unreachable"),
    )
    response = client.get("/health/db")
    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "database": "unreachable",
        "detail": "Database is unreachable",
    }


def test_settings_configuration_isolation() -> None:
    settings = Settings(
        _env_file=None,
        app_name="PashuMitra Test",
        app_env="test",
        database_url="postgresql+psycopg://test:test@localhost:5432/test_db",
    )
    assert settings.app_name == "PashuMitra Test"
    assert settings.app_env == "test"
    assert settings.database_url.endswith("/test_db")


def test_models_and_schemas_import_cleanly() -> None:
    assert Animal.__tablename__ == "animals"
    assert Case.__tablename__ == "cases"
    assert Vet.__tablename__ == "vets"
    assert "diagnosis" not in Case.__table__.columns
    assert "prescription" not in Case.__table__.columns

    app_health = AppHealthResponse(
        status="ok", service="PashuMitra", environment="test"
    )
    db_health = DatabaseHealthResponse(
        status="ok", database="connected", detail="ok"
    )
    assert app_health.status == "ok"
    assert db_health.database == "connected"


def test_alembic_migration_configuration_loads() -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option(
        "script_location", str(backend_dir / "app" / "db" / "migrations")
    )
    script = ScriptDirectory.from_config(alembic_cfg)
    revisions = list(script.walk_revisions())
    assert len(revisions) >= 9
    assert [revisions[0].revision] == script.get_heads()  # exactly one head
    # The chain must be linear: each revision's parent is the next one in the list.
    for newer, older in zip(revisions, revisions[1:], strict=False):
        assert newer.down_revision == older.revision
    assert revisions[-1].revision == "20261207_0001"


def test_simulated_vet_seeds_are_fictional_and_marked_simulated() -> None:
    assert len(SIMULATED_VET_SEEDS) >= 3
    ids = {seed.vet_id for seed in SIMULATED_VET_SEEDS}
    assert len(ids) == len(SIMULATED_VET_SEEDS)
    for seed in SIMULATED_VET_SEEDS:
        assert seed.is_simulated is True
        assert "SIMULATED" in seed.name
        assert seed.contact_phone.startswith("+91-00000-")
