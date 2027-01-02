/**
 * JoyAI streaming adapter.
 *
 * This is deliberately separate from gpu-stream.ts: JoyAI has a different
 * session handshake and frame protocol, and does not implement Epic Yo's
 * strength/blending settings or signed usage-report protocol.
 */
import { QUALITY_PRESETS, fitFrameDimensions, type Quality, type StreamEndReason, type StreamHandlers, type StreamSettings } from "./gpu-stream";

const FACE_ONLY_PROMPT =
  "Replace only the visible face of the person in the live video with the identity from the reference image. Preserve the original person's body, clothing, hairstyle, pose, expression, lighting, background, camera framing, and motion. Do not change anything else.";

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not prepare the selected reference face image."));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Invalid reference face image."));
    reader.readAsDataURL(blob);
  });
}

async function loadReferenceImage(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load the selected reference face image.");
  return blobToDataUri(await response.blob());
}

export function startJoyAiStream(opts: {
  endpoint: string;
  faceImageUrl: string;
  quality: Quality;
  video: HTMLVideoElement;
  handlers: StreamHandlers;
}) {
  if (!/^wss:\/\//.test(opts.endpoint)) throw new Error("The JoyAI server address must use a secure WebSocket connection.");

  let quality = opts.quality;
  let preset = QUALITY_PRESETS[quality];
  let ended = false;
  let stopping = false;
  let ready = false;
  let capturing = false;
  let sequence = 0;
  let sent = 0;
  let received = 0;
  let latencyMs: number | null = null;
  let lastSentAt = 0;
  let frameTimer: ReturnType<typeof setInterval> | null = null;
  let statsTimer: ReturnType<typeof setInterval> | null = null;
  let startTimer: ReturnType<typeof setTimeout> | null = null;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  let expectedOutput = false;
  let dimensions = fitFrameDimensions(opts.video.videoWidth, opts.video.videoHeight, quality);

  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Camera frame capture is unavailable in this browser.");
  const ctx: CanvasRenderingContext2D = context;

  const ws = new WebSocket(opts.endpoint);
  ws.binaryType = "blob";

  function clearTimers() {
    if (frameTimer) clearInterval(frameTimer);
    if (statsTimer) clearInterval(statsTimer);
    if (startTimer) clearTimeout(startTimer);
    if (stopTimer) clearTimeout(stopTimer);
    frameTimer = statsTimer = startTimer = stopTimer = null;
  }

  function finish(reason: StreamEndReason) {
    if (ended) return;
    ended = true;
    clearTimers();
    try { ws.close(1000); } catch { /* noop */ }
    opts.handlers.onEnded(reason);
  }

  function sendFrame() {
    if (!ready || ended || stopping || capturing || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 2 * 1024 * 1024) { opts.handlers.onSkip?.("JoyAI is still processing earlier camera frames."); return; }
    if (opts.video.readyState < 2 || opts.video.videoWidth <= 0 || opts.video.videoHeight <= 0) return;
    const next = fitFrameDimensions(opts.video.videoWidth, opts.video.videoHeight, quality);
    if (next.width !== canvas.width || next.height !== canvas.height) {
      canvas.width = next.width;
      canvas.height = next.height;
      dimensions = next;
    }
    ctx.drawImage(opts.video, 0, 0, canvas.width, canvas.height);
    capturing = true;
    canvas.toBlob((blob) => {
      capturing = false;
      if (!blob || ended || stopping || ws.readyState !== WebSocket.OPEN) return;
      const capturedAt = Date.now();
      ws.send(JSON.stringify({ type: "frame_meta", seq: ++sequence, t_capture_ms: capturedAt }));
      ws.send(blob);
      lastSentAt = performance.now();
      sent++;
    }, "image/jpeg", preset.jpeg);
  }

  async function beginSession() {
    const refImage = await loadReferenceImage(opts.faceImageUrl);
    if (ended || stopping || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({
      type: "start",
      session_id: crypto.randomUUID(),
      prompt: FACE_ONLY_PROMPT,
      ref_image: refImage,
      width: dimensions.width,
      height: dimensions.height,
      num_inference_steps: 4,
      use_pe: true,
      detection_mode: "off",
      output_quality: Math.round(preset.jpeg * 100),
      fps: preset.fps,
      input_codec: "mjpeg",
      output_codec: "mjpeg",
      profile_timings: false,
    }));
  }

  ws.onopen = () => {
    startTimer = setTimeout(() => {
      if (!ready && !ended) {
        opts.handlers.onError("JoyAI did not finish preparing the session.");
        finish("error");
      }
    }, 60_000);
  };

  ws.onmessage = async (event) => {
    if (typeof event.data === "string") {
      let message: Record<string, unknown>;
      try { message = JSON.parse(event.data) as Record<string, unknown>; } catch { return; }
      switch (message["type"]) {
        case "session_granted":
          try { await beginSession(); }
          catch (error) {
            opts.handlers.onError(error instanceof Error ? error.message : "Could not prepare the reference face image.");
            finish("error");
          }
          break;
        case "started":
          if (ended || stopping || ready) return;
          ready = true;
          if (startTimer !== null) clearTimeout(startTimer);
          startTimer = null;
          opts.handlers.onReady({ blendingSupported: false });
          frameTimer = setInterval(sendFrame, 1000 / preset.fps);
          statsTimer = setInterval(() => {
            opts.handlers.onStats({ sentFps: sent, recvFps: received, latencyMs });
            sent = 0;
            received = 0;
          }, 1000);
          break;
        case "output_frame":
          expectedOutput = true;
          break;
        case "error":
          opts.handlers.onError(typeof message["message"] === "string" ? message["message"].slice(0, 200) : "JoyAI processing failed.");
          finish("error");
          break;
        case "stopped":
          finish("stopped");
          break;
        case "queue_position":
          break;
        case "chunk_start":
          break;
        case "session_timeout":
          opts.handlers.onError(typeof message["message"] === "string" ? message["message"] : "JoyAI released the idle session.");
          finish("time_limit");
          break;
      }
      return;
    }

    if (!expectedOutput || ended || stopping) return;
    expectedOutput = false;
    try {
      const bitmap = await createImageBitmap(event.data as Blob);
      if (ended || stopping) { bitmap.close(); return; }
      if (lastSentAt) latencyMs = Math.round(performance.now() - lastSentAt);
      received++;
      opts.handlers.onFrame(bitmap);
    } catch {
      opts.handlers.onSkip?.("JoyAI returned an unreadable frame.");
    }
  };

  ws.onerror = () => {
    if (!ended && !stopping) opts.handlers.onError("Could not connect to the JoyAI streaming server.");
  };
  ws.onclose = () => {
    if (!ended) finish(stopping ? "stopped" : "server_closed");
  };

  return {
    // JoyAI does not currently expose live strength, blending, or quality updates.
    update(_settings: StreamSettings, _nextQuality: Quality) {
      return false;
    },
    stop() {
      if (ended || stopping) return;
      stopping = true;
      clearTimers();
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: "stop" })); } catch { /* noop */ }
        stopTimer = setTimeout(() => finish("stopped"), 2500);
      } else {
        finish("stopped");
      }
    },
  };
}
