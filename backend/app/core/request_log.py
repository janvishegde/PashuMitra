"""One log line per request, with an id that is also returned to the caller.

The line holds the method, the route template (``/api/v1/claims/{claim_id}``, not the real id),
the status and the time taken. It never holds query strings, headers or bodies, which can carry
a phone number, a location or a sign-in token.
"""

import logging
import sys
import time
import uuid

from fastapi import FastAPI, Request
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

log = logging.getLogger("pashumitra.request")


def configure_logging(level: str) -> None:
    """Send the app's own log lines to stdout. Unknown levels fall back to INFO."""
    app_log = logging.getLogger("pashumitra")
    app_log.setLevel(getattr(logging, level.strip().upper(), logging.INFO))
    if not app_log.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
        app_log.addHandler(handler)


def _route(request: Request) -> str:
    route = request.scope.get("route")
    return getattr(route, "path", "(no route)")


class RequestLogMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = uuid.uuid4().hex[:12]
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            log.exception("%s %s failed id=%s", request.method, _route(request), request_id)
            raise
        response.headers["X-Request-ID"] = request_id
        quiet = request.url.path.startswith("/health") and response.status_code < 400
        if not quiet:
            log.log(
                logging.ERROR if response.status_code >= 500 else logging.INFO,
                "%s %s %s %.0fms id=%s",
                request.method,
                _route(request),
                response.status_code,
                (time.perf_counter() - started) * 1000,
                request_id,
            )
        return response


def install_request_log(application: FastAPI, level: str) -> None:
    configure_logging(level)
    application.add_middleware(RequestLogMiddleware)
