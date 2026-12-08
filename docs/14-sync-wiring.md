# PashuMitra — Sync Wiring and Status Indicator (`docs/14-sync-wiring.md`)

> **Task:** BL-2.1, BL-2.2, BL-2.3 (Phase 2) · **Date:** 2026-12-08 · **Status:** Implemented and unit-tested; checked in a desktop browser; not tested on a real phone (MV-2.2) or against a running backend.

## What changed
- **`frontend/src/config.ts`** — `API_BASE_URL` from optional `VITE_API_BASE_URL` (empty = relative URLs); retry constants.
- **`frontend/src/services/apiClient.ts`** — typed JSON client; every failure becomes an `ApiError` of kind `network | timeout | http | parse`; `isBackendReachable()` checks `/health` (`navigator.onLine` cannot).
- **`frontend/vite.config.ts`** — dev and preview servers proxy `/api` and `/health` to `http://localhost:8000`, so no CORS is needed in development.
- **`frontend/.env.example`** — documents `VITE_API_BASE_URL`; `.gitignore` now allows `.env.example` (it was being ignored by `.env.*`).
- **`offline/sync/syncService.ts`** — default base URL now comes from config (explicit option still wins; existing 10 tests unchanged).
- **`offline/sync/syncCoordinator.ts`** — decides *when* to sync and exposes status:
  - runs on start, on the browser `online` event, and when new `pending` items appear while online;
  - never runs two syncs at once; keeps draining if more than one batch is waiting;
  - on failure sets an error state and retries with exponential backoff (15 s doubling, capped at 5 min); going offline cancels the timer, coming online resets it and syncs immediately;
  - `start()`/`stop()` are reference counted (safe under React StrictMode).
- **`defaultSyncCoordinator.ts`, `useSyncStatus.ts`, `components/SyncStatusBadge.tsx`** — real wiring (Dexie `liveQuery` for queue changes), a React hook, and a header badge with a "Send now" button.

## States shown to the user
| Phase | Label (example) | Meaning |
| :--- | :--- | :--- |
| `synced` | All saved | Nothing waiting. |
| `pending` | 2 waiting to send | Saved on the phone, will send automatically. |
| `syncing` | Sending… | A batch is in flight. |
| `offline` | 3 saved on phone | No network; will send on reconnect. |
| `error` | 1 waiting / Needs attention | Server unreachable (retrying) or permanent rejections (dead letters). |

Text is English only for now; Kannada strings are part of BL-10.13 (ADR-014).

## Verification (2026-12-08)
- `npm test`: **5 files, 48 tests passed** (19 new: API client 5, coordinator 14 incl. a real-queue test that an item saved offline is sent exactly once after reconnection).
- `npm run lint`: 0 warnings, 0 errors. `npm run build`: passes.
- Desktop browser (dev server): header shows "Online" and "All saved"; queuing an item with no backend running moved it to `failed`, showed the error badge "1 waiting" with a "Send now" button. This confirms auto-trigger and failure handling, not a successful sync against a live backend.

## Not done / known limits
- Nothing in the UI creates animals or cases yet, so real users queue nothing (BL-3.2).
- No successful end-to-end sync against a running FastAPI + PostgreSQL has been exercised (MV-1.1).
- The backend has no CORS configuration; hosting the PWA on a different origin from the API needs it (BL-11.5).
- No DOM component tests (no jsdom/testing-library installed); logic is tested, the badge was checked by eye.
- Per-item list, dead-letter retry/discard (BL-2.8), conflict policy (BL-2.5) and server pull (BL-2.4) remain.
