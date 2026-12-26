#!/usr/bin/env python3
"""Fit the PAOA light source model on every FFE photo (seed 0) and store it for the app.

    python scripts/build_source_model.py --features ffe_dinov2_l.npz --index ffe_index.csv \
        --out weights/source_dinov2_l.pkl
"""

from __future__ import annotations

import argparse
import csv
import pickle
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.vision.paoa.model import PAOA  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--features", required=True, help="npz with mean_eye and mean_eye15")
    ap.add_argument("--index", required=True, help="index.csv written by prepare_data.py ffe")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    z = np.load(args.features)
    x = np.concatenate([z["mean_eye"], z["mean_eye15"]], axis=1).astype(np.float64)
    with open(args.index, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == len(x), (len(rows), len(x))
    col = {k: np.array([r[k] for r in rows]) for k in ("label", "day", "campaign", "species")}
    model = PAOA.light().fit({"dinov2_l": x}, col["label"].astype(int), col["day"].astype(int),
                             col["campaign"], col["species"], seed=0)
    out = Path(args.out)
    assert not out.exists(), f"{out} exists"
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("wb") as f:
        pickle.dump(model, f)
    print(f"[DONE] {len(x)} photos, features {x.shape} -> {out}")


if __name__ == "__main__":
    main()
