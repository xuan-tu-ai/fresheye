"""Inspection endpoints: one fish of one species, graded from one to five eye photos."""

from __future__ import annotations

import sqlite3
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile
from PIL import Image

from app import db
from app.routers.deps import decode, get_conn, to_fractions, to_pixels
from app.schemas import BoxIn, ImageOut, InspectionIn, InspectionOut, MessageOut
from app.vision.engine import Calibration, fish_level, level_of

router = APIRouter(prefix="/api/inspections", tags=["inspections"])

MAX_IMAGES = 5


def _out(detail: dict[str, Any]) -> InspectionOut:
    """Shape a full inspection detail for the API."""
    row = detail["inspection"]
    return InspectionOut(
        id=row["id"], created_at=row["created_at"], species_id=row["species_id"],
        species_vi=row["name_vi"], species_sci=row["name_sci"], label=row["label"],
        images=[ImageOut(image_url=f"/media/{im['file_path']}", **{
            k: im[k] for k in ("seq", "box", "box_source", "label", "position")})
            for im in detail["images"]],
        messages=[MessageOut(**m) for m in detail["messages"]],
    )


def _load(conn: sqlite3.Connection, inspection_id: int) -> dict[str, Any]:
    """Inspection detail or 404."""
    detail = db.get_inspection(conn, inspection_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    return detail


def _image(detail: dict[str, Any], seq: int) -> dict[str, Any]:
    """One photo of an inspection or 404."""
    for im in detail["images"]:
        if im["seq"] == seq:
            return im
    raise HTTPException(status_code=404, detail="Photo not found.")


def _grade(request: Request, conn: sqlite3.Connection, detail: dict[str, Any],
           img: Image.Image, box: list[float]) -> tuple[int, float]:
    """Grade and scale position of one photo with the calibration set of its inspection."""
    engine = request.app.state.engine
    cal = db.get_calibration(conn, detail["inspection"]["calibration_id"])
    position = float(engine.positions(engine.features([(img, box)]),
                                      Calibration(cal["delta"], cal["w"], cal["th"]))[0])
    return level_of(position), position


def _refresh(conn: sqlite3.Connection, inspection_id: int) -> InspectionOut:
    """Recompute the grade of the fish as the median of its graded photos.

    The stored conversation explains the old result, so it is dropped.
    """
    db.clear_messages(conn, inspection_id)
    levels = [im["label"] for im in _load(conn, inspection_id)["images"]
              if im["label"] is not None]
    db.set_label(conn, inspection_id, fish_level(levels) if levels else None)
    return _out(_load(conn, inspection_id))


@router.post("", response_model=InspectionOut)
def create_inspection(body: InspectionIn,
                      conn: sqlite3.Connection = Depends(get_conn)) -> InspectionOut:
    """Open an inspection of one fish of a supported species."""
    species = next((s for s in db.list_species(conn) if s["id"] == body.species_id), None)
    if species is None:
        raise HTTPException(status_code=404, detail="Species has no calibration set.")
    return _out(_load(conn, db.create_inspection(conn, species["id"],
                                                 species["calibration_id"])))


@router.post("/{inspection_id}/images", response_model=InspectionOut)
def upload_image(inspection_id: int, file: UploadFile, request: Request,
                 conn: sqlite3.Connection = Depends(get_conn)) -> InspectionOut:
    """Find the eye in one photo, grade it, and update the grade of the fish.

    A photo without a detected eye is kept ungraded until its box is drawn by hand.
    """
    detail = _load(conn, inspection_id)
    if len(detail["images"]) >= MAX_IMAGES:
        raise HTTPException(status_code=409, detail="Inspection already has five photos.")
    img = decode(file)
    seq = max((im["seq"] for im in detail["images"]), default=0) + 1
    rel = f"inspections/{inspection_id}/{seq}.jpg"
    path = request.app.state.settings.media_dir / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, quality=95)
    box = request.app.state.engine.find_eye(img)
    label, position = _grade(request, conn, detail, img, box) if box else (None, None)
    db.save_image(conn, inspection_id, seq, rel, to_fractions(box, img),
                  "auto" if box else "none", label, position)
    return _refresh(conn, inspection_id)


@router.put("/{inspection_id}/images/{seq}/box", response_model=InspectionOut)
def set_box(inspection_id: int, seq: int, body: BoxIn, request: Request,
            conn: sqlite3.Connection = Depends(get_conn)) -> InspectionOut:
    """Replace the eye box of one photo by a hand-drawn one and grade the photo again."""
    detail = _load(conn, inspection_id)
    im = _image(detail, seq)
    img = Image.open(request.app.state.settings.media_dir / im["file_path"]).convert("RGB")
    label, position = _grade(request, conn, detail, img, to_pixels(body.box, img))
    db.save_image(conn, inspection_id, seq, im["file_path"], body.box, "manual", label, position)
    return _refresh(conn, inspection_id)


@router.delete("/{inspection_id}/images/{seq}", response_model=InspectionOut)
def remove_image(inspection_id: int, seq: int,
                 conn: sqlite3.Connection = Depends(get_conn)) -> InspectionOut:
    """Drop one photo, for example one without a visible eye."""
    _image(_load(conn, inspection_id), seq)
    db.delete_image(conn, inspection_id, seq)
    return _refresh(conn, inspection_id)


@router.get("", response_model=list[InspectionOut])
def list_all(limit: int = Query(default=20, ge=1, le=100), offset: int = Query(default=0, ge=0),
             label: int | None = Query(default=None, ge=0, le=2),
             conn: sqlite3.Connection = Depends(get_conn)) -> list[InspectionOut]:
    """Graded inspections, newest first, optionally of one grade."""
    return [_out(_load(conn, i)) for i in db.list_inspections(conn, limit, offset, label)]


@router.get("/{inspection_id}", response_model=InspectionOut)
def read_inspection(inspection_id: int,
                    conn: sqlite3.Connection = Depends(get_conn)) -> InspectionOut:
    """One inspection with every photo and message."""
    return _out(_load(conn, inspection_id))
