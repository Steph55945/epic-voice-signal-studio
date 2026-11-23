export type VoicePhase = "idle" | "awaiting-engine" | "paused" | "stopped";
export type VoiceAction = "start" | "pause" | "stop" | "reset";
export interface VoiceProfile {
  id: string;
  name: string;
  url: string;
  duration: number;
  sampleRate: number;
  waveform: number[];
  size: number;
}
export interface VoiceSettings {
  pitch: number;
  tone: number;
  speed: number;
  volume: number;
  similarity: number;
  warmth: number;
  clarity: number;
  preserveEmotion: boolean;
  quality: "realtime" | "balanced" | "studio";
}
export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  pitch: 0, tone: 0, speed: 100, volume: 100, similarity: 75,
  warmth: 50, clarity: 70, preserveEmotion: true, quality: "balanced",
};
export const VOICE_MAX_BYTES = 25 * 1024 * 1024;
export function validateVoiceFile(file: Pick<File, "name" | "type" | "size">): string | null {
  const extensions = /\.(wav|mp3|m4a|ogg|webm|flac)$/i;
  if (!extensions.test(file.name) || (file.type && !file.type.startsWith("audio/") && file.type !== "video/webm" && file.type !== "application/ogg")) return "Choose a WAV, MP3, M4A, OGG, WebM or FLAC recording.";
  if (!file.size) return "This recording is empty.";
  if (file.size > VOICE_MAX_BYTES) return "Recordings must be 25 MB or smaller.";
  return null;
}
export function validateVoiceDuration(duration: number): string | null {
  return !Number.isFinite(duration) || duration < 1 || duration > 300 ? "Choose a recording between 1 second and 5 minutes." : null;
}
export function audioPeaks(samples: ArrayLike<number>, count = 80): number[] {
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * samples.length / count);
    const end = Math.floor((index + 1) * samples.length / count);
    let peak = 0;
    for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i] ?? 0));
    return Math.min(1, peak);
  });
}
export function voiceTransition(phase: VoicePhase, action: VoiceAction): VoicePhase {
  if (action === "reset") return "idle";
  if (action === "start") return "awaiting-engine";
  if (action === "pause") return phase === "awaiting-engine" ? "paused" : phase;
  return phase === "idle" ? "idle" : "stopped";
}
export function prepareVoice(profile: { id: string } | undefined, input: "recording" | "microphone", micActive: boolean): string | null {
  if (!profile) return "Choose a voice from the library or upload and select a reference recording first.";
  if (input === "microphone" && !micActive) return "Turn on the microphone or choose recording input.";
  return null;
}
export type VoiceEngineEvent =
  | { type: "audio"; buffer: AudioBuffer; sequence: number }
  | { type: "performance"; latencyMs: number; processedSeconds: number }
  | { type: "error"; message: string };
// A real adapter owns GPU transport, buffering and backpressure; capture remains independent.
export interface VoiceEngineAdapter {
  start(config: { reference: VoiceProfile; settings: VoiceSettings; input: "recording" | "microphone" }): Promise<void>;
  sendInput(samples: Float32Array, sampleRate: number): void;
  pause(): Promise<void>;
  stop(): Promise<void>;
  subscribe(listener: (event: VoiceEngineEvent) => void): () => void;
}
// Only adapter-delivered audio belongs here. Never substitute reference or microphone audio.
export class VoiceOutputPipeline {
  private output: AudioBuffer | null = null;
  receiveTransformedAudio(buffer: AudioBuffer) { this.output = buffer; }
  get audio() { return this.output; }
  reset() { this.output = null; }
}