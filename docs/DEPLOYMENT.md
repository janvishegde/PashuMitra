# Deployment Notes (hosting not chosen, MV-12.6)

No host has been selected and nothing is deployed. This lists what any deployment must settle. Keep **local** and **deployed** settings in separate env files; never commit real values (`scripts/secret_scan.sh` helps catch mistakes).

## Backend environment variables (see `backend/.env.example`)
| Variable | Local default | Deployment |
| :--- | :--- | :--- |
| `APP_ENV` | `development` | `production` (anything other than `development`/`test` requires sign-in and refuses the mock OTP) |
| `DATABASE_URL` | local Docker PostGIS | managed PostgreSQL **with the PostGIS extension** |
| `REQUIRE_AUTH` | `false` | forced `true` (the server refuses `false`) |
| `OPERATOR_PHONES` | empty (open in dev) | the few people who may run maintenance or record vet responses |
| `KNOWLEDGE_ADMIN_PHONES` | empty (open in dev) | the few people who may verify sources |
| `CORS_ALLOWED_ORIGINS` | empty | the exact PWA origin, e.g. `https://app.example` |
| `OTP_PROVIDER` | `mock` | a real SMS provider does not exist yet (needs approved provider, credentials, budget); sign-in will not work in production until then |
| `LLM_PROVIDER`, `LLM_API_BASE`, `LLM_API_KEY`, `LLM_MODEL` | `none` | optional; key from the host's secret store only |

## Sign-in on a shared demo
With any other `APP_ENV`, nobody can sign in yet: the mock code is refused and there is no SMS provider. For a short, supervised demo only, set `APP_ENV=development` and `REQUIRE_AUTH=true`. Anyone who reaches that server can then sign in as any phone number, so put no real household data on it.

## Requirements
- **HTTPS is mandatory.** Service workers, microphone and location need a secure origin, and tokens must not travel in clear text.
- **Frontend:** `npm run build` produces static files in `frontend/dist`; serve over HTTPS. In development Vite proxies `/api`; in production either serve the API on the same origin or set `VITE_API_BASE_URL` (see `frontend/.env.example`) and the CORS list above.
- **Database:** run `alembic upgrade head`; then seed simulated vets only for demos. Back up the database; it holds household data.
- **Rate limiting** is per process; use a gateway for several instances.
- Review `docs/KNOWN-ISSUES.md` before exposing anything to real users.
