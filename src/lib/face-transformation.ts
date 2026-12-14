/** Face previews are local; storagePath identifies the authenticated private upload used by the GPU. */
export type FaceAsset = { id: string; name: string; url: string; width: number; height: number; sample: boolean; storagePath?: string };
export type DetectedFace = { id: string; thumbnailUrl: string; label: string; sample: boolean };
export type TransformationSettings = { strength: number; blending: number; quality: "low" | "standard" | "high"; preserveExpression: boolean };
export type TransformationPhase = "idle" | "awaiting-engine" | "paused" | "stopped";
export const DEFAULT_TRANSFORMATION_SETTINGS: TransformationSettings = { strength: 100, blending: 0, quality: "standard", preserveExpression: false };
export const FACE_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

export function validateFaceFile(file: Pick<File, "type" | "size">): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "Choose a JPG, PNG or WebP image.";
  if (file.size === 0) return "This image is empty. Choose another file.";
  if (file.size > FACE_UPLOAD_MAX_BYTES) return "This image exceeds 10 MB. Choose a smaller file.";
  return null;
}

export function validateFaceDimensions(width: number, height: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 128 || height < 128) return "Use an image at least 128 × 128 pixels.";
  if (width * height > 24_000_000) return "This image exceeds 24 megapixels. Resize it and try again.";
  return null;
}

export type TransformationRequest = { sourceFaceId: string; targetFaceId: string; settings: TransformationSettings; sample: boolean };
export type FaceEngineEvent =
  | { type: "detections"; faces: DetectedFace[] }
  | { type: "frame"; frame: ImageBitmap; width: number; height: number }
  | { type: "performance"; fps: number; latencyMs: number }
  | { type: "error"; message: string };
/** Implement in a future GPU adapter, not in the camera capture module. */
export interface FaceEngineAdapter {
  start(request: TransformationRequest): Promise<void>;
  pause(): void;
  stop(): void;
  subscribe(listener: (event: FaceEngineEvent) => void): () => void;
}

export function prepareTransformation(source: FaceAsset | undefined, target: DetectedFace | undefined): string | null {
  if (!source) return "Select a face image from your library first.";
  if (!target) return "Select a target face. Live face detection awaits integration; sample targets are for setup only.";
  return null;
}

export function transformationTransition(phase: TransformationPhase, action: "start" | "pause" | "stop" | "reset"): TransformationPhase {
  if (action === "reset") return "idle";
  if (action === "stop") return "stopped";
  if (action === "pause") return phase === "awaiting-engine" ? "paused" : phase;
  return "awaiting-engine"; // Never reports processing or successful transformation without an engine.
}