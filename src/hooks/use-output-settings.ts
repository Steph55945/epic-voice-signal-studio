import { useEffect, useState } from "react";
import { DEFAULT_OUTPUT, OUTPUT_FPS, OUTPUT_RESOLUTIONS, type OutputSettings } from "@/lib/streaming";

const KEY = "epic-yo-output-settings";

export function parseOutputSettings(raw: unknown): OutputSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<OutputSettings>;
  return {
    resolution: r.resolution && r.resolution in OUTPUT_RESOLUTIONS ? r.resolution : DEFAULT_OUTPUT.resolution,
    fps: OUTPUT_FPS.includes(r.fps as never) ? (r.fps as OutputSettings["fps"]) : DEFAULT_OUTPUT.fps,
    mirror: typeof r.mirror === "boolean" ? r.mirror : DEFAULT_OUTPUT.mirror,
    deviceName: typeof r.deviceName === "string" && r.deviceName.trim() ? r.deviceName.slice(0, 32) : DEFAULT_OUTPUT.deviceName,
    source: r.source === "camera-passthrough" ? "camera-passthrough" : "ai-output",
    audioOutputId: typeof r.audioOutputId === "string" ? r.audioOutputId : "",
    audioVolume: typeof r.audioVolume === "number" ? Math.max(0, Math.min(100, r.audioVolume)) : DEFAULT_OUTPUT.audioVolume,
    virtualMic: typeof r.virtualMic === "boolean" ? r.virtualMic : DEFAULT_OUTPUT.virtualMic,
  };
}

/** Output preferences saved on this device for the future desktop companion. */
export function useOutputSettings() {
  const [settings, setSettings] = useState<OutputSettings>(DEFAULT_OUTPUT);
  useEffect(() => { try { setSettings(parseOutputSettings(JSON.parse(localStorage.getItem(KEY) ?? "null"))); } catch { /* ignore */ } }, []);
  function update(p: Partial<OutputSettings>) {
    setSettings((cur) => { const next = { ...cur, ...p }; try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ } return next; });
  }
  return { settings, update };
}
export type OutputSettingsState = ReturnType<typeof useOutputSettings>;
