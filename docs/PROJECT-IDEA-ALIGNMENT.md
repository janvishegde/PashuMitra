# Alignment with the Project Idea PDF (Tech4Bharat 2026, Problem 6.2)

Compared on 2026-12-09 against the PDF's "Features: MVP vs later" table, safety boundaries and finale demo plan. Status words follow the roadmap (✅ ⬜ 🟡 🧪 📝 🔍).

| PDF MVP feature | Status | Notes |
|---|---|---|
| Animal identification from muzzle/face photo | 🟡 Photos only | Photo capture, consent and local storage exist; NO model, so matching reports unavailable (MV-3.1, 3.3). Fallback in the PDF: ear tag + photo. Ear-tag entry exists. |
| Per-animal record and vaccination schedule | 🟡 | Records, user-entered due dates and reminders. Schedules unreviewed (MV-5.3). Breeding is "later" in the PDF but exists. |
| Voice-first triage, one language | 🟡 | Rule checklist, browser speech with text fallback. Kannada reliability and vet review unverified. |
| Nearest vet/paravet lookup (PostGIS) | 🟡 | Backend search on simulated vets; schematic offline map added (no street map). |
| Agent: reminders, vet request, claim draft with approvals | 🧪 | Simulated integrations, approvals recorded; no real contact. |
| Paravet assisted mode | 📝 Not built | Waiting on a roles decision (MV-11.2). |
| Offline queue and sync | 🟡 | Built and tested; no real-phone test (MV-2.2). |
| Basic outbreak map and cooperative dashboard | 🟡 | Aggregate API only; no map, no dashboard screen. |
| SMS/WhatsApp reminders (simulated) | 🟡 | Contact attempts simulated; no SMS flow. |

## Safety boundaries in the PDF
No diagnosis or dosage (rules only, flagged); urgent cases escalate; approval before money or personal data (approval gate built); answers cite sources (RAG with citations, unreviewed corpus); simulated items labelled (badge, labels).

## Finale demo plan gaps
Steps 2 (muzzle photo) and 6 (cooperative dashboard screen) cannot be shown yet. Step 4 now has a schematic map and a summary view (unrehearsed). Steps 1, 3 and 5 work in code but were not rehearsed on a phone.

## Open questions the PDF lists
Language (decided: Kannada + English), animals (decided: dairy cattle), 4th member and field partners (not in the repo).
