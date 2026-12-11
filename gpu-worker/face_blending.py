"""Blend real swapped pixels at target-face boundaries; never synthesize a transformed frame."""
from __future__ import annotations
import numpy as np


def blend_face_edges(original: np.ndarray, swapped: np.ndarray, boxes: list, blending: float) -> np.ndarray:
    """0 preserves the swapper's existing mask; 1 adds a 20%-of-face-width soft edge."""
    if blending <= 0 or not boxes:
        return swapped
    height, width = original.shape[:2]
    mask = np.zeros((height, width), dtype=np.float32)
    for box in boxes:
        x1, y1, x2, y2 = [int(round(float(value))) for value in box[:4]]
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(width, x2), min(height, y2)
        if x2 <= x1 or y2 <= y1:
            continue
        feather = max(1.0, min(x2 - x1, y2 - y1) * 0.2 * min(1.0, blending))
        yy, xx = np.ogrid[y1:y2, x1:x2]
        distance = np.minimum(np.minimum(xx - x1, x2 - 1 - xx), np.minimum(yy - y1, y2 - 1 - yy))
        alpha = np.clip(distance / feather, 0, 1)
        alpha = alpha * alpha * (3 - 2 * alpha)
        mask[y1:y2, x1:x2] = np.maximum(mask[y1:y2, x1:x2], alpha)
    alpha = mask[..., None]
    return np.rint(swapped.astype(np.float32) * alpha + original.astype(np.float32) * (1 - alpha)).astype(original.dtype)
