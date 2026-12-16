"""HTTP hardening (BL-11.5): security headers, CORS allow-list settings, a small rate limiter.

The rate limiter keeps counts in this process's memory. It slows guessing on a single server
and resets on restart. It does not work across several servers; use a shared store (e.g. a
gateway or Redis) for a real deployment.
"""

import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.core.config import Settings, get_settings

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response


class RateLimiter:
    """At most ``limit`` hits per ``window`` seconds per key."""

    def __init__(self, limit: int, window: float) -> None:
        self.limit = limit
        self.window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, now: float | None = None) -> bool:
        current = time.monotonic() if now is None else now
        hits = self._hits[key]
        while hits and current - hits[0] > self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            return False
        hits.append(current)
        return True

    def full(self, key: str, now: float | None = None) -> bool:
        """Whether the limit is reached, without counting a hit."""
        current = time.monotonic() if now is None else now
        return sum(1 for hit in self._hits[key] if current - hit <= self.window) >= self.limit

    def reset(self) -> None:
        self._hits.clear()


otp_request_limiter = RateLimiter(limit=5, window=600)


def limit_otp_requests(request: Request, settings: Settings = Depends(get_settings)) -> None:
    client = request.client.host if request.client else "unknown"
    otp_request_limiter.limit = max(1, settings.otp_requests_per_window)
    if not otp_request_limiter.check(client):
        raise HTTPException(429, "Too many code requests. Please wait a few minutes.")


sign_up_limiter = RateLimiter(limit=30, window=600)
# Counts wrong passwords only, per name and client, to slow guessing.
wrong_password_limiter = RateLimiter(limit=8, window=600)


def limit_sign_ups(request: Request, settings: Settings = Depends(get_settings)) -> None:
    client = request.client.host if request.client else "unknown"
    sign_up_limiter.limit = max(1, settings.sign_up_per_window)
    if not sign_up_limiter.check(client):
        raise HTTPException(429, "Too many new accounts. Please wait a few minutes.")
