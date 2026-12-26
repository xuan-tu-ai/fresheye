"""SQLite storage for species, calibration sets, inspections, photos and messages."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np

SCHEMA = """
CREATE TABLE IF NOT EXISTS species (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_vi TEXT NOT NULL,
    name_sci TEXT NOT NULL,
    calibration_id INTEGER
);
CREATE TABLE IF NOT EXISTS calibrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    species_id INTEGER NOT NULL REFERENCES species(id),
    created_at TEXT NOT NULL,
    delta BLOB NOT NULL,
    w BLOB NOT NULL,
    th0 REAL NOT NULL,
    th1 REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS calibration_images (
    calibration_id INTEGER NOT NULL REFERENCES calibrations(id),
    seq INTEGER NOT NULL,
    label INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    box TEXT NOT NULL,
    PRIMARY KEY (calibration_id, seq)
);
CREATE TABLE IF NOT EXISTS inspections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    species_id INTEGER NOT NULL REFERENCES species(id),
    calibration_id INTEGER NOT NULL REFERENCES calibrations(id),
    label INTEGER
);
CREATE TABLE IF NOT EXISTS images (
    inspection_id INTEGER NOT NULL REFERENCES inspections(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    box TEXT,
    box_source TEXT NOT NULL,
    label INTEGER,
    position REAL,
    PRIMARY KEY (inspection_id, seq)
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inspection_id INTEGER NOT NULL REFERENCES inspections(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool_name TEXT
);
"""

SPECIES_SQL = """SELECT species.*, calibrations.created_at AS calibrated_at,
  (SELECT file_path FROM calibration_images c WHERE c.calibration_id = species.calibration_id
   ORDER BY label, seq LIMIT 1) AS cover
  FROM species JOIN calibrations ON calibrations.id = species.calibration_id"""
INSPECTION_SQL = """SELECT inspections.*, species.name_vi, species.name_sci
  FROM inspections JOIN species ON species.id = inspections.species_id"""


def _now() -> str:
    """Current UTC time as an ISO string."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect(path: str | Path) -> sqlite3.Connection:
    """Open the database file, creating the tables when missing."""
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    return conn


def list_species(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    """Every species that can be graded, in the order it was added."""
    return [dict(r) for r in conn.execute(f"{SPECIES_SQL} ORDER BY species.id")]


def find_species(conn: sqlite3.Connection, name_vi: str, name_sci: str) -> dict[str, Any] | None:
    """The species sharing a Vietnamese or scientific name with the given one, ignoring case."""
    for s in list_species(conn):
        if (s["name_vi"].casefold() == name_vi.casefold()
                or s["name_sci"].casefold() == name_sci.casefold()):
            return s
    return None


def save_calibration(conn: sqlite3.Connection, species_id: int | None, name_vi: str,
                     name_sci: str, delta: np.ndarray, w: np.ndarray, th: np.ndarray,
                     images: list[dict[str, Any]]) -> int:
    """Store a calibration set and make it current; adds the species when species_id is None."""
    with conn:
        if species_id is None:
            species_id = conn.execute("INSERT INTO species (name_vi, name_sci) VALUES (?, ?)",
                                      (name_vi, name_sci)).lastrowid
        cal = conn.execute(
            "INSERT INTO calibrations (species_id, created_at, delta, w, th0, th1)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (species_id, _now(), delta.astype(np.float64).tobytes(),
             w.astype(np.float64).tobytes(), float(th[0]), float(th[1]))).lastrowid
        conn.executemany(
            "INSERT INTO calibration_images VALUES (?, ?, ?, ?, ?)",
            [(cal, i + 1, im["label"], im["file_path"], json.dumps(im["box"]))
             for i, im in enumerate(images)])
        conn.execute("UPDATE species SET calibration_id = ? WHERE id = ?", (cal, species_id))
    return int(species_id)


def get_calibration(conn: sqlite3.Connection, calibration_id: int) -> dict[str, Any]:
    """Adapted parameters and photos of one calibration set."""
    r = conn.execute("SELECT * FROM calibrations WHERE id = ?", (calibration_id,)).fetchone()
    images = [dict(i) for i in conn.execute(
        "SELECT * FROM calibration_images WHERE calibration_id = ? ORDER BY seq",
        (calibration_id,))]
    for im in images:
        im["box"] = json.loads(im["box"])
    return {"delta": np.frombuffer(r["delta"]), "w": np.frombuffer(r["w"]),
            "th": np.array([r["th0"], r["th1"]]), "images": images}


def create_inspection(conn: sqlite3.Connection, species_id: int, calibration_id: int) -> int:
    """Insert a new inspection of one fish and return its id."""
    with conn:
        cur = conn.execute(
            "INSERT INTO inspections (created_at, species_id, calibration_id) VALUES (?, ?, ?)",
            (_now(), species_id, calibration_id))
    return int(cur.lastrowid)


def save_image(conn: sqlite3.Connection, inspection_id: int, seq: int, file_path: str,
               box: list[float] | None, box_source: str, label: int | None,
               position: float | None) -> None:
    """Insert or replace one photo of an inspection."""
    with conn:
        conn.execute("INSERT OR REPLACE INTO images VALUES (?, ?, ?, ?, ?, ?, ?)",
                     (inspection_id, seq, file_path, json.dumps(box) if box else None,
                      box_source, label, position))


def delete_image(conn: sqlite3.Connection, inspection_id: int, seq: int) -> None:
    """Remove one photo from an inspection."""
    with conn:
        conn.execute("DELETE FROM images WHERE inspection_id = ? AND seq = ?",
                     (inspection_id, seq))


def set_label(conn: sqlite3.Connection, inspection_id: int, label: int | None) -> None:
    """Store the grade of the fish."""
    with conn:
        conn.execute("UPDATE inspections SET label = ? WHERE id = ?", (label, inspection_id))


def add_message(conn: sqlite3.Connection, inspection_id: int, role: str,
                content: str, tool_name: str | None = None) -> int:
    """Append one chat message (or tool call record) and return its id."""
    with conn:
        cur = conn.execute(
            "INSERT INTO messages (inspection_id, created_at, role, content, tool_name)"
            " VALUES (?, ?, ?, ?, ?)", (inspection_id, _now(), role, content, tool_name))
    return int(cur.lastrowid)


def clear_messages(conn: sqlite3.Connection, inspection_id: int) -> None:
    """Drop the conversation of an inspection whose result has changed."""
    with conn:
        conn.execute("DELETE FROM messages WHERE inspection_id = ?", (inspection_id,))


def get_inspection(conn: sqlite3.Connection, inspection_id: int) -> dict[str, Any] | None:
    """Full inspection detail: row plus images and messages in order."""
    row = conn.execute(f"{INSPECTION_SQL} WHERE inspections.id = ?", (inspection_id,)).fetchone()
    if row is None:
        return None
    images = [dict(r) for r in conn.execute(
        "SELECT * FROM images WHERE inspection_id = ? ORDER BY seq", (inspection_id,))]
    for im in images:
        im["box"] = json.loads(im["box"]) if im["box"] else None
    messages = [dict(r) for r in conn.execute(
        "SELECT * FROM messages WHERE inspection_id = ? ORDER BY id", (inspection_id,))]
    return {"inspection": dict(row), "images": images, "messages": messages}


def list_inspections(conn: sqlite3.Connection, limit: int, offset: int,
                     label: int | None = None) -> list[int]:
    """Ids of graded inspections, newest first, optionally of one grade."""
    where = "label IS NOT NULL" if label is None else "label = ?"
    params = (limit, offset) if label is None else (label, limit, offset)
    return [r[0] for r in conn.execute(
        f"SELECT id FROM inspections WHERE {where} ORDER BY id DESC LIMIT ? OFFSET ?", params)]


def get_stats(conn: sqlite3.Connection, days: int | None = None) -> dict[str, Any]:
    """Counts of graded inspections by grade, species and day (Vietnam time, UTC+7)."""
    where, params = "WHERE inspections.label IS NOT NULL", ()
    if days is not None:
        where += " AND inspections.created_at >= ?"
        params = ((datetime.now(timezone.utc) - timedelta(days=days)).isoformat(),)
    count = lambda key, extra="": {str(r[0]): r[1] for r in conn.execute(
        f"SELECT {key} AS k, COUNT(*) AS n FROM inspections JOIN species"
        f" ON species.id = inspections.species_id {where} GROUP BY k ORDER BY {extra or 'k'}",
        params)}
    by_label = count("inspections.label")
    avg = conn.execute(
        "SELECT AVG(n) FROM (SELECT COUNT(*) AS n FROM inspections JOIN images"
        f" ON images.inspection_id = inspections.id {where} GROUP BY inspections.id)",
        params).fetchone()[0]
    return {"total": sum(by_label.values()), "by_label": by_label,
            "by_species": count("species.name_vi", "n DESC, k"),
            "by_day": count("substr(datetime(inspections.created_at, '+7 hours'), 1, 10)"),
            "avg_images": float(avg or 0.0)}
