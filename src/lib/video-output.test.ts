import { describe, expect, it, vi } from "vitest";
import { VideoOutputPipeline } from "./video-output";

describe("Transformed output boundary", () => {
  it("draws nothing until a transformed frame is explicitly provided", () => {
    const context = { drawImage: vi.fn(), clearRect: vi.fn() };
    const canvas = { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement;
    const pipeline = new VideoOutputPipeline(canvas);
    expect(context.drawImage).not.toHaveBeenCalled();
    const frame = {} as CanvasImageSource;
    expect(pipeline.receiveFrame(frame, 640, 480)).toBe(true);
    expect(context.drawImage).toHaveBeenCalledWith(frame, 0, 0, 640, 480);
    expect(canvas.width).toBe(640);
    pipeline.reset();
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 640, 480);
  });
});