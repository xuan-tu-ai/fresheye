#!/usr/bin/env python3
"""Give the eight FFE species a calibration set through the admin API of a running app.

Each set is nine FFE photos, three per grade, drawn with seed 123 from the latest capture campaign
that contains the species.

    ADMIN_PASSWORD=... python scripts/seed_ffe_species.py --index ffe_index.csv --ffe data/FFE
"""

from __future__ import annotations

import argparse
import csv
import json
import os
from pathlib import Path

import httpx
import numpy as np

NAMES = {"Chanos Chanos": "Cá măng sữa", "Eleutheronema Tetradactylum": "Cá nhụ",
         "Johnius Trachycephalus": "Cá uốp", "Nibea Albiflora": "Cá đù vàng",
         "Oreochromis Mossambicus": "Cá rô phi đen", "Oreochromis Niloticus": "Cá rô phi vằn",
         "Rastrelliger Faughni": "Cá bạc má", "Upeneus Moluccensis": "Cá phèn"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--index", required=True, help="index.csv written by prepare_data.py ffe")
    ap.add_argument("--ffe", required=True)
    ap.add_argument("--url", default="http://127.0.0.1:8200")
    args = ap.parse_args()
    with open(args.index, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    rng = np.random.default_rng(123)
    api = httpx.Client(base_url=args.url, timeout=120)
    token = api.post("/api/admin/login",
                     json={"password": os.environ["ADMIN_PASSWORD"]}).raise_for_status().json()
    api.headers["x-admin-token"] = token["token"]
    for species, name in NAMES.items():
        own = [r for r in rows if r["species"] == species]
        camp = max(r["campaign"] for r in own)
        files, labels, boxes = [], [], []
        for grade in "012":
            pool = [r["id"] for r in own if r["campaign"] == camp and r["label"] == grade]
            for i in rng.permutation(len(pool)):
                data = (Path(args.ffe) / pool[i]).read_bytes()
                box = api.post("/api/admin/detect",
                               files={"file": data}).raise_for_status().json()["box"]
                if box is None:
                    print(f"[SKIP] no eye in {pool[i]}")
                    continue
                files.append(("files", (Path(pool[i]).name, data)))
                labels.append(int(grade))
                boxes.append(box)
                if labels.count(int(grade)) == 3:
                    break
        sci = species.split()[0] + " " + species.split()[1].lower()
        r = api.post("/api/admin/species", files=files, data={
            "name_vi": name, "name_sci": sci, "labels": json.dumps(labels),
            "boxes": json.dumps(boxes)})
        r.raise_for_status()
        print(f"[SEED] {name} ({sci}), campaign {camp}: {r.json()['id']}")
    print(f"[DONE] {len(api.get('/api/species').json())} species in the app")


if __name__ == "__main__":
    main()
