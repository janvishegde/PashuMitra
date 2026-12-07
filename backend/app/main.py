from fastapi import FastAPI

from app.api.agent import router as agent_router
from app.api.health import router as health_router
from app.api.sync import router as sync_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="PashuMitra backend API and PostGIS/Agent foundation.",
    )
    application.include_router(health_router)
    application.include_router(sync_router)
    application.include_router(agent_router)
    return application


app = create_app()
