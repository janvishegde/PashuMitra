# Known Issues and Limitations (2026-12-09)

Honest list of what does not work, is unverified, or is simulated. Update it whenever something changes. Manual items are in [`MANUAL-VERIFICATION-REGISTER.md`](./MANUAL-VERIFICATION-REGISTER.md).

## Safety-relevant
- **Triage rules are unreviewed.** The 10+ warning-sign questions and their Kannada text were written without a veterinarian (MV-5.1). Do not use for real animals.
- **No verified knowledge base.** The answer system works, but no real, vet-approved source is ingested (MV-5.7). With none verified it refuses to answer. For demos, `python -m app.services.seed_knowledge` loads a SAMPLE text (en/kn/hi) marked "not reviewed by a veterinarian"; it is stored as VERIFIED only so retrieval uses it. Replace it before real use.
- **Unsafe-question guard is English only** and pattern-based. Obfuscated spelling and Kannada phrasing are not reliably caught.
- **Photo identification does not exist.** Only decision logic with placeholder thresholds; no model, no camera flow.
- **Vet contact is simulated.** No vet is ever actually contacted. Contact attempts are recorded as simulated. Vets listed are fictional.
- **Claim submission is simulated.** No insurer is contacted.

## Security
- **Sign-in is a mock.** The one-time code is shown on screen; no SMS. It must not be treated as real authentication.
- **Sign-in token lives in `localStorage`.**
- **Households can be claimed first-come.** No invitation or pairing flow; the first signed-in user to claim an unowned household becomes its owner.
- **Protection is off by default** (`REQUIRE_AUTH=false`) so development works. Turn it on and set `KNOWLEDGE_ADMIN_PHONES` for any shared deployment.
- **Rate limiting is per process, in memory.**
- **Roles beyond owner/member** (paravet, vet, cooperative) are not implemented.
- **Consent records** (BL-11.4, BL-9.5) are not implemented; location is used once and not stored.
- No audit of log contents has been done (BL-11.7).

## Sync and data
- **Conflicts are detected and preserved, but there is no way to resolve them** (no screen, no API). They stay open.
- Records synced before the version change have no local version; their first edit becomes a conflict (development data only).
- No pull of animals/cases from the server; a second phone does not see the first phone's records.
- No photo upload.

## Platform
- Nothing has been tested on a real phone, offline in the field, with a real microphone, or in Kannada speech (MV-1.3, 2.2, 4.2, 4.3).
- The GitHub CI workflow has never run (MV-1.4); nothing is pushed.
- Offline end-to-end browser tests (Playwright) do not exist; checks use unit tests and manual browser runs.
- Accessibility has not been audited (MV-10.2). Kannada text is an unreviewed draft (MV-10.3); many strings (sign-in, errors) have no Kannada.
- Vaccination/breeding records and reminders exist but are partial: reminders are derived on screen only (no notifications), breeding intervals are unreviewed placeholders (MV-5.3), no history screens, `rec.*` strings are English only. Outbreak map, cooperative views, paravet mode, notification centre and settings screens are not built.

## Conflict resolution (basic)
The header shows a panel for refused changes with two explicit choices: keep my change (re-queued on the server's version) or keep the saved one. The panel shows raw JSON, not friendly labels. Choosing "keep the saved one" only moves the local version and drops your change; local rows are not refreshed from the server because no entity pull exists yet. The choice flow is still unconfirmed by owner/family (MV-2.1). English only.

## Kannada for records, conflicts and settings
Kannada text for `rec.*`, `conf.*` and `set.*` was written by the assistant, NOT by a translator, and is unreviewed (MV-10.3). Terms such as insemination and pregnancy check need a vet and translator check. The settings panel is a section at the bottom of the home page, not a separate screen; it has language, sign-in state and a disclosure only.

## Consent, case summary, cooperative (backend only)
Consent API, case summary and cooperative counts exist and are tested with SQLite plus migration 0013 applied to local Postgres. There is no consent screen in the app. Only `location_sharing` is enforced (in the case summary); `history_sharing`, `external_submission` and `assisted_entry` are stored but nothing checks them yet. Cooperative access is a phone allow-list, not a role system (MV-11.2). No outbreak map. See `docs/DATA-RETENTION-AND-PRIVACY-DRAFT.md`.

## End-to-end tests
Playwright (`npm run e2e` in `frontend/`, Chromium only) has ONE scenario: saving an animal while offline. It runs without the backend and is not part of `scripts/check.sh` yet. No sync-after-reconnect, reminders, or conflict scenarios exist. Browsers installed to the user cache; no real phone testing (MV-2.2).

## Final batch (consent screen, notification centre, accessibility basics)
- Consent panel (home page) needs sign-in as owner and network; it reads the household from the first local animal. Not tried in a browser against the backend.
- Notification centre lists overdue/due-soon reminders inside the app only; no phone/push notifications (MV-5.4).
- Accessibility: skip link, reduced-motion CSS and focus outlines only. No axe tests, no contrast or screen-reader audit (MV-10.2).
- NOT built, with reasons: paravet mode (household switching and batch entry need a role decision, MV-11.2); outbreak map (cases have no stored location, and no map/tile decision); photo capture and identification (needs consented photos, a model and thresholds, MV-3.1/3.3).

## Vet map and case summary (ACT page)
- The map is a schematic SVG (you in the centre, vets by direction and relative distance), NOT a street map. No Leaflet or tiles were added: tiles need a network and the offline-tile decision is still open (BL-7.9). Grey dots are simulated vets.
- Your position is kept in memory for the ACT screen only and never saved.
- The case summary is built on the phone from the latest case; the location line appears only if the "share my location" box is ticked. English only. It is read-only: approval still goes through the approvals panel.
- Covered by unit tests (layout, summary). NOT checked in a browser with real geolocation or a vet list, and not tested on a phone (MV-7.2).

## Muzzle / face photos (BL-3.x, partial)
- Built: photo capture or file choice on the KNOW page, a consent tick before saving, size/type limits (3 MB, images only), local storage (Dexie v6 `photos`), and an `Embedder` adapter feeding the existing match/confirm/unknown decision rules.
- NOT built: any real embedding model. The only embedder is `noEmbedder`, so identification always says "unavailable" and the family picks the animal or uses the ear tag. The unit test that shows a match uses a TEST-ONLY fake vector and proves the rules, not recognition.
- Photos stay on this phone: never queued or synced, no server storage, no deletion UI beyond the service call. Thresholds remain placeholders (MV-3.3); consented dataset not collected (MV-3.1).
- Not tried on a real phone camera (MV-3.x). Photo strings in Kannada are unreviewed (MV-10.3).

## Muzzle embedder (DINOv2-small via onnxruntime-web) — UNVALIDATED
- Added with your approval on 2026-12-09: `onnxruntime-web` (frontend dependency), `onnxruntime`, `pillow`, `numpy` (venv, for scoring), and the model `onnx-community/dinov2-small` int8 (~24 MB; base model facebook/dinov2-small is Apache-2.0). `scripts/fetch_model.sh` downloads it (sha256 dfce54a8…f09d61) and copies the wasm runtime; `check.sh` runs it if missing. Model and wasm are git-ignored; the built app grows by ~15 MB (wasm) and the model is a separate 24 MB file not precached.
- Verified in a real browser (Playwright) that the model loads, returns a 384-number vector and the match rules run, using a 1×1 synthetic image. That proves plumbing only. ACCURACY ON MUZZLES IS UNKNOWN: DINOv2 is a general image model, not trained on muzzle prints. "Who is this?" results are labelled draft and always ask for confirmation.
- `scripts/eval_identification.py <dir>` scores any photo folder (top-1, false accept, false reject per threshold). It was smoke-tested on synthetic noise only; those numbers mean nothing. Real photos (MV-3.1) are needed before any claim or threshold choice (MV-3.3).
- Not tested on a phone (WASM speed, memory, camera). The first model load downloads 24 MB, so it should happen on Wi-Fi; there is no offline caching of the model file yet.

## Added 2026-12-09 (records pull, claims, outbreak map, roles)
- Records pull is incremental after the first full pull (server-time cursor per household; "Download everything again" forces a full pull). Records are never deleted on the server, so a deletion feature would need tombstones. Existing vaccination/breeding rows were re-sent once after migration 0016.
- Server keeps no edit history; the animal profile shows only changes still queued on this phone.
- Claim document checklist is a placeholder list (MV-8.2); no files are stored; export is text/JSON, no PDF.
- Outbreak map: areas are ~11 km cells, only from cases saved after this change with location_sharing consent; demo cells are fictional. It shows farmer reports, not diagnoses. Basic SVG, no real basemap.
- Roles (owner/member/paravet) are PROVISIONAL and UNCONFIRMED (MV-11.2). A paravet needs the owner's assisted_entry consent. There is no UI for member management or household switching yet (helpers exist).
- Vet no-response tick runs in a background loop only when VET_TIMEOUT_WORKER_ENABLED=true (run in exactly one process; no leader election). Simulated only.
- axe-core accessibility tests NOT done (needs a download; awaiting approval). Nothing tested on a real phone. KN text unreviewed.
- `scripts/demo.sh` now seeds demo data; only its backend steps were exercised (migrate, seed, serve), not a clean-checkout run.
- axe-core automated checks now exist (4 tabs, English, signed-out). Not covered: Kannada, signed-in panels, colour contrast on real devices, manual review.

## Photo backup (2026-12-09)
- New household consent `photo_backup` (off by default, owner only). Photos upload only through the "Back up photos now" button, never automatically, and only if the owner agreed to keep the photo locally AND turned on backup. Withdrawing backup deletes the server copies and the phone offers its photos for upload again.
- Server stores photos in the database (BYTEA, 3 MB max, JPEG/PNG/WebP checked from the real bytes). Fine for a pilot; use object storage before real scale. Embeddings are NOT uploaded (matching stays on the phone; whether to sync them is still a human decision).
- No download-to-new-phone flow yet: the server can return a photo (GET /api/v1/photos/{id}) but the app does not pull them. Backups are not encrypted at rest beyond what the database provides. Not reviewed legally (MV-11.3).

## Automatic sync (2026-12-09)
- While the app is open the phone syncs on start, on every queue change, when the connection returns, when the app becomes visible again, and every 5 minutes while visible and online. Failed runs back off (15 s doubling to 5 min). After a successful upload sync, household records are downloaded incrementally (at most once a minute).
- NOT done: true Service-Worker Background Sync, so nothing syncs while the app is closed or the phone is asleep (Chromium-only API; needs a real Android phone to verify, BL-2.7). Photo backup stays an explicit button on purpose.
- `e2e/autosync.e2e.ts` needs the backend on :8000 and is skipped otherwise; each run leaves one `AUTO-*` animal in the dev database.

## Full-stack e2e and accessibility (2026-12-09)
- `e2e/fullstack.e2e.ts` (needs the backend on :8000; skipped otherwise) covers: register animal, mock sign-in, claim ownership, consent toggle persisted across reload, WATCH checklist case, claim draft with documents, simulated submission. Start a FRESH backend before each run (sign-in codes are limited to 5 per 10 min per address, in memory) and clean up with `scripts/clean_e2e_data.py`.
- No e2e for conflict resolution: the app has no screen that edits an existing record, so a conflict cannot be triggered from the UI. It is covered by unit tests of the sync service and conflict store.
- axe (WCAG A/AA) now runs on all four tabs in English and Kannada, and on the signed-in ACT/HOME pages and the open claim draft. Automated only; manual screen-reader and low-literacy review stays pending.
- Two real bugs found by these tests and fixed: simultaneous claim edits could overwrite each other on PostgreSQL (row lock added, proven by a failing-then-passing live test), and the claim screen could show out-of-order replies (edits now sent one at a time).

## Household and helper screen (2026-12-09)
- HOME now has "Households and helpers": switch the household this phone works on (downloads its records), and, for owners, add or remove family members and paravets by phone. The person must have signed in once. Real-backend e2e covers add, refusal of unknown numbers, the paravet-consent warning and removal.
- English only (like the claim, cooperative and run-viewer panels): Kannada strings for these newer panels are not written yet.
- Switching households is not offline-capable (needs the list from the server). Roles remain provisional (MV-11.2).

## Edit history (2026-12-09)
- Accepted sync changes to animals and cases are now logged (who, when, field before/after) in `record_changes`; the animal profile shows them for signed-in members. Not logged: vaccination and breeding records, claims, consents, and changes made before this migration. Rejected (conflicting) changes are kept in the conflicts table, not in history. Anonymous development syncs record "someone".
- The log is append-only by convention (no update/delete API); the database itself does not forbid edits, so it is not tamper-proof evidence.

## Phone reminder notifications (2026-12-10)
- Opt-in button in the Notifications panel. Uses the browser Notification API (service worker when present). One summary notice per check; each reminder is announced once per status (due soon, then overdue).
- HONEST LIMIT: notices appear only while the app is open or running in the phone's background. Nothing arrives if the app is fully closed; that needs a push server (not built). Reminder rules are still unreviewed drafts (MV-5.3); the text says so.
- Tested with a fake Notification in Chromium. Whether a real phone shows it is a manual check (not closed).

## Clean-checkout run (2026-12-10)
- Cloned the repo fresh and ran migrations (to head), demo seed, the full backend suite (251 pass) and the API on another port (health 200, coop summary 200). It reused the existing venv and `.env` (not rebuilt) and the existing dev database.
- Found and fixed a real defect: `.gitignore` rule `models/` hid `backend/app/models/animal_photo.py` and `record_change.py`, so a fresh clone could not start the backend. Now tracked.
- NOT done: a fresh `npm install` + frontend build/dev server from the clone (needs a package download, so it needs your go-ahead), and a fresh Python venv build. `scripts/demo.sh` itself was not run end to end.
- Follow-up (approved npm install): in the clone, `npm ci` + build first FAILED because `src/assets/ort/*` (git-ignored copies of onnxruntime-web files) were missing. Added a `postinstall` copy script; the clone now installs, type-checks, passes 276 Vitest tests and builds. The ONNX model file under `public/models` is also git-ignored and is not in a clone (needs its own fetch step; see the model docs). Playwright was not run in the clone.

## Hindi (2026-12-10)
- Language picker now offers English, Kannada, Hindi (hi-IN for voice). ~100 strings and all triage questions/messages (frontend and backend copies of the rules) have Hindi text. UNREVIEWED draft: a native speaker and a vet must review before real use (MV-10.3, MV-5.1).
- (Updated) The language picker is now in the green header only, and the whole interface follows it: header, tabs, home, badges, sync status, and every panel have English, Kannada and Hindi text; a unit test fails if any language lacks a key.
- Still English in every language: text that comes from the server (claim submission notice, status/event names in the agent run, cooperative species/status labels), the case summary body a vet receives (deliberately English), vet names, and error text from the browser. Earlier: anything without text falls back to English. Voice input in Hindi depends on the browser's speech engine; not tested.
- Default language is still Kannada (ADR-014).

## Responsive layout (2026-12-10)
- Phone (<768px): single column with a bottom tab bar. Tablet (768px+): wider, panels in two columns. Desktop (1100px+): left side navigation, full-width page, three panel columns on HOME, two on KNOW/WATCH/ACT. Panels are cards at every size.
- Checked: Playwright at 375, 820, 1280 and 1920 px finds no sideways scrolling on any tab, and axe checks still pass. Looked at in the in-app browser at 1440 and 375 px only; tablet and the 1920 px view were not looked at by eye, and nothing was tried on a real phone or in a real installed PWA.
- ACT page on desktop is a plain two-column grid and could be arranged better. Not a designed dashboard layout.

## Visual redesign (2026-12-10)
- New `frontend/src/theme.css` (loaded after App.css): colour and shadow tokens, gradient header with a brand mark, hero with a decorative illustration (hidden on phones), stage cards and navigation with line icons, card panels, styled buttons and form fields, numbered warning-sign questions with colour-edged results.
- Icons are inline SVG, no new packages, no network. Contrast and accessibility checks (axe) still pass in all three languages; looked at by eye at 1440 px and 375 px only.
- Still no custom brand logo, real photography or illustrations of animals; the hero art is a simple abstract landscape. A designer pass and testing with real users are still pending.

## Edit, delete, native translations, motion (2026-12-10)
- Animals can now be edited (name, tag, type) and deleted from the Know page. Delete is a *soft* delete
  (`animals.deleted_at`, migration 0019): the row, its cases and its history are kept, the tag number is
  freed, and a deleted animal cannot be edited or given new cases (`ANIMAL_DELETED`). There is no undo
  screen yet and no "restore"; the server can restore only by hand.
- Delete/edit sync as `animal.delete` / `animal.upsert` with version checks; a stale edit becomes a conflict.
  Tested on SQLite, live Postgres, Vitest and one Playwright test (offline). Not yet tested on a real phone.
- Kannada/Hindi: replaced transliterated English words (claim, case, dashboard, sync, paravet, sign in,
  code, simulated...) with native terms. These are still my own draft, NOT reviewed by a native speaker;
  words like "SMS", "OTP"-style codes and the app name stay as they are. Please have a speaker review.
- Animations (walking cow/buffalo, floating bird, hover wiggle) are CSS only and are turned off under
  "reduce motion". Only checked in Chromium via Playwright (axe passes), not on a real phone.

## Ask, muzzle photo, mic (2026-12-10)
- Why Ask failed: (1) the Postgres container had stopped, so the API returned 500; (2) the knowledge base was empty, so it refused by design. Fixed the second with the SAMPLE seed above.
- Answers come in the language of the question (en/kn/hi sample texts, matched by words, with a 4-letter prefix match for Kannada/Hindi endings). An English question in a Kannada screen gets an English answer: real machine translation needs a service and your approval. Kannada/Hindi sample text is my draft, not reviewed.
- Photo pickers no longer force the camera (gallery works), and show a preview. The in-browser model needs `public/models/dinov2-small-int8.onnx`; matching accuracy on real muzzle photos is not validated.
- Mic added to the Ask box (now appends) and the edit-animal name. Hindi/Kannada speech depends on the phone browser; not tested on a real phone.

## Stitch UI import (2026-12-10)
- The Stitch zip contained ONE screen (`code.html`, "Ask PashuMitra & Emergency Triage"), a static Tailwind-CDN mock with fake chat text and links to screens that were not in the zip (home, animals, health, vets, cases, family approval, insurance, settings). I did not import its HTML, Tailwind CDN, Google Fonts or Material icons (an offline-first app must not depend on CDNs); I re-built the design in our own CSS/React.
- Applied: the Stitch colour palette app-wide, a chat-style Ask panel (bubbles, mic badge, text + mic + send), a safety notice, and the 3-question Emergency Warning Checklist (Yes/No/Not sure; Yes or Not sure shows "call a vet now" and a button to the Act page). Strings are in en/kn/hi.
- The checklist questions come from the mock and are NOT vet-reviewed; they only ever advise calling a vet. Fonts are system fonts (Stitch's Instrument Sans / Wix Madefor are not bundled). The other seven Stitch screens do not exist yet, so the rest of the app keeps its current layout in the new palette. Send the other screens' exports to restyle them.
- Full-stack Playwright tests were not re-run after this change (database stopped).

## Stitch mobile design, all five screens (2026-12-10)
- Second Stitch export (Home, Know, Watch, Act, Ask; mobile) rebuilt in our React/CSS (no Tailwind CDN, Google Fonts, Material icons or the mock's Google-hosted photos: offline-first, and those photos are not ours). Same palette, cards, pills, bottom nav (now 5 tabs with a new Ask tab), metrics tiles and layouts. Desktop shows the same single column centred, with the side menu.
- Wired to real local data instead of the mock's fake text: Home metrics/"Today's attention"/livestock cards and Know status badges come from animals, open cases and recorded vaccinations (`animals/livestockSummary.ts`); Watch reminders come from the reminder engine; **Mark done** records the vaccine as given today (queued to sync), **Reschedule** edits the next-due date (queued as an update, version-checked); the Ask page's Emergency check is the real triage engine (save as case) and Voice & chat is the Ask feature; Act keeps consent-based nearby-vet search, shown as vet cards.
- Differences from the mock: animal photos are species emoji (the mock used stock photos); no Add-animal "photo of animal" yet; "Identify" scrolls to the muzzle-photo section rather than showing a fake 94% match; "Save & request assistance" and the vet "Prepare case" button only set the To: line, they do not send anything (the agent/approval flow is under Act). Fonts are system fonts.
- Not re-run: full-stack Playwright tests (database stopped) and real-phone checks. Vitest 287, non-full-stack Playwright 28 pass.

## Audit 2026-12-14
- Full findings in PROJECT_AUDIT.md and FEATURE_STATUS.md. Text-to-speech is built but not connected to any screen.
- Full-stack Playwright tests were re-run after the redesign with the backend: 32 pass. This replaces the "not re-run" notes above.

## Security phase B (2026-12-14)
- Sign-in is forced whenever `APP_ENV` is not `development`/`test`. The mock OTP is refused there too, so **no one can sign in on a shared server** until a real SMS provider is added. A demo on a laptop or demo server must knowingly use `APP_ENV=development` with `REQUIRE_AUTH=true`, where anyone can sign in as any phone number.
- Maintenance and vet-response routes need a phone in `OPERATOR_PHONES`.
- New `households` table (migration 0020). Run `alembic upgrade head`.
- Still open: a household with no members can be claimed by whoever knows its id; token in `localStorage`; rate limit only on code requests.
- Where sign-in is required, unsent changes stay on the phone and the badge says "Sign in to send".

## Voice phase C (2026-12-14)
- Read-aloud uses the phone's own voices. A phone without a Kannada or Hindi voice shows a message instead. Some browser voices need the internet. Tested with a fake voice in Playwright; the desktop pane lists kn-IN, hi-IN and en-IN voices, but nothing was listened to and no real phone was tried.
- Automatic reading after a slow reply may be blocked by iOS; the "Listen" button still works.
- No spoken navigation commands. Suggested questions match the SAMPLE knowledge base only and must be redone when real sources replace it.
- The safety note and "no verified source" reply now follow the question's language (my translations, unreviewed). Refusals and the unsafe-question guard are still English only, so a Kannada or Hindi dose question is **not** refused; it gets quotes from the sources, never a dose unless a source contains one.

## Onboarding and profile, phase D (2026-12-14)
- Run `alembic upgrade head` (migration 0021: optional `breed`, `sex`, `birth_date` on animals).
- Age is entered as years and months and stored as a birth month, so it is approximate.
- A sync that omits the new fields keeps the stored values, so an older app cannot blank them.
- Claim documents do not include breed, sex or age yet (phase H).
- The welcome screens show once per browser (`localStorage` key `pm.welcomed`), existing users included.
- New Kannada and Hindi text is my draft, not reviewed by a native speaker.
- Fixed while here: choosing the saved record in a sync conflict left the phone's own values on screen, and hovering a dark main button made its white text unreadable.

## WATCH depth, phase E (2026-12-14)
- Run `alembic upgrade head` (migration 0022: `health_events`).
- The calendar and reminders use only dates the farmer entered. There is **no** vaccination schedule: the app does not say which vaccine is due for a species or age. That needs a vet-approved schedule (MV-5.3).
- Health log entries are a diary. They do not raise urgency or alert anyone; the warning-sign checklist is still the only urgent path.
- Entries cannot be edited or deleted after saving; only a follow-up can be moved or marked checked.
- A follow-up stays listed if its case is later closed, until marked done.
- Health entries are not used by the case summary, the agent or claim documents, and do not appear in the server change history.
- Spoken notes use the browser's speech engine; not tried on a real phone. New Kannada and Hindi text is my draft, not reviewed.
- Fixed while here: another household could overwrite a vaccination or breeding record by reusing its id; "today" was taken in UTC, so before 5:30 a.m. in India dates were a day behind.
- A second copy of the reminders list under the record forms was removed.

## ACT clarity, phase F (2026-12-14)
- Before this phase the app never sent a request to the server: the vet button only showed a line of text. It now records one, still **SIMULATED**: nothing reaches any vet.
- An urgent request waits until someone records a reply, or the expiry maintenance call is run. No worker runs it, so the timeline can say "no reply yet" indefinitely. It tells the family to call.
- A request needs the internet and a case that has reached the server. It is never queued for later.
- The details shared are the English server summary; the preview shown is English too.
- Districts are only the seven pilot districts, with approximate town positions typed by hand (not surveyed).
- No real map, search filters or appointment booking.
- A closed case cannot be reopened in the app.
- The bottom "Summary for the vet" panel still shows the newest case, not the one picked in the timeline.
- The developer "Agent run" box was removed; the timeline replaces it.
- New Kannada and Hindi text is my draft, not reviewed.

## New look from the screenshot-perfect design (2026-12-14)
- Taken from that repository: colours, side menu and bottom bar, logo, Home layout, animal cards and filters. Its app code and demo data were not used.
- Its fonts (Inter, Plus Jakarta Sans, Noto Sans Kannada) are bundled, Latin and Kannada parts only (about 273 kB, saved for offline use). Hindi (Devanagari) uses the phone's own font.
- `npm audit` reports 4 moderate issues in `glob`/`minimatch`, used by the build tooling; the font packages have no dependencies. Not fixed here.
- Its animal photos are stored on Lovable's servers, not in the repository. A card shows a photo saved on this phone, otherwise a paw.
- Not copied: the Farmer / Paravet / Cooperative switcher (no paravet or cooperative screens yet), insurance and agent-activity menu items, the collapse-menu button.
- Menu names changed from Home, KNOW, WATCH, ACT, Ask to Home, Animals, Health, Assistant, Find a vet. "Know · Watch · Act" is under the logo on wide screens.
- The Home photo strip and Animals grid have not been tried with a large herd.
- New Kannada and Hindi text is my draft, not reviewed. Not tried on a real phone.

## Release, phase I (2026-12-15)
- Nothing is hosted. The release runs on one computer for phones on the same network. The certificate is self-made and must be installed on each phone; no phone has tried it yet.
- A real (production) setup lets nobody sign in: there is no SMS provider. The demo setting lets anyone who can reach the app sign in as any number.
- With sign-in required, records stay on the phone until the user signs in and claims the household in Settings. Until then the header keeps saying "Sign in to send", even after signing in. This needs clearer wording or an automatic step.
- The sign-in limit (5 codes per 10 minutes) is per network address. Docker on a Mac may show every phone as the same address, so they would share it (not tried with two phones). The count is lost on restart.
- One API process only (limit counter and expiry worker live in memory).
- No alerting or error collection; logs are read by hand.
- Backups are manual, unencrypted and on the same computer. Restoring stops the app for a short while.
- The database image is built for Intel and runs under emulation on Apple Silicon.
- Image versions follow their tags (not pinned by digest); Python packages have version ranges, not a lock file.
- The GitHub checks, including the release job, passed on their first run (2026-12-15, `pavam`).

## Demo data (2026-12-15)
- Before this, seeded animals never appeared in the app: no account belonged to their household.
- A device that already saved its own animals keeps showing those after sign-in; clear site data before a demo.
- After `--reset`, a device with the old data does not pick up the new records until its site data is cleared.
- The seed commands rely on `APP_ENV` to tell a demo database from a real one.
- Claim panel always uses the newest case and shows no list of earlier drafts.
- Vaccination dates, breeds and case descriptions are invented; nothing here is veterinary guidance.
- "Vet does not answer" is a command, not a button in the app (the release also does it by itself after 30 minutes).

## Role-based access, Phase 1 (2026-12-15)
- Nothing in the app asks for or approves a role yet; the service and tables are ready (Phase 2).
- Staff roles are not tied to one cooperative; the cooperative dashboard still shows every household's counts to any cooperative viewer.
- Vets, insurers, suppliers, drivers and JanAI Cafe helpers exist as role names only.
- Denied calls are written to the server log, not to the database.
- `household.consents.read` is open to every household role, including a granted paravet. Whether a paravet should see consent state is a policy question (MV-11.2).
- The GitHub release job failed once on the earlier commit (browser tests). It passes here on a fresh start with GitHub's settings, and the cause is not found. The workflow now reports failed tests and keeps the failure files.
- The sign-in code limit (5 per address per 10 minutes) is shared by everyone behind one address, such as a cooperative's Wi-Fi.

## Role-based access, Phase 2 (2026-12-16)
- Paravet batch view and insurer shared-claims view are not built. A verified insurer or paravet gets the role but no extra screen yet.
- The role forms and the privacy notice (`draft-1`) are drafts. Kannada and Hindi wording is unreviewed (MV-10.3). A lawyer or the owner must approve the notice before real people use it (MV-11.2).
- Nobody checks a vet's council number, a shop licence or a driver's papers by machine. The operator reads what was typed and decides; the real check is a human process that is not set up (MV-11.2).
- The operator list is one shared list, with no second operator who must agree. The only guard is that nobody can approve their own request.
- A rejected person may ask again; there is no limit on how often.
- With nobody holding the operator role (development), any signed-in person sees the verification screen. In production the server refuses them.
- A vet who is linked to a directory entry sees only cases sent to that entry. Cases sent before the link was made are visible too.
- The cooperative a household chooses applies to all its animals and cases; there is no per-animal choice.
- Demo data has no verified vet, cooperative staff or insurer yet (Phase 4).
- The release's browser test for roles needs the server in development with no operator list, so it is skipped by the real-sign-in setups.

## Role-based access, Phase 3: vehicle assignment (2026-12-17)
- Offers are SIMULATED. Nobody is messaged: a request waits in the driver's own list, and a driver who does not open the app never sees it. There is no push, SMS or expiry of an unanswered offer.
- Distance is a straight line from a base rounded to about 1 km, not road distance or travel time. A driver's base is where they live, not where they are now.
- Nearby drivers are found with a bounding box and an exact distance check on plain latitude and longitude columns, not PostGIS. That is fine for thousands of drivers; many more would need a spatial index.
- The app sets no fare and takes no payment. Price, loading and animal welfare in the vehicle are for the family and the driver; nothing checks the vehicle or its papers.
- A driver who accepts and then does not come cannot be flagged yet. The family can cancel and ask again; there is no rating or complaint step.
- The trip has no event history table, only its latest status and time.
- Pickup place is typed or taken from the phone's location by the family. It is shared only with the driver who wins, and stays on the request afterwards.
- A paravet in a household may ask for a vehicle and cancel it but only the owner can approve.
- Transport is on the More page, not yet on Home or Act. Urgent vet escalation does not use it and is never delayed by it.
- Kannada and Hindi wording for these screens is unreviewed (MV-10.3).

## Role-based access, Phase 4: supplier offers and demo data (2026-12-18)
- No video has been recorded. `docs/DEMO-STORIES-ROLES.md` holds the storyboards only.
- Offers are listed by an operator's approval alone. There is no billing, no ad auction and no click count, so nothing here shows a supplier is paying or that the panel earns anything.
- The panel hides when any animal has an open health case, with no finer test of urgency. It is also hidden from anyone not in a household (including a family who has not signed in).
- The district is chosen by the family and remembered on the phone only. Districts are matched as typed (ignoring capitals), so "Hassan" and "Hasan" are different.
- A supplier's phone is shown for calling. Calling opens the phone's dialler and is not tracked.
- The demo has no operator, no insurer screen and no paravet batch view; the insurer and paravet views are still not built.
- The medicine-shop licence number is typed text and is not checked against any register (MV-11.2).
- Kannada and Hindi wording for the panel, supplier and contact screens is unreviewed (MV-10.3).
- A supplier who is later suspended keeps their approved offers visible until an operator withdraws them.

## Login page and role screens (2026-12-16)
- The screens differ by role, but the protection is the server's check, not the menu. In development with `REQUIRE_AUTH=false`, household data still syncs without signing in.
- Sign-in is still the test code shown on screen: anyone can sign in as any number in a development demo, so this is not real access control until an SMS provider exists.
- A farmer may skip signing in (the app must work offline). Skipping is remembered; the pop-up and transport need a sign-in and a household.
- The insurer screen only says nothing is shared yet; there is no paravet batch view.
- The offers pop-up hides only for an open urgent case, not for any open case (changed from the first version so families with a routine case still see it).
- Without demo data, nobody is an operator: add a number to `OPERATOR_PHONES`.

## Sign-up and pictures (2026-12-16)
- Sign-up details are stored on the server, but there is no screen yet to view, edit or delete them. That is needed before real users.
- No Aadhaar or other identity number is asked for.
- The animal and shop pictures are drawings, not photographs. They never take part in animal identification.
- The new login and sign-up text in Kannada and Hindi is unreviewed.

## Pop-up at login (2026-12-16)
- At the owner's request the advertisement now appears right after every login, including for working roles and for a family with an open urgent case. Elsewhere it keeps the old rules.
- Logging out does not remove the animals already saved on the phone; the next person on the same phone can see them.
- Only cattle and buffalo can be recorded; the warning-sign questions cover no other species.

## Demo animal photos (2026-12-16)
- They are photos of other animals, shown only for demo animals. Breed matching is exact only for cattle with a matching photo (and partly for buffalo); Hallikar uses an old black-and-white photo of bulls.

## Password sign-in (2026-12-16)
- Email addresses and phone numbers are not verified, and there is no password reset. A phone that already has an account, or a configured role, cannot be used to sign up.
- The wrong-password and sign-up limits are kept in one server's memory.
- Demo accounts share one password; never run demo data where others can reach it.
- Changes made elsewhere appear within about 30 seconds (15 on the cooperative view), only when online.

- Demo history (`python -m app.services.demo_activity name ...`) is made up. It is added to the seeded demo people, and to other accounts only when named; a new sign-up starts empty.
- A family's trips are under Settings and help, not on its Home.
- The new Home, About and insurer text in Kannada and Hindi is not reviewed.

- The administrator page shows families' names and phone numbers. Grant it only to people who run the app, with a strong password: there is no second sign-in step, and lists stop at the newest 500 rows.

- An administrator's password reset shows the new password once on screen; there is no way yet for the person to change it themselves. A hidden shop listing cannot be shown again from the administrator page.

- Paravet, cooperative, insurer, feed supplier and operator have no sign-up or screen now; their server routes and data remain. An operator or administrator checks requests on one screen.
- Without GPS a family or driver still types latitude and longitude: there is no village lookup.
- First-time details ask only name and village, so district is empty for new accounts.

- The timeline shows every vehicle the household asked for while the case was open; a request is not tied to one case.
- The vet's answer on screen reaches only urgent requests; a routine request is marked sent and the vet adds a note.
- The vet's answer and the timeline have no browser test (a vet account must be linked to a directory entry first). Updates are by polling every 5 s, not push.
- kn/hi timeline words are unreviewed.
