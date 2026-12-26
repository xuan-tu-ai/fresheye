"""Seed data shared by the tests."""

from __future__ import annotations

import sqlite3

import numpy as np

from app import db
from app.vision.engine import fish_level, level_of

BOX = [0.2, 0.2, 0.8, 0.8]


def seed_species(conn: sqlite3.Connection, name_vi: str = "Cá thử",
                 name_sci: str = "Piscis testus") -> dict:
    """One species with a nine-photo calibration set."""
    sid = db.save_calibration(conn, None, name_vi, name_sci, np.zeros(2), np.ones(2),
                              np.array([0.0, 1.0]),
                              [{"label": i // 3, "file_path": f"c/{i}.jpg", "box": BOX}
                               for i in range(9)])
    return next(s for s in db.list_species(conn) if s["id"] == sid)


def seed_inspection(conn: sqlite3.Connection, positions: list[float | None],
                    species: dict | None = None) -> int:
    """One inspection with a photo per scale position; None is a photo without an eye."""
    species = species or seed_species(conn)
    iid = db.create_inspection(conn, species["id"], species["calibration_id"])
    for seq, p in enumerate(positions, 1):
        found = p is not None
        db.save_image(conn, iid, seq, f"inspections/{iid}/{seq}.jpg", BOX if found else None,
                      "auto" if found else "none", level_of(p) if found else None, p)
    levels = [level_of(p) for p in positions if p is not None]
    db.set_label(conn, iid, fish_level(levels) if levels else None)
    return iid
