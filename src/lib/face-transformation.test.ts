import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSFORMATION_SETTINGS, prepareTransformation, transformationTransition, validateFaceFile, validateFaceDimensions, type FaceAsset, type DetectedFace } from "./face-transformation";

describe("Face workspace preparation", () => {
  it("defaults to the full model composite without extra blending or unsupported expression control", () => {
    expect(DEFAULT_TRANSFORMATION_SETTINGS).toEqual({ strength: 100, blending: 0, quality: "standard", preserveExpression: false });
  });
  it("never enters a processing or successful state without an integrated engine", () => {
    expect(transformationTransition("idle", "start")).toBe("awaiting-engine");
    expect(transformationTransition("awaiting-engine", "pause")).toBe("paused");
    expect(transformationTransition("paused", "start")).toBe("awaiting-engine");
    expect(transformationTransition("awaiting-engine", "stop")).toBe("stopped");
    expect(transformationTransition("stopped", "reset")).toBe("idle");
  });
  it("requires both a source image and a target face", () => {
    const source = { id: "source" } as FaceAsset;
    const target = { id: "target" } as DetectedFace;
    expect(prepareTransformation(undefined, target)).not.toBeNull();
    expect(prepareTransformation(source, undefined)).not.toBeNull();
    expect(prepareTransformation(source, target)).toBeNull();
  });
  it("validates uploads rather than accepting arbitrary files", () => {
    expect(validateFaceFile({ type: "image/jpeg", size: 1024 })).toBeNull();
    expect(validateFaceFile({ type: "image/png", size: 1024 })).toBeNull();
    expect(validateFaceFile({ type: "image/webp", size: 1024 })).toBeNull();
    expect(validateFaceFile({ type: "image/svg+xml", size: 1024 })).not.toBeNull();
    expect(validateFaceFile({ type: "image/png", size: 0 })).not.toBeNull();
    expect(validateFaceFile({ type: "image/png", size: 10 * 1024 * 1024 + 1 })).not.toBeNull();
    expect(validateFaceDimensions(127, 128)).not.toBeNull();
    expect(validateFaceDimensions(128, 128)).toBeNull();
    expect(validateFaceDimensions(6000, 5000)).not.toBeNull();
  });
});