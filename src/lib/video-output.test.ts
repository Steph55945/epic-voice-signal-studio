import { describe, expect, it, vi } from "vitest";
import { VideoOutputPipeline } from "./video-output";

describe("Transformed output boundary", () => {
  it("draws nothing until a transformed frame is explicitly provided", () => {
    const context = { drawImage: vi.fn(), clearRect: vi.fn() };
    const canvas = { width: 0, height: 0, style: {}, getContext: () => context } as unknown as HTMLCanvasElement;
    const pipeline = new VideoOutputPipeline(canvas);
    expect(context.drawImage).not.toHaveBeenCalled();
    const frame = {} as CanvasImageSource;
    expect(pipeline.receiveFrame(frame, 640, 480)).toBe(true);
    expect(context.drawImage).toHaveBeenCalledWith(frame, 0, 0, 640, 480);
    expect(canvas.width).toBe(640);
    pipeline.reset();
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 640, 480);
  });
  it.each([[270, 480], [1280, 720], [480, 480]])("keeps returned %i × %i frame dimensions through rendering", (width, height) => {
    const context = { drawImage: vi.fn() };
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const frame = {} as CanvasImageSource;
    const pipeline = new VideoOutputPipeline(canvas);
    expect(pipeline.receiveFrame(frame, width, height)).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([width, height]);
    expect(context.drawImage).toHaveBeenCalledWith(frame, 0, 0, width, height);
    expect(canvas.style.aspectRatio).toBe(`${width} / ${height}`);
    expect(canvas.style.objectFit).toBe("contain");
  });
});