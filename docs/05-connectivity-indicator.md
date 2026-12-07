# PashuMitra — Connectivity Indicator (`docs/05-connectivity-indicator.md`)

> **Task:** Day 1, Task 5 — Connectivity Badge (Person A: App and Agent)  
> **Status:** Implemented, linted, and production-built; browser offline-toggle verification pending manual check.

---

## 1. Implementation Overview

Added a lightweight, accessible connectivity status pill (`Online` / `Offline`) to the PashuMitra PWA header (`AppHeader.tsx`) using a dedicated React hook (`useOnlineStatus.ts`) and component (`ConnectivityBadge.tsx`) with zero external dependencies.

---

## 2. Files Created or Modified

- **Created:** `frontend/src/connectivity/useOnlineStatus.ts` — Reusable React hook tracking browser-reported network status.
- **Created:** `frontend/src/components/ConnectivityBadge.tsx` — Accessible status pill displaying `Online` or `Offline`.
- **Modified:** `frontend/src/components/AppHeader.tsx` — Renders `<ConnectivityBadge />` on the right side of the sticky header.
- **Modified:** `frontend/src/App.css` — Added flex header layout and high-contrast `.connectivity-badge--online` / `.connectivity-badge--offline` styles.
- **Created:** `docs/05-connectivity-indicator.md` — This document.
- **Modified:** `log.txt` — Appended Day 1, Task 5 entry.

---

## 3. How Online / Offline Detection Works

1. **Initial State:** `useOnlineStatus()` initializes React state from `navigator.onLine` (defaulting to `true` if `navigator` is unavailable).
2. **Live Updates:** Subscribes to the browser's `window` `online` and `offline` events and updates `isOnline` to `true` or `false` accordingly.
3. **UI Rendering:** `ConnectivityBadge` renders `"Online"` when `isOnline === true` and `"Offline"` when `isOnline === false`.

---

## 4. Event Listener Lifecycle & Cleanup

Inside `useOnlineStatus.ts`:
- `useEffect` registers `handleOnline` on `'online'` and `handleOffline` on `'offline'` with an empty dependency array (`[]`), so listeners attach once on mount.
- The `useEffect` cleanup function calls `window.removeEventListener('online', handleOnline)` and `window.removeEventListener('offline', handleOffline)` on unmount, ensuring no listeners remain attached after the component unmounts.

---

## 5. Accessibility & Mobile Layout Considerations

- **Screen Readers:** The badge uses `role="status"`, `aria-live="polite"`, and `aria-label="Network status: Online"` (or `Offline`) so assistive technologies announce connectivity changes politely without interrupting current speech.
- **Color + Text:** Status is communicated with clear text (`Online` / `Offline`), not color alone; the decorative dot uses `aria-hidden="true"`.
- **High Contrast:** Both states use dark text on light-tinted pills (`#144718` on `#e8f5e9` for Online; `#7a3600` on `#fff3e0` for Offline) against the `#1b5e20` header.
- **Narrow Mobile Screens:** `.app-header` uses `display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;` with `flex-shrink: 0` on `.connectivity-badge` so the badge never wraps or clips on 320px–360px screens.

---

## 6. Commands & Validation Results

Executed in `frontend/` on `2026-12-07`:
- `npm run lint` (`oxlint`): **Passed** — `0 warnings, 0 errors` (11 files).
- `npm run build` (`tsc -b && vite build`): **Passed** in `90ms`.
  - Generated `dist/manifest.webmanifest` (`0.23 kB`), `dist/sw.js`, and `dist/workbox-9c191d2f.js`.
  - Precached `7 entries (245.64 KiB)`.

No automated unit/browser tests were run in Task 5 (no test runner is configured yet).

---

## 7. Manual Verification Instructions

1. Run `cd frontend && npm run preview` and open the local URL in Chrome.
2. Confirm the header displays **Online** when connected.
3. Open Chrome DevTools → **Network** tab → set throttling to **Offline**.
4. Confirm the header badge updates immediately to **Offline** with amber styling.
5. Switch throttling back to **No throttling** and confirm it returns to **Online**.
6. Test at `360px` mobile width to verify the header brand and badge align cleanly without overflow.

---

## 8. Known Limitations

- **`navigator.onLine` ≠ Server Reachability:** `navigator.onLine` only indicates whether the browser detects a local network interface (e.g., Wi-Fi or mobile radio). A device connected to a router or tower with no internet access ("lie-fi") or an unreachable PashuMitra backend will still report `Online` until actual sync/API health checks are implemented in later tasks.
- **No Offline Persistence / Sync Yet:** The badge currently reflects browser status only; IndexedDB storage and the sync queue are deferred to upcoming tasks.
