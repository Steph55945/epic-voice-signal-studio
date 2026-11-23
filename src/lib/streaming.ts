/**
 * Streaming & virtual camera model. A browser cannot install or drive a system virtual camera,
 * so Epic Yo output reaches desktop apps through a future desktop companion (VirtualCameraBridge)
 * or, today, manually through OBS. Nothing here reports a live stream without real output frames.
 */
export type OutputResolution = "720p" | "1080p" | "480p" | "square";
export const OUTPUT_RESOLUTIONS: Record<OutputResolution, { label: string; width: number; height: number }> = {
  "480p": { label: "854 × 480 (SD)", width: 854, height: 480 },
  "720p": { label: "1280 × 720 (HD)", width: 1280, height: 720 },
  "1080p": { label: "1920 × 1080 (Full HD)", width: 1920, height: 1080 },
  square: { label: "1080 × 1080 (Square)", width: 1080, height: 1080 },
};
export const OUTPUT_FPS = [15, 24, 30, 60] as const;
export type OutputFps = (typeof OUTPUT_FPS)[number];

export interface OutputSettings {
  resolution: OutputResolution;
  fps: OutputFps;
  mirror: boolean;
  deviceName: string;
  source: "ai-output" | "camera-passthrough";
  audioOutputId: string;
  audioVolume: number;
  virtualMic: boolean;
}
export const DEFAULT_OUTPUT: OutputSettings = {
  resolution: "720p", fps: 30, mirror: false, deviceName: "Epic Yo Camera", source: "ai-output", audioOutputId: "", audioVolume: 80, virtualMic: true,
};

export function validateDeviceName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Give the virtual camera a name.";
  if (n.length > 32) return "Device names can be up to 32 characters.";
  if (!/^[\w .()-]+$/.test(n)) return "Use letters, numbers, spaces, dots, dashes or brackets.";
  return null;
}

/** Epic Yo output session. "awaiting-output" means requested but no transformed frames exist yet. */
export type SessionPhase = "idle" | "awaiting-output" | "live" | "paused" | "stopped";
export type SessionAction = "start" | "pause" | "resume" | "stop";
export function sessionTransition(phase: SessionPhase, action: SessionAction, hasOutputFrames: boolean): SessionPhase {
  switch (action) {
    case "start": return hasOutputFrames ? "live" : "awaiting-output";
    case "pause": return phase === "live" || phase === "awaiting-output" ? "paused" : phase;
    case "resume": return phase === "paused" ? (hasOutputFrames ? "live" : "awaiting-output") : phase;
    case "stop": return phase === "idle" ? "idle" : "stopped";
  }
}

export type BridgeStatus = "not-installed" | "detected" | "running" | "error";
export type BridgeEvent =
  | { type: "status"; status: BridgeStatus }
  | { type: "stats"; fps: number; latencyMs: number; droppedFrames: number }
  | { type: "error"; message: string };
/** Contract for a future desktop companion that registers a system virtual camera/microphone. */
export interface VirtualCameraBridge {
  detect(): Promise<BridgeStatus>;
  start(settings: OutputSettings): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  sendFrame(frame: VideoFrame | ImageBitmap): void;
  sendAudio(samples: Float32Array, sampleRate: number): void;
  subscribe(listener: (e: BridgeEvent) => void): () => void;
}
/** No companion exists yet. Pages must show "awaiting implementation" while this is null. */
export const virtualCameraBridge: VirtualCameraBridge | null = null;

export interface CompatApp { name: string; where: string; windows: string; mac: string; note: string }
export const COMPAT_APPS: CompatApp[] = [
  { name: "Zoom", where: "Settings → Video → Camera", windows: "Supported", mac: "Supported", note: "Restart Zoom if the camera was started after Zoom opened." },
  { name: "Google Meet", where: "Settings (⋮) → Video → Camera", windows: "Supported", mac: "Supported", note: "Runs in the browser: allow camera access for meet.google.com. Reload the tab after starting the virtual camera." },
  { name: "Discord", where: "User Settings → Voice & Video → Camera", windows: "Supported", mac: "Supported", note: "Use the desktop app. If the preview stays black, toggle Hardware Acceleration in Settings → Advanced and restart Discord." },
  { name: "Microsoft Teams", where: "Settings → Devices → Camera", windows: "Supported", mac: "Supported", note: "Some company-managed Teams setups block virtual cameras." },
  { name: "Slack huddles", where: "Huddle → Settings → Camera", windows: "Supported", mac: "Supported", note: "Pick the camera before turning video on." },
  { name: "Webex, Skype & others", where: "App video / camera settings", windows: "Usually", mac: "Usually", note: "Any app that accepts a regular webcam can usually use a virtual camera." },
];

export interface TroubleItem { problem: string; steps: string[] }
export const TROUBLESHOOTING: TroubleItem[] = [
  { problem: "Epic Yo can't connect to OBS", steps: ["Open OBS Studio 28 or newer.", "In OBS go to Tools → WebSocket Server Settings and tick “Enable WebSocket server”.", "Click “Show Connect Info” and copy the port and password into Epic Yo.", "If your browser asks to allow local network access, choose Allow. Safari blocks local connections — use Chrome or Edge."] },
  { problem: "OBS Virtual Camera doesn't appear in Zoom, Teams or Discord", steps: ["Start the virtual camera in OBS first (or with the button here once connected).", "Fully quit and reopen the call app — most apps only list cameras at launch.", "macOS: approve the OBS camera extension in System Settings when prompted, then restart OBS.", "Windows: reinstall OBS as administrator if the camera is missing entirely."] },
  { problem: "Call shows a black or frozen picture", steps: ["Check the OBS preview isn't black — the call shows exactly what OBS outputs.", "Make sure no other app is holding the real camera.", "Match OBS output resolution to your call (1280 × 720 at 30 fps is safest)."] },
  { problem: "Camera won't start in Epic Yo", steps: ["Allow camera access in the browser's site settings (padlock icon).", "Windows: Settings → Privacy & security → Camera → allow desktop apps and your browser.", "macOS: System Settings → Privacy & Security → Camera → enable your browser.", "Close Zoom, Teams or OBS if they are using the same camera."] },
  { problem: "No sound or the wrong speakers", steps: ["Choose the output device in Audio output and play the test sound.", "Changing speakers from the browser needs Chrome or Edge; other browsers use the system default.", "For calls, Epic Yo's virtual microphone needs the desktop companion app (not available yet)."] },
  { problem: "Low frame rate or high latency", steps: ["Lower the output resolution or frame rate.", "Close other heavy tabs and apps; keep your laptop plugged in.", "In OBS, check Stats for skipped or dropped frames."] },
];
