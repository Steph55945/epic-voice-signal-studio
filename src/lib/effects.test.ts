import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS, DEFAULT_EFFECTS, activeEffects, cloneSettings, cssFilter, parseStoredPresets, timeline, validatePresetName } from "@/lib/effects";
import { pitchShift } from "@/lib/voice-effects";
import { validateBackgroundImage } from "@/hooks/use-effects-workspace";

describe("preset names", () => {
  it("requires a name", () => expect(validatePresetName("   ", BUILT_IN_PRESETS)).toBe("Give the preset a name."));
  it("allows up to 40 characters", () => {
    expect(validatePresetName("a".repeat(40), BUILT_IN_PRESETS)).toBeNull();
    expect(validatePresetName("a".repeat(41), BUILT_IN_PRESETS)).toBe("Preset names can be up to 40 characters.");
  });
  it("rejects duplicates regardless of case", () => expect(validatePresetName("noir", BUILT_IN_PRESETS)).toBe("A preset with this name already exists."));
  it("lets a preset keep its own name when renamed", () => expect(validatePresetName("Noir", BUILT_IN_PRESETS, "noir")).toBeNull());
});

describe("undo and redo", () => {
  const start = { past: [] as number[], present: 0, future: [] as number[] };
  it("undo restores the previous value and redo re-applies it", () => {
    const t = timeline.commit(timeline.commit(start, 1), 2);
    const undone = timeline.undo(t);
    expect(undone.present).toBe(1);
    expect(timeline.redo(undone).present).toBe(2);
  });
  it("a new change clears redo", () => {
    const undone = timeline.undo(timeline.commit(start, 1));
    expect(timeline.commit(undone, 5).future).toEqual([]);
  });
  it("keeps at most 50 undo steps", () => {
    let t = start;
    for (let i = 1; i <= 60; i++) t = timeline.commit(t, i);
    expect(t.past).toHaveLength(50);
  });
});

describe("working vs awaiting effects", () => {
  it("video filters off means no filter is applied", () => {
    const s = cloneSettings(DEFAULT_EFFECTS); s.enabled.video = false; s.values.brightness = 30;
    expect(cssFilter(s)).toBe("none");
  });
  it("face and background effects are reported as awaiting AI, filters as working", () => {
    const s = cloneSettings(DEFAULT_EFFECTS);
    s.values.brightness = 10; s.enabled.face = true; s.values.faceEnhance = 40; s.enabled.background = true; s.background = "blur";
    const list = activeEffects(s);
    expect(list.find((e) => e.key === "brightness")?.support).toBe("browser");
    expect(list.find((e) => e.key === "faceEnhance")?.support).toBe("engine");
    expect(list.find((e) => e.key === "background")?.support).toBe("engine");
  });
  it("default settings have no active effects", () => expect(activeEffects(DEFAULT_EFFECTS)).toEqual([]));
});

describe("stored presets and uploads", () => {
  it("drops malformed stored presets", () => {
    expect(parseStoredPresets([{ id: "a", name: "Mine", settings: DEFAULT_EFFECTS }, { name: "broken" }, null])).toHaveLength(1);
  });
  it("accepts background images up to 10 MB in JPG, PNG or WebP", () => {
    expect(validateBackgroundImage({ type: "image/png", size: 10 * 1024 * 1024 })).toBeNull();
    expect(validateBackgroundImage({ type: "image/png", size: 10 * 1024 * 1024 + 1 })).toBe("Background images must be 10 MB or smaller.");
    expect(validateBackgroundImage({ type: "image/gif", size: 100 })).toBe("Choose a JPG, PNG or WebP image.");
  });
});

describe("pitch shift", () => {
  it("keeps the recording length", () => expect(pitchShift(new Float32Array(22050), 5)).toHaveLength(22050));
  it("leaves audio unchanged at 0 semitones", () => {
    const input = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i / 10));
    expect(Array.from(pitchShift(input, 0))).toEqual(Array.from(input));
  });
});
