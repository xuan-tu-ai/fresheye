"""Square eye crop and the eye box inside it, copied from paoa/data.py of paoa-fish-freshness."""

from __future__ import annotations

import numpy as np

SIZE = 448
CROP_FACTOR = 1.8


def square_crop(a: np.ndarray, box: list[float], factor: float = CROP_FACTOR) -> np.ndarray:
    """Square crop centred on the box, side factor x the longer box side, edges replicated."""
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    half = factor * max(box[2] - box[0], box[3] - box[1]) / 2
    x0, y0 = round(cx - half), round(cy - half)
    x1, y1 = x0 + round(2 * half), y0 + round(2 * half)
    ys = np.clip(np.arange(y0, y1), 0, a.shape[0] - 1)
    xs = np.clip(np.arange(x0, x1), 0, a.shape[1] - 1)
    return a[ys][:, xs]


def box_in_crop(box: list[float], factor: float = CROP_FACTOR) -> list[float]:
    """Eye box as fractions of the square crop centred on it."""
    bw, bh = box[2] - box[0], box[3] - box[1]
    side = factor * max(bw, bh)
    return [0.5 - bw / side / 2, 0.5 - bh / side / 2, 0.5 + bw / side / 2, 0.5 + bh / side / 2]
