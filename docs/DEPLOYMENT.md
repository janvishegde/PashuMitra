# Deployment (updated 2026-12-15, phase I)

**Status:** the release runs on one computer and can be opened by phones on the same network.
Nothing is hosted on the internet. Owner's choice: "this Mac, same Wi-Fi" (MV-12.6 for public
hosting is still open).

## What runs
| Part | Image | Notes |
| :--- | :--- | :--- |
| `web` | Caddy | HTTPS, serves the built app, passes `/api` and `/health` to the API |
| `api` | `python:3.11-slim` + the backend | one process, non-root user, not reachable from outside |
| `migrate` | same as `api` | runs `alembic upgrade head` (and demo data) then exits |
| `db` | PostGIS 16 | not reachable from outside; volume `pashumitra-release_pgdata` |

It has its own Docker project and volumes, so it never touches the development database.

## Run it
Needs Docker Desktop and the muzzle model (`cd frontend && npm ci`, then `scripts/fetch_model.sh`).

```bash
scripts/release.sh up
```

Open https://localhost:8443. The browser warns about the certificate the first time (it is made
by this server, not by a public authority).

On the first run, if `deploy/.env` does not exist, the script writes one for a **private demo**:
random database password, test sign-in, made-up data. Read "Sign-in" below.

```bash
scripts/release.sh down
```

The database is kept. `docker volume rm pashumitra-release_pgdata` erases it. Demo accounts,
reset and scenarios: `DEMO-DATA-AND-SCENARIOS.md`.

## Open it on a phone
```bash
scripts/release.sh phone
```

The script prints two addresses. On the phone (same network; the phone's own hotspot is safest):

1. Open the `http://<computer>:8080/pashumitra-ca.crt` address and install the file as a **CA
   certificate** (Android: Settings > Security > Encryption and credentials > Install a
   certificate > CA certificate; menu names differ by phone).
2. Open `https://<computer>:8443`, then "Add to Home screen" to install the app.
3. When finished, remove the certificate again (same settings page, "User credentials").

A phone that trusts this certificate trusts anything signed by this computer's copy of it, so do
not share the file and remove it after testing. If the computer's network address changes, run
the command again with the new address. Another way without a certificate: connect the phone by
USB and use Chrome's port forwarding (`chrome://inspect`), then open `localhost` on the phone.

`scripts/release.sh up` afterwards puts it back to "this computer only".

## Sign-in
There is no SMS provider yet, so:

- `APP_ENV=production` (the default in `deploy/compose.yml`): the test code is refused and
  **nobody can sign in**.
- `APP_ENV=development` (what `release.sh` writes for a demo): the code is shown on screen, so
  **anyone who can reach the app can sign in as any phone number**. Made-up data only.

With `REQUIRE_AUTH=true`, saved records reach the server only after signing in **and** tapping the
button that claims this household in Settings.

## Settings (`deploy/.env`, never committed; example in `deploy/.env.example`)
| Variable | Meaning | Default |
| :--- | :--- | :--- |
| `POSTGRES_PASSWORD` | database password, letters and digits only | none, must be set |
| `APP_ENV` | see "Sign-in" | `production` |
| `REQUIRE_AUTH` | require sign-in (forced on in production) | `true` |
| `SEED_DEMO` | add made-up vets, animals and sample knowledge at start | `false` |
| `BIND_ADDRESS`, `HTTPS_PORT`, `HTTP_PORT` | where the web server listens | `127.0.0.1`, `8443`, `8080` |
| `LOG_LEVEL` | `INFO`, `WARNING`, ... | `INFO` |
| `OPERATOR_PHONES`, `KNOWLEDGE_ADMIN_PHONES`, `COOP_ADMIN_PHONES` | who may run maintenance, verify sources, see cooperative figures | empty |
| `CORS_ALLOWED_ORIGINS` | only if the app is served from another address than the API | empty |
| `LLM_PROVIDER`, `LLM_API_BASE`, `LLM_API_KEY`, `LLM_MODEL` | optional language model | `none` |

The vet-request expiry worker is switched on in the release.

## Database changes
Each start runs `alembic upgrade head` before the API starts. Before updating a release that
holds data you care about, take a backup. To undo a bad update, restore that backup and run the
earlier code; do not rely on `alembic downgrade`.

## Backup and restore
```bash
scripts/backup_db.sh
```

```bash
scripts/restore_db.sh backups/<file>.dump
```

The backup holds everything on the server, including phone numbers and backed-up photos. It is
not encrypted, stays on this computer and is not scheduled. Copy it somewhere safe yourself.
Restore asks for confirmation, checks the file, takes a safety copy first and stops the app
while it works.

## Logs and monitoring
```bash
scripts/release.sh logs
```

One line per request: method, route, status, time and an id (also returned as `X-Request-ID`).
No addresses, query strings, bodies or real record ids. Crashes are logged with that id. Logs are
capped at 3 files of 10 MB per part. `/health` and `/health/db` report state. **There is no
alerting or error-collection service**: someone has to look.

## Checks
```bash
scripts/smoke_release.sh
```

```bash
cd frontend && E2E_BASE_URL=https://localhost:8443 ./node_modules/.bin/playwright test
```

The browser tests need `REQUIRE_AUTH=false` and add test records. Sign-in codes are limited to
5 per 10 minutes, so restart `api` before running them a second time.

## Before this could be public
A host and domain with a public certificate (change `tls internal` in `deploy/Caddyfile`), a real
SMS provider, encrypted scheduled off-site backups, monitoring, a privacy and retention review,
and the items in `KNOWN-ISSUES.md` and `MANUAL-VERIFICATION-REGISTER.md`.
