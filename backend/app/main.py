from fastapi import FastAPI

from app.api.agent import router as agent_router
from app.api.approvals import router as approvals_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.knowledge import router as knowledge_router
from app.api.sync import router as sync_router
from app.api.vets import router as vets_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="PashuMitra backend API and PostGIS/Agent foundation.",
    )
    register_error_handlers(application)
    application.include_router(health_router)
    application.include_router(sync_router)
    application.include_router(agent_router)
    application.include_router(vets_router)
    application.include_router(approvals_router)
    application.include_router(knowledge_router)
    application.include_router(auth_router)
    return application


app = create_app()
