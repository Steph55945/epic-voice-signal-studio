/** Effect settings. "browser" effects are genuinely rendered locally; "engine" effects await AI integration. */
export type EffectKey =
  | "faceEnhance" | "faceBlend" | "faceSmoothing"
  | "brightness" | "contrast" | "saturation" | "sharpness" | "hue" | "warmth"
  | "bgBlur" | "pitch" | "echo" | "reverb" | "enhance";
export type EffectGroup = "face" | "video" | "background" | "voice";
export type BackgroundMode = "none" | "blur" | "replace";
export interface EffectSettings {
  values: Record<EffectKey, number>;
  enabled: Record<EffectGroup, boolean>;
  background: BackgroundMode;
  backgroundColor: string;
}
export type EffectSupport = "browser" | "engine";
export interface EffectMeta { label: string; min: number; max: number; unit: string; support: EffectSupport; group: EffectGroup; hint?: string }

export const EFFECT_META: Record<EffectKey, EffectMeta> = {
  faceEnhance: { label: "Face enhancement", min: 0, max: 100, unit: "%", support: "engine", group: "face", hint: "Detail restoration and lighting correction on the detected face." },
  faceBlend: { label: "Face blending", min: 0, max: 100, unit: "%", support: "engine", group: "face", hint: "How strongly the chosen face is blended over yours." },
  faceSmoothing: { label: "Edge smoothing", min: 0, max: 100, unit: "%", support: "engine", group: "face", hint: "Softens the seam between the transformed face and your head." },
  brightness: { label: "Brightness", min: -50, max: 50, unit: "", support: "browser", group: "video" },
  contrast: { label: "Contrast", min: -50, max: 50, unit: "", support: "browser", group: "video" },
  saturation: { label: "Saturation", min: -100, max: 100, unit: "", support: "browser", group: "video" },
  sharpness: { label: "Sharpness", min: 0, max: 100, unit: "%", support: "browser", group: "video" },
  hue: { label: "Hue shift", min: -180, max: 180, unit: "°", support: "browser", group: "video" },
  warmth: { label: "Warmth", min: 0, max: 100, unit: "%", support: "browser", group: "video" },
  bgBlur: { label: "Background intensity", min: 0, max: 100, unit: "%", support: "engine", group: "background", hint: "Blur strength, or how opaque the replacement is." },
  pitch: { label: "Pitch", min: -12, max: 12, unit: " st", support: "browser", group: "voice" },
  echo: { label: "Echo", min: 0, max: 100, unit: "%", support: "browser", group: "voice" },
  reverb: { label: "Reverb", min: 0, max: 100, unit: "%", support: "browser", group: "voice" },
  enhance: { label: "Audio enhancement", min: 0, max: 100, unit: "%", support: "browser", group: "voice", hint: "Low-cut, presence boost and compression." },
};

export const GROUP_SUPPORT: Record<EffectGroup, EffectSupport> = { face: "engine", video: "browser", background: "engine", voice: "browser" };

export const DEFAULT_EFFECTS: EffectSettings = {
  values: { faceEnhance: 0, faceBlend: 50, faceSmoothing: 40, brightness: 0, contrast: 0, saturation: 0, sharpness: 0, hue: 0, warmth: 0, bgBlur: 60, pitch: 0, echo: 0, reverb: 0, enhance: 0 },
  enabled: { face: false, video: true, background: false, voice: true },
  background: "none",
  backgroundColor: "#1f2937",
};

export const cloneSettings = (s: EffectSettings): EffectSettings => ({
  values: { ...DEFAULT_EFFECTS.values, ...s.values },
  enabled: { ...DEFAULT_EFFECTS.enabled, ...s.enabled },
  background: s.background ?? "none",
  backgroundColor: s.backgroundColor ?? DEFAULT_EFFECTS.backgroundColor,
});

/** CSS filter for the local preview. Sharpness uses an SVG convolution filter with id `ey-sharpen`. */
export function cssFilter(s: EffectSettings): string {
  if (!s.enabled.video) return "none";
  const v = s.values;
  const parts = [
    `brightness(${(100 + v.brightness) / 100})`,
    `contrast(${(100 + v.contrast) / 100})`,
    `saturate(${(100 + v.saturation) / 100})`,
  ];
  if (v.warmth) parts.push(`sepia(${v.warmth * 0.004})`);
  if (v.hue) parts.push(`hue-rotate(${v.hue}deg)`);
  if (v.sharpness) parts.push("url(#ey-sharpen)");
  return parts.join(" ");
}
/** Kernel for SVG sharpening; amount 0–100. */
export function sharpenKernel(amount: number): string {
  const k = amount / 50;
  return `0 ${-k} 0 ${-k} ${1 + 4 * k} ${-k} 0 ${-k} 0`;
}

/** Effects that currently change the result, split by whether the browser really renders them. */
export function activeEffects(s: EffectSettings): { key: EffectKey | "background"; label: string; support: EffectSupport }[] {
  const out: { key: EffectKey | "background"; label: string; support: EffectSupport }[] = [];
  (Object.keys(EFFECT_META) as EffectKey[]).forEach((k) => {
    const m = EFFECT_META[k];
    if (m.group === "background" || !s.enabled[m.group] || s.values[k] === 0) return;
    out.push({ key: k, label: m.label, support: m.support });
  });
  if (s.enabled.background && s.background !== "none") out.push({ key: "background", label: s.background === "blur" ? "Background blur" : "Background replacement", support: "engine" });
  return out;
}

export interface EffectPreset { id: string; name: string; settings: EffectSettings; builtIn: boolean; updatedAt?: number }
const preset = (id: string, name: string, values: Partial<EffectSettings["values"]>, extra: Partial<EffectSettings> = {}): EffectPreset =>
  ({ id, name, builtIn: true, settings: { ...cloneSettings(DEFAULT_EFFECTS), ...extra, values: { ...DEFAULT_EFFECTS.values, ...values } } });
export const BUILT_IN_PRESETS: EffectPreset[] = [
  preset("natural", "Natural", {}),
  preset("warm-studio", "Warm studio", { brightness: 6, contrast: 8, saturation: 10, warmth: 30, enhance: 50 }),
  preset("crisp", "Crisp & clear", { contrast: 15, sharpness: 40, enhance: 70 }),
  preset("noir", "Noir", { contrast: 25, saturation: -100, reverb: 30 }),
  preset("stage-hall", "Stage hall", { brightness: 4, saturation: 15, echo: 25, reverb: 55, enhance: 40 }),
  preset("focus-call", "Focus call", { enhance: 60, sharpness: 20 }, { enabled: { ...DEFAULT_EFFECTS.enabled, background: true }, background: "blur" }),
];

export function validatePresetName(name: string, presets: EffectPreset[], ignoreId?: string): string | null {
  const n = name.trim();
  if (!n) return "Give the preset a name.";
  if (n.length > 40) return "Preset names can be up to 40 characters.";
  if (presets.some((p) => p.id !== ignoreId && p.name.toLowerCase() === n.toLowerCase())) return "A preset with this name already exists.";
  return null;
}

/** Undo history capped at `limit` entries. */
export function pushHistory<T>(history: T[], entry: T, limit = 50): T[] {
  const next = [...history, entry];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/** Undo/redo timeline. A new change clears redo. */
export interface Timeline<T> { past: T[]; present: T; future: T[] }
export const timeline = {
  commit<T>(t: Timeline<T>, next: T, from: T = t.present, limit = 50): Timeline<T> {
    return { past: pushHistory(t.past, from, limit), present: next, future: [] };
  },
  undo<T>(t: Timeline<T>): Timeline<T> {
    const prev = t.past.at(-1);
    return prev === undefined ? t : { past: t.past.slice(0, -1), present: prev, future: [t.present, ...t.future] };
  },
  redo<T>(t: Timeline<T>): Timeline<T> {
    const [next, ...rest] = t.future;
    return next === undefined ? t : { past: [...t.past, t.present], present: next, future: rest };
  },
};

/** Parses stored presets, dropping anything malformed. */
export function parseStoredPresets(raw: unknown): EffectPreset[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.settings && typeof p.settings === "object"
    ? [{ id: p.id, name: p.name.slice(0, 40), builtIn: false, updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : undefined, settings: cloneSettings(p.settings) }]
    : []);
}

/* ---------- Live preview & engine routing ---------- */

export type CompareMode = "off" | "split" | "side";
export interface PreviewSettings { compare: CompareMode; split: number; mirror: boolean }
export const DEFAULT_PREVIEW: PreviewSettings = { compare: "off", split: 50, mirror: true };

export type EngineQuality = "realtime" | "balanced" | "quality";
/** Preferences handed to the video/voice engines once they connect. Saved now, applied later. */
export interface EngineRouting { routeVideo: boolean; routeVoice: boolean; quality: EngineQuality; latencyMs: 80 | 150 | 300 }
export const DEFAULT_ROUTING: EngineRouting = { routeVideo: true, routeVoice: true, quality: "balanced", latencyMs: 150 };

export type EngineState = "not-connected" | "connecting" | "ready" | "processing" | "error";
export type EffectsEngineEvent = { type: "status"; status: EngineState } | { type: "error"; message: string };
/** Future GPU adapters receive settings; they must deliver real frames/audio to the output pipelines. */
export interface EffectsEngineAdapter {
  readonly kind: "video" | "voice";
  connect(routing: EngineRouting): Promise<void>;
  apply(settings: EffectSettings): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(listener: (event: EffectsEngineEvent) => void): () => void;
}
/** No engine adapters are registered yet; status stays "not-connected" until one is. */
export const effectsEngines: Record<"video" | "voice", EffectsEngineAdapter | null> = { video: null, voice: null };
export function engineState(kind: "video" | "voice"): EngineState {
  return effectsEngines[kind] ? "ready" : "not-connected";
}
