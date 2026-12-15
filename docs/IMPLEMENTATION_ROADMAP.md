# Implementation Roadmap (from the 2026-12-14 audit)

Complements `MASTER-PRODUCT-ROADMAP.md`. One phase at a time; report and wait for the owner's go-ahead. Sizes are rough (S under half a day, M about a day, L several days).

| Phase | Work | Size | Needs from the owner |
| :-- | :--- | :-: | :--- |
| A. Audit | These documents | done | |
| B. Safety and security | Auth on by default outside development; restrict maintenance and vet-response routes; `households` table with foreign keys; owner-only approval (ADR-019, already enforced) | done | |
| C. Voice (demo impact) | Speak answers and urgent alerts, listening state, suggested questions (spoken navigation commands not built) | done | A real Android phone to check Kannada (MV-4.2) |
| D. Onboarding and profile | Welcome and language screens, permission explanations, breed/age/sex fields, Help/About, settings off Home | done | Native-speaker check of new text |
| E. WATCH depth | Health event log, case follow-up reminders, vaccination calendar of recorded dates (no suggested schedule) | done | Vet-approved schedule before the app can suggest one |
| F. ACT clarity | Request to a chosen vet (SIMULATED), plain-language case timeline, case closing, district picker, vet profile | done | |
| G. Paravet and cooperative | Paravet view, coverage figures, authorised export | L | Role decision |
| H. Insurance | Policy record, evidence upload | M | Real insurer requirements |
| I. Release | Done for one computer and its network: containers, HTTPS, logging, backup and restore. Open: first CI run on GitHub, public hosting | part done | Approval to push; a host if it should be public |

## Blocked on people or outside services (code cannot close these)
Vet review of triage rules, sources and intervals; consented muzzle photos and thresholds; native-speaker review of Kannada and Hindi; SMS provider and budget; real vet directory with consent; insurer integration; real-phone and field testing.

## Recommendation
B to F are done, and I except the first GitHub run and public hosting. G (paravet and cooperative) needs a role decision.
