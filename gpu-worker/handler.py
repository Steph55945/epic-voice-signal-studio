"""RunPod Serverless handler for Epic Yo batch jobs (uploaded video or photo face swaps).

Input (built server-side by src/lib/job-media.server.ts; the browser never supplies URLs):
  kind: "video" | "face" | "voice" | "effects"
  job_id: Epic Yo processing_jobs id
  input_url: signed link to the uploaded video/photo
  face_url: signed link to the face image to apply
  reference_url (optional): photo of the person in the video to replace
  output_upload_url / output_path: signed upload link for the result
  settings: { strength: 0-100, max_faces: 1-8 }

Output on success: { output_path, frames, frames_with_face, duration_seconds, width, height }
Output on failure: { error: "..." }  -> Epic Yo refunds the held credits.
Billing uses RunPod's measured executionTime, re-read by the app, never a number from this handler.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile

import cv2
import runpod

import media
from engine import FaceTracker, Settings, get_engine

MAX_VIDEO_SECONDS = float(os.environ.get("MAX_VIDEO_SECONDS", str(30 * 60)))


def _fail(message: str) -> dict:
    return {"error": message[:300]}


def _process_image(job_input: dict, work: str) -> dict:
    engine = get_engine()
    settings = Settings.from_input(job_input.get("settings"))
    source = engine.source_face(media.download_bytes(job_input["face_url"]))
    src_path = media.download(job_input["input_url"], os.path.join(work, "input"))
    frame = cv2.imread(src_path, cv2.IMREAD_COLOR)
    if frame is None:
        return _fail("input image could not be read")
    ref = job_input.get("reference_url")
    tracker = FaceTracker(engine.reference_embedding(media.download_bytes(ref)) if ref else None)
    out, swapped = engine.swap(frame, source, tracker, settings)
    if swapped == 0:
        return _fail("no matching face found in the photo")
    out_path = os.path.join(work, "result.png")
    cv2.imwrite(out_path, out)
    media.upload(job_input["output_upload_url"], out_path, "image/png")
    h, w = out.shape[:2]
    return {"output_path": job_input["output_path"], "frames": 1, "frames_with_face": 1, "duration_seconds": 0, "width": w, "height": h}


def _process_video(job, job_input: dict, work: str) -> dict:
    engine = get_engine()
    settings = Settings.from_input(job_input.get("settings"))
    source = engine.source_face(media.download_bytes(job_input["face_url"]))
    ref = job_input.get("reference_url")
    tracker = FaceTracker(engine.reference_embedding(media.download_bytes(ref)) if ref else None)

    src_path = media.download(job_input["input_url"], os.path.join(work, "input"))
    cap = cv2.VideoCapture(src_path)
    if not cap.isOpened():
        return _fail("input video could not be read")
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width, height = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if total and total / fps > MAX_VIDEO_SECONDS:
        return _fail("video is longer than the allowed length")

    raw_path = os.path.join(work, "frames.mp4")
    writer = cv2.VideoWriter(raw_path, cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    frames = with_face = 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            out, swapped = engine.swap(frame, source, tracker, settings)
            writer.write(out)
            frames += 1
            with_face += 1 if swapped else 0
            if frames % 100 == 0:
                runpod.serverless.progress_update(job, f"{frames}/{total or '?'} frames")
    finally:
        cap.release()
        writer.release()
    if frames == 0:
        return _fail("input video has no frames")
    if with_face == 0:
        return _fail("no matching face found in the video")

    # Re-encode to H.264 and copy the original audio track (if any).
    out_path = os.path.join(work, "result.mp4")
    cmd = [
        "ffmpeg", "-y", "-loglevel", "error", "-i", raw_path, "-i", src_path,
        "-map", "0:v:0", "-map", "1:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", out_path,
    ]
    subprocess.run(cmd, check=True, timeout=1800)
    media.upload(job_input["output_upload_url"], out_path, "video/mp4")
    return {
        "output_path": job_input["output_path"],
        "frames": frames,
        "frames_with_face": with_face,
        "duration_seconds": round(frames / fps, 3),
        "width": width,
        "height": height,
    }


def handler(job):
    job_input = job.get("input") or {}
    kind = job_input.get("kind")
    if kind in ("voice", "effects"):
        # No voice-cloning or background engine is installed in this worker yet.
        return _fail(f"{kind} engine is not installed on this GPU worker")
    if kind not in ("video", "face"):
        return _fail("unsupported job kind")
    for key in ("input_url", "face_url", "output_upload_url", "output_path"):
        if not job_input.get(key):
            return _fail(f"missing {key}")
    work = tempfile.mkdtemp(prefix="epicyo-")
    try:
        return _process_image(job_input, work) if kind == "face" else _process_video(job, job_input, work)
    except (ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        return _fail(str(exc))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    runpod.serverless.start({"handler": handler})
