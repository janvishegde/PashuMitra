# Demo Script (what works today)

> Demo accounts, seeded data, reset commands and step-by-step stories are now in
> [`DEMO-DATA-AND-SCENARIOS.md`](./DEMO-DATA-AND-SCENARIOS.md).

Everything shown is a demo with fictional data. Say so out loud. Start: `scripts/setup.sh`, start PostGIS (`docker compose up -d` in `backend/`), `alembic upgrade head`, `python -m app.services.seed_vets`, `python -m app.services.seed_demo`, then backend (`uvicorn app.main:app`) and `npm run dev` in `frontend/`.
Reset between runs: `python -m app.services.seed_demo --reset` (removes only DEMO rows) and clear site data in the browser.

1. **KNOW:** register an animal (name, optional tag). Works with the network off; it syncs when back (watch the sync badge).
2. **KNOW, Ask a question:** with no verified source the app says it will not guess. (To show an answer, register a source with `POST /api/v1/knowledge/sources`, upload text, and review it as VERIFIED; say clearly it is test text, not veterinary advice.) A question about doses is refused.
3. **WATCH:** answer the warning-sign checklist. "Not sure" on an urgent sign counts as urgent. Point out the "unreviewed rules" notice.
4. **ACT:** find nearby vets (fictional, labelled SIMULATED). Sign in with the mock code, claim the household, approve or reject a pending action as owner.
5. **Fallbacks:** microphone blocked or unsupported -> type; offline -> queued; backend down -> badge shows "needs attention".

Do **not** claim: reliable Kannada speech, real vet contact, real insurance submission, photo identification, real SMS sign-in, or verified veterinary content.
