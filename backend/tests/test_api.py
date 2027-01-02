"""API tests of the use cases, with a stand-in engine: the grey level of a photo is its position."""

from __future__ import annotations

import io
import json
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import db
from app.main import create_app
from app.settings import Settings
from app.vision.engine import Calibration, fish_level, level_of

GREY = {0: 40, 1: 120, 2: 200}
NO_EYE = 0


class FakeEngine:
    """A black photo has no eye; brighter photos lie further along the scale."""

    def find_eye(self, img):
        w, h = img.size
        return None if np.asarray(img).mean() < 5 else [w * .25, h * .25, w * .75, h * .75]

    def features(self, photos):
        return np.array([[np.asarray(img).mean() / 80 - 1, b[2] - b[0]] for img, b in photos])

    def calibrate(self, features, labels):
        assert labels.tolist() == [0, 0, 0, 1, 1, 1, 2, 2, 2]
        return Calibration(np.zeros(2), np.array([1.0, 0.0]), np.array([0.0, 1.0]))

    def positions(self, features, cal):
        return (features - cal.delta) @ cal.w


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    app = create_app()
    app.state.settings = Settings(Path("d"), Path("s"), tmp_path, admin_password="pw")
    app.state.engine, app.state.admin_tokens = FakeEngine(), {}
    return TestClient(app)


def photo(grey: int, size: tuple = (200, 100)) -> tuple:
    buf = io.BytesIO()
    Image.new("RGB", size, (grey,) * 3).save(buf, "PNG")
    return ("p.png", buf.getvalue(), "image/png")


def admin(client: TestClient) -> dict:
    token = client.post("/api/admin/login", json={"password": "pw"}).json()["token"]
    return {"x-admin-token": token}


def add_species(client: TestClient, labels=(0, 0, 0, 1, 1, 1, 2, 2, 2), name="Cá trôi",
                sci="Labeo rohita", box=(.2, .2, .8, .8), **data):
    return client.post("/api/admin/species", headers=admin(client), files=[
        ("files", photo(GREY[g])) for g in labels], data={
        "name_vi": name, "name_sci": sci, "labels": json.dumps(labels),
        "boxes": json.dumps([list(box)] * len(labels)), **data})


def inspect(client: TestClient, greys: list[int]) -> dict:
    sid = client.get("/api/species").json()[0]["id"]
    iid = client.post("/api/inspections", json={"species_id": sid}).json()["id"]
    for g in greys:
        out = client.post(f"/api/inspections/{iid}/images", files={"file": photo(g)})
        assert out.status_code == 200, out.text
    return out.json()


def test_uc01_median_of_photos(client: TestClient) -> None:
    add_species(client)
    out = inspect(client, [GREY[2], GREY[1], GREY[2], GREY[0], GREY[2]])
    assert out["label"] == 2 and [i["label"] for i in out["images"]] == [2, 1, 2, 0, 2]
    assert out["images"][0]["box"] == [.25, .25, .75, .75]
    assert out["species_vi"] == "Cá trôi"
    more = client.post(f"/api/inspections/{out['id']}/images", files={"file": photo(120)})
    assert more.status_code == 409


def test_uc01_no_eye_then_manual_box(client: TestClient) -> None:
    """4a: a photo without an eye stays ungraded until a box is drawn; it can also be dropped."""
    add_species(client)
    out = inspect(client, [NO_EYE])
    assert out["label"] is None and out["images"][0]["box_source"] == "none"
    url = f"/api/inspections/{out['id']}/images/1"
    assert client.put(f"{url}/box", json={"box": [.5, .5, .5, .9]}).status_code == 422
    done = client.put(f"{url}/box", json={"box": [.1, .1, .5, .9]}).json()
    assert done["label"] == 0 and done["images"][0]["box_source"] == "manual"
    gone = client.delete(url).json()
    assert gone["images"] == [] and gone["label"] is None


def test_uc01_unknown_species_and_bad_file(client: TestClient) -> None:
    add_species(client)
    assert client.post("/api/inspections", json={"species_id": 99}).status_code == 404
    iid = inspect(client, [120])["id"]
    bad = client.post(f"/api/inspections/{iid}/images", files={"file": ("a.jpg", b"text")})
    assert bad.status_code == 422


def test_uc01_new_box_drops_old_explanation(client: TestClient) -> None:
    add_species(client)
    iid = inspect(client, [120])["id"]
    conn = db.connect(client.app.state.settings.db_path)
    db.add_message(conn, iid, "assistant", "cũ")
    assert len(client.get(f"/api/inspections/{iid}").json()["messages"]) == 1
    out = client.put(f"/api/inspections/{iid}/images/1/box", json={"box": [.1, .1, .5, .9]})
    assert out.json()["messages"] == []


def test_uc02_needs_login(client: TestClient) -> None:
    assert client.post("/api/admin/login", json={"password": "no"}).status_code == 401
    assert client.post("/api/admin/detect", files={"file": photo(120)}).status_code == 401
    head = admin(client)
    assert client.post("/api/admin/detect", files={"file": photo(120)},
                       headers=head).json()["box"] == [.25, .25, .75, .75]
    client.app.state.admin_tokens[head["x-admin-token"]] = time.time() - 1
    assert client.post("/api/admin/detect", files={"file": photo(120)},
                       headers=head).status_code == 401


def test_uc02_empty_password_closes_admin(client: TestClient) -> None:
    client.app.state.settings = Settings(Path("d"), Path("s"), Path("x"))
    assert client.post("/api/admin/login", json={"password": ""}).status_code == 401


def test_uc02_rejects_incomplete_sets(client: TestClient) -> None:
    """4a: eight photos, or four of one grade, are refused; nothing is stored."""
    assert add_species(client, (0, 0, 0, 1, 1, 1, 2, 2)).status_code == 422
    assert add_species(client, (0, 0, 0, 0, 1, 1, 2, 2, 2)).status_code == 422
    assert add_species(client, name=" ").status_code == 422
    assert add_species(client, box=(.2, .2, 1.4, .8)).status_code == 422
    assert client.get("/api/species").json() == []


def test_uc02_existing_species_asks_before_replacing(client: TestClient) -> None:
    """2a: the same name answers 409; replace swaps the set of the same species."""
    first = add_species(client).json()
    again = add_species(client, name="CÁ TRÔI", sci="khác")
    assert again.status_code == 409 and again.json()["detail"] == "Cá trôi"
    swapped = add_species(client, replace="true").json()
    assert swapped["id"] == first["id"] and swapped["cover_url"] != first["cover_url"]
    images = client.get(f"/api/admin/species/{first['id']}/images", headers=admin(client)).json()
    assert [i["label"] for i in images] == [0, 0, 0, 1, 1, 1, 2, 2, 2]


def test_uc03_history_and_stats(client: TestClient) -> None:
    add_species(client)
    inspect(client, [GREY[0]]), inspect(client, [GREY[2]] * 3), inspect(client, [NO_EYE])
    assert [i["label"] for i in client.get("/api/inspections").json()] == [2, 0]
    assert len(client.get("/api/inspections?label=0").json()) == 1
    stats = client.get("/api/stats?days=7").json()
    assert stats["total"] == 2 and stats["by_species"] == {"Cá trôi": 2}


def test_level_and_median_rules() -> None:
    assert [level_of(p) for p in (-.1, 0, .1, 1, 1.1)] == [0, 0, 1, 1, 2]
    assert [fish_level(v) for v in ([0, 1], [1, 2], [0, 2], [0, 1, 2, 2])] == [1, 2, 1, 2]


def test_media_does_not_expose_the_database() -> None:
    s = Settings(Path("d"), Path("s"), Path("data"))
    assert not s.db_path.is_relative_to(s.media_dir)


