import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, DEMO_VOICES, filterVoices } from "./voice-catalog";

describe("voice catalog filters", () => {
  it("filters by gender", () => {
    expect(filterVoices(DEMO_VOICES, { ...DEFAULT_FILTERS, gender: "male" }).every((v) => v.gender === "male")).toBe(true);
  });
  it("searches accents case-insensitively", () => {
    expect(filterVoices(DEMO_VOICES, { ...DEFAULT_FILTERS, query: "nigerian" }).map((v) => v.id)).toEqual(["amara"]);
  });
  it("shows only favorites when requested", () => {
    expect(filterVoices(DEMO_VOICES, { ...DEFAULT_FILTERS, favoritesOnly: true }, ["tunde"]).map((v) => v.id)).toEqual(["tunde"]);
  });
  it("marks every catalog voice as a demo", () => {
    expect(DEMO_VOICES.every((v) => v.demo)).toBe(true);
  });
});
