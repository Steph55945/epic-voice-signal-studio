import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGpuStream } from "./use-gpu-stream";
import { DEFAULT_TRANSFORMATION_SETTINGS, type FaceAsset } from "@/lib/face-transformation";
import type { StreamHandlers } from "@/lib/gpu-stream";

const mocks = vi.hoisted(() => ({ start: vi.fn(), reconcile: vi.fn(), transport: vi.fn(), stop: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/gpu.functions", () => ({ startStreamSession: mocks.start, reconcileStreamSessions: mocks.reconcile }));
vi.mock("@/lib/gpu-stream", () => ({ startGpuStream: mocks.transport }));
const userId = "11111111-1111-1111-1111-111111111111";
const face: FaceAsset = { id: "real", name: "Real face", url: "blob:preview", width: 640, height: 480, sample: false, storagePath: `${userId}/faces/real.png` };
let handlers: StreamHandlers;
const args = { face, userId, settings: DEFAULT_TRANSFORMATION_SETTINGS, quality: "standard" as const, minutes: 10 };
function workspace() {
  const video = { readyState: 4, videoWidth: 720, videoHeight: 1280 } as HTMLVideoElement;
  const onFrame = vi.fn();
  return { ...renderHook(() => useGpuStream({ videoRef: { current: video }, onFrame, signedIn: true })), onFrame };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.start.mockResolvedValue({ ok: true, jobId: "job", endpoint: "wss://gpu/ws", token: "signed-session", faceImageUrl: "https://storage/signed" });
  mocks.reconcile.mockResolvedValue({ released: 0 });
  mocks.transport.mockImplementation((opts: { handlers: StreamHandlers }) => {
    handlers = opts.handlers;
    return { stop: mocks.stop, update: mocks.update };
  });
  mocks.update.mockReturnValue(true);
});
describe("real GPU session lifecycle", () => {
  it("does not reserve a session before camera dimensions are available", async () => {
    const video = { readyState: 4, videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    const { result } = renderHook(() => useGpuStream({ videoRef: { current: video }, onFrame: vi.fn(), signedIn: true }));
    await act(async () => { await result.current.start(args); });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(result.current.error).toContain("wait for live video");
  });
  it("passes the private face path, duration and quality to the authenticated session function", async () => {
    const { result } = workspace();
    await act(async () => { await result.current.start(args); });
    expect(mocks.start).toHaveBeenCalledWith({ data: { facePath: face.storagePath, estimatedMinutes: 10, quality: "standard", settings: { strength: 100, blending: 0, preserveExpression: false } } });
    expect(mocks.transport).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "wss://gpu/ws", accessToken: "signed-session", faceImageUrl: "https://storage/signed", settings: { strength: 100, blending: 0, preserve_expression: false } }));
  });
  it("never marks ready as a successful transformation before a real output frame", async () => {
    const { result, onFrame } = workspace();
    await act(async () => { await result.current.start(args); });
    act(() => handlers.onReady({ blendingSupported: true }));
    expect(result.current.phase).toBe("connecting");
    expect(result.current.blendingSupported).toBe(true);
    const frame = { close: vi.fn() } as unknown as ImageBitmap;
    act(() => handlers.onFrame(frame));
    expect(onFrame).toHaveBeenCalledWith(frame);
    expect(result.current.phase).toBe("live");
  });
  it("pause stops the real transport and resume creates a fresh authenticated session", async () => {
    const { result } = workspace();
    await act(async () => { await result.current.start(args); });
    act(() => result.current.pause());
    expect(mocks.stop).toHaveBeenCalledTimes(1);
    act(() => handlers.onEnded("stopped"));
    expect(result.current.phase).toBe("paused");
    await act(async () => { result.current.resume(); });
    expect(mocks.start).toHaveBeenCalledTimes(2);
    act(() => result.current.stop());
    act(() => handlers.onEnded("stopped"));
    expect(result.current.phase).toBe("idle");
  });
  it("sends strength and blending to the worker and cleans up on unmount", async () => {
    const { result, unmount } = workspace();
    await act(async () => { await result.current.start(args); });
    act(() => result.current.updateSettings({ ...DEFAULT_TRANSFORMATION_SETTINGS, strength: 82, blending: 35 }));
    expect(mocks.update).toHaveBeenCalledWith({ strength: 82, blending: 35, preserve_expression: false }, "standard");
    expect(result.current.settingsPhase).toBe("sending");
    act(() => handlers.onSettingsAck?.({ strength: 82, blending: 35, preserve_expression: false }, "standard"));
    expect(result.current.settingsPhase).toBe("applied");
    unmount();
    expect(mocks.stop).toHaveBeenCalledTimes(1);
  });
  it("rejects a preview-only face without reserving credits", async () => {
    const { result } = workspace();
    const { storagePath: _path, ...localFace } = face;
    await act(async () => { await result.current.start({ ...args, face: localFace }); });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(result.current.error).toContain("Upload a real face image");
  });
});
