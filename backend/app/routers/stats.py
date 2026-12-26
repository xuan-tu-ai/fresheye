"""GET /api/stats: dashboard aggregates."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, Query

from app import db
from app.routers.deps import get_conn
from app.schemas import StatsOut

router = APIRouter(prefix="/api", tags=["stats"])


@router.get("/stats", response_model=StatsOut)
def read_stats(days: int | None = Query(default=None, ge=1),
               conn: sqlite3.Connection = Depends(get_conn)) -> StatsOut:
    """Dashboard counts, optionally restricted to the last days days."""
    return StatsOut(**db.get_stats(conn, days))
