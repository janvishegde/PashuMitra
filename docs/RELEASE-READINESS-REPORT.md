# Release readiness report (2026-12-09)

Verdict: **NOT ready for real users.** This is a development build for a hackathon demo.

## Automated (passing at time of writing)
Backend 201 tests passed (9 skipped need live Postgres, 1 expected failure); frontend 185 tests; lint, types and build clean via `scripts/check.sh`. Local-branch commits only; nothing pushed.

## Not built
Playwright end-to-end suite (needs a browser download, awaiting approval), accessibility fixes, photo capture and identification, paravet mode, outbreak map, notification centre, consent screen, evidence/claim attachments, real SMS, real vet directory.

## Not verified by a human (all in `MANUAL-VERIFICATION-REGISTER.md`, all pending)
Vet review of triage questions and reminder timings; Kannada translation; real-phone install, offline and GPS; microphone and Kannada speech; family comprehension; pilot districts; legal/privacy review.

## Simulated or mock
Vet directory entries, vet contact, claims submission and the sign-in code are simulated or mock and labelled.

See also `KNOWN-ISSUES.md`, `RELEASE-CHECKLIST.md`, `EVALUATION-REPORT.md`.
