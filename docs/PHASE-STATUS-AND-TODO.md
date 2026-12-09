# Phase status and to-do list (refreshed 2026-12-09, late)

"Code done" means built and automated-tested, never that a human verified it: every item in `MANUAL-VERIFICATION-REGISTER.md` is still pending. Nothing has been tested on a real phone or pushed to GitHub. Branch: `feature/ai-ml-core`. Tests: backend 228, frontend 205, Playwright 6 (2 offline/photo + 4 axe), live Postgres 10.

| # | Phase | Code state | Still to do (code, AI-doable) | Needs a human |
|---|---|---|---|---|
| 1 | Foundation | ✅ | CI first run on GitHub (needs a push, your call) | MV-1.2, 1.3 (phone), 1.4 |
| 2 | Offline storage and sync | 🟡 | Pulling backed-up photos to a new phone; true Service-Worker Background Sync (Chromium-only, needs a phone to verify) | Offline/reconnect on a phone (MV-2.2); conflict flow sign-off (MV-2.1) |
| 3 | Identification and records | 🟡 | Embedding sync decision; server edit history; unknown-animal/duplicate flows polish | Consented muzzle photos, accuracy and thresholds (MV-3.1, 3.3) |
| 4 | Voice | 🟡 | STT proxy (only if cloud STT chosen) | Mic and Kannada on phones (MV-4.2/4.3) |
| 5 | Triage, RAG, reminders | 🟡 | Phone push notifications; reviewed corpus ingest | Vet review of questions, schedules, corpus (MV-5.1, 5.3, 5.7) |
| 6 | Agent | 🟡 | Real integration adapters (blocked on external services);  | Real vet trial of agent outcomes |
| 7 | Vet discovery and coordination | 🟡 | Real directory ingestion (authorised sources only); map tiles decision; real SMS provider (needs account) | Real vets and GPS (MV-7.2, 7.4) |
| 8 | Approval and claims | 🟡 | PDF export (new dependency); real insurer fields | Insurer view of claim needs (MV-8.2) |
| 9 | Offline and assisted workflows | 🟡 | Member-management and household-switch screens; more offline E2E scenarios | Field test with paravet (MV-8.1) |
| 10 | Interface | 🟡 | Dashboard polish; axe on Kannada and signed-in panels | Accessibility audit (MV-10.2), Kannada review (MV-10.3) |
| 11 | Security and testing | 🟡 | Roles for vet/coop beyond provisional; broader E2E; (schema contract tests done) | Roles decision (MV-11.2), legal/privacy review (MV-11.3) |
| 12 | Demo and delivery | 🟡 | Clean-checkout run of `scripts/demo.sh` (only backend steps run so far) | Rehearse on a phone |

## Done since the last list
Records pull and animal profile; photo match confirmation; agent executors, case memory, vet no-response fallback; simulated notifier; claim document checklist and text/JSON export; household checks on claims and approvals; outbreak map (consented ~11 km areas) and cooperative dashboard; agent run viewer; provisional roles (owner/member/paravet) with member API; active-household filter; axe accessibility checks; backlog statuses synced.

## Explicitly not claimed
Triage rules, reminder timings, Kannada text and the corpus are unreviewed. Muzzle identification accuracy is unknown. Vet contact, SMS, claims submission and sign-in codes are simulated or mock. Roles are provisional. The outbreak map shows farmer reports, not diagnoses.
