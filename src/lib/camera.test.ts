import { describe, expect, it, vi } from "vitest";
import { CameraController, cameraConstraints, cameraError } from "./camera";

function fakeStream() {
  const track = Object.assign(new EventTarget(), {
    stop: vi.fn(), readyState: "live", muted: false,
    getSettings: () => ({ deviceId: "camera-a", width: 1280, height: 720, frameRate: 30 }),
  });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { track, stream };
}
const options = { deviceId: "", resolution: "720p", fps: 30 } as const;

describe("Camera capture", () => {
  it("requests video only with selected camera, resolution and frame rate", () => {
    expect(cameraConstraints({ deviceId: "usb-camera", resolution: "1080p", fps: 60 })).toEqual({
      audio: false, video: { deviceId: { exact: "usb-camera" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60, max: 60 } },
    });
  });
  it("starts real capture, lists video cameras and reports negotiated settings", async () => {
    const { stream } = fakeStream();
    const camera = new CameraController({ getUserMedia: vi.fn().mockResolvedValue(stream), enumerateDevices: vi.fn().mockResolvedValue([{ kind: "videoinput", deviceId: "camera-a" }, { kind: "audioinput", deviceId: "mic" }]) } as unknown as MediaDevices, vi.fn());
    await camera.start(options);
    expect(camera.snapshot.phase).toBe("active");
    expect(camera.snapshot.stream).toBe(stream);
    expect(camera.snapshot.actual).toEqual({ deviceId: "camera-a", width: 1280, height: 720, frameRate: 30 });
    expect(camera.snapshot.devices).toHaveLength(1);
  });
  it("releases old tracks when switching and releases new tracks on stop", async () => {
    const first = fakeStream(), next = fakeStream();
    const getUserMedia = vi.fn().mockResolvedValueOnce(first.stream).mockResolvedValueOnce(next.stream);
    const camera = new CameraController({ getUserMedia } as unknown as MediaDevices, vi.fn());
    await camera.start(options);
    await camera.start({ ...options, deviceId: "camera-b" });
    expect(first.track.stop).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenLastCalledWith(cameraConstraints({ ...options, deviceId: "camera-b" }));
    camera.stop();
    expect(next.track.stop).toHaveBeenCalledOnce();
    expect(camera.snapshot.stream).toBeNull();
    expect(camera.snapshot.phase).toBe("off");
  });
  it("does not reactivate after stopping while permission is pending", async () => {
    const { stream, track } = fakeStream();
    let resolve: (stream: MediaStream) => void = () => {};
    const pending = new Promise<MediaStream>((done) => { resolve = done; });
    const camera = new CameraController({ getUserMedia: () => pending } as unknown as MediaDevices, vi.fn());
    const start = camera.start(options);
    camera.stop(); resolve(stream); await start;
    expect(track.stop).toHaveBeenCalledOnce();
    expect(camera.snapshot.phase).toBe("off");
    expect(camera.snapshot.stream).toBeNull();
  });
  it("ignores stale responses when a newer camera request wins", async () => {
    const old = fakeStream(), next = fakeStream();
    let resolve: (stream: MediaStream) => void = () => {};
    const pending = new Promise<MediaStream>((done) => { resolve = done; });
    const camera = new CameraController({ getUserMedia: vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(next.stream) } as unknown as MediaDevices, vi.fn());
    const first = camera.start(options);
    await camera.start({ ...options, deviceId: "camera-b" });
    resolve(old.stream); await first;
    expect(old.track.stop).toHaveBeenCalledOnce();
    expect(camera.snapshot.stream).toBe(next.stream);
  });
  it("reports permission denial without claiming a connection", async () => {
    const camera = new CameraController({ getUserMedia: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")) } as unknown as MediaDevices, vi.fn());
    await camera.start(options);
    expect(camera.snapshot.phase).toBe("error");
    expect(camera.snapshot.stream).toBeNull();
    expect(camera.snapshot.error).toContain("denied");
  });
  it("reports disconnection and permits a fresh start", async () => {
    const first = fakeStream(), next = fakeStream();
    const camera = new CameraController({ getUserMedia: vi.fn().mockResolvedValueOnce(first.stream).mockResolvedValueOnce(next.stream) } as unknown as MediaDevices, vi.fn());
    await camera.start(options);
    first.track.dispatchEvent(new Event("ended"));
    expect(camera.snapshot.phase).toBe("error");
    expect(camera.snapshot.stream).toBeNull();
    await camera.start(options);
    expect(camera.snapshot.phase).toBe("active");
  });
  it("reports temporarily muted tracks separately from active capture", async () => {
    const { track, stream } = fakeStream();
    const camera = new CameraController({ getUserMedia: vi.fn().mockResolvedValue(stream) } as unknown as MediaDevices, vi.fn());
    await camera.start(options);
    track.dispatchEvent(new Event("mute")); expect(camera.snapshot.phase).toBe("paused");
    track.dispatchEvent(new Event("unmute")); expect(camera.snapshot.phase).toBe("active");
  });
  it("handles missing browser APIs without throwing", async () => {
    const camera = new CameraController(undefined, vi.fn());
    await camera.start(options);
    expect(camera.snapshot.phase).toBe("unsupported");
    expect(camera.snapshot.stream).toBeNull();
  });
  it("offers device-specific recovery for missing cameras and invalid settings", () => {
    expect(cameraError({ name: "NotFoundError" })).toContain("Connect a camera");
    expect(cameraError({ name: "OverconstrainedError" })).toContain("lower resolution");
  });
});