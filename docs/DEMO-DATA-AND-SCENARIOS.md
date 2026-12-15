# Demo data and scenarios (2026-12-15)

**Everything here is fictional.** The village "Kalpanapura", the people, animals, cases and
insurer are made up. Phone numbers (`+9100000100NN`) cannot belong to anyone. Vets are
SIMULATED. Vaccine dates are illustrative, not a veterinary schedule. Say this in any demo.

## What is seeded
| Item | Count |
| :--- | :--- |
| Households / people | 12 / 18 (12 owners, 6 family members) |
| Animals | 23 cattle and buffaloes |
| Health cases | 8 (7 open, 1 closed) |
| Vaccination reminders | 12 (some overdue, due soon, planned) |
| Requests waiting for family approval | 3 |
| Urgent request waiting for a vet | 1 |
| Insurance claim drafts | 2 |
| Simulated vets / sample knowledge sources | 9 / 3 |

Dates are set relative to the day you seed or reset, so **reset on the day of the demo**.

## Demo accounts
| Phone | Who | Sees |
| :--- | :--- | :--- |
| `+910000010001` | DEMO Savitha, presenter (also cooperative viewer) | Lakshmi, Ganga, Nandini, Kaveri, Tulsi; 2 approvals |
| `+910000010002` | DEMO Ramesh, second family | Gauri, Bhadra; 1 approval |

Sign-in code: it is shown on screen (test sign-in, no SMS). Sign in from **Find a vet** or
**Settings**. Records download within a few seconds. At most 5 codes per 10 minutes.

## Commands
With the release (`docs/DEPLOYMENT.md`):

```bash
scripts/release.sh up
```

```bash
scripts/release.sh demo-reset
```

```bash
scripts/release.sh vet-no-answer
```

With the development setup, from `backend/`:

```bash
../pashumitra/bin/python -m app.services.seed_demo --reset
```

Without `--reset` it only adds what is missing. `--no-response` is the vet-no-answer step.
A database that had the earlier, smaller demo needs `--reset` once. All three refuse to run
unless `APP_ENV` is `development` or `test`; they trust that setting, so never point them at a
database holding real records while it says development.

`--reset` removes and recreates the 12 demo households, everything recorded against them, and
households a demo account claimed while rehearsing. Households with any other member are kept.

**After a reset, clear the app's site data on every device** (or use a new private window). A
device that keeps old data will not show the new records, and a device with animals saved before
signing in shows those instead of the demo family.

## Scenarios (sign in as the presenter)
| # | Story | Steps | Expected | Real or simulated |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Healthy animal, preventive care | Animals > DEMO Nandini; Home > Upcoming vaccinations; Health > log | Healthy badge, tag DEMO0003, HS due in about 3 weeks, two log entries | Real app, fictional data, illustrative dates |
| 2 | Urgent warning signs | Home > Start emergency check > DEMO Kaveri > Yes to "unable to stand", No to the rest > save | "Call a vet now", no medicine advice; case appears on Find a vet | Real checklist, **draft rules, not vet-reviewed** |
| 3 | Family approval | Find a vet > approve the Lakshmi request, "Do not approve" the Tulsi one | Only Lakshmi's is sent; both leave the list | Approval real; sending SIMULATED |
| 4 | Vet does not answer | Find a vet > case DEMO Ganga; run `vet-no-answer`; "Check for updates" | "No reply from Dr. Asha Demo", then a request to the next vet | SIMULATED, nobody is contacted |
| 5 | Insurance draft | Find a vet > "Start a claim draft" **before** story 2 (it uses the newest case, Ganga) | Insurer and policy filled, two documents ticked, date and description missing | Draft only; do not submit |
| 6 | Offline, then reconnect | Open the app once online; switch network off; Animals > add a calf; reload; switch network on | "1 saved on phone" survives the reload, then "All saved" | Real |

Cooperative view (Settings > Cooperative dashboard): counts only (8 buffalo, 15 cattle, 7 open
cases) and one area with 3 urgent cases. Small groups are hidden. Figures change after story 6.

Recommended order: 1, 3, 4, 5, 2, 6, cooperative view. Then `demo-reset` and clear site data.

## Checked (2026-12-15)
Seed and reset tests run on SQLite and on real PostGIS. Stories 2, 3, 4, 6, the claim draft and
the cooperative view were walked through in headless Chromium at phone size against the release.
**Not tried on a real phone.**
