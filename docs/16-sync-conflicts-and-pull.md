# 16 — Sync Conflicts, Vet Pull and Queue Housekeeping (Phase 2)

Status: ✅ implemented and tested (2026-12-09, version-based; the 2026-12-08 last-write-wins version was replaced); real-phone behaviour 🔍 (MV-2.2). Builds on [`14-sync-wiring.md`](./14-sync-wiring.md) and [`12-sync-reliability-review.md`](./12-sync-reliability-review.md). Decision: ADR-015.

## Conflict policy (version-based optimistic concurrency, ADR-015 replacement)
Last-write-wins was **rejected** by the owner on 2026-12-08. It was removed in migration `20261209_0009` (`client_changed_at` dropped).
- `animals` and `cases` carry an integer `version`: 1 on creation, +1 on every accepted update.
- Every queue item is sent with `base_version`, the version the phone last saw (0 for a record never synced). The client computes it at send time from the confirmed local `version`, plus one for each earlier change to the same record in the same batch.
- The server applies a change only if `base_version` equals the stored version (creation: record absent and base 0 or missing). Otherwise it returns `status: "conflict"`, `error_code: "VERSION_CONFLICT"`, `server_version` and `server_record`, and applies **nothing**. A missing base on an existing record counts as stale.
- The refused change is stored whole in `sync_conflicts` (client payload, base version, server version, server snapshot, `status: open`). Nothing is silently lost.
- A conflict result is stored with the idempotency key and **replays as a conflict**, never as `duplicate`, so the client cannot lose it by retrying.
- Client: a conflict is written to the Dexie `conflicts` table (db v4) with the local payload and the server record, the queue item is marked completed (it must not be retried blindly), and the local record is left as the user made it. Accepted results store the new `version` on the local record.
- Phone clocks are not used for ordering.
- **Not decided or built:** how a conflict is resolved (keep mine, keep theirs, merge), the conflict screen (BL-9.6), and server-side endpoints to list or resolve `sync_conflicts`. Until then conflicts stay `open`.
- Known edge: records synced before this change have a server version of 1 but no local `version`, so their first edit conflicts and is preserved. Only development data is affected. If an earlier change in a batch fails with a retryable error, later changes to the same record in that batch are preserved as conflicts rather than applied.

## Action registry
`ACTION_HANDLERS` in `backend/app/services/sync_service.py` maps `action_type` to a handler returning a `HandlerOutcome` (applied with the new version, or conflict). Add a new entity by writing a handler and adding one entry; unknown types return `permanent_error / UNSUPPORTED_ACTION`.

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
- Whole-record updates (no field-level merge): a conflicting edit is preserved but must be resolved by a person, and the resolution flow does not exist yet.
- Dead-letter panel and sync badge are English only and logic-tested, not DOM-tested.
- Browser behaviour checked only in tests and desktop; no real phone (MV-2.2).
