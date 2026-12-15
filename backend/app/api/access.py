"""The one place access is decided for every route.

``enforce_declared_permission`` runs before every API route. It looks the route up in
``ROUTE_PERMISSIONS`` and applies the rule for that permission. A route with no entry is
refused, so a new route cannot be reachable until someone says who may call it.

Household-level rules (owner, member, granted paravet) stay in the routes: they depend on
which household the request is about, which only the route knows.
"""

import logging

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.api.auth import resolve_user
from app.core.config import Settings, get_settings
from app.core.permissions import (
    PERMISSIONS,
    PLATFORM_ROLE,
    PUBLIC,
    ROUTE_PERMISSIONS,
    SIGNED_IN,
    SIGNED_IN_IF_CONFIGURED,
)
from app.db.session import get_db
from app.services import roles as roles_service

log = logging.getLogger("pashumitra.access")


def permission_for(method: str, path: str) -> str | None:
    key = ROUTE_PERMISSIONS.get((method, path))
    if key is None and method == "HEAD":
        key = ROUTE_PERMISSIONS.get(("GET", path))
    return key


def enforce_declared_permission(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> None:
    # Read the header directly: a dependency on it would add an Authorization parameter to
    # every route in the published API description.
    route = request.scope.get("route")
    path = getattr(route, "path_format", None) or getattr(route, "path", None)
    key = permission_for(request.method, path) if path else None
    if key is None:
        log.error("route without a declared permission: %s %s", request.method, path)
        raise HTTPException(403, "This route has no declared permission.")
    permission = PERMISSIONS[key]
    user = None if permission.kind == PUBLIC else resolve_user(
        request.headers.get("authorization"), db
    )
    if permission.kind == PUBLIC:
        return
    if permission.kind == SIGNED_IN:
        if user is None:
            raise HTTPException(401, "Please sign in.")
        return
    if permission.kind == SIGNED_IN_IF_CONFIGURED:
        if user is None and settings.require_auth:
            raise HTTPException(401, "Please sign in.")
        return
    if permission.kind == PLATFORM_ROLE and permission.platform_role:
        try:
            roles_service.authorize_platform_role(
                db, user, settings, permission.platform_role, strict=permission.strict
            )
        except roles_service.AccessDenied as denied:
            log.warning("denied %s %s (%s): %s", request.method, path, key, denied.message)
            raise HTTPException(denied.status_code, denied.message) from denied
        return
    raise HTTPException(403, "This route has an unknown permission kind.")
