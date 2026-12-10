import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reconcileStreamSessions, startStreamSession, type StartStreamResult } from "@/lib/gpu.functions";
import { startGpuStream, type Quality, type StreamEndReason } from "@/lib/gpu-stream";
import { uploadFaceForStream } from "@/lib/face-storage";
import type { FaceAsset, TransformationSettings } from "@/lib/face-transformation";

export type GpuStreamPhase = "idle" | "preparing" | "connecting" | "live" | "stopping" | "error";
export type GpuStreamStats = { sentFps: number; recvFps: number; latencyMs: number | null };
export type SettingsSyncPhase = "idle" | "sending" | "applied" | "error";
export type StartStreamArgs = { face: FaceAsset; userId: string; settings: TransformationSettings; quality: Quality; minutes: number };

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
export function useGpuStream(opts: { videoRef: React.RefObject<HTMLVideoElement | null>; onFrame: (bmp: ImageBitmap) => void; signedIn: boolean }) {
  const [phase, setPhase] = useState<GpuStreamPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stats, setStats] = useState<GpuStreamStats>({ sentFps: 0, recvFps: 0, latencyMs: null });
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [framesReceived, setFramesReceived] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [activeFace, setActiveFace] = useState<FaceAsset | null>(null);
  const [settingsPhase, setSettingsPhase] = useState<SettingsSyncPhase>("idle");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const handle = useRef<ReturnType<typeof startGpuStream> | null>(null);
  const busy = useRef(false);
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
    if (!video) return;
    busy.current = true;
    counts.current = { frames: 0, skipped: 0 };
    setError(null); setNotice(null); setSettingsError(null); setFramesReceived(0); setSkipped(0); setStartedAt(null);
    setStats({ sentFps: 0, recvFps: 0, latencyMs: null });
    if (settingsTimer.current) clearTimeout(settingsTimer.current);
    setSettingsPhase("idle");
    setPhase("preparing");
    try {
      const facePath = await uploadFaceForStream(args.face, args.userId);
      const res = await startFn({ data: {
        estimatedMinutes: args.minutes,
        quality: args.quality,
        facePath,
        settings: { strength: args.settings.strength, blending: args.settings.blending, preserveExpression: args.settings.preserveExpression },
      } });
      if (!mounted.current) return;
      if (!res.ok) { setError(res.detail ? `${START_ERRORS[res.reason]} ${res.detail}` : START_ERRORS[res.reason]); setPhase("error"); return; }
      setPhase("connecting");
      handle.current = startGpuStream({
        endpoint: res.endpoint,
        sessionId: res.jobId,
        accessToken: res.token,
        quality: args.quality,
        faceImageUrl: res.faceImageUrl,
        settings: { strength: args.settings.strength, blending: args.settings.blending, preserve_expression: args.settings.preserveExpression },
        video,
        handlers: {
          onReady: () => {
            if (!mounted.current) return;
            setActiveFace(args.face);
            setSettingsPhase("applied");
            setPhase("live");
            setStartedAt(Date.now());
          },
          onFrame: (bmp) => { if (!mounted.current) { bmp.close(); return; } onFrameRef.current(bmp); counts.current.frames++; },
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
            setPhase("idle");
            if (restart && reason === "stopped") void startRef.current?.(restart);
          },
        },
      });
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof Error && e.message ? e.message : "Couldn't start the live session.");
      setPhase("error");
    } finally {
      busy.current = false;
    }
  }, [opts.videoRef, startFn]);
  startRef.current = start;

  const stop = useCallback(() => {
    pendingRestart.current = null;
    if (!handle.current) return;
    setPhase("stopping");
    handle.current.stop();
  }, []);

  const restart = useCallback((args: StartStreamArgs) => {
    if (!handle.current) { void start(args); return; }
    pendingRestart.current = args;
    setPhase("stopping");
    handle.current.stop();
  }, [start]);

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
        setSettingsError("The worker did not confirm this update. Rebuild and restart the RunPod worker with live settings support, then retry.");
      }, SETTINGS_ACK_TIMEOUT_MS);
    }
    return sent;
  }, []);

  const active = phase === "preparing" || phase === "connecting" || phase === "live" || phase === "stopping";
  return { phase, active, error, notice, stats, startedAt, framesReceived, skipped, activeFace, settingsPhase, settingsError, start, stop, restart, updateSettings };
}
