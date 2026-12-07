from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.db.session import check_database_health
from app.schemas.health import AppHealthResponse, DatabaseHealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=AppHealthResponse)
def health_check() -> AppHealthResponse:
    """Return application liveness status without sensitive config."""
    settings = get_settings()
    return AppHealthResponse(
        status="ok",
        service=settings.app_name,
        environment=settings.app_env,
    )


@router.get(
    "/health/db",
    response_model=DatabaseHealthResponse,
    responses={
        status.HTTP_503_SERVICE_UNAVAILABLE: {"model": DatabaseHealthResponse}
    },
)
def database_health_check() -> DatabaseHealthResponse | JSONResponse:
    """Check PostgreSQL database reachability safely."""
    is_healthy, detail = check_database_health()
    if is_healthy:
        return DatabaseHealthResponse(
            status="ok",
            database="connected",
            detail=detail,
        )

    payload = DatabaseHealthResponse(
        status="unavailable",
        database="unreachable",
        detail=detail,
    )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload.model_dump(),
    )
