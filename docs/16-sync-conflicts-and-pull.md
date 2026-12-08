# 16 — Sync Conflicts, Vet Pull and Queue Housekeeping (Phase 2)

Status: ✅ implemented and tested (2026-12-08); real-phone behaviour 🔍 (MV-2.2). Builds on [`14-sync-wiring.md`](./14-sync-wiring.md) and [`12-sync-reliability-review.md`](./12-sync-reliability-review.md). Decision: ADR-015.

## Conflict policy (last-write-wins)
- Each `animal.upsert` / `case.upsert` carries the queue item's `created_at` (client clock).
- Server stores `client_changed_at` on the row. Incoming older than stored → `superseded`, row untouched. Equal or newer → applied.
- Future timestamps are clamped to server "now".
- `superseded` is stored in the idempotency table; replays return `duplicate`.
- Client: `superseded` → queue item `completed`.
- Not covered: field-level merge, user-facing conflict UI (BL-9.6), approvals.

## Action registry
`ACTION_HANDLERS` in `backend/app/services/sync_service.py` maps `action_type` to a handler returning `"applied"` or `"superseded"`. Add a new entity by writing a handler and adding one entry; unknown types return `permanent_error / UNSUPPORTED_ACTION`.

## Vet pull
`GET /api/v1/sync/vets` returns id, name, role, phone, latitude, longitude, availability and `is_simulated` (coordinates via PostGIS `ST_X/ST_Y`, no extra Python dependency). The client (`offline/sync/vetPull.ts`) replaces the local `vets` table, records `vets_last_pulled_at` in the new `meta` store, skips if pulled within 10 minutes, and leaves the cache untouched on any failure. No auth yet: vets are a public directory. Animals and cases are **not** pulled until auth and household isolation exist (BL-11.2).

## Queue housekeeping
- Dead-letter items appear in a header panel with **Retry** (back to `pending`, retries reset, sync triggered) and **Discard** (deleted).
- Completed items older than 7 days are deleted after successful syncs.
- Sync also runs when the app returns to the foreground (`visibilitychange`). True Background Sync is not implemented.

## Local database
Dexie version 2 adds the `meta` key-value store. Version 1 is unchanged; `phase2.test.ts` opens a real v1 database, upgrades it and checks data is preserved.

## Verification (2026-12-08)
`scripts/check.sh`: ruff/mypy clean, backend 37 passed + 5 skipped (no DB), frontend 61 tests, build OK. Live PostGIS: 5 passed. Live API through the Vite proxy: newer change accepted, older `superseded`, stored name stayed "Newer"; vet pull returned 3 simulated vets with coordinates.

## Known limits
- Whole-record overwrite; an older edit can be lost (ADR-015).
- Dead-letter panel and sync badge are English only and logic-tested, not DOM-tested.
- Browser behaviour checked only in tests and desktop; no real phone (MV-2.2).
