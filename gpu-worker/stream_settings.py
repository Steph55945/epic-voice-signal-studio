"""Validated live face settings shared by the batch engine and real-time stream protocol."""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional


def _percentage(raw: dict, key: str, fallback: float) -> float:
    value = raw.get(key, fallback * 100.0)
    if isinstance(value, bool):
        raise ValueError(f"{key} must be a number")
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{key} must be a number") from exc
    if not math.isfinite(number):
        raise ValueError(f"{key} must be finite")
    return min(1.0, max(0.0, number / 100.0))


@dataclass
class Settings:
    strength: float = 1.0  # Full model-composited swap by default; attenuate only its face delta.
    blending: float = 0.0  # Opt-in inward feathering of the aligned model boundary.
    preserve_expression: bool = False  # No independent expression control in inswapper_128.
    det_size: int = 640
    max_faces: int = 1  # faces to swap per frame (1 = tracked target only)

    @staticmethod
    def from_input(raw: Optional[dict], current: Optional["Settings"] = None) -> "Settings":
        raw = raw or {}
        base = current or Settings()
        preserve = raw.get("preserve_expression", base.preserve_expression)
        if not isinstance(preserve, bool):
            raise ValueError("preserve_expression must be true or false")
        if preserve:
            raise ValueError("preserve_expression is unavailable with the current InsightFace model; use false")
        try:
            max_faces = int(raw.get("max_faces", base.max_faces))
        except (TypeError, ValueError) as exc:
            raise ValueError("max_faces must be a number") from exc
        return Settings(
            strength=_percentage(raw, "strength", base.strength),
            blending=_percentage(raw, "blending", base.blending),
            preserve_expression=preserve,
            det_size=base.det_size,
            max_faces=max(1, min(8, max_faces)),
        )

    def as_input(self) -> dict:
        return {
            "strength": round(self.strength * 100, 2),
            "blending": round(self.blending * 100, 2),
            "preserve_expression": self.preserve_expression,
            "max_faces": self.max_faces,
        }


def parse_settings_update(message: dict, current: Settings, current_quality: str) -> tuple[Settings, str]:
    """Validates one live WebSocket settings message without ending the session on bad input."""
    if message.get("type") != "settings":
        raise ValueError("not a settings update")
    quality = message.get("quality", current_quality)
    if quality not in ("low", "standard", "high"):
        raise ValueError("quality must be low, standard or high")
    raw = message.get("settings")
    if not isinstance(raw, dict):
        raise ValueError("settings must be an object")
    return Settings.from_input(raw, current), quality
