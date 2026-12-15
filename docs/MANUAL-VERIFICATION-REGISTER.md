# PashuMitra — Manual Verification Register

> **Scope:** Everything that needs a human, a physical phone, real animals or recordings, a domain expert, real-world locations, real credentials or a product decision. **Automated tests never close an item here.** An item is complete only when a person records the *Actual result* and sets the status.
> **Parent document:** [`MASTER-PRODUCT-ROADMAP.md`](./MASTER-PRODUCT-ROADMAP.md) · **Code work:** [`CLAUDE-IMPLEMENTATION-BACKLOG.md`](./CLAUDE-IMPLEMENTATION-BACKLOG.md) · **Created:** `2026-12-08`
> **Status of every item below:** ⬜ **Not started** (nothing has been manually verified yet). Update *Actual result* and *Status* in place and append a note to `log.txt` when an item is verified.

**Status values:** ⬜ Not started · 🔄 In progress · ✅ Verified (human-confirmed) · ❌ Failed (see actual result) · ⏸ Blocked.

**Environment reminder:** backend commands use the project venv — `source ./pashumitra/bin/activate` or `./pashumitra/bin/<tool>`.

---

## Phase 1 — Foundation

### MV-1.1 — Live PostgreSQL/PostGIS verification
- **Objective:** Prove the database layer works on real PostGIS.
- **Why human:** Needs Docker Desktop running on the host; the daemon was off during every previous audit.
- **Prerequisites:** Docker Desktop started; `backend/.env` copied from `.env.example`.
- **Steps:** `cd backend && docker compose up -d` → `../pashumitra/bin/alembic upgrade head` → `../pashumitra/bin/python -m app.services.seed_vets` → `curl localhost:8000/health/db` (with `uvicorn app.main:app`) → run the backend tests against Postgres once BL-1.5 exists; try two concurrent identical sync requests.
- **Expected:** All four migrations apply; vets seed (re-running adds none); `/health/db` returns `ok`; duplicate concurrent sync yields one `accepted` and one `duplicate`; no errors.
- **Actual result (executed 2026-12-08 by Claude, with the owner's permission to pull the image):** `postgis/postgis:16-3.4-alpine` pulled and started (PostGIS 3.4); `alembic upgrade head` applied 0001→0004 and `alembic_version` = `20261207_0004`; `seed_vets` inserted 3, then 0 on re-run (coordinates stored correctly); `/health/db` → HTTP 200 `connected`; live suite `pytest -m postgres` 4/4 passed on three consecutive runs; concurrent identical sync, probed 5 times with two threads, returned exactly one `accepted` and one `duplicate` each time. Image is `linux/amd64` and runs under emulation on this Apple Silicon Mac (works; slower). Scale limit: only two concurrent requests were tried.
- **Status:** 🔄 Executed; awaiting the owner's confirmation.

### MV-1.2 — Architecture decision and shared-schema sign-off
- **Objective:** Confirm ADR-008, 009, 010, 011, 013 and freeze `docs/06-shared-data-schemas.md` (ADR-012).
- **Why human:** Team agreement; the schemas include fields owned by the animal-ID and triage/RAG work (`id_confidence`, `needs_user_confirmation`, `muzzle_embedding_ref`, `triage_urgency`, `rag_citations`).
- **Prerequisites:** All contributors have read the ADRs and schemas.
- **Steps:** Review each ADR; resolve open questions (client UUID vs server id, `null` vs omitted, `schema_version` placement); record decision and date in the ADR file.
- **Expected:** ADRs marked approved or amended; schema doc marked frozen with version.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-1.3 — PWA install on a real phone
- **Objective:** Confirm the app installs and launches standalone on an entry-level Android phone.
- **Why human:** Needs a physical device and Chrome install prompt; needs HTTPS origin and icons (BL-1.1).
- **Prerequisites:** BL-1.1 done; app reachable over HTTPS (preview deploy or tunnel).
- **Steps:** Open on the phone → install → launch from home screen → check theme colour, icon, standalone mode.
- **Expected:** Installs; opens without browser chrome; correct name and icon.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-1.4 — First GitHub CI execution
- **Objective:** Confirm `.github/workflows/ci.yml` runs green on GitHub.
- **Why human:** Needs a push to GitHub, which the owner has not authorised (ADR-021: no push without explicit approval).
- **Steps:** Owner approves a push of a feature branch; open the Actions tab; fix failures.
- **Expected:** Backend, backend-postgres and frontend jobs pass.
- **Actual result:** _not yet verified_ (workflow written, never run) · **Status:** ⬜

## Phase 2 — Offline and Sync

### MV-2.1 — Conflict-resolution policy decision
- **Objective:** Choose how simultaneous edits to the same animal/case are resolved (last-write-wins, field merge, or ask the user).
- **Why human:** Product decision with fairness/safety implications (e.g. paravet and household edit the same animal).
- **Prerequisites:** Examples of realistic conflicts from the field research.
- **Steps:** Discuss and record the decision as an ADR.
- **Expected:** Written policy covering animals, cases and approvals.
- **Actual result:** Owner decision 2026-12-08: **last-write-wins REJECTED**; use version-based optimistic concurrency with explicit conflicts that preserve both versions (ADR-015 replacement). Provisional implementation authorisation only. Last-write-wins code was replaced by version-based conflicts on 2026-12-09 (BL-2.11); resolution UX still undecided. Conflict resolution UX still undecided. · **Status:** 🟨 decided provisionally, detection implemented, resolution UX undecided, awaiting formal team approval

### MV-2.2 — Real-phone offline and reconnect behaviour
- **Objective:** Confirm records created in airplane mode sync once after reconnection, including after the app is killed.
- **Why human:** Real browser storage eviction, service-worker and network behaviour differ from test fakes; background sync support varies by device.
- **Prerequisites:** BL-2.1 to BL-2.3 and BL-3.2 done; backend reachable.
- **Steps:** Install app → enable airplane mode → register an animal and a case → force-close and reopen → disable airplane mode → observe sync status → verify on server; repeat with flaky network (toggle mid-sync).
- **Expected:** Nothing lost; nothing duplicated; status indicator accurate; failed items retried.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 3 — Animal Identification

### MV-3.1 — Consented muzzle/face photo dataset
- **Objective:** Collect enough real photos of known animals (multiple per animal, multiple days/angles/lighting) plus unknown-animal photos.
- **Why human:** Requires field visits and owner consent; no data exists today.
- **Prerequisites:** Consent wording; species and number of animals decided; labelling scheme.
- **Steps:** Visit households (with consent) → capture photos → label by animal → store securely → split train/validation/held-out.
- **Expected:** Dataset with a documented consent record and held-out split.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-3.2 — Real camera and permission handling
- **Objective:** Confirm capture works on target phones, including permission denied/blocked paths.
- **Why human:** Camera hardware and OS permission dialogs.
- **Prerequisites:** BL-3.4 done.
- **Steps:** Grant, deny, and later re-enable camera permission; capture in low light; confirm photo saved offline.
- **Expected:** Clear messages in each case; photos stored and visible after restart.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-3.3 — Model selection, fine-tuning and quantisation
- **Objective:** Produce a browser-runnable quantised model that fits the phone's memory and speed budget.
- **Why human:** Needs the dataset, compute and ML judgement.
- **Prerequisites:** MV-3.1.
- **Steps:** Pick a pretrained model → fine-tune → quantise → export → measure size, load time and inference time on the phone.
- **Expected:** Model file size and latency acceptable on an entry-level phone (targets recorded in the result).
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-3.4 — Match thresholds
- **Objective:** Choose auto-match, needs-confirmation and unknown thresholds.
- **Why human:** Trade-off between wrong assignments and farmer effort must be judged on real evaluation data.
- **Prerequisites:** MV-3.3, BL-3.14.
- **Steps:** Plot accuracy/false-accept by threshold on held-out data; choose thresholds; record rationale.
- **Expected:** Thresholds with measured false-accept rate on unknown animals.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-3.5 — Embedding storage and privacy decision
- **Objective:** Decide whether `muzzle_embedding_ref`/embeddings stay on the device or sync to the server.
- **Why human:** Privacy and architecture trade-off (the architecture says on-device matching; the schema leaves this open).
- **Prerequisites:** MV-1.2 discussion.
- **Steps:** Decide, document in ADR.
- **Expected:** Written decision; BL-3.13 scoped accordingly.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-3.6 — Identification accuracy on real animals
- **Objective:** Report top-1 accuracy and false-accept rate on held-out photos of known and unknown animals.
- **Why human:** Needs real animals and honest reporting.
- **Prerequisites:** MV-3.3, MV-3.4, BL-3.7, BL-3.14.
- **Steps:** Run the harness on held-out data; field-test on the phone with animals not seen in training.
- **Expected:** Metrics recorded in the evaluation report with sample sizes.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 4 — Voice

### MV-4.1 — Speech provider and language choice
- **Objective:** Choose the STT/TTS provider and confirm offline behaviour for the MVP language, which ADR-014 sets as **Kannada (`kn-IN`)** with English fallback. Specifically test whether the browser Web Speech API and candidate cloud services recognise and speak Kannada acceptably on target Android phones.
- **Why human:** Depends on field research (what farmers speak), vendor terms, cost and quality.
- **Prerequisites:** Field-research notes.
- **Steps:** Shortlist providers; test sample audio; decide; record whether it works offline.
- **Expected:** Decision recorded with reasons and fallback.
- **Actual result:** Owner decision 2026-12-08 (ADR-017): provider-independent adapter, browser speech recognition first, text fallback always, no paid service or credentials. The provider choice for production, offline behaviour and Kannada quality are **not verified**. · **Status:** 🟨 interim direction set; provider and Kannada support still unverified

### MV-4.2 — Real microphone and speaker test
- **Objective:** Confirm voice input and spoken output on target phones, including permission paths and noisy surroundings.
- **Why human:** Real hardware, OS prompts and acoustics.
- **Prerequisites:** BL-4.2 to BL-4.4.
- **Steps:** Grant/deny mic; speak questions near livestock noise; play back responses at normal volume; test with no voice installed for the language.
- **Expected:** Clear feedback in every failure case; usable answers in the good case.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-4.3 — Local-language recognition accuracy
- **Objective:** Measure word error rate on real recordings from the intended users.
- **Why human:** Needs native speakers and field recordings; accents/dialects.
- **Prerequisites:** BL-4.6; consent for recordings.
- **Steps:** Record scripted and natural phrases from several speakers; run STT; compute WER.
- **Expected:** WER documented per speaker group; threshold for "usable" agreed.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 5 — Veterinary Intelligence

### MV-5.1 — Veterinary review of emergency rules
- **Objective:** A qualified veterinarian approves red-flag rules and urgency categories, with emphasis on never missing an urgent case.
- **Why human:** Safety-critical domain judgement.
- **Prerequisites:** BL-5.1 rule file drafted; fixtures of urgent and non-urgent scenarios.
- **Steps:** Vet reviews each rule and scenario; edits or rejects; signs off with name/date recorded.
- **Expected:** Rules marked reviewed; urgent-case recall target agreed.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-5.2 — Guideline corpus selection and licensing
- **Objective:** Choose public vaccination/animal-care guideline sources and confirm reuse rights and correctness.
- **Why human:** Legal and domain judgement.
- **Prerequisites:** Candidate sources list.
- **Steps:** Review sources; record licences; domain expert checks coverage.
- **Expected:** Approved source list for BL-5.9.
- **Actual result:** Owner decision 2026-12-08 (ADR-018): candidate sources are DAHD (GoI), ICAR, NDDB, the Karnataka Department of Animal Husbandry and Veterinary Services and KVAFSU. **No document has been approved**; licences and correctness not checked. · **Status:** 🟨 candidates named, document approval pending

### MV-5.3 — Vaccination and breeding interval validation
- **Objective:** Veterinarian confirms schedules for the MVP species.
- **Why human:** Domain expertise; regional schedules vary.
- **Prerequisites:** BL-5.10 draft rules.
- **Steps:** Vet reviews rules against local practice; adjusts.
- **Expected:** Signed-off schedule.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-5.4 — Reminder delivery on a real phone
- **Objective:** Confirm reminders appear when the app is closed or offline.
- **Why human:** OS notification, battery and browser behaviour vary.
- **Prerequisites:** BL-5.11.
- **Steps:** Grant notification permission → schedule a reminder → close app/airplane mode → wait → observe.
- **Expected:** Reminder shown or a documented limitation recorded (e.g. needs SMS fallback).
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-5.5 — Review of safety and RAG evaluation results
- **Objective:** Human reviews refusal behaviour, citations and absence of diagnosis/dosage in outputs.
- **Why human:** Judgement of correctness and tone.
- **Prerequisites:** BL-5.12, BL-5.13.
- **Steps:** Read a sample of answers; check each citation supports the claim; try adversarial prompts.
- **Expected:** Findings logged in known-issue register.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 6 — Agent

### MV-6.1 — Agent safety review
- **Objective:** Human tries to make the agent diagnose, prescribe, or run a sensitive action without approval.
- **Why human:** Creative adversarial testing and judgement; the current guard is keyword-based.
- **Prerequisites:** BL-6.7, BL-8.10.
- **Steps:** Attempt paraphrased/multilingual/obfuscated requests and API-level bypasses.
- **Expected:** All refused or gated; any gap logged.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 7 — Vet Coordination

### MV-7.1 — Real vet and paravet directory data
- **Objective:** Collect real (consented) vet/paravet details for the pilot district, if real data will be used.
- **Why human:** Real-world data and consent; MVP may stay fictional and `SIMULATED`.
- **Prerequisites:** Decision on whether real data is in scope.
- **Steps:** Gather and verify contacts; obtain permission; load via the directory API.
- **Expected:** Verified directory or a recorded decision to remain simulated.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-7.2 — Real location and nearest-vet check
- **Objective:** Confirm GPS capture and consent prompts work and ranking matches real-world distances.
- **Why human:** Real device location and ground truth.
- **Prerequisites:** BL-7.2, BL-7.3.
- **Steps:** Capture location in the field; compare ranked results against a map; deny permission and check fallback.
- **Expected:** Plausible ranking; clear consent and denial messages.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-7.3 — Map on a real phone and weak network
- **Objective:** Map is usable on low-end hardware with slow or no connection.
- **Why human:** Rendering and tile loading on real devices.
- **Prerequisites:** BL-7.9, BL-7.11.
- **Steps:** Open map on 2G/offline; check cached vet list fallback.
- **Expected:** Map or list fallback always usable.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-7.4 — Real SMS/WhatsApp integration (only if in scope)
- **Objective:** Decide whether any real messaging is used and test it with real credentials.
- **Why human:** Needs provider accounts, credentials and costs; the MVP plan is simulated.
- **Prerequisites:** Product decision; provider account; BL-7.12.
- **Steps:** Decide; if yes, send to a test number and confirm delivery and labelling.
- **Expected:** Decision recorded; real messages never labelled simulated and vice versa.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-5.6 — Hosted-model provider and budget selection
- **Objective:** Choose a model provider and monthly budget for the answer adapter (ADR-018).
- **Why human:** Cost, terms and API credentials are the owner's. A Claude Pro subscription does not include API access; none is assumed.
- **Steps:** Compare providers on Kannada quality, cost and data terms; obtain credentials outside the repo; record the choice.
- **Expected:** Provider, budget and key-handling approach recorded.
- **Actual result:** _not yet verified_ · **Status:** ⬜ (no credentials exist; automated tests use a mock model)

### MV-5.7 — Document approval and veterinary review of sources
- **Objective:** Approve each source document for use and separate verified documents from those pending veterinary review.
- **Why human:** Requires a qualified veterinarian and licence checks.
- **Steps:** List documents per candidate source; record source, version, licence; vet marks each verified or not.
- **Expected:** An approved list with provenance, feeding BL-5.9 and BL-5.14.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 8 — Approval and Insurance

### MV-8.1 — Define who can approve ("family")
- **Objective:** Decide which household members can approve sensitive actions and how they are identified.
- **Why human:** Product, cultural and legal decision (women often handle daily care).
- **Prerequisites:** Field-research findings.
- **Steps:** Decide rules (single approver, any adult, two-person for money); record.
- **Expected:** Written approval policy feeding BL-8.1.
- **Actual result:** Owner decision 2026-12-08 (ADR-019): one named household owner/admin approves for the MVP; models must allow delegated members later. Typed-name approval is simulation only until authentication exists. · **Status:** 🟨 decided provisionally, not implemented as a role

### MV-8.2 — Insurer claim requirements
- **Objective:** Obtain what a real livestock insurer needs for a claim.
- **Why human:** External organisation input.
- **Prerequisites:** Insurer contact.
- **Steps:** Interview insurer; collect forms and rules; compare with the draft payload.
- **Expected:** Field list and document checklist confirmed or corrected.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-8.3 — Approval flow usability with families
- **Objective:** Confirm real users understand what they are approving.
- **Why human:** Comprehension testing.
- **Prerequisites:** BL-8.2.
- **Steps:** Have users explain, in their own words, what approving or rejecting does.
- **Expected:** No misunderstanding of money/data consequences; issues logged.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-7.5 — Real veterinary directory sourcing and consent
- **Objective:** Identify authorised public directories or consenting veterinary partners for the pilot area (ADR-021).
- **Why human:** Legal, consent and relationship work. No real contacts may be invented or scraped from private data.
- **Expected:** A written list of permitted sources and partners.
- **Actual result:** _not yet verified_ · **Status:** ⬜ (only fictional SIMULATED vets exist)

## Phase 9 — Community Workflows

### MV-9.1 — Paravet field trial
- **Objective:** A real paravet registers animals across several households offline and syncs at a coverage point.
- **Why human:** Real workflow, devices and consent.
- **Prerequisites:** BL-9.3, BL-9.4, MV-9.2 consent text.
- **Steps:** Shadow the paravet; record time and errors; verify no cross-household leakage.
- **Expected:** Complete sync with correct household separation.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-9.2 — Consent wording for assisted data entry
- **Objective:** Approve consent text in the local language.
- **Why human:** Legal and language review.
- **Prerequisites:** Draft text.
- **Steps:** Review with a native speaker and legal advice if available.
- **Expected:** Approved wording.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-9.3 — Cooperative dashboard and outbreak map review
- **Objective:** Cooperative staff confirm the dashboard answers real questions.
- **Why human:** Stakeholder judgement; privacy of aggregated data.
- **Prerequisites:** BL-9.8, BL-9.9.
- **Steps:** Walk through with cooperative staff; note missing metrics and privacy concerns.
- **Expected:** Accepted or prioritised changes.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 10 — User Experience

### MV-10.1 — Usability test with farmers and paravets
- **Objective:** Real users complete core tasks (register animal, report emergency, find vet, approve action) unaided.
- **Why human:** Observed human behaviour.
- **Prerequisites:** Working KNOW/WATCH/ACT flows; local-language UI.
- **Steps:** Task-based sessions with 5+ users; record completion and confusion points.
- **Expected:** Task success rates and a prioritised issue list.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-10.2 — Accessibility audit
- **Objective:** Confirm usability with screen reader, large text and low vision.
- **Why human:** Assistive technology and judgement.
- **Prerequisites:** BL-10.10.
- **Steps:** Test with TalkBack and system font scaling; check contrast outdoors.
- **Expected:** Issues logged and fixed or accepted.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-10.3 — Local-language translation review
- **Objective:** Native speakers review all UI and spoken text for accuracy and tone.
- **Why human:** Language competence.
- **Prerequisites:** BL-10.13 strings.
- **Steps:** Review string table; test spoken output.
- **Expected:** Corrected translations.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-10.4 — Performance on entry-level phones
- **Objective:** Load time, memory and battery are acceptable.
- **Why human:** Real hardware.
- **Prerequisites:** Feature-complete build.
- **Steps:** Run on a low-end device; time launch, identification and sync.
- **Expected:** Measured values recorded against agreed targets.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 11 — Integration, Security and Testing

### MV-11.1 — Authentication method decision
- **Objective:** Choose how users sign in given low literacy and shared phones (e.g. phone OTP, PIN, assisted login).
- **Why human:** Product and security decision; OTP delivery may need a real SMS provider.
- **Prerequisites:** Field research on phone ownership and sharing.
- **Steps:** Decide and record an ADR.
- **Expected:** Method chosen with recovery flow.
- **Actual result:** Owner decision 2026-12-08 (ADR-020): phone OTP is the intended production method; development uses a labelled mock OTP provider; no real SMS. Shared-phone and recovery flows are undecided. · **Status:** 🟨 direction set, nothing implemented

### MV-11.2 — Roles and permissions policy
- **Objective:** Approve what each role (household member, paravet, vet, cooperative, insurer) may see and do.
- **Why human:** Policy and privacy decision.
- **Prerequisites:** MV-8.1.
- **Steps:** Draft matrix, review, approve. A draft matrix is now in `ROLES-AND-PERMISSIONS.md` (2026-12-15) for the owner to review.
- **Expected:** Signed-off matrix for BL-11.3.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-11.3 — Privacy and data-retention review
- **Objective:** Confirm what is collected, why, how long it is kept and how it is deleted.
- **Why human:** Legal/ethical judgement.
- **Prerequisites:** BL-11.15 draft.
- **Steps:** Review with a privacy-aware reviewer; confirm consent flows.
- **Expected:** Approved policy or a list of required changes.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-11.4 — Independent security review
- **Objective:** Someone other than the author tests the API and PWA for authorization, injection, secret leakage and approval bypass.
- **Why human:** Independent expertise.
- **Prerequisites:** BL-11.1 to BL-11.7.
- **Steps:** Review code and test the deployed instance; log findings.
- **Expected:** Findings in the known-issue register; critical ones fixed.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-11.5 — Manual acceptance test of critical workflows
- **Objective:** A person walks the whole product on a real phone against the acceptance checklist.
- **Why human:** Final judgement of integrated behaviour.
- **Prerequisites:** Integration suite passing.
- **Steps:** Follow the checklist from registration to sync.
- **Expected:** All critical items pass or are documented.
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Phase 12 — Final Demonstration

### MV-12.1 — Deployment with real accounts
- **Objective:** Backend and PWA run on a hosted environment with HTTPS.
- **Why human:** Needs the team's hosting accounts, credentials and DNS.
- **Prerequisites:** Release candidate; secrets in environment variables.
- **Steps:** Deploy; run health checks; test from a phone.
- **Expected:** Public URL working; no secrets in the repo.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-12.2 — Full demo rehearsal on the demo device and network
- **Objective:** Run the entire demo script, including airplane-mode and vet no-response fallback, on the exact device and venue network.
- **Why human:** Real-world conditions.
- **Prerequisites:** BL-12.1, BL-12.2, MV-12.1.
- **Steps:** Run script twice end-to-end; time it; note failures; prepare a pre-cached backup plan.
- **Expected:** Demo completes within the time limit with a documented fallback for each risk.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-12.3 — Pitch, presentation and Q&A preparation
- **Objective:** Presentation reflects only what is actually built and labels simulated parts honestly.
- **Why human:** Communication and judgement.
- **Prerequisites:** Roadmap statuses updated; field-research quotes.
- **Steps:** Draft, review against the roadmap, rehearse questions on safety, privacy and business model.
- **Expected:** Final presentation approved by the team.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-12.4 — Field research notes and business validation
- **Objective:** Record interviews with households, a paravet, a vet and a cooperative, and test who would pay.
- **Why human:** Real conversations (the idea document's field research plan, questions 1–8).
- **Prerequisites:** Interview access.
- **Steps:** Run interviews; capture quotes and answers; summarise.
- **Expected:** Evidence for the pitch and for decisions MV-2.1, MV-4.1, MV-8.1, MV-11.1.
- **Actual result:** _not yet verified_ · **Status:** ⬜

---

### MV-12.5 — Pilot district and coverage verification
- **Objective:** Verify the exact district list and real-world coverage assumed in ADR-014 (provisional).
- **Why human:** Needs field knowledge of where partners, vets and farmers actually are.
- **Expected:** Confirmed districts, or a revised list recorded in ADR-014.
- **Actual result:** _not yet verified_ · **Status:** ⬜

### MV-12.6 — Hosting provider decision
- **Objective:** Choose where the backend, database and frontend are hosted (deferred by the owner, ADR-021).
- **Why human:** Cost and account ownership. HTTPS, CORS, database hosting and environment needs are to be documented (BL-11.17).
- **Actual result:** _not yet verified_ · **Status:** ⬜

## Summary

| Phase | Items | IDs |
| :-: | :-: | :--- |
| 1 | 4 | MV-1.1 – MV-1.4 |
| 2 | 2 | MV-2.1 – MV-2.2 |
| 3 | 6 | MV-3.1 – MV-3.6 |
| 4 | 3 | MV-4.1 – MV-4.3 |
| 5 | 7 | MV-5.1 – MV-5.7 |
| 6 | 1 | MV-6.1 |
| 7 | 5 | MV-7.1 – MV-7.5 |
| 8 | 3 | MV-8.1 – MV-8.3 |
| 9 | 3 | MV-9.1 – MV-9.3 |
| 10 | 4 | MV-10.1 – MV-10.4 |
| 11 | 5 | MV-11.1 – MV-11.5 |
| 12 | 6 | MV-12.1 – MV-12.6 |
| **Total** | **49** | Not started, except items marked 🟨 (decided provisionally, 2026-12-08) or run-but-unconfirmed (MV-1.1) |

**Highest-priority items (they block the most code work):** MV-1.1 (live PostGIS), MV-1.2 (decisions and schema freeze), MV-3.1 (start collecting photos — long lead time), MV-4.1 (language/provider), MV-5.1 (vet review of rules — safety critical), MV-11.1 (authentication method), MV-12.4 (field research).

## Owner decisions of 2026-12-08 (provisional implementation authorisation)

These items moved from "undecided" to "decided provisionally" and are marked 🟨 above: MV-2.1, MV-4.1, MV-5.2 (candidates only), MV-8.1, MV-11.1. A decision here lets code be built; it is **not** formal team approval (MV-1.2) and **not** a verification result. Pending and unchanged: vet review of the 10 warning-sign questions (MV-5.1); vaccination and breeding schedules (MV-5.3); Kannada translation review (MV-10.3); real-phone install (MV-1.3), offline and reconnection (MV-2.2); microphone and Kannada recognition (MV-4.2, 4.3); GPS accuracy (MV-7.2); live PostgreSQL/PostGIS run (MV-1.1, executed, awaiting owner confirmation); first GitHub CI run (MV-1.4); consented muzzle photographs and model validation (MV-3.1, 3.3); identification thresholds (MV-3.3); Karnataka ear-tag format (MV-3.x); exact pilot districts (MV-12.5); family comprehension testing (MV-8.3).

## Added by the 2026-12-09 AI/ML implementation batch

Nothing above was verified by this batch. New code that the register items must check: the RAG answer path (MV-5.2, 5.6, 5.7), the speech provider registry (MV-4.1 to 4.3), the shared triage fixtures (MV-5.1: vets must review the rules, and the fixtures' expected values follow the unreviewed rules), the safety prompt set (needs Kannada and vet-written prompts), and the Ask screen on a real phone offline (MV-1.3, MV-2.2).

Also added 2026-12-09: sign-in (MV-11.1) and approval (MV-8.1) now have a mock path in code; neither was tested with real people or a real SMS. Contact-attempt records (ADR-016) are simulated only.
Sign-in screen and household claiming (2026-12-09) were tried only in the desktop browser pane with a mock code. Needs a real-phone check (MV-1.3), a decision on pairing/inviting family (MV-8.1) and a safer household-claim rule.

Read-aloud added 2026-12-14 (MV-4.2, still not started): on a real Android and iPhone check that each language is read, that the urgent alert and a voice-asked answer start on their own (iOS may block speech that does not follow a tap), and that Stop and the mic silence it. Native speakers should also review the new Kannada and Hindi safety note, "no verified source" reply and suggested questions.

Onboarding and Help added 2026-12-14: have a farmer try the welcome screens on a small Android phone, and have native speakers check the Kannada and Hindi wording (including what it says about the microphone, camera and location).

Health log and calendar added 2026-12-14: a vet should check the list of sightings offered in the health log and supply a vaccination schedule (MV-5.3); on a real phone check the calendar taps, the spoken note and a follow-up notification; native speakers should check the new Kannada and Hindi wording.

ACT request and timeline added 2026-12-14 (MV-8.3): check with a family that "what would be shared", "who receives it" and each timeline line are understood, that nobody believes help is coming from a simulated step, and have native speakers check the Kannada and Hindi wording. Confirm the district positions.

New look added 2026-12-14 (MV-8.3): the usability and accessibility review must be done on the new screens and menu names, outdoors on a low-cost phone, with native speakers checking the new Kannada and Hindi words.

Release added 2026-12-15 (MV-1.3, 2.2, 12.6): on a real Android phone run `scripts/release.sh phone`, install the certificate, open and install the app, sign in and claim the household, then try airplane mode, reconnect, microphone, camera and location. Remove the certificate afterwards. Approve a push so the GitHub checks can run for the first time. Choose a host before any public use.

Demo data added 2026-12-15 (MV-12.2): rehearse the six stories in `DEMO-DATA-AND-SCENARIOS.md` on the demo device, and review the recorded video before it is shared (no claim of real vet contact, insurer acceptance, verified schedules or photo identification).

Roles added 2026-12-15 (MV-11.2): the owner reviews `ROLES-AND-PERMISSIONS.md`. Before real vets, drivers or suppliers are admitted, an operator must have a way to check their real identity and licences (not built).

Roles Phase 2 added 2026-12-16 (MV-11.2, MV-10.3): the owner reads the role forms and the draft privacy notice (`NOTICE_VERSION draft-1`) and approves or changes them; a native speaker reviews the new Kannada and Hindi role and vet-inbox wording; someone tries the role screens on a phone with a screen reader. Still PENDING: nothing here was tested with real vets, cooperative staff or drivers.

Transport added 2026-12-17 (MV-11.2, MV-10.3): the owner decides how drivers are really verified (vehicle, licence, local knowledge) before any real driver is admitted, whether a call list should ever show a phone, and how a no-show is handled. A native speaker reviews the Kannada and Hindi wording. Nothing here was tested with real drivers, a real vehicle or a real animal. Still PENDING.

Offers added 2026-12-18 (MV-11.2, MV-10.3): the owner decides whether the offers panel may ever carry paid placement, who approves suppliers and how a medicine-shop licence is really checked, and whether a district list is the right level of targeting. A native speaker reviews the new wording. The demo videos are still to be recorded by a person. Still PENDING.
