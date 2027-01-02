"""The single agent tool: read an inspection result as compact JSON.

The tool never exposes image paths or image bytes; the LLM only sees words and numbers.
"""

from __future__ import annotations

import sqlite3
from typing import Any

from app import db
from app.routers.inspections import MAX_IMAGES

TOOL_SPEC: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "get_inspection_result",
        "description": ("Read the result of the currently open inspection. "
                        "Takes no parameters."),
        "parameters": {"type": "object", "properties": {}, "required": []},
    },
}

FRESHNESS_VI = ["Rất tươi", "Tươi", "Không tươi"]
SCALE_MEANING = (
    "scale_position places a photo on the freshness scale of this species: below 0 is Rất tươi, "
    "0 to 1 is Tươi, above 1 is Không tươi. A photo close to 0 or 1 lies near a boundary between "
    "two levels, so its level is less certain. It is not a probability."
)


def get_inspection_result(conn: sqlite3.Connection, inspection_id: int) -> dict[str, Any]:
    """Self-explanatory inspection JSON: species, level of the fish and of every photo."""
    detail = db.get_inspection(conn, inspection_id)
    if detail is None:
        return {"error": "Inspection not found."}
    row, graded = detail["inspection"], [im for im in detail["images"] if im["label"] is not None]
    return {
        "species_vi": row["name_vi"],
        "species_scientific": row["name_sci"],
        "freshness_level_vi": None if row["label"] is None else FRESHNESS_VI[row["label"]],
        "rule": "Median: sort the photos by level; the level of the middle photo is the level of the fish. "
                "With an even number of photos, a median between two levels takes the less fresh one.",
        "photos": [{"photo": im["seq"], "level_vi": FRESHNESS_VI[im["label"]],
                    "scale_position": round(im["position"], 2)} for im in graded],
        "photos_without_eye": len(detail["images"]) - len(graded),
        "photos_taken": len(detail["images"]),
        "has_enough_photos": len(graded) >= MAX_IMAGES,
        "scale_meaning": SCALE_MEANING,
    }
