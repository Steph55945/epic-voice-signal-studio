"""One optional face-local attenuation of the model's already aligned composite."""
from __future__ import annotations
import cv2
import numpy as np


def blend_face_edges(original: np.ndarray, swapped: np.ndarray, boxes: list, blending: float, strength: float = 1.0) -> np.ndarray:
    """Keep paste_back=True at 100% strength / 0% extra feathering.

    The changed-pixel silhouette comes from InsightFace's inverse-aligned paste-back,
    not an axis-aligned detection box. Filled contours prevent skin-detail holes
    from becoming artificial seams. Boxes determine feather *width* only: they
    must not clip the forehead, cheeks or jaw. Feather inward, never blur skin or
    spread swapped pixels into the unchanged background. Strength and feathering
    multiply the same model delta once, without reapplying the model's own alpha.
    """
    if original.shape != swapped.shape or original.dtype != swapped.dtype:
        raise ValueError("original and swapped frames must have matching shape and dtype")
    strength = min(1.0, max(0.0, strength))
    blending = min(1.0, max(0.0, blending))
    if strength == 1.0 and blending == 0:
        return swapped
    if strength == 0:
        return original
    changed = np.any(swapped != original, axis=2).astype(np.uint8)
    alpha = np.full(changed.shape, strength, dtype=np.float32)
    if blending > 0 and boxes and np.any(changed):
        contours, _ = cv2.findContours(changed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        support = np.zeros_like(changed)
        cv2.drawContours(support, contours, -1, 1, thickness=cv2.FILLED)
        # Padding gives correct distance even when the face touches a frame edge.
        distance = cv2.distanceTransform(np.pad(support, 1), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)[1:-1, 1:-1]
        sizes = [min(float(b[2]) - float(b[0]), float(b[3]) - float(b[1])) for b in boxes]
        sizes = [size for size in sizes if size > 0]
        if sizes:
            feather = max(1.0, min(sizes) * 0.2 * blending)
            edge = np.clip((distance - 1.0) / feather, 0, 1)
            alpha *= edge * edge * (3 - 2 * edge)
    # Original pixels stay bit-exact wherever the model made no change.
    delta = swapped.astype(np.float32) - original.astype(np.float32)
    return np.rint(original.astype(np.float32) + delta * alpha[..., None]).astype(original.dtype)
