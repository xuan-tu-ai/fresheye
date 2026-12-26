"""Password-protected endpoints that add a species from a nine-photo calibration set."""

from __future__ import annotations

import hmac
import json
import secrets
import sqlite3
import time
import uuid

import numpy as np
from fastapi import APIRouter, Depends, Form, Header, HTTPException, Request, UploadFile

from app import db
from app.routers.deps import decode, get_conn, to_fractions, to_pixels
from app.routers.species import species_out
from app.schemas import CalibrationImageOut, DetectOut, LoginIn, SpeciesOut

router = APIRouter(prefix="/api/admin", tags=["admin"])

TOKEN_SECONDS = 8 * 3600
PER_LEVEL = 3


def require_admin(request: Request, x_admin_token: str = Header(default="")) -> None:
    """Reject requests without a live token from /login."""
    if request.app.state.admin_tokens.get(x_admin_token, 0) < time.time():
        raise HTTPException(status_code=401, detail="Admin login required.")


@router.post("/login")
def login(body: LoginIn, request: Request) -> dict[str, str]:
    """Exchange the admin password for a token valid for eight hours."""
    password = request.app.state.settings.admin_password
    if not password or not hmac.compare_digest(body.password.encode(), password.encode()):
        time.sleep(1)
        raise HTTPException(status_code=401, detail="Wrong password.")
    token = secrets.token_urlsafe(32)
    request.app.state.admin_tokens[token] = time.time() + TOKEN_SECONDS
    return {"token": token}


@router.post("/detect", response_model=DetectOut, dependencies=[Depends(require_admin)])
def detect_eye(file: UploadFile, request: Request) -> DetectOut:
    """Eye box of a photo before it is saved, as fractions of the photo."""
    img = decode(file)
    return DetectOut(box=to_fractions(request.app.state.engine.find_eye(img), img))


@router.get("/species/{species_id}/images", response_model=list[CalibrationImageOut],
            dependencies=[Depends(require_admin)])
def read_calibration(species_id: int,
                     conn: sqlite3.Connection = Depends(get_conn)) -> list[CalibrationImageOut]:
    """Photos of the current calibration set of a species."""
    species = next((s for s in db.list_species(conn) if s["id"] == species_id), None)
    if species is None:
        raise HTTPException(status_code=404, detail="Species not found.")
    return [CalibrationImageOut(seq=im["seq"], label=im["label"], box=im["box"],
                                image_url=f"/media/{im['file_path']}")
            for im in db.get_calibration(conn, species["calibration_id"])["images"]]


@router.post("/species", response_model=SpeciesOut, dependencies=[Depends(require_admin)])
def save_species(request: Request, files: list[UploadFile], name_vi: str = Form(),
                 name_sci: str = Form(), labels: str = Form(), boxes: str = Form(),
                 replace: bool = Form(default=False),
                 conn: sqlite3.Connection = Depends(get_conn)) -> SpeciesOut:
    """Adapt PAOA to a species from nine labelled photos, three per grade.

    labels and boxes are JSON lists in the order of the files. An existing species answers 409
    unless replace is set, which swaps its calibration set for later inspections.
    """
    name_vi, name_sci = name_vi.strip(), name_sci.strip()
    if not name_vi or not name_sci:
        raise HTTPException(status_code=422, detail="Both names are required.")
    y, box_list = np.array(json.loads(labels), int), json.loads(boxes)
    if (len(files) != 3 * PER_LEVEL or len(y) != len(files) or len(box_list) != len(files)
            or [(y == g).sum() for g in range(3)] != [PER_LEVEL] * 3):
        raise HTTPException(status_code=422, detail="Need nine photos, three per grade.")
    existing = db.find_species(conn, name_vi, name_sci)
    if existing and not replace:
        raise HTTPException(status_code=409, detail=existing["name_vi"])

    images = [decode(f) for f in files]
    pixel_boxes = [to_pixels(b, im) for b, im in zip(box_list, images)]
    engine = request.app.state.engine
    cal = engine.calibrate(engine.features(list(zip(images, pixel_boxes))), y)
    folder = f"calibration/{uuid.uuid4().hex}"
    (request.app.state.settings.media_dir / folder).mkdir(parents=True)
    rows = []
    for i, (im, label, box) in enumerate(zip(images, y.tolist(), box_list), 1):
        im.save(request.app.state.settings.media_dir / folder / f"{i}.jpg", quality=95)
        rows.append({"label": label, "file_path": f"{folder}/{i}.jpg", "box": box})
    sid = db.save_calibration(conn, existing["id"] if existing else None, name_vi, name_sci,
                              cal.delta, cal.w, cal.th, rows)
    return species_out(next(s for s in db.list_species(conn) if s["id"] == sid))
