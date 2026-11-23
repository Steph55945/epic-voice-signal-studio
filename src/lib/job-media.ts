// Rules for media handed to the GPU worker. Uploads live in the private "gpu-inputs" bucket under
// `<user id>/...`; results go to "gpu-outputs" under the same prefix. Shared by server code and tests.

export const GPU_INPUT_BUCKET = "gpu-inputs";
export const GPU_OUTPUT_BUCKET = "gpu-outputs";
/** Signed links given to the worker expire after this long. */
export const WORKER_URL_TTL_SECONDS = 60 * 60;

const MEDIA_KEYS = ["input_path", "face_path", "reference_path"] as const;
export type MediaKey = (typeof MEDIA_KEYS)[number];

/** A storage path is usable only if it sits in the caller's own folder and has no traversal. */
export function isOwnMediaPath(userId: string, path: unknown): path is string {
  if (typeof path !== "string" || path.length > 300) return false;
  if (!path.startsWith(`${userId}/`)) return false;
  return !path.split("/").some((part) => part === "" || part === "." || part === "..");
}

export type WorkerMediaPlan =
  | { ok: true; cleaned: Record<string, unknown>; paths: Partial<Record<MediaKey, string>> }
  | { ok: false; reason: "invalid_media_path" };

/**
 * Removes anything the browser must not control (direct URLs, job ids, output targets) and checks that
 * every referenced file belongs to the caller. Signed URLs are added server-side afterwards.
 */
export function planWorkerMedia(userId: string, input: Record<string, unknown>): WorkerMediaPlan {
  const cleaned: Record<string, unknown> = {};
  const paths: Partial<Record<MediaKey, string>> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key.endsWith("_url") || key === "job_id" || key === "kind" || key.startsWith("output")) continue;
    if ((MEDIA_KEYS as readonly string[]).includes(key)) {
      if (!isOwnMediaPath(userId, value)) return { ok: false, reason: "invalid_media_path" };
      paths[key as MediaKey] = value;
      continue;
    }
    cleaned[key] = value;
  }
  return { ok: true, cleaned, paths };
}

export function outputPathFor(userId: string, jobId: string, kind: string): string {
  const ext = kind === "face" ? "png" : kind === "voice" ? "wav" : "mp4";
  return `${userId}/${jobId}/result.${ext}`;
}

const FACE_EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Storage path for a face image used by a live session: `<user id>/faces/<face id>.<ext>` in gpu-inputs. */
export function faceUploadPath(userId: string, faceId: string, mimeType: string): string | null {
  const ext = FACE_EXTENSIONS[mimeType];
  const safeId = faceId.replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
  if (!ext || !safeId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  return `${userId}/faces/${safeId}.${ext}`;
}
