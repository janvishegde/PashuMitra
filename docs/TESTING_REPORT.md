# Testing Report (run 2026-12-14, macOS, local)

| Check | Result |
| :--- | :--- |
| Backend ruff | pass |
| Backend mypy | pass, 70 files |
| Backend pytest | 256 passed, 16 skipped (live-Postgres), 1 expected failure |
| Backend live PostgreSQL (`-m postgres`, test database) | 16 passed |
| Alembic | single head `20261210_0019` |
| Frontend oxlint | no errors |
| Vitest | 287 passed (35 files) |
| `tsc -b` + `vite build` | pass; precache 16 entries, 651 KiB; main JS 532 kB (156 kB gzip) |
| Playwright, Chromium, with backend running | 32 passed (after fixing the two items in PROJECT_AUDIT.md) |
| Secret scan (tracked files) | nothing found |

Commands: `bash scripts/check.sh` for lint, types, tests and build; `cd frontend && ./node_modules/.bin/playwright test` with the backend on port 8000. Restart the backend before each full-stack run (sign-in code limit). The run writes `AUTO-*`/`E2E-*` rows to the development database; `scripts/clean_e2e_data.py` removes them.

## Not measured or not done
| Metric / check | Why |
| :--- | :--- |
| Animal ID top-1, false accept, false reject | no consented photos |
| Speech word error rate | no recordings |
| RAG citation accuracy, refusal rate on a real corpus | no reviewed corpus |
| Triage urgent recall on real cases | rules unreviewed; only 25 hand-made fixtures (25/25, `EVALUATION-REPORT.md`, 2026-12-08) |
| Real Android device, airplane mode, camera, microphone | needs hardware and a person |
| Screen-reader and low-literacy usability | manual |
| GitHub CI | nothing pushed |
| Load and penetration testing | not done |

Manual items are tracked in `MANUAL-VERIFICATION-REGISTER.md` and stay pending.

## Phases B and C (2026-12-14)
| Check | Result |
| :--- | :--- |
| Backend pytest | 280 passed, 19 skipped, 1 expected fail |
| Live PostgreSQL | 19 passed |
| ruff, mypy | pass |
| Vitest | 297 passed |
| tsc, oxlint, vite build | pass (main JS 538 kB, 157 kB gzip) |
| Playwright with backend | 36 passed |
| Migration 0020 on the development database | applied; 101 animals before and after |

Read-aloud is tested with a fake speech engine only.

## Phase D (2026-12-14)
| Check | Result |
| :--- | :--- |
| Backend pytest | 285 passed, 19 skipped, 1 expected fail |
| Live PostgreSQL | 19 passed |
| Vitest | 303 passed |
| Playwright with backend | 39 passed |
| Migration 0021 on the development database | applied; 123 animals before and after |

## Phase E (2026-12-14)
| Check | Result |
| :--- | :--- |
| Backend pytest | 292 passed, 19 skipped, 1 expected fail |
| Live PostgreSQL | 19 passed |
| ruff, mypy | pass |
| Vitest | 308 passed |
| tsc, oxlint, vite build | pass (main JS 576 kB, 167 kB gzip) |
| Playwright with backend | 41 passed |
| Migration 0022 on the development database | applied; 161 animals before and after |

The new browser tests check that a health entry and its "checked" update are accepted by the real server, and scan the filled Watch page with axe. Phone and desktop layouts were looked at in headless Chromium screenshots.

## Phase F (2026-12-14)
| Check | Result |
| :--- | :--- |
| Backend pytest | 297 passed, 19 skipped, 1 expected fail |
| Live PostgreSQL | 19 passed |
| ruff, mypy | pass |
| Vitest | 308 passed |
| tsc, oxlint, vite build | pass (main JS 598 kB, 172 kB gzip) |
| Playwright with backend | 43 passed |

No database migration. Two new browser tests run the request, approval, simulated sending and closing flow, and the urgent flow, against the real server, with an axe scan of the filled ACT page. Phone-width screens were looked at in headless Chromium.

## New look (2026-12-14)
| Check | Result |
| :--- | :--- |
| Vitest | 308 passed |
| tsc, oxlint, vite build | pass (JS 609 kB, 175 kB gzip; CSS 28 kB) |
| Playwright with backend | 43 passed, including axe on every tab in en, kn and hi |
| Secret scan | no likely secrets |

Backend unchanged, so its tests were not run again. Screens were looked at in headless Chromium at 390 and 1440 px in English and Kannada. Browser tests were updated for the new menu names.

Fonts added the same day: 308 Vitest and 43 Playwright pass again. The built app was installed in headless Chromium, the network cut and the page reloaded: all three fonts loaded and no request went to another site.

## Release (2026-12-15)
Run on the owner's Mac (Docker Desktop).

| Check | Result |
| :--- | :--- |
| Release containers build and start on an empty database (22 migrations) | pass, after declaring `httpx` |
| `scripts/smoke_release.sh` | pass |
| Playwright against the release over HTTPS | 43 passed (includes the in-browser model under the content policy) |
| Playwright against the dev server | 43 passed |
| Offline reload of the release | pass, no policy or page errors |
| Backup, damage, restore | counts and schema equal, damage gone; damaged file refused |
| Phone mode from this Mac by its network address | certificate download and HTTPS pass; database and API ports closed |
| `REQUIRE_AUTH=true` | protected routes 401; sign in, claim, sync 200 |
| `APP_ENV=production` | test code refused (503) |
| Faked `X-Forwarded-For` | does not dodge the sign-in limit |
| CI backend job copied into a clean Linux container | ruff, mypy pass; 300 passed, 19 skipped, 1 xfailed |
| CI frontend job copied into a clean Linux container | lint pass; 308 passed; build pass |
| Live PostGIS tests from a clean Linux container | 19 passed |

**Found and fixed:** `httpx` was listed only as a developer tool, so a clean install of the server crashed on start.

**Not done:** no real phone, and GitHub Actions has not run.

## Demo data (2026-12-15)
| Check | Result |
| :--- | :--- |
| `scripts/check.sh` | pass: 308 backend (20 skipped, 1 xfailed), 312 frontend, build |
| Live PostGIS tests (includes seed, reset twice, vet no-answer) | 20 passed |
| Playwright on the dev server | 43 passed |
| Release walk-through at phone size: sign-in download, approve, reject, claim draft, urgent case, silent vet, offline add + reload + reconnect, cooperative view | pass |
| Second demo account | own 2 animals and 1 approval; first family's records refused (403) |
| Reset with `APP_ENV=production` | refused |

Not run on a real phone.

## Role-based access, Phase 1 (2026-12-15)
| Check | Result |
| :--- | :--- |
| `scripts/check.sh` | see log.txt for the final run |
| Every route has a declared permission and none is stale; unlisted route refused | pass |
| Permission document matches the code | pass |
| Platform roles: open in development, closed when required, suspension beats the settings list, request and approve, no self-granted administrator, revoke keeps history | pass |
| Household matrix (owner, member, paravet with and without grant, outsider) | pass |
| Live PostGIS: migration 0023, unique role per scope, user deletion keeps audit | pass (21 live tests) |
| Release rebuilt on a fresh database, 43 browser tests | pass |

## Role-based access, Phase 2 (2026-12-16)
| Check | Result |
| :--- | :--- |
| `scripts/check.sh` (ruff, mypy, 334 backend tests, 316 Vitest, build) | pass |
| Live PostGIS, 356 backend tests including the vet inbox | pass |
| Role requests: unknown keys and ID numbers refused, medicine shop needs licence, notice must be accepted | pass |
| Operator decision: scope pinned, audit kept, nobody approves their own request | pass |
| Vet routes closed to everyone but a verified vet the case was sent to; household roles may read notes | pass |
| Cooperative totals limited to the staff member's cooperative | pass |
| Release rebuilt on a fresh database, 44 browser tests (two-person driver request and approval) | pass |
| Screens at phone size with a screen reader, Kannada and Hindi read by a native speaker | NOT DONE (MV-10.3, MV-11.2) |

## Role-based access, Phase 3: vehicle assignment (2026-12-17)
| Check | Result |
| :--- | :--- |
| `scripts/check.sh` (ruff, mypy, 346 backend tests, 316 Vitest, build) | pass |
| Live PostGIS, 368 backend tests including migration 0025 | pass |
| Nothing reaches a driver before the owner approves; refusal tells nobody; only the owner approves | pass |
| Radius steps 5, 10, 20 km; unverified, unavailable and too-far drivers never asked | pass |
| Driver sees only distance and count before accepting; pickup and phone only for the winner | pass |
| First accept wins; stale version cannot win; others withdrawn | pass |
| Trip steps in order, only for the winner; cancel withdraws and hides the pickup | pass |
| Call list: only drivers who chose it, only after approval | pass |
| Driver place needs consent, is rounded and can be removed; driver routes closed to others | pass |
| Release rebuilt on a fresh database, 45 browser tests (driver, operator and family in three browsers) | pass |
| Real drivers, real phones, a real road, a screen reader, Kannada and Hindi review | NOT DONE (MV-11.2, MV-10.3) |

## Role-based access, Phase 4: supplier offers, demo data (2026-12-18)
| Check | Result |
| :--- | :--- |
| `scripts/check.sh` | see log.txt for the final run |
| Offers list takes a district and a kind only; unapproved, rejected, withdrawn offers hidden | pass |
| Medicine offers carry no headline; only a verified supplier proposes; operator approves | pass |
| Supplier learns a family only after the owner approves; member cannot approve; outsider refused | pass |
| Panel rules (household only, no open case, no voice, 7-day dismissal) | pass (Vitest) |
| Demo seed: a person for every role, no operator, offers and drivers present, idempotent | pass |
| Release on a fresh database with demo data, 46 browser tests including the panel with an axe check | pass |
| A person recording a demo video, Kannada and Hindi review, a screen reader on the panel | NOT DONE |
