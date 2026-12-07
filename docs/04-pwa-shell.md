# PashuMitra — PWA Shell (`docs/04-pwa-shell.md`)

> **Task:** Day 1, Task 4 — Build the PWA Shell (Person A: App and Agent)  
> **Status:** Implemented and build-verified; manual browser/device checks pending.

---

## 1. Frontend Architecture & Folder Structure

The frontend lives in `frontend/` using React, Vite, TypeScript, and `vite-plugin-pwa` (per approved `ADR-007`):

```text
frontend/
├── index.html                   # PWA metadata (theme-color, mobile-web-app-capable, title)
├── package.json                 # Dependencies and scripts (dev, build, lint, preview)
├── vite.config.ts               # Vite + VitePWA manifest and Workbox config
├── tsconfig.json                # TypeScript project references
├── tsconfig.app.json            # App TypeScript compiler config
├── tsconfig.node.json           # Vite config TypeScript settings
├── .oxlintrc.json               # Oxlint configuration
├── public/                      # Static assets from Vite template
└── src/
    ├── main.tsx                 # Entrypoint: registers service worker and mounts React root
    ├── App.tsx                  # Main layout shell (AppHeader, main content, BottomNav)
    ├── App.css                  # Mobile-first shell layout & accessible component styles
    ├── index.css                # Base reset, typography, focus-visible styles
    ├── vite-env.d.ts            # Vite & vite-plugin-pwa client type declarations
    ├── components/
    │   ├── AppHeader.tsx        # Top PashuMitra header (no connectivity badge yet)
    │   └── BottomNav.tsx        # 4-tab bottom nav: Home, KNOW, WATCH, ACT
    ├── pages/
    │   ├── HomePage.tsx         # Landing screen introducing PashuMitra & planned stages
    │   └── PlaceholderPage.tsx  # "Coming Soon" placeholder view for KNOW, WATCH, ACT
    └── sw/
        └── register.ts          # Service worker registration via virtual:pwa-register
```

---

## 2. Framework & Tooling Used

- **React (`^19.3.1`) & React DOM (`^19.3.1`):** Component-based UI framework (approved in `ADR-007`).
- **Vite (`^8.4.0`) & `@vitejs/plugin-react` (`^6.3.0`):** Fast development server and production bundler.
- **TypeScript (`~7.0.2`):** Static typing for components and future shared data contracts.
- **`vite-plugin-pwa` (`^2.0.0`):** Generates `manifest.webmanifest`, Workbox service worker (`dist/sw.js`), and precache manifest for static shell assets.
- **`oxlint` (`^1.94.0`):** Fast linter included by `create-vite` template.

No unrelated UI frameworks, state libraries, offline storage libraries, or backend clients were installed in Task 4.

---

## 3. PWA Manifest & Service Worker Configuration

Configured in `frontend/vite.config.ts`:
- **Manifest:**
  - `name`: `"PashuMitra"`
  - `short_name`: `"PashuMitra"`
  - `description`: `"Voice-first, offline-first livestock health assistant."`
  - `start_url`: `"/"`
  - `scope`: `"/"`
  - `display`: `"standalone"`
  - `theme_color`: `"#1b5e20"`
  - `background_color`: `"#f7f9f7"`
  - **Icons:** Intentionally omitted in Task 4 because no PashuMitra branding icon assets exist yet (avoiding placeholder/Vite branding).
- **Service Worker:**
  - `registerType: 'autoUpdate'`
  - Workbox `generateSW` precaches `**/*.{js,css,html,svg,png,ico,txt,woff2}`
  - Registered in `frontend/src/sw/register.ts` using `virtual:pwa-register` (`immediate: true`).

---

## 4. Commands

```bash
# Install dependencies
cd frontend
npm install

# Run development server
npm run dev

# Lint
npm run lint

# Production build (TypeScript check + Vite + PWA generation)
npm run build

# Preview production build locally (serves SW and manifest)
npm run preview
```

---

## 5. Validation Results

Executed on `2026-12-07`:
- `npm run lint` (`oxlint`): **0 warnings, 0 errors** (9 files).
- `npm run build` (`tsc -b && vite build`): **Passed** in 95ms.
  - Generated `dist/manifest.webmanifest` (0.23 kB)
  - Generated `dist/sw.js` and `dist/workbox-9c191d2f.js`
  - Precached 7 entries (244.31 KiB)
  - Verified `dist/index.html` contains `<link rel="manifest" href="/manifest.webmanifest">`.
- `npm run dev -- --host 127.0.0.1 --port 4173`: **Started cleanly** (`VITE v8.4.1 ready in 135 ms`).

---

## 6. Manual Verification Still Needed

- Open `npm run preview` in Chrome / mobile emulator and verify:
  1. Mobile viewport layout (360px width) has no horizontal overflow and touch targets are comfortable.
  2. Application → Manifest in DevTools loads `/manifest.webmanifest` cleanly.
  3. Application → Service Workers in DevTools shows `sw.js` activated and controlling the page.
  4. Navigation between Home, KNOW, WATCH, and ACT works with keyboard/screen-reader focus.

---

## 7. Known Issues & Remaining Work

- **Missing App Icons:** Custom 192x192 and 512x512 PashuMitra icons are needed before browsers will show the native PWA install prompt.
- **Unimplemented Features (By Design for Task 4):** Connectivity badge (Task 5), IndexedDB offline storage, sync queue, voice/animal ID, triage/RAG, and backend APIs.
