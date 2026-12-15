"""Claim drafts and SIMULATED submission (BL-8.5 to 8.9).

Nothing here contacts an insurer. Real insurer fields are unknown (MV-8.2), so the draft
holds only what PashuMitra actually knows plus a few free-text fields the family fills in.
"""

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.animal import Animal
from app.models.auth import User
from app.models.case import Case
from app.models.claim import Claim
from app.services.approvals import hash_action, latest_decision, record_decision

EDITABLE_FIELDS = ("insurer_name", "policy_number", "incident_date", "incident_description")
REQUIRED_FIELDS = ("insurer_name", "policy_number", "incident_date", "incident_description")
SUBJECT = "claim"

# Typical supporting documents. Real insurer requirements are unknown (MV-8.2): this list is a
# placeholder for the family to tick, and PashuMitra stores NO files, only whether they have it.
DOCUMENTS: tuple[tuple[str, str], ...] = (
    ("ear_tag_photo", "Photo of the animal with its ear tag"),
    ("vet_certificate", "Veterinarian's certificate or post-mortem report"),
    ("claim_form", "Insurer's claim form, filled and signed"),
    ("policy_copy", "Copy of the insurance policy"),
    ("owner_id", "Owner's identity proof"),
)


class ClaimError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def build_payload(case: Case, animal: Animal) -> dict[str, Any]:
    triage = case.triage_metadata if isinstance(case.triage_metadata, dict) else {}
    return {
        "animal": {
            "animal_id": str(animal.animal_id),
            "species": animal.species,
            "name_or_label": animal.name_or_label,
            "gov_tag_id": animal.gov_tag_id,
        },
        "case": {
            "case_id": str(case.case_id),
            "farmer_observations": case.farmer_observations,
            "triage_urgency": triage.get("urgency"),
            "reported_at": case.created_at.isoformat() if case.created_at else None,
        },
        "family_input": {f: None for f in EDITABLE_FIELDS},
        "documents": {key: False for key, _ in DOCUMENTS},
        "notice": "DRAFT. Not submitted to any insurer.",
    }


def missing_fields(payload: dict[str, Any]) -> list[str]:
    given = payload.get("family_input", {})
    out = [f for f in REQUIRED_FIELDS if not (given.get(f) or "").strip()]
    if not payload["animal"].get("gov_tag_id"):
        out.append("animal.gov_tag_id")  # insurers usually need the ear tag
    return out


def claim_hash(claim: Claim) -> str:
    return hash_action({"claim_id": str(claim.claim_id), "payload": claim.payload})


def create_draft(session: Session, case_id: uuid.UUID) -> Claim:
    case = session.get(Case, case_id)
    if case is None:
        raise ClaimError("CASE_NOT_FOUND", "Case was not found.")
    animal = session.get(Animal, case.animal_id)
    if animal is None:
        raise ClaimError("ANIMAL_NOT_FOUND", "Animal for this case was not found.")
    # One draft per case: asking again opens the same one instead of piling up copies.
    existing = session.scalar(
        select(Claim).where(Claim.case_id == case_id, Claim.status == "draft")
        .order_by(Claim.created_at.desc()).limit(1)
    )
    if existing is not None:
        # Keep what the family filled in, but take the latest animal and case details
        # (an ear tag may have been added since). Any change needs a fresh approval.
        fresh = build_payload(case, animal)
        payload = {**existing.payload, "animal": fresh["animal"], "case": fresh["case"]}
        if payload != existing.payload:
            existing.payload = payload
            session.commit()
            session.refresh(existing)
        return existing
    claim = Claim(
        claim_id=uuid.uuid4(),
        case_id=case.case_id,
        animal_id=animal.animal_id,
        status="draft",
        payload=build_payload(case, animal),
    )
    session.add(claim)
    session.commit()
    session.refresh(claim)
    return claim


def get_claim(session: Session, claim_id: uuid.UUID, *, for_update: bool = False) -> Claim:
    """`for_update` locks the row (PostgreSQL) so two edits at once cannot overwrite each other."""
    claim = session.get(Claim, claim_id, with_for_update=for_update)
    if claim is None:
        raise ClaimError("CLAIM_NOT_FOUND", "Claim was not found.")
    return claim


def update_draft(session: Session, claim_id: uuid.UUID, fields: dict[str, str | None]) -> Claim:
    claim = get_claim(session, claim_id, for_update=True)
    if claim.status != "draft":
        raise ClaimError("NOT_DRAFT", "Only drafts can be edited.")
    unknown = set(fields) - set(EDITABLE_FIELDS)
    if unknown:
        raise ClaimError("UNKNOWN_FIELD", f"Cannot edit: {', '.join(sorted(unknown))}.")
    payload = {**claim.payload, "family_input": {**claim.payload["family_input"]}}
    for key, value in fields.items():
        payload["family_input"][key] = value.strip() if isinstance(value, str) else value
    claim.payload = payload  # new object so the JSON column change is detected
    session.commit()
    session.refresh(claim)
    return claim


def decide(
    session: Session,
    claim_id: uuid.UUID,
    *,
    approved: bool,
    approver_label: str,
    reason: str | None,
    verified_user: User | None = None,
) -> Claim:
    claim = get_claim(session, claim_id)
    if claim.status != "draft":
        raise ClaimError("NOT_DRAFT", "This claim is already finished.")
    if approved and (gaps := missing_fields(claim.payload)):
        raise ClaimError("INCOMPLETE", f"Fill in first: {', '.join(gaps)}.")
    record_decision(
        session,
        subject_type=SUBJECT,
        subject_id=str(claim.claim_id),
        action_id="claim_submit",
        action_hash=claim_hash(claim),
        approved=approved,
        approver_label=approver_label,
        reason=reason,
        verified_user=verified_user,
    )
    session.commit()
    return claim


def submit_simulated(session: Session, claim_id: uuid.UUID) -> Claim:
    """Marks the claim as SIMULATED-submitted only if the CURRENT contents were approved."""
    claim = get_claim(session, claim_id)
    if claim.status != "draft":
        raise ClaimError("NOT_DRAFT", "This claim is already finished.")
    decision = latest_decision(session, SUBJECT, str(claim.claim_id))
    if decision is None or not decision.approved:
        raise ClaimError("APPROVAL_REQUIRED", "A family member must approve this claim first.")
    if decision.action_hash != claim_hash(claim):
        raise ClaimError(
            "REAPPROVAL_REQUIRED", "The claim changed after approval. Approve it again."
        )
    if missing_fields(claim.payload):
        raise ClaimError("INCOMPLETE", "The claim is incomplete.")
    claim.status = "submitted_simulated"
    claim.simulated_reference = f"SIM-{uuid.uuid4().hex[:10].upper()}"
    session.commit()
    session.refresh(claim)
    return claim


def set_document(session: Session, claim_id: uuid.UUID, key: str, provided: bool) -> Claim:
    """Tick or untick a supporting document. Changes the claim, so approval is needed again."""
    claim = get_claim(session, claim_id, for_update=True)
    if claim.status != "draft":
        raise ClaimError("NOT_DRAFT", "Only drafts can be edited.")
    if key not in dict(DOCUMENTS):
        raise ClaimError("UNKNOWN_DOCUMENT", f"Unknown document '{key}'.")
    payload = {**claim.payload, "documents": {**(claim.payload.get("documents") or {})}}
    payload["documents"][key] = provided
    claim.payload = payload
    session.commit()
    session.refresh(claim)
    return claim


def document_checklist(claim: Claim) -> list[dict[str, Any]]:
    have = claim.payload.get("documents") or {}
    return [
        {"key": key, "label": label, "provided": bool(have.get(key))} for key, label in DOCUMENTS
    ]


def export_text(claim: Claim) -> str:
    """Plain-text draft for printing or sharing at a JanAI Cafe. Marked as a draft."""
    p = claim.payload
    fam = p.get("family_input") or {}
    lines = [
        "PASHUMITRA CLAIM DRAFT - NOT SUBMITTED TO ANY INSURER",
        f"Status: {claim.status}" + (
            f" (reference {claim.simulated_reference}, SIMULATED)"
            if claim.simulated_reference
            else ""
        ),
        "",
        f"Animal: {p['animal'].get('name_or_label') or 'unnamed'} ({p['animal'].get('species')})",
        f"Ear tag: {p['animal'].get('gov_tag_id') or 'MISSING'}",
        f"Reported by the family: {p['case'].get('farmer_observations')}",
        f"Reported at: {p['case'].get('reported_at') or 'unknown'}",
        "",
        f"Insurer: {fam.get('insurer_name') or 'MISSING'}",
        f"Policy number: {fam.get('policy_number') or 'MISSING'}",
        f"Incident date: {fam.get('incident_date') or 'MISSING'}",
        f"What happened: {fam.get('incident_description') or 'MISSING'}",
        "",
        "Supporting documents (the family keeps the originals):",
        *[f"  [{'x' if d['provided'] else ' '}] {d['label']}" for d in document_checklist(claim)],
        "",
        "Missing: " + (", ".join(missing_fields(p)) or "nothing"),
        "This draft states what the family reported. It is not a diagnosis.",
    ]
    return "\n".join(lines)
