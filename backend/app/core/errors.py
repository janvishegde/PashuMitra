"""Consistent JSON error envelope for the PashuMitra API.

Every error response has the shape::

    {"error": {"code": "NOT_FOUND", "message": "...", "details": [...] | null},
     "detail": <legacy value, kept for existing clients>}

``details`` is only present for validation errors and never echoes request
values. Unhandled exceptions return a generic message with no stack trace.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

STATUS_CODES: dict[int, str] = {
    400: "BAD_REQUEST",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMITED",
    503: "SERVICE_UNAVAILABLE",
}


def error_code_for_status(status_code: int) -> str:
    if status_code in STATUS_CODES:
        return STATUS_CODES[status_code]
    return "INTERNAL_ERROR" if status_code >= 500 else "HTTP_ERROR"


def error_body(
    status_code: int,
    message: str,
    *,
    details: list[dict[str, Any]] | None = None,
    legacy_detail: Any = None,
) -> dict[str, Any]:
    return {
        "error": {
            "code": error_code_for_status(status_code),
            "message": message,
            "details": details,
        },
        "detail": legacy_detail if legacy_detail is not None else message,
    }


async def _http_exception_handler(
    request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    message = exc.detail if isinstance(exc.detail, str) else "Request failed."
    return JSONResponse(
        status_code=exc.status_code,
        content=jsonable_encoder(
            error_body(exc.status_code, message, legacy_detail=exc.detail)
        ),
        headers=getattr(exc, "headers", None),
    )


async def _validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    # Only location, message and type; never the submitted input values.
    details = [
        {
            "loc": [str(part) for part in err.get("loc", ())],
            "msg": str(err.get("msg", "")),
            "type": str(err.get("type", "")),
        }
        for err in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content=error_body(
            422,
            "Request validation failed.",
            details=details,
            legacy_detail=details,
        ),
    )


async def _unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content=error_body(500, "Internal server error."),
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, _validation_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, _unhandled_exception_handler)
