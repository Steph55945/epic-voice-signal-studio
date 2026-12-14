import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFaceWorkspace } from "./use-face-workspace";

vi.mock("@/lib/face-storage", () => ({ uploadFaceImage: vi.fn() }));
import { uploadFaceImage } from "@/lib/face-storage";

beforeEach(() => {
  vi.stubGlobal("Image", class { naturalWidth = 640; naturalHeight = 480; src = ""; async decode() {} });
  URL.createObjectURL = vi.fn(() => "blob:local-preview");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(uploadFaceImage).mockReset();
});

describe("face workspace live settings", () => {
  it("sends the complete updated settings when Strength changes", () => {
    const onSettingsChange = vi.fn();
    const { result } = renderHook(() => useFaceWorkspace({ onSettingsChange }));
    act(() => result.current.updateSettings({ strength: 82 }));
    expect(result.current.settings.strength).toBe(82);
    expect(onSettingsChange).toHaveBeenCalledWith({ strength: 82, blending: 0, quality: "standard", preserveExpression: false });
  });

  it("sends Quality together with the current Strength and Blending", () => {
    const onSettingsChange = vi.fn();
    const { result } = renderHook(() => useFaceWorkspace({ onSettingsChange }));
    act(() => result.current.updateSettings({ strength: 60, blending: 45 }));
    act(() => result.current.updateSettings({ quality: "high" }));
    expect(onSettingsChange).toHaveBeenLastCalledWith({ strength: 60, blending: 45, quality: "high", preserveExpression: false });
  });

  it("uploads before selecting and retains the private path separately from the preview", async () => {
    vi.mocked(uploadFaceImage).mockResolvedValue("user/faces/real.png");
    const { result } = renderHook(() => useFaceWorkspace());
    const file = new File(["image"], "real.png", { type: "image/png" });
    await act(async () => { await result.current.upload([file]); });
    expect(uploadFaceImage).toHaveBeenCalledWith(file, expect.any(String));
    expect(result.current.selected?.storagePath).toBe("user/faces/real.png");
    expect(result.current.selected?.url).toBe("blob:local-preview");
    expect(result.current.selected?.sample).toBe(false);
    act(() => result.current.select("missing"));
    act(() => result.current.select(result.current.faces[0]?.id ?? ""));
    expect(result.current.selected?.name).toBe("real");
  });

  it("does not add or select an image when authenticated storage fails", async () => {
    vi.mocked(uploadFaceImage).mockRejectedValue(new Error("Sign in before uploading a face image."));
    const { result } = renderHook(() => useFaceWorkspace());
    await act(async () => { await result.current.upload([new File(["image"], "real.png", { type: "image/png" })]); });
    expect(result.current.faces).toEqual([]);
    expect(result.current.selected).toBeUndefined();
    expect(result.current.error).toContain("Sign in");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local-preview");
  });

  it("starts without sample faces or simulated detection", () => {
    const { result } = renderHook(() => useFaceWorkspace());
    expect(result.current.faces).toEqual([]);
    expect(result.current.target).toBeUndefined();
  });
});
