"""Background tick that moves on from vet requests that got no answer (BL-6.5, 7.7).

Simulated end to end: it only changes our own records. It is off unless
VET_TIMEOUT_WORKER_ENABLED=true, and a failed tick is logged and retried, never fatal.
"""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import FastAPI
from sqlalchemy.orm import Session, sessionmaker

from app.agents.orchestrator import expire_stale_vet_attempts
from app.core.config import get_settings
from app.db.session import get_session_factory

log = logging.getLogger("pashumitra.worker")


def run_expiry_tick(factory: sessionmaker[Session], timeout_minutes: int) -> list[UUID]:
    """One pass. Returns the run ids that were advanced."""
    with factory() as session:
        return expire_stale_vet_attempts(session, timeout_minutes=timeout_minutes)


async def _loop(
    factory: sessionmaker[Session], interval_seconds: int, timeout_minutes: int
) -> None:
    while True:
        try:
            advanced = await asyncio.to_thread(run_expiry_tick, factory, timeout_minutes)
            if advanced:
                log.info("vet timeout advanced %d run(s)", len(advanced))
        except Exception:  # keep the worker alive; the next tick retries
            log.exception("vet timeout tick failed")
        await asyncio.sleep(interval_seconds)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    task: asyncio.Task[None] | None = None
    if settings.vet_timeout_worker_enabled:
        task = asyncio.create_task(
            _loop(
                get_session_factory(),
                max(5, settings.vet_timeout_interval_seconds),
                settings.vet_timeout_minutes,
            )
        )
        log.info("vet timeout worker started")
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
