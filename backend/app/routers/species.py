"""GET /api/species: the species that can be graded."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from app import db
from app.routers.deps import get_conn
from app.schemas import SpeciesOut

router = APIRouter(prefix="/api/species", tags=["species"])


def species_out(row: dict) -> SpeciesOut:
    """Shape one species row for the API."""
    return SpeciesOut(id=row["id"], name_vi=row["name_vi"], name_sci=row["name_sci"],
                      calibrated_at=row["calibrated_at"], cover_url=f"/media/{row['cover']}")


@router.get("", response_model=list[SpeciesOut])
def read_species(conn: sqlite3.Connection = Depends(get_conn)) -> list[SpeciesOut]:
    """Every species with a calibration set."""
    return [species_out(row) for row in db.list_species(conn)]
