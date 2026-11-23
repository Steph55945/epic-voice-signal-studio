/**
 * Client for the Epic Yo GPU stream server (gpu-worker/stream_server.py).
 *
 * Protocol (WebSocket):
 *  1. Client opens `${endpoint}` and sends JSON:
 *     { type: "init", session_id, access_token, quality, face_image_url, width, height, settings }
 *     session_id is the "stream" job id and access_token is the signed, single-use session token from
 *     startStreamSession (gpu.functions.ts), never the user's sign-in token.
 *  2. Server verifies the token, claims the session with Epic Yo (single use), loads the face image and
 *     replies { type: "ready" } or { type: "error", message }.
 *  3. Client sends camera frames as binary JPEG messages.
 *  4. Server returns transformed frames as binary JPEG messages, or { type: "skip", reason } when a frame
 *     had no face to transform (no camera copy is ever returned as output).
 *  5. Client ends with { type: "stop" }; server answers { type: "stopped" } and closes. The server ends a
 *     session itself with { type: "stop", reason: "time_limit" | "no_frames" }.
 */
export type Quality = "low" | "standard" | "high";

export const QUALITY_PRESETS: Record<Quality, { width: number; height: number; fps: number; jpeg: number; label: string }> = {
  low: { width: 320, height: 240, fps: 12, jpeg: 0.6, label: "Low · 320p · fastest" },
  standard: { width: 640, height: 480, fps: 20, jpeg: 0.75, label: "Standard · 480p" },
  high: { width: 1280, height: 720, fps: 25, jpeg: 0.85, label: "High · 720p · most detail" },
};

/** Face settings forwarded to the engine (engine.py Settings.from_input). */
export type StreamSettings = { strength: number; blending: number; preserve_expression: boolean };

export type StreamEndReason = "stopped" | "time_limit" | "no_frames" | "server_closed" | "error";

export type ServerMessage =
  | { type: "ready" }
  | { type: "skip"; reason: string }
  | { type: "error"; message: string }
  | { type: "stop"; reason: StreamEndReason }
  | { type: "stopped" }
  | { type: "unknown" };

/** Parses one text message from the stream server. Anything unexpected becomes "unknown". */
export function parseServerMessage(text: string): ServerMessage {
  let msg: unknown;
  try { msg = JSON.parse(text); } catch { return { type: "unknown" }; }
  if (!msg || typeof msg !== "object") return { type: "unknown" };
  const m = msg as Record<string, unknown>;
  switch (m["type"]) {
    case "ready": return { type: "ready" };
    case "stopped": return { type: "stopped" };
    case "skip": return { type: "skip", reason: typeof m["reason"] === "string" ? m["reason"] : "skipped" };
    case "error": return { type: "error", message: typeof m["message"] === "string" ? m["message"].slice(0, 200) : "AI engine error" };
    case "stop": {
      const r = m["reason"];
      return { type: "stop", reason: r === "time_limit" || r === "no_frames" || r === "stopped" ? r : "server_closed" };
    }
    default: return { type: "unknown" };
  }
}

export function buildInitMessage(opts: { sessionId: string; accessToken: string; quality: Quality; faceImageUrl: string; settings: StreamSettings }) {
  const preset = QUALITY_PRESETS[opts.quality];
  return {
    type: "init" as const,
    session_id: opts.sessionId,
    access_token: opts.accessToken,
    quality: opts.quality,
    face_image_url: opts.faceImageUrl,
    width: preset.width,
    height: preset.height,
    settings: opts.settings,
  };
}

export type StreamHandlers = {
  onReady: () => void;
  onFrame: (bmp: ImageBitmap) => void;
  onSkip?: (reason: string) => void;
  onError: (msg: string) => void;
  /** Called once when the session is over, for any reason. */
  onEnded: (reason: StreamEndReason) => void;
  onStats: (s: { sentFps: number; recvFps: number; latencyMs: number | null }) => void;
};

/** How long to wait for the server to acknowledge a stop before closing the socket anyway. */
export const STOP_ACK_TIMEOUT_MS = 3000;

export function startGpuStream(opts: {
  endpoint: string;
  sessionId: string;
  accessToken: string;
  quality: Quality;
  faceImageUrl: string;
  settings: StreamSettings;
  video: HTMLVideoElement;
  handlers: StreamHandlers;
}) {
  if (!/^wss:\/\//.test(opts.endpoint)) throw new Error("The GPU server address must use a secure connection.");
  const preset = QUALITY_PRESETS[opts.quality];
  const ws = new WebSocket(opts.endpoint);
  ws.binaryType = "blob";
  const canvas = document.createElement("canvas");
  canvas.width = preset.width;
  canvas.height = preset.height;
  const ctx = canvas.getContext("2d")!;
  let timer: ReturnType<typeof setInterval> | null = null;
  let statsTimer: ReturnType<typeof setInterval> | null = null;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  let sent = 0, recv = 0, inflight = 0;
  const sendTimes: number[] = [];
  let latency: number | null = null;
  let ended = false;
  let endReason: StreamEndReason = "server_closed";

  function stopSending() {
    if (timer) clearInterval(timer);
    if (statsTimer) clearInterval(statsTimer);
    timer = statsTimer = null;
  }
  function finish(reason: StreamEndReason) {
    stopSending();
    if (stopTimer) clearTimeout(stopTimer);
    stopTimer = null;
    if (ended) return;
    ended = true;
    opts.handlers.onEnded(reason);
  }

  ws.onopen = () => {
    ws.send(JSON.stringify(buildInitMessage(opts)));
  };

  ws.onmessage = async (ev) => {
    if (typeof ev.data === "string") {
      const msg = parseServerMessage(ev.data);
      if (msg.type === "ready") {
        if (ended || timer) return;
        opts.handlers.onReady();
        timer = setInterval(sendFrame, 1000 / preset.fps);
        statsTimer = setInterval(() => {
          opts.handlers.onStats({ sentFps: sent, recvFps: recv, latencyMs: latency });
          sent = 0; recv = 0;
        }, 1000);
      } else if (msg.type === "skip") {
        inflight = Math.max(0, inflight - 1);
        sendTimes.shift();
        opts.handlers.onSkip?.(msg.reason);
      } else if (msg.type === "error") {
        endReason = "error"; reported = true;
        stopSending();
        opts.handlers.onError(msg.message);
      } else if (msg.type === "stop") {
        endReason = msg.reason;
        stopSending();
        try { ws.close(1000); } catch { /* noop */ }
      } else if (msg.type === "stopped") {
        endReason = "stopped";
        try { ws.close(1000); } catch { /* noop */ }
      }
      return;
    }
    inflight = Math.max(0, inflight - 1);
    recv++;
    const t = sendTimes.shift();
    if (t) latency = Math.round(performance.now() - t);
    try {
      const bmp = await createImageBitmap(ev.data as Blob);
      if (ended) { bmp.close(); return; }
      opts.handlers.onFrame(bmp);
    } catch { /* bad frame */ }
  };

  let opened = false;
  let reported = false;
  ws.addEventListener("open", () => { opened = true; });
  ws.onerror = () => {
    if (endReason === "server_closed") endReason = "error";
  };
  ws.onclose = (ev) => {
    if (endReason === "error" && !reported) {
      reported = true;
      const code = ev.code ? ` (close code ${ev.code}${ev.reason ? `: ${ev.reason.slice(0, 120)}` : ""})` : "";
      opts.handlers.onError(opened ? `Connection to the AI engine at ${opts.endpoint} dropped${code}.` : `Couldn't connect to the AI engine at ${opts.endpoint}${code}.`);
    }
    finish(endReason);
  };

  function sendFrame() {
    if (ws.readyState !== WebSocket.OPEN || inflight > 2 || opts.video.readyState < 2) return;
    ctx.drawImage(opts.video, 0, 0, preset.width, preset.height);
    canvas.toBlob((b) => {
      if (!b || ws.readyState !== WebSocket.OPEN || !timer) return;
      ws.send(b);
      inflight++;
      sent++;
      sendTimes.push(performance.now());
      if (sendTimes.length > 10) sendTimes.shift();
    }, "image/jpeg", preset.jpeg);
  }

  return {
    /** Sends an explicit stop so the server ends and reports the session, then closes the socket. */
    stop() {
      if (ended) return;
      stopSending();
      endReason = "stopped";
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: "stop" })); } catch { /* noop */ }
        stopTimer = setTimeout(() => { try { ws.close(1000); } catch { /* noop */ } finish("stopped"); }, STOP_ACK_TIMEOUT_MS);
      } else {
        try { ws.close(); } catch { /* noop */ }
        finish("stopped");
      }
    },
  };
}
