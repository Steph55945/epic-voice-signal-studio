import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMicrophone } from "./use-microphone";

describe("independent microphone lifecycle", () => {
  const stopTrack = vi.fn();
  const track = { stop: stopTrack, enabled: true, getSettings: () => ({ deviceId: "mic-1" }), addEventListener: vi.fn() };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
  const getUserMedia = vi.fn();
  const close = vi.fn(async () => {});
  beforeEach(() => {
    vi.clearAllMocks(); track.enabled = true;
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia, enumerateDevices: vi.fn(async () => []), addEventListener: vi.fn(), removeEventListener: vi.fn() } });
    vi.stubGlobal("AudioContext", class {
      state = "running";
      createAnalyser() { return { fftSize: 512, getFloatTimeDomainData: vi.fn() }; }
      createGain() { return { gain: { value: 1 }, connect: vi.fn() }; }
      createMediaStreamSource() { return { connect: (node: unknown) => node }; }
      resume() { return Promise.resolve(); }
      close = close;
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it("releases a permission response received after stop", async () => {
    let resolve: ((stream: MediaStream) => void) | undefined;
    getUserMedia.mockImplementation(() => new Promise<MediaStream>((done) => { resolve = done; }));
    const { result, unmount } = renderHook(() => useMicrophone());
    let pending: Promise<void> | undefined;
    act(() => { pending = result.current.start(); });
    act(() => result.current.stop());
    await act(async () => { resolve?.(stream); await pending; });
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(result.current.phase).toBe("off");
    unmount();
  });
  it("preserves mute across restart and releases capture on unmount", async () => {
    getUserMedia.mockResolvedValue(stream);
    const { result, unmount } = renderHook(() => useMicrophone());
    act(() => result.current.changeMute(true));
    await act(async () => { await result.current.start(); });
    expect(result.current.active).toBe(true);
    expect(track.enabled).toBe(false);
    act(() => result.current.changeGain(150));
    expect(result.current.gain).toBe(150);
    unmount();
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });
  it("shows denied permission without reporting capture success", async () => {
    getUserMedia.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    const { result, unmount } = renderHook(() => useMicrophone());
    await act(async () => { await result.current.start(); });
    expect(result.current.active).toBe(false);
    expect(result.current.phase).toBe("error");
    expect(result.current.error).toContain("permission denied");
    unmount();
  });
});