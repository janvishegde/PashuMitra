# Phase status and to-do list (2026-12-09)

Honest view of all 12 phases. "Code done" means built and automated-tested, never that a human verified it: every item in `MANUAL-VERIFICATION-REGISTER.md` is still pending. Note: the Status column in `CLAUDE-IMPLEMENTATION-BACKLOG.md` lags behind the code for some rows (for example household authorization, photo capture and Playwright are built but still show 📝); this file is more current.

| # | Phase | Code state | Still to do (code) | Needs a human |
|---|---|---|---|---|
| 1 | Foundation | ✅ done | CI first run on GitHub | MV-1.2 sign-off, MV-1.3 real phone, MV-1.4 CI |
| 2 | Offline storage and sync | 🟡 | Pull for animals/cases (only vets pulled); background sync; photo upload sync | Real offline/reconnect on a phone (MV-2.2), conflict flow sign-off (MV-2.1) |
| 3 | Identification and records | 🟡 | Animal profile and update history; duplicate/unknown-animal flows; embedding sync decision; real model validation | Consented muzzle photos (MV-3.1), thresholds (MV-3.3) |
| 4 | Voice | 🟡 | Backend STT proxy (only if cloud STT chosen) | Mic and Kannada recognition on real phones (MV-4.2/4.3) |
| 5 | Triage, RAG, reminders | 🟡 | Phone notifications for reminders; reviewed corpus ingest | Vet review of questions, schedules and corpus (MV-5.1, 5.3, 5.7) |
| 6 | Agent | 🟡 | Action executor registry; case memory in UNDERSTAND; integration adapters; approver identity on every approval | Real vet trial of agent outcomes |
| 7 | Vet discovery and coordination | 🟡 | No-response retry then next vet; SMS adapter interface; paravet-assisted coordination; real directory ingestion (authorised sources only); real map tiles decision | Real vets and GPS (MV-7.2, 7.4) |
| 8 | Approval and claims | 🟡 | Supporting documents; claim review UI and export | Insurer view of claim needs |
| 9 | Offline and assisted workflows | 🟡 | Paravet mode (needs roles decision); outbreak map; more offline E2E scenarios | Field test with paravet (MV-8.1) |
| 10 | Interface | 🟡 | Main dashboard polish; agent run viewer; loading/empty/error patterns; axe accessibility tests | Accessibility audit (MV-10.2), Kannada review (MV-10.3) |
| 11 | Security and testing | 🟡 | Roles and permissions (vet, paravet, coop); schema contract tests; broader E2E suite; cross-household read checks on other endpoints | Roles decision (MV-11.2), legal/privacy review (MV-11.3) |
| 12 | Demo and delivery | 🟡 | Final documentation set; clean-checkout smoke test of `scripts/demo.sh` | Rehearse the demo on a phone |

## Built this session beyond the original gaps
Version-based sync conflicts and a basic resolution panel; sign-in (mock OTP) and household authorization; consent API and screen; case summary; cooperative counts API (small groups hidden); reminders, vaccination and breeding records; notification centre (in-app); settings panel; schematic vet map; muzzle photo capture and an unvalidated in-browser embedder; Playwright (2 scenarios); evaluation and release-readiness reports.

## Explicitly not claimed
Triage rules, reminder timings, Kannada text and the knowledge corpus are unreviewed. The identification model's accuracy on muzzles is unknown. Vet contact, claims submission and sign-in codes are simulated or mock. Nothing has been tested on a real phone or pushed to GitHub.

## Update 2026-12-09 (end of "do everything AI can" pass)
Built and unit/integration tested, still needing real-device or human validation: records pull + animal profile, photo confirm, agent executors/case memory/vet fallback, notifier (simulated only), claim checklist/export, outbreak map + coop dashboard, agent run viewer, provisional roles. All MV items remain pending in docs/MANUAL-VERIFICATION-REGISTER.md. Not done: axe tests, scheduler, member UI, real insurer/vet/SMS integrations, model accuracy validation.
