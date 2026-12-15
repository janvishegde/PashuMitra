# Architecture (as built, 2026-12-14)

```
Phone / browser (PWA)
  React UI: Home | Know | Watch | Act | Ask
    | reads and writes
  IndexedDB (Dexie): animals, cases, vaccinations, breedings, photos,
                     questions, sync_queue, conflicts, vets
    | SyncCoordinator: idempotency keys, versions, back-off
    v HTTP /api/v1  (same origin; Vite proxy in development)
FastAPI
  api/       routes, auth dependencies
  services/  sync, triage, consent, approvals, claims, vet search, RAG
  agents/    state machine, orchestrator, executors (simulated)
    v SQLAlchemy + Alembic
PostgreSQL + PostGIS
```

## Key decisions (see `decisions/architecture-decisions.md`)
- **Offline first:** the UI reads the local database; the server is a sync target.
- **No last-write-wins:** edits carry the version they were based on; stale edits become conflicts the user resolves.
- **Safety by construction:** triage is deterministic rules; answers quote verified sources or refuse; external actions need a recorded approval bound to a hash of the action.
- **Adapters for the unavailable:** OTP, model provider and vet contact are replaceable; current ones are mock, none and simulated.

## Where things live
| Concern | Path |
| :--- | :--- |
| Screens / components | `frontend/src/pages`, `frontend/src/components` |
| Local data and sync | `frontend/src/offline` |
| Domain logic | `frontend/src/{animals,records,reminders,triage,ask,vets,voice,identification}` |
| API, services, agent | `backend/app/{api,services,agents}` |
| Schema | `backend/app/models`, `backend/app/db/migrations` |
| Shared contracts and fixtures | `contracts/`, `shared/` |

## Release
Caddy (HTTPS, static app, proxy) in front of one API process and PostGIS, in Docker (`deploy/`). See `DEPLOYMENT.md`.

## Not present
URL routing, service-worker background sync, object storage, vector database, message queue, hosted environment.
