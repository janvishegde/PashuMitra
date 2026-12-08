# Data retention and privacy review (DRAFT for human review)

Status: 📝 draft written by the assistant. Not legal advice. Needs owner and legal review (MV-11.3).

## What is stored
- Animals, cases, vaccination and breeding records, per household (phone and server).
- Phone numbers of signed-in users (hashed one-time codes only; no SMS is sent in development).
- Consents per household and purpose: location_sharing, history_sharing, external_submission, assisted_entry. Absence means NO.
- Contact attempts to vets (simulated unless a real directory is added, MV-7.4).

## Rules built so far
- Location appears in a case summary only if the household owner granted `location_sharing`.
- Only the household owner changes consent; members can read it.
- Cooperative endpoint returns aggregate counts only; groups under 5 are hidden.

## Not decided (needs a person)
- How long records are kept and how deletion requests work (no retention job exists).
- Whether history sharing and external submission are enforced anywhere yet (the flags exist; only location is enforced).
- Photo storage and muzzle-image consent (photos are not implemented).
- Who counts as cooperative staff (currently a phone allow-list, MV-11.2).
