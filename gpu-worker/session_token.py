"""Signed session tokens and usage-report signatures.

Must match src/lib/gpu-session.ts in the Epic Yo app:
  token     = base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, payload_part))
  signature = hex(HMAC-SHA256(secret, f"{timestamp}.{raw_body}"))
Standard library only, so it can be tested without a GPU.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any, Optional


def _b64url_decode(part: str) -> bytes:
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def verify_stream_token(secret: str, token: str, now: Optional[float] = None) -> Optional[dict[str, Any]]:
    """Returns the claims when the signature is valid and the token has not expired, else None."""
    parts = token.split(".")
    if len(parts) != 2 or not secret:
        return None
    payload, sig = parts
    expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest()
    try:
        given = _b64url_decode(sig)
        claims = json.loads(_b64url_decode(payload))
    except (ValueError, json.JSONDecodeError):
        return None
    if not hmac.compare_digest(expected, given):
        return None
    if claims.get("v") != 1 or not isinstance(claims.get("exp"), (int, float)):
        return None
    if claims["exp"] < (now if now is not None else time.time()):
        return None
    return claims


def sign_stream_token(secret: str, claims: dict[str, Any]) -> str:
    """Used only by tests; the app signs real tokens."""
    payload = _b64url_encode(json.dumps(claims, separators=(",", ":")).encode())
    return f"{payload}.{_b64url_encode(hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest())}"


def sign_usage_report(secret: str, timestamp: str, raw_body: str) -> str:
    return hmac.new(secret.encode(), f"{timestamp}.{raw_body}".encode(), hashlib.sha256).hexdigest()
