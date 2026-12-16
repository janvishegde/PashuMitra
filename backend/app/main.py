from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.access import enforce_declared_permission
from app.api.admin import router as admin_router
from app.api.agent import router as agent_router
from app.api.approvals import router as approvals_router
from app.api.auth import router as auth_router
from app.api.cases import router as cases_router
from app.api.consents import members_router
from app.api.consents import router as consents_router
from app.api.coop import router as coop_router
from app.api.cooperatives import router as cooperatives_router
from app.api.health import router as health_router
from app.api.history import router as history_router
from app.api.insurer import router as insurer_router
from app.api.knowledge import router as knowledge_router
from app.api.offers import router as offers_router
from app.api.photos import router as photos_router
from app.api.roles import router as roles_router
from app.api.sync import router as sync_router
from app.api.transport import router as transport_router
from app.api.vet import router as vet_router
from app.api.vets import router as vets_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.core.request_log import install_request_log
from app.core.security import SecurityHeadersMiddleware
from app.core.worker import lifespan


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="PashuMitra backend API and PostGIS/Agent foundation.",
        lifespan=lifespan,
        dependencies=[Depends(enforce_declared_permission)],
    )
    register_error_handlers(application)
    application.add_middleware(SecurityHeadersMiddleware)
    origins = [o.strip() for o in settings.cors_allowed_origins.split(",") if o.strip()]
    if origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
            allow_headers=["Authorization", "Content-Type"],
        )
    install_request_log(application, settings.log_level)
    application.include_router(health_router)
    application.include_router(sync_router)
    application.include_router(agent_router)
    application.include_router(vets_router)
    application.include_router(approvals_router)
    application.include_router(knowledge_router)
    application.include_router(auth_router)
    application.include_router(consents_router)
    application.include_router(members_router)
    application.include_router(cases_router)
    application.include_router(coop_router)
    application.include_router(insurer_router)
    application.include_router(admin_router)
    application.include_router(photos_router)
    application.include_router(history_router)
    application.include_router(roles_router)
    application.include_router(cooperatives_router)
    application.include_router(vet_router)
    application.include_router(transport_router)
    application.include_router(offers_router)
    return application


app = create_app()
