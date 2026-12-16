"""What an insurer sees: claims a family approved and sent. All are SIMULATED, and nothing that
identifies a family is included."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.animal import Animal
from app.models.claim import Claim

router = APIRouter(prefix="/api/v1/insurer", tags=["insurer"])


class InsurerClaimOut(BaseModel):
    claim_id: uuid.UUID
    reference: str
    species: str
    insurer_name: str | None
    received_on: datetime


@router.get("/claims", response_model=list[InsurerClaimOut])
def claims(db: Session = Depends(get_db)) -> list[InsurerClaimOut]:
    rows = db.execute(
        select(Claim, Animal.species)
        .join(Animal, Animal.animal_id == Claim.animal_id)
        .where(Claim.status == "submitted_simulated")
        .order_by(Claim.updated_at.desc())
        .limit(50)
    ).all()
    return [
        InsurerClaimOut(
            claim_id=c.claim_id, reference=c.simulated_reference or "", species=species,
            insurer_name=(c.payload.get("family_input") or {}).get("insurer_name"),
            received_on=c.updated_at,
        )
        for c, species in rows
    ]
