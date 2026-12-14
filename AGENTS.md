<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Camera and output boundaries
- Keep browser capture lifecycle in CameraController and useCamera, independent of audio and AI services, so device switches and late permission responses always release tracks.
- VideoOutputPipeline accepts real transformed frames only; never fill AI output with camera copies or cosmetic filters, so output status cannot imply a transformation that did not occur.
- Keep session-only face assets and preparation state in useFaceWorkspace; FaceEngineAdapter defines future detection/frame events without coupling them to capture or reporting AI success before integration.
- Keep session-only voice references and preparation in useVoiceWorkspace, microphone capture in useMicrophone, and GPU transport behind VoiceEngineAdapter; VoiceOutputPipeline accepts only engine-delivered audio so input monitoring never implies cloning success.
- Keep the voice catalog behind fetchVoiceCatalog and shared library state (uploads, favorites, sent voice) in voice-library-store, so a real provider or account storage can replace demo data without touching pages.
- Keep effect settings, undo/redo timeline and presets in useEffectsWorkspace with rules in lib/effects; mark each effect browser or engine in EFFECT_META and route engine work only through EffectsEngineAdapter, so the UI never shows AI effects as applied before an engine reports real output.
- Talk to OBS only through ObsWebSocketClient (obs-websocket v5) and report "connected" only after OBS sends Identified; system virtual camera/microphone output goes through VirtualCameraBridge (future desktop companion), and sessionTransition keeps sessions out of "live" until real output frames exist.

## Backend boundaries (Supabase)
- Credits, payments and jobs change only through SECURITY DEFINER SQL functions (reserve/settle/refund_job_credits, allocate_payment_credits) executable by service_role, so balances can't go negative or be edited from the browser.
- Super Admin actions go through admin_* SQL functions that re-check is_super_admin(auth.uid()) and write audit_logs; Super Admin seats are added only by the database owner (trigger caps them at two), so the app can never promote anyone.
- Credit-rate math lives in src/lib/credits.ts and the server passes the computed charge to SQL; keep UI estimates and charging on that one module.
- Paystack credits are allocated only by /api/public/paystack-webhook after HMAC verification plus a Paystack verify call; the callback page only displays status.
- RunPod access lives in src/lib/runpod.server.ts; the webhook re-reads job state from RunPod instead of trusting the body.
- Payments and GPU processing are live only when both the app_settings flag and the provider secrets exist (getServiceStatus).
- Server-only helpers (*.server.ts) are loaded with dynamic import inside handlers, never imported at module scope of routes or *.functions.ts.
- GPU worker code lives in gpu-worker/ (one Docker image: EPICYO_MODE=serverless for batch jobs, stream for a real-time Pod); it never returns unprocessed frames as output.
- Workers receive media only as server-built signed Supabase Storage links (src/lib/job-media*.ts, own-folder paths only) and fetch only from ALLOWED_MEDIA_HOST, so browsers can't point the GPU at arbitrary URLs.
- Real-time sessions use HMAC tokens and signed usage reports shared by src/lib/gpu-session.ts and gpu-worker/session_token.py (keep both in sync); credits for streams settle only from those reports.
- Stream billing rules (single-use claim window, heartbeat, stale-hold reconciliation, billing measure) live in src/lib/stream-billing.ts and must match the constants in gpu-worker/stream_server.py (a test checks this), so worker and app can't disagree on what is charged.
- A stream job is claimed once by the worker's signed "start" report (UPDATE guarded by status = 'queued'), and progress/final reports must carry the same session nonce, so a replayed session token can't run or settle a session.
- Stale stream holds are released only by sweepStreamSessions (src/lib/stream-reconcile.server.ts) through the existing refund/settle SQL functions; it runs on session start, on every usage report and on Studio load, so no cron job is needed.
- RunPod Pod start/stop (billed) goes only through Super Admin server functions in src/lib/gpu.functions.ts, which write audit_logs.
- The GPU worker image is built and pushed to GHCR only by .github/workflows/publish-gpu-worker.yml (context gpu-worker/, built-in GITHUB_TOKEN), so image publishing never needs stored registry secrets.
- Free/unlimited live sessions come only from the super_admin role checked server-side (is_super_admin + reserve_job_credits "unlimited"), never from an email list in code, so nobody can grant themselves free GPU time; their safety stop is SUPER_ADMIN_STREAM_MAX_MINUTES in src/lib/stream-billing.ts.
- GPU keys are saved from the Admin page only via saveIntegrationKeys (Super Admin check, AES-GCM with INTEGRATIONS_ENCRYPTION_KEY into service_role-only integration_secrets) and read via integrationValues; the browser only learns presence plus non-secret IDs/URL, so credentials never leave the server.

## Live face workflow
- Treat GPU quality dimensions as bounds; fit native camera frames proportionally and retain decoded output dimensions, so portrait, landscape and square streams never stretch.
- Store authenticated private uploads on FaceAsset.storagePath before selecting them; blob URLs are previews only, so session starts never fetch local/sample images.
- Face panel actions use useGpuStream, not preparation state; pause closes the session and resume reserves a new session, so billing remains based on signed worker reports.
- Mark transformation live only after a decoded GPU frame; enable Blending only on a worker advertising the capability, so older deployments cannot imply unsupported processing.
- Face-edge blending lives in gpu-worker/face_blending.py and combines real swapped pixels with the original at target boundaries; keep it separate from capture and transport for numeric testing.
- Mix aligned face deltas once; default to the full model swap.
