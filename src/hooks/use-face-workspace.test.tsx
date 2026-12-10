import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFaceWorkspace } from "./use-face-workspace";

describe("face workspace live settings", () => {
  it("sends the complete updated settings when Strength changes", () => {
    const onSettingsChange = vi.fn();
    const { result } = renderHook(() => useFaceWorkspace({ onSettingsChange }));
    act(() => result.current.updateSettings({ strength: 82 }));
    expect(result.current.settings.strength).toBe(82);
    expect(onSettingsChange).toHaveBeenCalledWith({ strength: 82, blending: 50, quality: "standard", preserveExpression: true });
  });

  it("sends Quality together with the current Strength and Blending", () => {
    const onSettingsChange = vi.fn();
    const { result } = renderHook(() => useFaceWorkspace({ onSettingsChange }));
    act(() => result.current.updateSettings({ strength: 60, blending: 45 }));
    act(() => result.current.updateSettings({ quality: "high" }));
    expect(onSettingsChange).toHaveBeenLastCalledWith({ strength: 60, blending: 45, quality: "high", preserveExpression: true });
  });

  it("marks an existing library image as the active target face when clicked", () => {
    const { result } = renderHook(() => useFaceWorkspace());
    act(() => result.current.select("sample-portrait"));
    expect(result.current.selected?.id).toBe("sample-portrait");
    expect(result.current.selected?.name).toBe("Studio portrait");
  });
});
