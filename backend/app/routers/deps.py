"""Shared request helpers: database connection, photo decoding and box checks."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator

from fastapi import HTTPException, Request, UploadFile
from PIL import Image, UnidentifiedImageError

from app import db
from app.vision.engine import read_photo

MIN_BOX = 0.02


def get_conn(request: Request) -> Iterator[sqlite3.Connection]:
    """Open a per-request SQLite connection, closed after the request."""
    conn = db.connect(request.app.state.settings.db_path)
    try:
        yield conn
    finally:
        conn.close()


def decode(file: UploadFile) -> Image.Image:
    """Uploaded photo as an upright RGB image, or 422."""
    try:
        return read_photo(file.file.read())
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=422, detail="File is not a decodable image.") from exc


def to_fractions(box: list[float] | None, img: Image.Image) -> list[float] | None:
    """Pixel box as fractions of the photo."""
    w, h = img.size
    return [box[0] / w, box[1] / h, box[2] / w, box[3] / h] if box else None


def to_pixels(box: list[float], img: Image.Image) -> list[float]:
    """Fraction box in pixels, or 422 when it is outside the photo or too small."""
    x0, y0, x1, y1 = box
    if not (0 <= x0 and x1 <= 1 and 0 <= y0 and y1 <= 1
            and x1 - x0 >= MIN_BOX and y1 - y0 >= MIN_BOX):
        raise HTTPException(status_code=422, detail="Eye box is not valid.")
    w, h = img.size
    return [x0 * w, y0 * h, x1 * w, y1 * h]
