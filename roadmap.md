# Stage 3
- [x] Implement modular camera lifecycle, device switching, settings and recoverable errors.
- [x] Separate real camera capture from future AI output; remove simulated live/AI success.
- [x] Verify camera lifecycle tests and desktop/mobile browser flows (Chromium test cameras; physical Windows/macOS devices unavailable).

# Stage 4
- [x] Add validated session-only face uploads, library management and explicitly labeled sample target selection.
- [x] Add transformation preferences, request controls and truthful processing status with future engine boundaries.
- [x] Verify workspace interactions, existing camera tests and desktop/mobile layouts (browser test camera; physical-device checks unavailable).

# Stage 5
- [x] Add validated session-only voice recordings, profile selection and management, real original playback and waveforms.
- [x] Add independent microphone monitoring, voice preferences and truthful request controls with future GPU audio boundaries.
- [x] Verify uploads, playback, microphone lifecycle, request controls and desktop/mobile layouts; preserve camera and face functionality (24 passing tests; Chromium test audio/camera; physical Windows/macOS devices unavailable).
# Stage 6
- [x] Add demo voice catalog with search, gender/language/accent/style filters, favorites and saved voices.
- [x] Add voice details page with permissions, synthetic labelled sample previews and send-to-workspace.
- [x] Add My Voices management sharing session uploads with the Studio voice workspace.

# Stage 7
- [x] Effects settings model: face, video filters, background, voice; undo/redo history, per-effect reset, live slider preview.
- [x] Working browser effects: CSS/SVG video filters with before/after compare; Web Audio voice effects on test tone and session recordings.
- [x] Engine-only effects (face, background) saved as settings with clear "awaiting AI" labels; engine routing preferences and adapter boundary.
- [x] Preset library: save, rename, update, apply, delete with confirmation.
- [x] Processing/integration status panel; 14 new rule tests (42 total passing); desktop 1440/1920, tablet and phone checks in Chromium (physical Windows/macOS devices unavailable).

# Stage 8
- [x] Streaming model: output settings, session state machine (never "live" without AI output), VirtualCameraBridge/companion boundary.
- [x] Real OBS WebSocket (v5) client: connect/auth, status, stats, virtual camera and stream start/stop; clear error mapping.
- [x] Workspace UI: virtual camera config, OBS panel + setup steps, session controls, output resolution/fps, audio output device + test sound.
- [x] Performance monitor (real browser/OBS metrics only), camera/mic diagnostics, app compatibility, troubleshooting.
- [x] Navigation (Streaming entry, OBS guide kept and linked), 9 new tests (51 total), Chromium checks against a local OBS WebSocket test server at desktop/tablet/phone sizes (real OBS and physical Windows/macOS devices unavailable).

# Stage 9 — Backend (Supabase)
- [x] Auth: sign up, sign in, password recovery, profiles, roles.
- [x] Super Admins: max two seats, no self-promotion, unlimited free access (DB-verified).
- [x] Database: profiles, roles, credit balances, packages, payments, transactions, processing jobs, audit logs (RLS).
- [x] Credits: 120/min actual usage, no negative balances, refunds for failed jobs (DB self-check passed).
- [x] Paystack (NGN + USD) checkout + verified webhook allocation — built, activation pending.
- [x] Account page (balance, packages, history) and Super Admin dashboard.
- [x] RunPod GPU job submission + webhook; "stream" job type reserved for OBS — built, pending keys.
- [ ] Waiting on user: the two Super Admin email addresses (they must sign up first).
- [ ] Waiting on GPU cost testing: Paystack secret key, USD prices, RunPod keys, then switch on in Admin.

# Stage 10 — RunPod GPU preparation (no deployment, no GPU spend)
- [x] Audit AI architecture and list existing/missing files and dependencies.
- [x] GPU worker package: handler.py (batch), stream_server.py (real-time), face engine, Dockerfile.
- [x] App ↔ Supabase ↔ RunPod: private media storage, signed worker URLs, stream session tokens, usage reporting.
- [x] Start/stop on demand: cancel batch jobs, Super Admin GPU server start/stop, worker idle auto-stop.
- [x] Secure environment variable list; integration status shows new keys.
- [ ] Waiting on approval + face-swap model licence + storage limit increase: build image, create RunPod endpoint/pod, add keys, GPU cost tests.

# Migration into this project (second move, from preview-peek-studio-main.zip)
- [x] App, GPU worker, database, file storage and sign-in moved again into this project's Lovable Cloud (migrations unchanged, 109 tests pass).
- [ ] Waiting on user: existing data/users export from the previous project (or skip).
- [x] stephenyisa234@gmail.com is Super Admin in this project.
- [x] Secure GPU key storage enabled (encryption key generated); Admin Save verified.

# Earlier migration
- [x] App, GPU worker, database, file storage and sign-in moved to this project's Lovable Cloud.
- [ ] Waiting on user: existing data/users export from the original project (or skip).
- [ ] Waiting on user: real sign-up test with a working inbox; re-add the two Super Admin seats.

# Stage 11 — Real-time GPU streaming in Studio
- [x] Studio: face upload to private storage, session start, WebSocket init/ready/skip/error/stop, transformed frames in AI Output.
- [x] Billing safety: single-use session claim, heartbeat, stale-hold reconciliation, explicit billing measure shared with the worker.
- [x] Worker (gpu-worker/): claim before ready, frame-idle timeouts, stop handshake, redirect-safe media downloads.
- [ ] Waiting on user: GPU_STREAM_SECRET on app + Pod, EPICYO_USAGE_URL after publishing, rebuilt worker image, real GPU test.

# Stage 12 — Super Admin free live sessions
- [x] Super Admin live sessions: no credit hold, no charge, 24-hour safety stop
- [x] Make stephenyisa234@gmail.com a Super Admin

# Stage 13 — Live face control synchronization
- [x] Face Library upload/click selects the active target face and mirrors it in Face Transformation.
- [x] Live GPU state replaces integration placeholders; FPS and latency come from the active stream.
- [x] Strength, Blending, Quality and Preserve expression send worker updates; Strength and Quality apply in the current engine, with unsupported model controls labelled.
- [x] Face changes during a session require an explicit worker restart with the newly selected face.
- [x] Verified 118 app tests, 20 worker tests and the simulated-worker browser flow (live updates, upload selection, restart and stop).
- [ ] Waiting on deployment: rebuild/restart the RunPod worker image, then verify live updates on real GPU hardware.

# Stage 14 — Real face transformation workflow
- [x] Upload authenticated private face images immediately and retain Storage paths on assets.
- [x] Connect panel Start/Pause/Resume/Stop to real GPU transport with cleanup and existing signed billing.
- [x] Remove sample detections and production output illustrations; report actual capabilities/errors.
- [x] Necessary worker blending implementation verified numerically (3 tests); no worker redeployment performed.
- [x] Verification: 126 app tests and 23 worker tests pass; preview builds successfully; real private upload and selected face verified on desktop/mobile with no horizontal overflow; mobile test upload removed.
- [ ] Blocked: configured RunPod /health returns HTTP 404. Real authenticated upload and camera verified; GPU transformed output and signed settlement remain unverified until a working endpoint is available.

# Live Studio aspect ratio
- [x] Replace forced frame shapes in the active stream with proportional quality bounds and actual dimension metadata.
- [x] Keep GPU-returned dimensions and contained output rendering without changing the worker or connection.
- [x] Verify portrait 720 × 1280 capture and regression tests for quality changes, landscape and square frames (143 app tests pass; build OK).
- [ ] Visually verify actual authenticated RunPod output alongside the portrait camera — blocked: the unchanged endpoint's /health returns HTTP 404, so the authenticated session cannot open.
- [x] Remove camera cropping from Effects and Streaming previews; visually verified 720 × 1280 input on both pages and phone Streaming without overflow or page errors.

# GPU face quality
- [x] Replace rectangular masking and global strength mixing with one face-local attenuation of the model-aligned composite; keep full-strength defaults.
- [x] Preserve existing model alignment, natural interior detail and unchanged background; explicitly reject unsupported independent expression control.
- [x] Verify 34 worker tests and 144 app tests, including real engine-path configuration with stubbed inference, unchanged backgrounds and portrait proportions; build OK.
- [x] Check actual Studio defaults, strength adjustment and reset in Chromium; unsupported expression control is off and disabled, with no page errors or GPU session started.
- [ ] Updated worker deployment and real-camera visual quality verification; no deployment or GPU spend initiated in this request.
