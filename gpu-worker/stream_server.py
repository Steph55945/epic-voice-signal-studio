"""Real-time face swap server for a RunPod GPU Pod (protocol in src/lib/gpu-stream.ts).

  wss://<POD_ID>-<PORT>.proxy.runpod.net/ws   WebSocket session
  https://<POD_ID>-<PORT>.proxy.runpod.net/health   readiness (models loaded)

1. Client sends {type:"init", session_id, access_token, face_image_url, quality, width, height, settings}.
2. access_token is the signed Epic Yo session token (GPU_STREAM_SECRET); session_id must match its job.
3. The session is claimed with Epic Yo (signed "start" report) BEFORE anything is processed. The claim is
   single use, so a replayed token is refused and can't run a second, unbilled session.
4. Each binary JPEG frame -> binary JPEG with the face swapped, or {type:"skip"} if no face was found.
5. While live, {type:"settings", quality, settings} is validated and acknowledged with
   {type:"settings_updated", quality, settings}; bad updates get settings_error without ending the session.
6. A signed "progress" report is sent every HEARTBEAT_SECONDS; a "final" report when the session ends.
   Billing measure (must match STREAM_BILLING_MEASURE in src/lib/stream-billing.ts): elapsed connected
   seconds from "ready" until the session ends. processed_seconds (GPU inference time) is informational.
7. The session ends on {type:"stop"} (answered with {type:"stopped"}), at the token's "max" seconds, or
   after IDLE_FRAME_TIMEOUT_SECONDS without any message, even when no frames arrive at all.
The server stops its own Pod after IDLE_STOP_MINUTES without sessions so GPU billing doesn't run on.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import secrets
import time
from http import HTTPStatus

import cv2
import numpy as np
import requests
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

import media
from engine import FaceTracker, Settings, get_engine
from session_token import sign_usage_report, verify_stream_token
from stream_settings import parse_settings_update

log = logging.getLogger("epicyo-stream")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

PORT = int(os.environ.get("GPU_STREAM_PORT", "8765"))
SECRET = os.environ.get("GPU_STREAM_SECRET", "")
USAGE_URL = os.environ.get("EPICYO_USAGE_URL", "")
MAX_SESSIONS = int(os.environ.get("MAX_SESSIONS", "1"))
IDLE_STOP_MINUTES = float(os.environ.get("IDLE_STOP_MINUTES", "15"))
IDLE_FRAME_TIMEOUT = float(os.environ.get("IDLE_FRAME_TIMEOUT_SECONDS", "30"))
HEARTBEAT_SECONDS = 30  # must match STREAM_HEARTBEAT_SECONDS in src/lib/stream-billing.ts
BILLING_MEASURE = "elapsed_connected"  # must match STREAM_BILLING_MEASURE in src/lib/stream-billing.ts
JPEG_QUALITY = {"low": 60, "standard": 75, "high": 85}
MAX_FRAME_BYTES = 2 * 1024 * 1024

state = {"sessions": 0, "last_activity": time.time(), "ready": False}


def _usage_body(job_id: str, nonce: str, event: str, seconds: float, frames: int, processed: float, error: str | None) -> str:
    body = {
        "job_id": job_id,
        "event": event,
        "session_nonce": nonce,
        "billing": BILLING_MEASURE,
        "seconds": round(seconds, 3),
        "frames": frames,
        "processed_seconds": round(processed, 3),
    }
    if error:
        body["error"] = error[:300]
    return json.dumps(body, separators=(",", ":"))


def _post_usage(raw: str) -> requests.Response:
    ts = str(int(time.time()))
    return requests.post(USAGE_URL, data=raw, timeout=10, allow_redirects=False, headers={
        "Content-Type": "application/json",
        "x-epicyo-timestamp": ts,
        "x-epicyo-signature": sign_usage_report(SECRET, ts, raw),
    })


def claim_session(job_id: str, nonce: str) -> bool:
    """Single-use claim. Only HTTP 200 counts; 409 means the token was already used or has expired."""
    if not USAGE_URL:
        log.error("EPICYO_USAGE_URL not set; refusing to run session %s that could not be billed", job_id)
        return False
    raw = _usage_body(job_id, nonce, "start", 0.0, 0, 0.0, None)
    for attempt in range(4):
        try:
            res = _post_usage(raw)
            if res.status_code == 200:
                return True
            if res.status_code < 500:
                log.warning("session %s claim refused (%s)", job_id, res.status_code)
                return False
        except requests.RequestException as exc:
            log.warning("claim attempt %s failed: %s", attempt + 1, exc)
        time.sleep(2 ** attempt)
    return False


def report_usage(job_id: str, nonce: str, event: str, seconds: float, frames: int, processed: float, error: str | None = None, attempts: int = 5) -> None:
    if not USAGE_URL:
        log.error("EPICYO_USAGE_URL not set; usage for %s not reported", job_id)
        return
    raw = _usage_body(job_id, nonce, event, seconds, frames, processed, error)
    for attempt in range(attempts):
        try:
            res = _post_usage(raw)
            if res.status_code < 500:
                if res.status_code >= 300:
                    log.error("usage report %s rejected (%s) for %s", event, res.status_code, job_id)
                return
        except requests.RequestException as exc:
            log.warning("usage report attempt %s failed: %s", attempt + 1, exc)
        if attempt + 1 < attempts:
            time.sleep(2 ** attempt)
    log.error("usage report %s for %s could not be delivered", event, job_id)


async def _send(ws, payload: dict) -> None:
    try:
        await ws.send(json.dumps(payload))
    except ConnectionClosed:
        pass


async def session(ws) -> None:
    if ws.request.path != "/ws":
        await ws.close(1008, "not found")
        return
    if state["sessions"] >= MAX_SESSIONS:
        await _send(ws, {"type": "error", "message": "GPU server is busy. Try again shortly."})
        await ws.close()
        return
    state["sessions"] += 1
    state["last_activity"] = time.time()
    loop = asyncio.get_running_loop()
    job_id: str | None = None
    nonce = secrets.token_urlsafe(24)
    claimed = False
    started: float | None = None
    frames, processed, error = 0, 0.0, None
    heartbeat: asyncio.Task | None = None

    async def send_heartbeats() -> None:
        while True:
            await asyncio.sleep(HEARTBEAT_SECONDS)
            if started is not None and job_id:
                await loop.run_in_executor(None, report_usage, job_id, nonce, "progress", time.monotonic() - started, frames, processed, None, 1)

    try:
        try:
            init = json.loads(await asyncio.wait_for(ws.recv(), timeout=15))
        except (asyncio.TimeoutError, json.JSONDecodeError, TypeError):
            await _send(ws, {"type": "error", "message": "Session did not start"})
            return
        if not isinstance(init, dict) or init.get("type") != "init":
            await _send(ws, {"type": "error", "message": "Session did not start"})
            return
        claims = verify_stream_token(SECRET, str(init.get("access_token", "")))
        if not claims or init.get("session_id") != claims.get("job"):
            await _send(ws, {"type": "error", "message": "Session not authorised"})
            return

        claimed = await loop.run_in_executor(None, claim_session, claims["job"], nonce)
        if not claimed:
            await _send(ws, {"type": "error", "message": "This session was already used or has expired. Start a new session."})
            return
        job_id = claims["job"]

        engine = get_engine()
        face_bytes = await loop.run_in_executor(None, lambda: media.download_bytes(str(init.get("face_image_url", "")), image_only=True))
        source = await loop.run_in_executor(None, engine.source_face, face_bytes)
        tracker, settings = FaceTracker(), Settings.from_input(init.get("settings") if isinstance(init.get("settings"), dict) else None)
        quality_name = claims.get("quality", "standard")
        if quality_name not in JPEG_QUALITY:
            quality_name = "standard"
        quality = JPEG_QUALITY[quality_name]

        await _send(ws, {"type": "ready", "capabilities": ["blending"]})
        started = time.monotonic()
        deadline = started + float(claims["max"])
        heartbeat = asyncio.create_task(send_heartbeats())
        end_reason = "time_limit"

        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                end_reason = "time_limit"
                break
            try:
                message = await asyncio.wait_for(ws.recv(), timeout=min(remaining, IDLE_FRAME_TIMEOUT))
            except asyncio.TimeoutError:
                end_reason = "time_limit" if time.monotonic() >= deadline else "no_frames"
                break
            if isinstance(message, str):
                try:
                    msg = json.loads(message)
                except json.JSONDecodeError:
                    continue
                if isinstance(msg, dict) and msg.get("type") == "stop":
                    end_reason = "stopped"
                    break
                if isinstance(msg, dict) and msg.get("type") == "settings":
                    try:
                        settings, quality_name = parse_settings_update(msg, settings, quality_name)
                        quality = JPEG_QUALITY[quality_name]
                        await _send(ws, {"type": "settings_updated", "quality": quality_name, "settings": settings.as_input()})
                    except ValueError as exc:
                        await _send(ws, {"type": "settings_error", "message": str(exc)[:200]})
                continue
            if len(message) > MAX_FRAME_BYTES:
                continue
            frame = cv2.imdecode(np.frombuffer(message, np.uint8), cv2.IMREAD_COLOR)
            if frame is None:
                await _send(ws, {"type": "skip", "reason": "bad_frame"})
                continue
            t0 = time.monotonic()
            out, swapped = await loop.run_in_executor(None, engine.swap, frame, source, tracker, settings)
            processed += time.monotonic() - t0
            state["last_activity"] = time.time()
            if not swapped:
                await _send(ws, {"type": "skip", "reason": "no_face"})
                continue
            ok, jpg = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, quality])
            if ok:
                await ws.send(jpg.tobytes())
                frames += 1

        await _send(ws, {"type": "stopped"} if end_reason == "stopped" else {"type": "stop", "reason": end_reason})
    except ConnectionClosed:
        pass
    except (ValueError, RuntimeError, requests.RequestException) as exc:
        error = str(exc)
        await _send(ws, {"type": "error", "message": error[:200]})
    finally:
        if heartbeat:
            heartbeat.cancel()
        state["sessions"] -= 1
        state["last_activity"] = time.time()
        if claimed and job_id:
            seconds = (time.monotonic() - started) if started is not None else 0.0
            await loop.run_in_executor(None, report_usage, job_id, nonce, "final", seconds, frames, processed, error)
        try:
            await ws.close()
        except ConnectionClosed:
            pass


def health(connection, request):
    if request.path == "/health":
        return connection.respond(HTTPStatus.OK if state["ready"] else HTTPStatus.SERVICE_UNAVAILABLE, "ok\n" if state["ready"] else "loading\n")
    return None


async def idle_watchdog() -> None:
    api_key, pod_id = os.environ.get("RUNPOD_API_KEY"), os.environ.get("RUNPOD_POD_ID")
    if IDLE_STOP_MINUTES <= 0 or not api_key or not pod_id:
        log.warning("idle auto-stop disabled (needs RUNPOD_API_KEY, RUNPOD_POD_ID, IDLE_STOP_MINUTES>0)")
        return
    while True:
        await asyncio.sleep(30)
        if state["sessions"] == 0 and time.time() - state["last_activity"] > IDLE_STOP_MINUTES * 60:
            log.info("idle for %s min; stopping pod %s", IDLE_STOP_MINUTES, pod_id)
            requests.post(f"https://rest.runpod.io/v1/pods/{pod_id}/stop", headers={"Authorization": f"Bearer {api_key}"}, timeout=15)
            return


async def main() -> None:
    if len(SECRET) < 32:
        raise SystemExit("GPU_STREAM_SECRET must be set (32+ characters, same value as the Epic Yo app)")
    if not USAGE_URL.startswith("https://"):
        raise SystemExit("EPICYO_USAGE_URL must be set to https://<published app>/api/public/gpu-stream-usage")
    async with serve(session, "0.0.0.0", PORT, process_request=health, max_size=MAX_FRAME_BYTES, ping_interval=20, ping_timeout=20):
        log.info("loading models")
        await asyncio.get_running_loop().run_in_executor(None, get_engine)
        state["ready"] = True
        log.info("stream server ready on :%s", PORT)
        await asyncio.gather(idle_watchdog(), asyncio.Future())


if __name__ == "__main__":
    asyncio.run(main())
