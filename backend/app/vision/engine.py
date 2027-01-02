"""Eye detection and PAOA light grading; models load once and share one GPU lock."""

from __future__ import annotations

import io
import pickle
import threading
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageOps

from app.vision.paoa.crop import SIZE, box_in_crop, square_crop
from app.vision.paoa.detector import detect, load_detector
from app.vision.paoa.features import extract, load_backbone
from app.vision.paoa.model import PAOA

BACKBONE = "dinov2_l"
MAX_SIDE = 1280
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"


@dataclass(frozen=True)
class Calibration:
    """What PAOA learns from one calibration set: shift, score direction and two thresholds."""

    delta: np.ndarray
    w: np.ndarray
    th: np.ndarray


def read_photo(data: bytes) -> Image.Image:
    """Decode an upload, apply its EXIF rotation, and shrink the longer side to 1280 px."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE), Image.BICUBIC)
    return img


class Engine:
    """Detector, frozen DINOv2-L and the FFE source model."""

    def __init__(self, detector_weights: Path, source_model: Path):
        self.detector = load_detector(str(detector_weights), DEVICE)
        self.backbone = load_backbone(BACKBONE)
        with source_model.open("rb") as f:
            self.paoa: PAOA = pickle.load(f)
        self.lock = threading.Lock()

    def find_eye(self, img: Image.Image) -> list[float] | None:
        """Eye box in pixels, or None when the detector finds no eye."""
        with self.lock:
            box, score = detect(self.detector, img, DEVICE)
        return box if score > 0 else None

    def features(self, photos: list[tuple[Image.Image, list[float]]]) -> np.ndarray:
        """PAOA features of photos with pixel eye boxes, one row per photo."""
        crops = [np.asarray(Image.fromarray(square_crop(np.asarray(img), box))
                            .resize((SIZE, SIZE), Image.BICUBIC)) for img, box in photos]
        boxes = np.array([box_in_crop(box) for _, box in photos], np.float32)
        with self.lock:
            f = extract(BACKBONE, self.backbone, np.stack(crops), boxes, DEVICE)
        return np.concatenate([f["mean_eye"], f["mean_eye15"]], axis=1).astype(np.float64)

    def calibrate(self, features: np.ndarray, labels: np.ndarray) -> Calibration:
        """Adapt the source model to one species from its labelled calibration set."""
        sm = self.paoa.models[BACKBONE]
        delta, w, th = self.paoa._adapt(sm, sm.w0, None, sm.transform(features), labels)
        return Calibration(delta, w, th)

    def positions(self, features: np.ndarray, cal: Calibration) -> np.ndarray:
        """Place of each photo on the freshness scale: below 0 Very fresh, 0-1 Fresh, above 1 Not."""
        s = (self.paoa.models[BACKBONE].transform(features) - cal.delta) @ cal.w
        return (s - cal.th[0]) / max(cal.th[1] - cal.th[0], 1e-9)


def level_of(position: float) -> int:
    """Grade 0, 1 or 2 from a position on the scale."""
    return int(position > 0) + int(position > 1)


def fish_level(levels: list[int]) -> int:
    """Median grade of the photos of one fish, a tie between two grades goes to the less fresh."""
    return int(np.ceil(np.median(levels)))
