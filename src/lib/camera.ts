export const CAMERA_RESOLUTIONS = {
  "480p": [640, 480],
  "720p": [1280, 720],
  "1080p": [1920, 1080],
} as const;
export type CameraResolution = keyof typeof CAMERA_RESOLUTIONS;
export type CameraPhase = "off" | "starting" | "active" | "paused" | "error" | "unsupported";
export type CameraOptions = { deviceId: string; resolution: CameraResolution; fps: number };
export type CameraSnapshot = {
  phase: CameraPhase;
  stream: MediaStream | null;
  devices: MediaDeviceInfo[];
  actual: MediaTrackSettings | null;
  error: string | null;
};

export function cameraConstraints(options: CameraOptions): MediaStreamConstraints {
  const [width, height] = CAMERA_RESOLUTIONS[options.resolution];
  return {
    audio: false,
    video: {
      ...(options.deviceId ? { deviceId: { exact: options.deviceId } } : { facingMode: { ideal: "user" } }),
      width: { ideal: width }, height: { ideal: height },
      frameRate: { ideal: options.fps, max: options.fps },
    },
  };
}

export function cameraError(error: unknown): string {
  const name = error && typeof error === "object" && "name" in error ? error.name : "";
  switch (name) {
    case "NotAllowedError": case "SecurityError":
      return "Camera access was denied. Allow camera access in your browser’s site settings, then try again.";
    case "NotFoundError":
      return "No camera was found. Connect a camera or choose another device, then try again.";
    case "NotReadableError": case "AbortError":
      return "The camera could not start. Close other apps using it, check the connection, then try again.";
    case "OverconstrainedError":
      return "This camera cannot use the selected settings. Choose another camera, lower resolution or frame rate.";
    default:
      return "The camera could not start. Check browser camera permissions and the device connection, then try again.";
  }
}

/** Capture only: no audio, transformation, browser-global evaluation or network calls. */
export class CameraController {
  snapshot: CameraSnapshot = { phase: "off", stream: null, devices: [], actual: null, error: null };
  private request = 0;
  private disposed = false;
  private listRequest = 0;
  private removeTrackListeners: (() => void) | null = null;
  constructor(private media: MediaDevices | undefined, private notify: (state: CameraSnapshot) => void) {}

  private update(patch: Partial<CameraSnapshot>) {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.notify(this.snapshot);
  }

  async refreshDevices() {
    if (!this.media?.enumerateDevices) return;
    const request = ++this.listRequest;
    try {
      const devices = (await this.media.enumerateDevices()).filter((device) => device.kind === "videoinput" && device.deviceId);
      if (!this.disposed && request === this.listRequest) this.update({ devices });
    } catch { /* Some browsers restrict enumeration until permission is granted. */ }
  }

  private release() {
    this.removeTrackListeners?.();
    this.removeTrackListeners = null;
    this.snapshot.stream?.getTracks().forEach((track) => track.stop());
  }

  async start(options: CameraOptions) {
    if (this.disposed) return;
    const request = ++this.request;
    this.release(); // Release first: mobile browsers may only open one camera at a time.
    if (!this.media?.getUserMedia) {
      this.update({ phase: "unsupported", stream: null, actual: null, error: "Camera access is not supported here. Open Epic Yo over HTTPS in a current Chrome, Edge, Firefox or Safari browser." });
      return;
    }
    this.update({ phase: "starting", stream: null, actual: null, error: null });
    let stream: MediaStream | null = null;
    try {
      stream = await this.media.getUserMedia(cameraConstraints(options));
      if (request !== this.request || this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState === "ended") throw new DOMException("No video track", "NotReadableError");
      const ended = () => {
        if (request !== this.request || this.disposed) return;
        ++this.request;
        this.release();
        this.update({ phase: "error", stream: null, actual: null, error: "Camera disconnected or access was revoked. Reconnect it or choose another camera, then restart." });
        void this.refreshDevices();
      };
      const muted = () => this.update({ phase: "paused" });
      const unmuted = () => this.update({ phase: "active", actual: track.getSettings() });
      track.addEventListener("ended", ended);
      track.addEventListener("mute", muted);
      track.addEventListener("unmute", unmuted);
      this.removeTrackListeners = () => {
        track.removeEventListener("ended", ended);
        track.removeEventListener("mute", muted);
        track.removeEventListener("unmute", unmuted);
      };
      this.update({ phase: track.muted ? "paused" : "active", stream, actual: track.getSettings(), error: null });
      await this.refreshDevices();
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (request === this.request && !this.disposed) this.update({ phase: "error", stream: null, actual: null, error: cameraError(error) });
    }
  }

  stop() {
    ++this.request;
    this.release();
    this.update({ phase: "off", stream: null, actual: null, error: null });
  }

  dispose() {
    this.stop();
    this.disposed = true;
  }
}