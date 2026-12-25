import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reconcileStreamSessions, startStreamSession, type StartStreamResult } from "@/lib/gpu.functions";
import { startGpuStream, type Quality, type StreamEndReason } from "@/lib/gpu-stream";
import { startJoyAiStream } from "@/lib/joyai-stream";
import { isOwnMediaPath } from "@/lib/job-media";
import type { FaceAsset, TransformationSettings } from "@/lib/face-transformation";

export type GpuStreamPhase = "idle" | "preparing" | "connecting" | "live" | "paused" | "stopping" | "error";
export type GpuStreamStats = { sentFps: number; recvFps: number; latencyMs: number | null };
export type SettingsSyncPhase = "idle" | "sending" | "applied" | "error";
export type StartStreamArgs = { face: FaceAsset; userId: string; settings: TransformationSettings; quality: Quality; minutes: number; engine?: "inswapper" | "joyai" };

const SETTINGS_ACK_TIMEOUT_MS = 4000;

const START_ERRORS: Record<Exclude<StartStreamResult, { ok: true }>["reason"], string> = {
  gpu_pending: "Live AI isn't switched on yet. A Super Admin must add the GPU keys and turn on GPU processing.",
  gpu_keys_missing: "GPU processing is on, but the real-time GPU server needs the RunPod API key, Pod ID and stream secret on the Admin page.",
  gpu_offline: "The GPU server isn't answering. A Super Admin can start it from Admin → Real-time GPU server.",
  account_suspended: "This account is suspended.",
  insufficient_credits: "Not enough credits for this session length. Buy credits or choose a shorter session.",
  invalid_media: "The face image couldn't be prepared. Upload it again and retry.",
  provider_error: "Couldn't open the GPU session. No credits were charged.",
};

const END_MESSAGES: Partial<Record<StreamEndReason, string>> = {
  time_limit: "Session time limit reached. Start a new session to continue.",
  no_frames: "The session ended because no camera frames reached the GPU.",
  server_closed: "The GPU server closed the session.",
};

/**
 * Connects the Studio to the real-time GPU engine: uploads the chosen face, opens a credit-backed session
 * (startStreamSession) and runs the WebSocket client. Frames are handed to onFrame only when the engine
 * returns them; nothing here ever substitutes camera frames for AI output.
 */
export function useGpuStream(opts: { videoRef: React.RefObject<HTMLVideoElement | null>; onFrame: (bmp: ImageBitmap) => void; signedIn: boolean; joyAiEndpoint?: string }) {
  const [phase, setPhase] = useState<GpuStreamPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stats, setStats] = useState<GpuStreamStats>({ sentFps: 0, recvFps: 0, latencyMs: null });
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [framesReceived, setFramesReceived] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [activeFace, setActiveFace] = useState<FaceAsset | null>(null);
  const [blendingSupported, setBlendingSupported] = useState(false);
  const [settingsPhase, setSettingsPhase] = useState<SettingsSyncPhase>("idle");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const handle = useRef<ReturnType<typeof startGpuStream> | null>(null);
  const busy = useRef(false);
  const stopRequested = useRef(false);
  const pauseRequested = useRef(false);
  const lastArgs = useRef<StartStreamArgs | null>(null);
  const counts = useRef({ frames: 0, skipped: 0 });
  const mounted = useRef(true);
  const pendingRestart = useRef<StartStreamArgs | null>(null);
  const settingsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef<((args: StartStreamArgs) => Promise<void>) | null>(null);
  const onFrameRef = useRef(opts.onFrame);
  onFrameRef.current = opts.onFrame;
  const startFn = useServerFn(startStreamSession);
  const reconcileFn = useServerFn(reconcileStreamSessions);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pendingRestart.current = null;
      stopRequested.current = true;
      if (settingsTimer.current) clearTimeout(settingsTimer.current);
      handle.current?.stop();
      handle.current = null;
    };
  }, []);

  // Releases credit holds from earlier sessions that never connected or stopped reporting.
  useEffect(() => { if (opts.signedIn) void reconcileFn().catch(() => undefined); }, [opts.signedIn, reconcileFn]);

  const start = useCallback(async (args: StartStreamArgs) => {
    if (busy.current || handle.current) return;
    const video = opts.videoRef.current;
    if (!opts.signedIn) { setError("Sign in before starting a GPU session."); return; }
    if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) { setError("Start the camera and wait for live video first."); return; }
    if (!args.face.storagePath || !isOwnMediaPath(args.userId, args.face.storagePath)) { setError("Upload a real face image to your account before starting."); return; }
    busy.current = true;
    stopRequested.current = false; pauseRequested.current = false;
    lastArgs.current = args;
    setBlendingSupported(false);
    counts.current = { frames: 0, skipped: 0 };
    setError(null); setNotice(null); setSettingsError(null); setFramesReceived(0); setSkipped(0); setStartedAt(null);
    setStats({ sentFps: 0, recvFps: 0, latencyMs: null });
    if (settingsTimer.current) clearTimeout(settingsTimer.current);
    setSettingsPhase("idle");
    setPhase("preparing");
    try {
      if (args.engine === "joyai") {
        if (!opts.joyAiEndpoint) throw new Error("JoyAI is not configured yet. Add VITE_JOYAI_WS_URL to the app environment.");
        handle.current = startJoyAiStream({
          endpoint: opts.joyAiEndpoint,
          faceImageUrl: args.face.url,
          quality: args.quality,
          video,
          handlers: {
            onReady: ({ blendingSupported: supported }) => {
              if (!mounted.current) return;
              setActiveFace(args.face);
              setBlendingSupported(supported);
              setSettingsPhase("idle");
              setStartedAt(Date.now());
              setNotice("JoyAI reference-guided video editing · It may change more than the face; strength and blending controls are unavailable.");
            },
            onFrame: (bmp) => { if (!mounted.current || stopRequested.current) { bmp.close(); return; } onFrameRef.current(bmp); counts.current.frames++; setPhase("live"); },
            onSkip: () => { counts.current.skipped++; },
            onError: (msg) => { if (mounted.current) setError(msg); },
            onStats: (s) => { if (!mounted.current) return; setStats(s); setFramesReceived(counts.current.frames); setSkipped(counts.current.skipped); },
            onEnded: (reason) => {
              handle.current = null;
              if (!mounted.current) return;
              setStartedAt(null);
              setActiveFace(null);
              setStats({ sentFps: 0, recvFps: 0, latencyMs: null });
              const restart = pendingRestart.current;
              pendingRestart.current = null;
              if (reason === "error") { setPhase("error"); return; }
              setNotice(reason === "time_limit" ? "JoyAI closed the idle session." : null);
              const paused = pauseRequested.current && reason === "stopped";
              pauseRequested.current = false;
              setPhase(paused ? "paused" : "idle");
              if (restart && reason === "stopped") void startRef.current?.(restart);
            },
          },
        });
        if (!mounted.current || stopRequested.current) handle.current.stop();
        return;
      }
      const facePath = args.face.storagePath;
      const res = await startFn({ data: {
        estimatedMinutes: args.minutes,
        quality: args.quality,
        facePath,
        settings: { strength: args.settings.strength, blending: args.settings.blending, preserveExpression: args.settings.preserveExpression },
      } });
      if (!res.ok) { if (!mounted.current) return; setError(res.detail ? `${START_ERRORS[res.reason]} ${res.detail}` : START_ERRORS[res.reason]); setPhase("error"); return; }
      if (mounted.current && !stopRequested.current) setPhase("connecting");
      handle.current = startGpuStream({
        endpoint: res.endpoint,
        sessionId: res.jobId,
        accessToken: res.token,
        quality: args.quality,
        faceImageUrl: res.faceImageUrl,
        settings: { strength: args.settings.strength, blending: args.settings.blending, preserve_expression: args.settings.preserveExpression },
        video,
        handlers: {
          onReady: ({ blendingSupported: supported }) => {
            if (!mounted.current) return;
            setActiveFace(args.face);
            setBlendingSupported(supported);
            setSettingsPhase("idle");
            setStartedAt(Date.now());
          },
          onFrame: (bmp) => { if (!mounted.current || stopRequested.current) { bmp.close(); return; } onFrameRef.current(bmp); counts.current.frames++; setPhase("live"); },
          onSkip: () => { counts.current.skipped++; },
          onError: (msg) => { if (mounted.current) setError(msg); },
          onSettingsAck: () => {
            if (!mounted.current) return;
            if (settingsTimer.current) clearTimeout(settingsTimer.current);
            settingsTimer.current = null;
            setSettingsError(null);
            setSettingsPhase("applied");
          },
          onSettingsError: (msg) => {
            if (!mounted.current) return;
            if (settingsTimer.current) clearTimeout(settingsTimer.current);
            settingsTimer.current = null;
            setSettingsError(msg);
            setSettingsPhase("error");
          },
          // Counters are published once per second so the Studio doesn't re-render on every frame.
          onStats: (s) => { if (!mounted.current) return; setStats(s); setFramesReceived(counts.current.frames); setSkipped(counts.current.skipped); },
          onEnded: (reason) => {
            handle.current = null;
            if (!mounted.current) return;
            setStartedAt(null);
            setActiveFace(null);
            if (settingsTimer.current) clearTimeout(settingsTimer.current);
            settingsTimer.current = null;
            setSettingsPhase("idle");
            setSettingsError(null);
            setStats({ sentFps: 0, recvFps: 0, latencyMs: null });
            const restart = pendingRestart.current;
            pendingRestart.current = null;
            if (reason === "error") { setPhase("error"); return; }
            setNotice(END_MESSAGES[reason] ?? null);
            const paused = pauseRequested.current && reason === "stopped";
            pauseRequested.current = false;
            setPhase(paused ? "paused" : "idle");
            void reconcileFn().catch(() => undefined);
            if (restart && reason === "stopped") void startRef.current?.(restart);
          },
        },
      });
      if (!mounted.current || stopRequested.current) handle.current.stop();
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof Error && e.message ? e.message : "Couldn't start the live session.");
      setPhase("error");
    } finally {
      busy.current = false;
    }
  }, [opts.videoRef, opts.signedIn, opts.joyAiEndpoint, startFn, reconcileFn]);
  startRef.current = start;

  const stop = useCallback(() => {
    pendingRestart.current = null;
    pauseRequested.current = false;
    stopRequested.current = true;
    if (!handle.current) { setPhase(busy.current ? "stopping" : "idle"); return; }
    setPhase("stopping");
    handle.current.stop();
  }, []);

  const restart = useCallback((args: StartStreamArgs) => {
    if (!handle.current) { void start(args); return; }
    pendingRestart.current = args;
    pauseRequested.current = false;
    stopRequested.current = true;
    setPhase("stopping");
    handle.current.stop();
  }, [start]);

  // Pause closes the GPU session, so billing settles normally instead of charging idle time.
  const pause = useCallback(() => {
    if (!handle.current) return;
    pendingRestart.current = null;
    pauseRequested.current = true;
    stopRequested.current = true;
    setPhase("stopping");
    handle.current.stop();
  }, []);

  const resume = useCallback((args?: StartStreamArgs) => {
    const next = args ?? lastArgs.current;
    if (next) void start(next);
  }, [start]);

  useEffect(() => { if (!opts.signedIn) stop(); }, [opts.signedIn, stop]);

  const updateSettings = useCallback((settings: TransformationSettings) => {
    const sent = handle.current?.update(
      { strength: settings.strength, blending: settings.blending, preserve_expression: settings.preserveExpression },
      settings.quality,
    ) ?? false;
    if (sent) {
      if (settingsTimer.current) clearTimeout(settingsTimer.current);
      setSettingsError(null);
      setSettingsPhase("sending");
      settingsTimer.current = setTimeout(() => {
        if (!mounted.current) return;
        setSettingsPhase("error");
        setSettingsError("The worker did not confirm this update. This worker may not support live settings; stop and start a new session to apply them.");
      }, SETTINGS_ACK_TIMEOUT_MS);
    }
    return sent;
  }, []);

  const active = phase === "preparing" || phase === "connecting" || phase === "live" || phase === "stopping";
  return { phase, active, error, notice, stats, startedAt, framesReceived, skipped, activeFace, blendingSupported, settingsPhase, settingsError, start, stop, pause, resume, restart, updateSettings };
}
