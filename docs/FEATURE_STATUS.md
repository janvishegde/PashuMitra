# Feature Status (2026-12-14)

**COMPLETE** = implemented and passing automated tests or observed running locally. It does **not** mean tried on a real phone or approved by a vet. Other words: **PARTIAL**, **MOCKED**, **MISSING**, **BROKEN**, **NEEDS_MANUAL_VERIFICATION** (NMV). Update this file whenever an item changes.

## Screens: onboarding (§3A)
| Item | Status | Note |
| :--- | :--- | :--- |
| Language selection | COMPLETE | Header picker, en/kn/hi |
| Splash, welcome, onboarding tutorial | PARTIAL | Three first-run screens (language, features, permissions); no splash screen of its own |
| Login / OTP | MOCKED | Code shown on screen; sits on the ACT tab, not a start screen |
| Registration | PARTIAL | First sign-in creates a user; no form |
| Household setup | PARTIAL | Claim ownership, switch household, add members |
| Location permission | PARTIAL | Asked on ACT with a consent note |
| Mic/camera permission explanations | COMPLETE | Welcome and Help explain mic, camera, location, notifications |
| Farmer and paravet roles | PARTIAL | Roles stored; no separate paravet experience |
| Role-based access foundation: permission table for every route, platform roles in the database with history | COMPLETE / NMV | ROLES-AND-PERMISSIONS.md; Phase 2 added role choice, operator review, vet inbox and notes, cooperative link; paravet batch and insurer views not built |
| Vehicle assignment: drivers, transport requests, nearby offers, first accept wins | COMPLETE / NMV | ADR-023; offers are simulated, no push, no payment; More page only |
| Supplier offers panel, supplier screen, demo people for every role | COMPLETE / NMV | ADR-024; no payment, no click tracking; stories written, no video |

## Farmer dashboard (§3B)
| Item | Status | Note |
| :--- | :--- | :--- |
| Greeting, online/sync status, counts, attention list, vaccinations, open cases | COMPLETE | From local data |
| Household name and location | MISSING | |
| Recent animal activity | COMPLETE | Home, from local data |
| Quick actions | COMPLETE | On Home |

## KNOW (§3C, §7)
| Item | Status | Note |
| :--- | :--- | :--- |
| Register, list, search, filter, edit, soft delete | COMPLETE | Name, species, tag |
| Profile with history | COMPLETE (fields) | Breed, sex and approximate age are optional; age is stored as a birth month |
| Photo capture, consent, local storage, optional backup | PARTIAL | No gallery, quality check or delete button |
| Muzzle identification | PARTIAL / NMV | Runs, but the model is not trained for muzzles; accuracy unknown |
| Low-confidence confirmation, manual tag fallback | COMPLETE | Always asks for confirmation |
| Accuracy metrics (top-1, FAR, FRR) | MISSING | Needs a consented dataset |

## WATCH (§3D, §8, §14)
| Item | Status | Note |
| :--- | :--- | :--- |
| Vaccination log, due/overdue, reschedule, mark done | COMPLETE | |
| Vaccination calendar view | COMPLETE | Month view of recorded doses and entered due dates |
| Suggested vaccination schedule by species/age | MISSING | Needs a vet-approved schedule (MV-5.3); none is invented |
| Breeding records and reminders | PARTIAL / NMV | Intervals are placeholders |
| Phone notifications | PARTIAL | Only while the app is open or backgrounded |
| Symptom reporting, health events | COMPLETE | Health log: fixed list of sightings plus a note (typed or spoken), saved offline and synced. Dictation not tried on a real phone |
| Emergency checklist and urgent alert | PARTIAL / NMV | Works; **rules not vet-reviewed**; the rule version is stored with each case |
| Follow-up reminders for cases | COMPLETE | The farmer picks the day; shown in Watch, Home and phone notifications |

## Voice and knowledge (§9, §10)
| Item | Status | Note |
| :--- | :--- | :--- |
| Speech-to-text with text fallback | PARTIAL / NMV | Browser engine, usually needs internet |
| Text-to-speech, spoken alerts | PARTIAL / NMV | "Listen" on answers and triage results; urgent alert and voice-asked answers are read automatically. Not tried on a real phone |
| Listening animation, suggested questions | COMPLETE | Pulsing mic badge and button; three one-tap questions in en/kn/hi |
| Voice commands | MISSING | Dictation only |
| Questions queued offline | COMPLETE | |
| Cited answers, refusal without evidence | COMPLETE (mechanism) | |
| Knowledge content | MOCKED | SAMPLE text, not from a vet |
| Embedding/vector search | MISSING | BM25 word matching |
| Unsafe-question guard | PARTIAL | English only |
| WER measurement | MISSING | Code exists; no recordings |

## ACT and approvals (§3F, §3G, §11-13)
| Item | Status | Note |
| :--- | :--- | :--- |
| Nearby vets/paravets with distance and contact | COMPLETE (mechanism), MOCKED data | Fictional providers, labelled SIMULATED |
| Manual location | COMPLETE | Pick one of the seven pilot districts; distances are from its main town |
| Vet profile | COMPLETE | Name, role, distance, phone; availability shown as not confirmed |
| Real map with pins, search filters | MISSING | Schematic drawing only |
| Asking a chosen vet, owner approval, sending | COMPLETE (mechanism), MOCKED | New in phase F; nothing is sent |
| Case creation and summary | COMPLETE | Summary text is English |
| Agent state machine, retries, alternative vet | COMPLETE (mechanism) | |
| Contacting a vet, appointment | MOCKED | Nothing is sent; appointments MISSING |
| Family approval with audit history | COMPLETE | Only the household owner can approve (ADR-019); delegation not built |
| Case timeline and closure in the UI | COMPLETE | Plain-language steps in en/kn/hi; closing cancels a waiting request |

## Insurance (§3H, §15)
| Item | Status | Note |
| :--- | :--- | :--- |
| Draft, required fields, document ticks, export text | COMPLETE | |
| Submission | MOCKED | Labelled SIMULATED |
| Policy records, animal-policy link, evidence upload | MISSING | |

## Paravet, cooperative, other screens (§3I-K, §16, §17)
| Item | Status | Note |
| :--- | :--- | :--- |
| Paravet dashboard, assigned households, field history | MISSING | |
| Cooperative counts and outbreak cells | PARTIAL | Small panel; no coverage, trends or export |
| Notifications, settings, household management | COMPLETE (mechanism) | Settings and help page behind the header gear; notifications stay on Home |
| Sync status, conflict and dead-letter resolution | COMPLETE | Panels in header; conflict view shows raw data |
| Profile, privacy settings, help, About | PARTIAL | Sign-in name, consents, Help and About; no separate privacy policy |
| SMS, WhatsApp, insurer, maps adapters | MISSING | |

## Platform (§4-6, §12, §18, §20)
| Item | Status | Note |
| :--- | :--- | :--- |
| Installable PWA, offline shell, local records, queue, idempotency, auto-sync, version conflicts | COMPLETE / NMV | Never tried in airplane mode on a phone |
| Sync while app is closed | MISSING | |
| Loading/empty/error states | PARTIAL | Not uniform |
| URL routes, protected routes | MISSING | Section state only |
| Migrations, indexes, validation | COMPLETE | `households` table and foreign keys since 0020 |
| Authorization and household isolation | COMPLETE (mechanism) | Forced on outside development; first-come household claim remains |
| Authentication | MOCKED | |
| Automated tests | COMPLETE | See TESTING_REPORT.md |
| Demo data: 12 fictional households, repeatable seed and reset, scenarios | COMPLETE / NMV | DEMO-DATA-AND-SCENARIOS.md |
| Containers, HTTPS, logging, health checks, backup and restore | COMPLETE / NMV | One computer and its local network; no phone tried (DEPLOYMENT.md) |
| Public hosting, real certificate, SMS sign-in, alerting, scheduled off-site backup | MISSING | Needs a host and providers |
