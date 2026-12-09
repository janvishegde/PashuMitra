/**
 * Frontend runtime configuration.
 *
 * VITE_API_BASE_URL is optional. When empty, requests use relative URLs
 * (e.g. /api/v1/sync/batch), which the Vite dev/preview server proxies to the
 * FastAPI backend. Set it to an absolute URL (no trailing slash) when the PWA
 * is hosted separately from the API.
 */
export function normalizeBaseUrl(value: string | undefined | null): string {
  return (value ?? '').trim().replace(/\/+$/, '')
}

export const API_BASE_URL: string = normalizeBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
)

export const SYNC_RETRY_BASE_MS = 15_000
export const SYNC_RETRY_MAX_MS = 5 * 60_000
/** While the app is open and visible, check for changes this often (picks up other phones' edits). */
export const SYNC_POLL_MS = 5 * 60_000
/** Minimum gap between automatic household downloads. */
export const RECORDS_PULL_MIN_GAP_MS = 60_000
