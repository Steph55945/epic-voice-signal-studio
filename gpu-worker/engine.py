"""Face detection, target tracking and face swapping on the GPU.

Models (see README for licensing):
  - InsightFace "buffalo_l" pack: RetinaFace detection + ArcFace recognition embeddings.
  - inswapper_128.onnx: face swapping. NOT bundled; mount it and set INSWAPPER_PATH.
If a model or the GPU is missing the engine raises an error. It never returns unprocessed frames
as if they were transformed.
"""
from __future__ import annotations

import os
import threading
from dataclasses import dataclass
from typing import Optional

import cv2
import numpy as np

PROVIDERS = ["CUDAExecutionProvider", "CPUExecutionProvider"]


def _model_path() -> str:
    for candidate in (
        os.environ.get("INSWAPPER_PATH", ""),
        "/runpod-volume/models/inswapper_128.onnx",
        "/models/inswapper_128.onnx",
    ):
        if candidate and os.path.isfile(candidate):
            return candidate
    raise RuntimeError("Face swap model not found. Set INSWAPPER_PATH or mount /runpod-volume/models/inswapper_128.onnx")


@dataclass
class Settings:
    strength: float = 0.75  # 0..1 mix of swapped face over the original face region
    det_size: int = 640
    max_faces: int = 1  # faces to swap per frame (1 = tracked target only)

    @staticmethod
    def from_input(raw: Optional[dict]) -> "Settings":
        raw = raw or {}
        strength = float(raw.get("strength", 75)) / 100.0
        return Settings(strength=min(1.0, max(0.0, strength)), max_faces=max(1, min(8, int(raw.get("max_faces", 1)))))


def _iou(a: np.ndarray, b: np.ndarray) -> float:
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return float(inter / union) if union > 0 else 0.0


class FaceTracker:
    """Keeps swapping the same person across frames.

    With a reference embedding, the face with the highest ArcFace similarity wins; without one, the
    largest face on the first frame is locked. Box overlap (IoU) keeps the lock when similarity dips
    briefly (motion blur, profile view).
    """

    def __init__(self, reference_embedding: Optional[np.ndarray] = None, min_similarity: float = 0.35):
        self.reference = reference_embedding
        self.min_similarity = min_similarity
        self.last_box: Optional[np.ndarray] = None
        self.locked_embedding: Optional[np.ndarray] = None

    def select(self, faces: list) -> list:
        if not faces:
            self.last_box = None
            return []
        target_emb = self.reference if self.reference is not None else self.locked_embedding
        best, best_score = None, -1.0
        for face in faces:
            score = 0.0
            if target_emb is not None:
                score = float(np.dot(face.normed_embedding, target_emb))
            if self.last_box is not None:
                score += 0.5 * _iou(face.bbox, self.last_box)
            if target_emb is None and self.last_box is None:
                score = float((face.bbox[2] - face.bbox[0]) * (face.bbox[3] - face.bbox[1]))
            if score > best_score:
                best, best_score = face, score
        if target_emb is not None and self.reference is not None:
            sim = float(np.dot(best.normed_embedding, self.reference))
            if sim < self.min_similarity and (self.last_box is None or _iou(best.bbox, self.last_box) < 0.3):
                self.last_box = None
                return []
        if self.locked_embedding is None:
            self.locked_embedding = best.normed_embedding
        self.last_box = best.bbox
        return [best]


class FaceEngine:
    _lock = threading.Lock()  # one GPU inference at a time per process

    def __init__(self) -> None:
        import onnxruntime as ort
        from insightface.app import FaceAnalysis
        from insightface.model_zoo import get_model

        if "CUDAExecutionProvider" not in ort.get_available_providers() and os.environ.get("ALLOW_CPU") != "1":
            raise RuntimeError("CUDA is not available to onnxruntime; refusing to run on CPU")
        self.analyser = FaceAnalysis(name="buffalo_l", providers=PROVIDERS)
        self.analyser.prepare(ctx_id=0, det_size=(640, 640))
        self.swapper = get_model(_model_path(), providers=PROVIDERS)

    def detect(self, image_bgr: np.ndarray) -> list:
        return self.analyser.get(image_bgr)

    def source_face(self, image_bytes: bytes):
        image = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("face image could not be read")
        faces = self.detect(image)
        if not faces:
            raise ValueError("no face found in the face image")
        return max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))

    def reference_embedding(self, image_bytes: bytes) -> np.ndarray:
        return self.source_face(image_bytes).normed_embedding

    def swap(self, frame_bgr: np.ndarray, source, tracker: FaceTracker, settings: Settings) -> tuple[np.ndarray, int]:
        """Returns (frame, number_of_faces_swapped). When 0, the caller must not present it as transformed."""
        with self._lock:
            faces = self.detect(frame_bgr)
            targets = tracker.select(faces)[: settings.max_faces] if settings.max_faces == 1 else faces[: settings.max_faces]
            if not targets:
                return frame_bgr, 0
            out = frame_bgr
            for face in targets:
                out = self.swapper.get(out, face, source, paste_back=True)
        if settings.strength < 1.0:
            out = cv2.addWeighted(out, settings.strength, frame_bgr, 1.0 - settings.strength, 0)
        return out, len(targets)


_engine: Optional[FaceEngine] = None


def get_engine() -> FaceEngine:
    global _engine
    if _engine is None:
        _engine = FaceEngine()
    return _engine
