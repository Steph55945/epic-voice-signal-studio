import { afterEach, describe, expect, it, vi } from "vitest";
import { buildInitMessage, buildSettingsMessage, fitFrameDimensions, parseServerMessage, startGpuStream, type Quality } from "./gpu-stream";

describe("GPU stream protocol", () => {
  it("sends session id, access token, face link and settings in the init message", () => {
    const init = buildInitMessage({ sessionId: "job-1", accessToken: "tok", quality: "standard", sourceWidth: 640, sourceHeight: 480, faceImageUrl: "https://x/face", settings: { strength: 80, blending: 40, preserve_expression: true } });
    expect(init).toEqual({ type: "init", session_id: "job-1", access_token: "tok", quality: "standard", face_image_url: "https://x/face", width: 640, height: 480, settings: { strength: 80, blending: 40, preserve_expression: true } });
  });
  it("reads ready, skip, error, stop and stopped messages", () => {
    expect(parseServerMessage('{"type":"ready"}')).toEqual({ type: "ready", blendingSupported: false });
    expect(parseServerMessage('{"type":"skip","reason":"no_face"}')).toEqual({ type: "skip", reason: "no_face" });
    expect(parseServerMessage('{"type":"error","message":"Session not authorised"}')).toEqual({ type: "error", message: "Session not authorised" });
    expect(parseServerMessage('{"type":"stop","reason":"time_limit"}')).toEqual({ type: "stop", reason: "time_limit" });
    expect(parseServerMessage('{"type":"stopped"}')).toEqual({ type: "stopped" });
  });
  it("enables Blending only when the real worker advertises processing support", () => {
    expect(parseServerMessage('{"type":"ready","capabilities":["blending"]}')).toEqual({ type: "ready", blendingSupported: true });
  });
  it("treats an unknown stop reason as the server closing the session", () => {
    expect(parseServerMessage('{"type":"stop","reason":"weird"}')).toEqual({ type: "stop", reason: "server_closed" });
  });
  it("builds a live settings update with quality and engine values", () => {
    expect(buildSettingsMessage({ strength: 82, blending: 35, preserve_expression: false }, "high")).toEqual({
      type: "settings",
      quality: "high",
      settings: { strength: 82, blending: 35, preserve_expression: false },
    });
  });
  it("reads acknowledged live settings", () => {
    expect(parseServerMessage('{"type":"settings_updated","quality":"low","settings":{"strength":60,"blending":45,"preserve_expression":true,"max_faces":1}}')).toEqual({
      type: "settings_updated",
      quality: "low",
      settings: { strength: 60, blending: 45, preserve_expression: true },
    });
  });
  it("keeps a rejected settings update separate from a terminal engine error", () => {
    expect(parseServerMessage('{"type":"settings_error","message":"quality must be low, standard or high"}')).toEqual({
      type: "settings_error",
      message: "quality must be low, standard or high",
    });
  });
  it("ignores malformed messages and incomplete settings acknowledgements", () => {
    expect(parseServerMessage("not json")).toEqual({ type: "unknown" });
    expect(parseServerMessage('{"type":"settings_updated","quality":"high"}')).toEqual({ type: "unknown" });
  });
});

describe("native camera aspect ratio", () => {
  it.each([
    ["low", 135, 240], ["standard", 270, 480], ["high", 405, 720],
  ] as const)("fits a 720 × 1280 portrait camera within %s bounds", (quality, width, height) => {
    const dimensions = fitFrameDimensions(720, 1280, quality);
    expect(dimensions).toEqual({ width, height });
    expect(dimensions.width / dimensions.height).toBe(9 / 16);
  });
  it.each([
    ["low", 320, 180], ["standard", 640, 360], ["high", 1280, 720],
  ] as const)("keeps 16:9 landscape at %s quality", (quality, width, height) => {
    expect(fitFrameDimensions(1920, 1080, quality)).toEqual({ width, height });
  });
  it.each([
    ["low", 240], ["standard", 480], ["high", 720],
  ] as const)("keeps square video square at %s quality", (quality, size) => {
    expect(fitFrameDimensions(1080, 1080, quality)).toEqual({ width: size, height: size });
  });
  it("does not upscale smaller source frames", () => {
    expect(fitFrameDimensions(180, 320, "high")).toEqual({ width: 180, height: 320 });
  });
  it("rejects unknown camera dimensions instead of forcing a landscape fallback", () => {
    expect(() => fitFrameDimensions(0, 1280, "standard")).toThrow("frame dimensions");
  });
  it("announces the actual portrait JPEG dimensions in worker init", () => {
    const init = buildInitMessage({ sessionId: "job", accessToken: "tok", faceImageUrl: "https://x/face", quality: "standard", sourceWidth: 720, sourceHeight: 1280, settings: { strength: 75, blending: 50, preserve_expression: true } });
    expect([init.width, init.height]).toEqual([270, 480]);
  });
});

describe("active stream frame capture", () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it("uses proportional dimensions for transmission, quality changes and orientation changes", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    class TestSocket {
      static OPEN = 1;
      readyState = 1;
      binaryType = "";
      onopen: (() => void) | null = null;
      onmessage: ((event: { data: string }) => void) | null = null;
      send = send;
      close = vi.fn();
      addEventListener = vi.fn();
      constructor() { socket = this; }
    }
    let socket: TestSocket | undefined;
    vi.stubGlobal("WebSocket", TestSocket);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    const frames: Array<{ width: number; height: number }> = [];
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback) {
      frames.push({ width: this.width, height: this.height });
      callback(new Blob(["jpeg"], { type: "image/jpeg" }));
    });
    const video = { readyState: 4, videoWidth: 720, videoHeight: 1280 } as HTMLVideoElement;
    const settings = { strength: 75, blending: 50, preserve_expression: true };
    const handle = startGpuStream({ endpoint: "wss://gpu/ws", sessionId: "job", accessToken: "tok", quality: "standard", faceImageUrl: "https://x/face", settings, video,
      handlers: { onReady: vi.fn(), onFrame: vi.fn(), onError: vi.fn(), onEnded: vi.fn(), onStats: vi.fn() } });
    if (!socket) throw new Error("Socket was not opened");
    socket.onopen?.();
    expect(JSON.parse(String(send.mock.calls[0]?.[0]))).toMatchObject({ width: 270, height: 480 });
    socket.onmessage?.({ data: '{"type":"ready"}' });
    vi.advanceTimersByTime(51);
    expect(frames[0]).toEqual({ width: 270, height: 480 });
    expect(drawImage).toHaveBeenLastCalledWith(video, 0, 0, 270, 480);
    handle.update(settings, "high");
    const messages = () => send.mock.calls.map(([message]) => typeof message === "string" ? JSON.parse(message) as { type: string; quality?: Quality; width?: number; height?: number } : null);
    expect(messages()).toContainEqual(expect.objectContaining({ type: "settings", quality: "high", width: 405, height: 720 }));
    socket.onmessage?.({ data: JSON.stringify({ type: "settings_updated", quality: "high", settings }) });
    vi.advanceTimersByTime(41);
    expect(frames[1]).toEqual({ width: 405, height: 720 });
    Object.assign(video, { videoWidth: 1280, videoHeight: 720 });
    vi.advanceTimersByTime(41);
    expect(frames[2]).toEqual({ width: 1280, height: 720 });
    expect(messages()).toContainEqual(expect.objectContaining({ width: 1280, height: 720 }));
    handle.stop();
    vi.advanceTimersByTime(3000);
  });
});
