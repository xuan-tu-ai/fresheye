"""Database tests on a scratch file."""

from __future__ import annotations

from pathlib import Path

import numpy as np

from app import db
from tests.helpers import BOX, seed_inspection, seed_species


def test_calibration_round_trip_and_replacement(tmp_path: Path) -> None:
    """Parameters come back exact; a new set replaces the old one but old inspections keep theirs."""
    conn = db.connect(tmp_path / "a.db")
    sp = seed_species(conn)
    iid = seed_inspection(conn, [0.5], sp)
    w = np.random.default_rng(123).normal(size=256)
    db.save_calibration(conn, sp["id"], "", "", w / 3, w, np.array([-0.1, 0.7]),
                        [{"label": 0, "file_path": "x.jpg", "box": BOX}])
    now = db.list_species(conn)
    assert len(now) == 1 and now[0]["name_vi"] == sp["name_vi"]
    cal = db.get_calibration(conn, now[0]["calibration_id"])
    assert (cal["w"] == w).all() and (cal["delta"] == w / 3).all()
    assert cal["th"].tolist() == [-0.1, 0.7] and cal["images"][0]["box"] == BOX
    old = db.get_inspection(conn, iid)["inspection"]["calibration_id"]
    assert old == sp["calibration_id"] != now[0]["calibration_id"]


def test_find_species_ignores_case(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "b.db")
    seed_species(conn, "Cá Đù", "Nibea albiflora")
    assert db.find_species(conn, "cá đù", "x") and db.find_species(conn, "x", "NIBEA ALBIFLORA")
    assert db.find_species(conn, "Cá đ", "Nibea") is None


def test_stats_and_list_count_only_graded(tmp_path: Path) -> None:
    """Counts by level and species match hand counts; ungraded inspections are left out."""
    conn = db.connect(tmp_path / "c.db")
    a, b = seed_species(conn, "Cá A", "A a"), seed_species(conn, "Cá B", "B b")
    ids = [seed_inspection(conn, p, s) for p, s in
           [([-1, -2], a), ([0.5], a), ([2, 2, 2], b), ([None], b)]]
    s = db.get_stats(conn)
    assert s["total"] == 3 and s["by_label"] == {"0": 1, "1": 1, "2": 1}
    assert s["by_species"] == {"Cá A": 2, "Cá B": 1} and s["avg_images"] == 2.0
    assert sum(s["by_day"].values()) == 3 and db.get_stats(conn, 7)["total"] == 3
    assert db.list_inspections(conn, 10, 0) == ids[2::-1]
    assert db.list_inspections(conn, 10, 0, 2) == [ids[2]]


def test_stats_day_follows_vietnam_time_and_window(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "d.db")
    iid = seed_inspection(conn, [0.5])
    conn.execute("UPDATE inspections SET created_at = '2026-01-01T18:30:00+00:00' WHERE id = ?",
                 (iid,))
    assert db.get_stats(conn)["by_day"] == {"2026-01-02": 1}
    assert db.get_stats(conn, 7)["total"] == 0
