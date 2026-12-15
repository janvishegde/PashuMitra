# Release Checklist (nothing here is complete until a person ticks it)

## Automated (run `scripts/check.sh`, `scripts/secret_scan.sh`)
- [ ] Backend ruff, mypy, pytest pass; frontend lint, tests, build pass
- [ ] Live PostgreSQL suite passes (`TEST_DATABASE_URL=... pytest -m postgres`)
- [ ] GitHub CI has run green (MV-1.4; needs an approved push)
- [ ] Secret scan clean; no `.env` tracked

## Must be done by people (see the manual register)
- [ ] Veterinarian reviewed warning-sign questions, schedules and every source (MV-5.1, 5.3, 5.7)
- [ ] Kannada text reviewed (MV-10.3); Kannada speech tested on real phones (MV-4.2, 4.3)
- [ ] Real-phone install, offline and reconnect tests (MV-1.3, 2.2)
- [ ] Real SMS provider, hosting and model provider decided (MV-5.6, 11.1, 12.6)
- [ ] Real vet directory sourced with consent (MV-7.5); pilot districts confirmed (MV-12.5)
- [ ] Privacy and retention review (MV-11.3); accessibility audit (MV-10.2)
- [ ] Team formally approved the architecture decisions (MV-1.2)

## Deployment
- [ ] `docs/DEPLOYMENT.md` settings applied (HTTPS, `REQUIRE_AUTH=true`, admins, real sign-in)
- [ ] `scripts/smoke_release.sh` passes on the running release
- [ ] A backup was taken and a restore tried
- [ ] Opened and installed on a real phone
- [ ] `docs/KNOWN-ISSUES.md` reviewed and shared with pilot users
