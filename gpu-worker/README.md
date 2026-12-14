# Epic Yo GPU worker (RunPod) — prepared, NOT deployed

Nothing in this folder has been built, pushed or run on a GPU. No RunPod resources exist yet and no
GPU cost has been incurred. Face swapping has not been tested on real hardware.

## 1. Architecture audit

| Area | App side (exists) | GPU side | Status |
|---|---|---|---|
| Batch jobs (uploaded video/photo) | `createProcessingJob`, `syncProcessingJob`, `cancelProcessingJob` (src/lib/jobs.functions.ts); RunPod REST in src/lib/runpod.server.ts; webhook src/routes/api/public/runpod-webhook.ts | `handler.py` (RunPod Serverless) | Prepared, untested |
| Credits for batch jobs | hold → settle on RunPod's measured `executionTime` → refund on failure (SQL functions) | handler returns `{error}` to trigger a refund | Built earlier, DB-tested |
| Media transfer | Private buckets `gpu-inputs` / `gpu-outputs`, owner-only access; signed links built server-side (src/lib/job-media*.ts) | `media.py` only talks to `ALLOWED_MEDIA_HOST` | Prepared |
| Real-time face swap | `startStreamSession` (src/lib/gpu.functions.ts) signs a short, single-use session token; WebSocket client src/lib/gpu-stream.ts; Studio wiring in src/hooks/use-gpu-stream.ts | `stream_server.py` on a RunPod **Pod** | Wired into Studio; untested on a GPU |
| Real-time billing | src/routes/api/public/gpu-stream-usage.ts (signed start claim / progress / final → settle/refund); rules in src/lib/stream-billing.ts; stale holds released by src/lib/stream-reconcile.server.ts | `claim_session()` + `report_usage()` in stream_server.py | Prepared; charges elapsed connected time |
| Start / stop on demand | Batch: `cancelProcessingJob`. Pod: `getGpuPodStatus`, `setGpuPodPower` (Super Admin only, audit-logged) | Pod stops itself after `IDLE_STOP_MINUTES` idle | Prepared; no admin button yet |
| Face engine contract | `FaceEngineAdapter` (src/lib/face-transformation.ts), `VideoOutputPipeline` | `engine.py` | Adapter not implemented in browser yet |
| Voice cloning | `VoiceEngineAdapter`, `VoiceOutputPipeline` | none — handler returns "engine not installed" (credits refunded) | Missing |
| AI background / face effects | `EffectsEngineAdapter` | none | Missing |
| OBS / system virtual camera | `ObsWebSocketClient` (real), `VirtualCameraBridge` (interface only) | — | Desktop companion missing |

## 2. AI dependencies

| Purpose | Package / model | Notes |
|---|---|---|
| GPU runtime | CUDA 12.4 + cuDNN 9, `onnxruntime-gpu==1.19.2` | Refuses to run on CPU unless `ALLOW_CPU=1` |
| Face detection | InsightFace `buffalo_l` (RetinaFace det_10g) | Downloaded at image build |
| Face recognition / tracking | InsightFace `buffalo_l` (ArcFace w600k_r50) + IoU box continuity (`FaceTracker`) | Keeps the same person across frames |
| Face swap | `inswapper_128.onnx` | **Not bundled.** Licensed for non-commercial research only — a paid product needs a commercial licence or a different, commercially licensed model |
| Optional face restore | GFPGAN / CodeFormer | Not included (adds PyTorch, ~3 GB). Decide after quality tests |
| Video I/O | `opencv-python-headless`, `ffmpeg` (H.264 + original audio) | |
| Serverless runtime | `runpod==1.7.9` | |
| Real-time transport | `websockets==13.1` | Through `https://<pod>-8765.proxy.runpod.net` |
| Voice cloning (future) | e.g. RVC / OpenVoice / XTTS | Not chosen; each has its own licence |

## 3. Files

```
gpu-worker/
  Dockerfile            CUDA image, one image for both modes (EPICYO_MODE)
  start.sh              serverless -> handler.py, stream -> stream_server.py
  requirements.txt      pinned Python dependencies
  handler.py            RunPod Serverless batch handler (video / photo)
  stream_server.py      real-time WebSocket server for a GPU Pod
  stream_settings.py    validated live settings and quality updates
  engine.py             detection, tracking, swapping
  face_blending.py      tested face-edge feathering of actual swapped pixels
  media.py              signed-link download/upload, host allow-list
  session_token.py      token + signature checks (matches src/lib/gpu-session.ts)
  test_input.json       template for `python handler.py --test_input` (needs real signed links)
  tests/                no-GPU tests (python3 -m unittest discover -s gpu-worker/tests)
```

## 4. Environment variables

Epic Yo app (added through the secure secrets form when deploying — never in code):

| Name | What | Used by |
|---|---|---|
| `RUNPOD_API_KEY` | RunPod API key | serverless jobs + Pod start/stop |
| `RUNPOD_ENDPOINT_ID` | Serverless endpoint ID | batch jobs |
| `RUNPOD_WEBHOOK_SECRET` | random, app-only | batch job callback |
| `RUNPOD_POD_ID` | GPU Pod ID | real-time |
| `GPU_STREAM_SECRET` | random 32+ chars, **same value on the Pod** | session tokens + usage reports |
| `GPU_STREAM_PORT` / `GPU_STREAM_URL` | optional overrides (default 8765 / RunPod proxy URL) | real-time |
| `PUBLIC_APP_URL` | published app URL for callbacks | existing |

GPU worker (set on the RunPod endpoint / Pod template):

| Name | Mode | What |
|---|---|---|
| `EPICYO_MODE` | both | `serverless` or `stream` |
| `ALLOWED_MEDIA_HOST` | both | host of the app's signed storage links (the backend host in the app's `SUPABASE_URL`) |
| `INSWAPPER_PATH` | both | path to the licensed swap model |
| `MAX_VIDEO_SECONDS` | serverless | longest accepted video (default 1800) |
| `GPU_STREAM_SECRET` | stream | same as the app |
| `EPICYO_USAGE_URL` | stream | `https://<published app>/api/public/gpu-stream-usage` (required; the server refuses to start without it) |
| `IDLE_FRAME_TIMEOUT_SECONDS` | stream | end a session after this long without any frame or message (default 30) |
| `MAX_SESSIONS` | stream | concurrent sessions per GPU (default 1) |
| `IDLE_STOP_MINUTES` | stream | auto-stop the Pod when idle (default 15) |
| `RUNPOD_API_KEY`, `RUNPOD_POD_ID` | stream | needed for idle auto-stop |

## 5. Real-time video and OBS requirements

- RunPod Serverless cannot hold a live two-way connection, so real-time needs an always-on-while-used **GPU Pod**
  (billed per second while running). Expect 50–150 ms network round trip from Nigeria to the nearest RunPod
  region plus 20–40 ms inference per 640×480 frame on an RTX 4090/L4-class GPU — to be measured.
- The RunPod proxy is public; the stream server checks the signed token on every session.
- Browser → GPU → browser frames arrive in `VideoOutputPipeline`; a browser `FaceEngineAdapter` must still be
  written to connect `gpu-stream.ts` to the Studio screen.
- OBS: the app already controls OBS over obs-websocket v5. Getting Epic Yo's processed video into OBS / Zoom as
  a camera needs either (a) an OBS **Browser Source** pointed at an Epic Yo output page (no install, OBS only), or
  (b) the planned desktop companion implementing `VirtualCameraBridge` (system-wide virtual camera + microphone,
  works in Zoom/Teams). Neither exists yet.

## 6. Deployment steps (only after approval)

1. Decide the face swap model licence.
2. Raise the Supabase storage upload limit (the current project-wide limit is 50 MB; videos need more).
3. Build and push the image; create a Serverless endpoint (`EPICYO_MODE=serverless`) and a stopped GPU Pod (`EPICYO_MODE=stream`, expose HTTP port 8765).
4. Add the app secrets above; switch on GPU processing in Admin; run cost tests; then set final credit economics.

## 7. Real-time session protocol and billing (current)

1. Browser → `init` with `session_id`, `access_token`, `face_image_url`, `quality`, `width`, `height`, `settings`.
2. Worker verifies the token, then **claims** the session with a signed `start` report carrying a random
   `session_nonce`. Only HTTP 200 counts; 409 (already used / older than 5 min) ends the connection.
3. Worker downloads the face (HTTPS, `ALLOWED_MEDIA_HOST`, signed storage path, no redirects, image types only)
   and sends `ready`.
4. Frames in, transformed JPEG or `skip` out. A signed `progress` report every 30 s.
5. Live `settings` messages update Strength and capture/output Quality, with `settings_updated` acknowledgement.
   Workers with `ready.capabilities: ["blending"]` apply Blending as inward feathering of the actual
   model-aligned changed-pixel contour, not a rectangular mask or whole-frame blend. Strength scales
   that face delta once; defaults are 100% Strength and 0% extra Blending, preserving the complete
   InsightFace `paste_back=True` composite and landmark alignment. No sharpening, skin blur or new
   alignment transform is added. Interior detail and target pose/expression remain model-dependent.
   Older workers leave the UI control unavailable. Independent Preserve expression is unavailable;
   requesting `preserve_expression: true` is rejected rather than silently acknowledged. Invalid
   updates receive `settings_error` without ending the session. Changing the source face requires a new session.
6. Ends on client `stop` (→ `stopped`), the token's `max` seconds (→ `stop/time_limit`), or 30 s without any
   message (→ `stop/no_frames`), then a signed `final` report with the same nonce.
7. Billing measure `elapsed_connected`: seconds from `ready` to the end, capped by the hold; sessions with no
   transformed frames are refunded. Sessions that stop reporting for 5 min are settled from the last `progress`
   report; sessions never claimed are refunded after 6 min.

The app remains compatible with workers without the Blending capability. No worker has been redeployed
for these quality changes. The owner reports the existing live stream and portrait output now work;
updated worker quality has not been verified on real GPU hardware or a real camera. The existing
GHCR publishing workflow builds images on main-branch worker changes but does not deploy a Pod.
Test an explicitly selected updated image on the existing Pod while retaining its volume, port,
secrets and model before claiming live quality improvement. Pause sends `stop` and closes the session; Resume
uses a new authenticated session and a new reservation. Billing continues to use signed worker reports.
