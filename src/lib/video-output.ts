/** Independent transformed-frame sink. Never copies or filters the camera feed. */
export class VideoOutputPipeline {
  private canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D | null;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
  }
  receiveFrame(frame: CanvasImageSource, width: number, height: number): boolean {
    if (!this.context || width <= 0 || height <= 0) return false;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.canvas.style.aspectRatio = `${width} / ${height}`;
    this.canvas.style.objectFit = "contain";
    this.context.drawImage(frame, 0, 0, width, height);
    return true;
  }
  reset() {
    this.context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}