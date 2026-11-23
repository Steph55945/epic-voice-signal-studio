import { useEffect, useRef, useState } from "react";
import {
  BUILT_IN_PRESETS, DEFAULT_EFFECTS, DEFAULT_PREVIEW, DEFAULT_ROUTING, cloneSettings, parseStoredPresets, timeline, validatePresetName,
  type EffectGroup, type EffectKey, type EffectPreset, type EffectSettings, type EngineRouting, type PreviewSettings, type Timeline,
} from "@/lib/effects";

const PRESET_KEY = "epic-yo-effect-presets";
const ROUTING_KEY = "epic-yo-effect-routing";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const IMAGE_MAX = 10 * 1024 * 1024;

export function validateBackgroundImage(file: Pick<File, "type" | "size">): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "Choose a JPG, PNG or WebP image.";
  if (file.size > IMAGE_MAX) return "Background images must be 10 MB or smaller.";
  return null;
}

export function useEffectsWorkspace() {
  const [t, setT] = useState<Timeline<EffectSettings>>({ past: [], present: cloneSettings(DEFAULT_EFFECTS), future: [] });
  const dragOrigin = useRef<EffectSettings | null>(null);
  const [custom, setCustom] = useState<EffectPreset[]>([]);
  const [activePreset, setActivePreset] = useState<string | null>("natural");
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewSettings>(DEFAULT_PREVIEW);
  const [routing, setRouting] = useState<EngineRouting>(DEFAULT_ROUTING);
  const [bgImage, setBgImage] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    try { setCustom(parseStoredPresets(JSON.parse(localStorage.getItem(PRESET_KEY) ?? "[]"))); } catch { /* ignore corrupt storage */ }
    try { const r = JSON.parse(localStorage.getItem(ROUTING_KEY) ?? "null"); if (r && typeof r === "object") setRouting({ ...DEFAULT_ROUTING, ...r }); } catch { /* ignore */ }
  }, []);
  useEffect(() => () => { if (bgImage) URL.revokeObjectURL(bgImage.url); }, [bgImage]);

  function persist(list: EffectPreset[]) { setCustom(list); try { localStorage.setItem(PRESET_KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } }
  const presets = [...BUILT_IN_PRESETS, ...custom];
  const settings = t.present;

  function change(next: EffectSettings, note?: string) {
    dragOrigin.current = null;
    setT((cur) => timeline.commit(cur, next));
    setActivePreset(null);
    if (note) setMessage(note);
  }

  return {
    settings, presets, activePreset, message, preview, routing, bgImage,
    canUndo: t.past.length > 0, canRedo: t.future.length > 0, historySize: t.past.length,
    /** Live update while dragging: changes the preview without adding history. */
    previewValue(key: EffectKey, value: number) {
      setT((cur) => {
        dragOrigin.current ??= cur.present;
        return { ...cur, present: { ...cur.present, values: { ...cur.present.values, [key]: value } } };
      });
    },
    /** Final value when a drag or key press ends: one undo step per adjustment. */
    setValue(key: EffectKey, value: number) {
      const origin = dragOrigin.current; dragOrigin.current = null;
      setT((cur) => {
        const from = origin ?? cur.present;
        if (from.values[key] === value) return { ...cur, present: from };
        return timeline.commit(cur, { ...cur.present, values: { ...cur.present.values, [key]: value } }, from);
      });
      setActivePreset(null);
    },
    resetValue(key: EffectKey) { if (settings.values[key] !== DEFAULT_EFFECTS.values[key]) change({ ...settings, values: { ...settings.values, [key]: DEFAULT_EFFECTS.values[key] } }); },
    setEnabled(group: EffectGroup, on: boolean) { change({ ...settings, enabled: { ...settings.enabled, [group]: on } }); },
    patch(p: Partial<EffectSettings>) { change({ ...settings, ...p }); },
    undo() { dragOrigin.current = null; setT((cur) => timeline.undo(cur)); setActivePreset(null); setMessage("Undid last change."); },
    redo() { dragOrigin.current = null; setT((cur) => timeline.redo(cur)); setActivePreset(null); setMessage("Redid change."); },
    reset() { change(cloneSettings(DEFAULT_EFFECTS), "Effects reset to defaults. Undo to restore."); setActivePreset("natural"); },
    apply(id: string) { const p = presets.find((x) => x.id === id); if (!p) return; change(cloneSettings(p.settings), `Applied “${p.name}”.`); setActivePreset(id); },
    save(name: string): string | null {
      const err = validatePresetName(name, presets); if (err) return err;
      const p: EffectPreset = { id: crypto.randomUUID(), name: name.trim(), settings: cloneSettings(settings), builtIn: false, updatedAt: Date.now() };
      persist([...custom, p]); setActivePreset(p.id); setMessage(`Saved “${p.name}”.`); return null;
    },
    rename(id: string, name: string): string | null {
      const err = validatePresetName(name, presets, id); if (err) return err;
      persist(custom.map((p) => p.id === id ? { ...p, name: name.trim(), updatedAt: Date.now() } : p)); setMessage(`Renamed to “${name.trim()}”.`); return null;
    },
    update(id: string) {
      const p = custom.find((x) => x.id === id); if (!p) return;
      persist(custom.map((x) => x.id === id ? { ...x, settings: cloneSettings(settings), updatedAt: Date.now() } : x)); setActivePreset(id); setMessage(`Updated “${p.name}” with current settings.`);
    },
    remove(id: string) { const p = custom.find((x) => x.id === id); persist(custom.filter((x) => x.id !== id)); if (activePreset === id) setActivePreset(null); setMessage(p ? `Deleted “${p.name}”.` : "Preset deleted."); },
    setPreview(p: Partial<PreviewSettings>) { setPreview((cur) => ({ ...cur, ...p })); },
    setRouting(p: Partial<EngineRouting>) {
      setRouting((cur) => { const next = { ...cur, ...p }; try { localStorage.setItem(ROUTING_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ } return next; });
    },
    chooseBackgroundImage(file: File): string | null {
      const err = validateBackgroundImage(file); if (err) return err;
      setBgImage({ url: URL.createObjectURL(file), name: file.name }); setMessage(`Background image “${file.name}” ready for the engine.`); return null;
    },
    clearBackgroundImage() { setBgImage(null); },
  };
}
export type EffectsWorkspace = ReturnType<typeof useEffectsWorkspace>;
