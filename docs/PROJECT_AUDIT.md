# PashuMitra: Project Audit (2026-12-14)

Audit against the Master Execution Prompt (§2). Branch `feature/ai-ml-core`, after commit `80c39be` plus the fixes made during this audit. Nothing is pushed. Status words and the per-feature table are in [FEATURE_STATUS.md](./FEATURE_STATUS.md).

## Summary
The repository is a working offline-first PWA with a FastAPI/PostGIS backend, not a prototype shell. The core farmer journey runs locally and passes automated tests. It is **not production-ready**: medical content is unreviewed, sign-in and all external contact are simulated, animal identification is unvalidated, nothing is deployed, and nothing has been tried on a real phone.

## Stack found
| Area | Found |
| :--- | :--- |
| Frontend | React 19, TypeScript, Vite 8, vite-plugin-pwa. No router library: five sections held in `App.tsx` state (no URLs, no browser back) |
| Local data | Dexie/IndexedDB, persistent sync queue, conflict store |
| Backend | FastAPI, SQLAlchemy 2, Alembic (single head `20261210_0019`), 43 API paths, 20 tables |
| Database | PostgreSQL 16 + PostGIS (Docker Compose), GiST index on vet locations |
| Agent | Deterministic state machine with approval binding, retries, contact attempts |
| AI/ML | DINOv2-small int8 via onnxruntime-web (general model, not muzzle-trained); BM25 retrieval over verified text; optional OpenAI-compatible model adapter, off by default |
| Voice | Browser speech recognition. Read-aloud (browser voice) on answers and the emergency check since phase C |
| Design | Own CSS, rebuilt from the owner's Stitch exports (5 mobile screens). Stitch itself was not used by the coding agent |
| Deployment | GitHub CI file (never run), Compose for the database only. No app Dockerfile, no host |

## Problems found

### Broken (found and fixed in this audit)
1. **Claim draft for an animal without an ear tag showed "Missing: nothing" with Submit disabled.** The translation key `claim.f.animal.gov_tag_id` did not exist. Added in en/kn/hi.
2. **Full-stack claim test was stale** after the redesign (triage moved to the Ask tab; "tag" also matched the new search box). Test updated.

### Security
*Updated after phase B (2026-12-14): S1, S3, S4 and S7 are fixed; see each row.*

| # | Finding | Severity |
| :-: | :--- | :--- |
| S1 | Routes were open by default. **Fixed:** sign-in is forced outside `development`/`test` and cannot be switched off there. Local development stays open | Fixed |
| S2 | Sign-in is a mock (code shown on screen). It now runs only in `development`/`test`, so a shared server has **no sign-in** until a real SMS provider exists | High (blocker) |
| S3 | Maintenance route acted across all households. **Fixed:** operators only | Fixed |
| S4 | A household member could record a "vet response". **Fixed:** operators only | Fixed |
| S5 | Households can be claimed first-come; no invitation step | Medium |
| S6 | Session token in `localStorage`; rate limiting only on OTP requests and only per process | Medium |
| S7 | There was no `households` table. **Fixed:** table and foreign keys added (migration 0020) | Fixed |
| S8 | Audit and history tables are append-only by convention, not tamper-evident | Medium |
| S9 | Server photo backups and database are not encrypted by the app | Low for pilot |

The tracked-file secret scan found nothing. It is a pattern check, not a guarantee.

### Integration problems and technical debt
- *(Fixed in phase C)* Answers and urgent alerts can be heard. Still unchecked on a real phone.
- `VetMap` is a schematic drawing, not a street map.
- No pagination on list endpoints.
- The home page still carries settings, household, consent, cooperative and notification panels in one long column.
- Triage rules are duplicated in frontend JSON and backend (guarded by a parity test).
- Server-provided text stays English in every language.
- `alembic check` against the dev database reports PostGIS "tiger" extension tables as removals, so it cannot be used as a drift gate without a filter.
- The main JS bundle is 532 kB (156 kB gzip); the model (23 MB) and WASM runtime are separate and the model is not precached, so identification needs one online load.
- The fifteen older design notes in `docs/` describe earlier states.

### Production-readiness gaps
No hosting, HTTPS, backups, error monitoring, structured logging review, app container, real SMS, real directory, vet-reviewed rules or sources, device testing, or first CI run.

## Duplicates
No duplicate screens or competing APIs found. The five-tab redesign replaced the old pages rather than adding a second set.
