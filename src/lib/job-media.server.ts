// Server only: turns validated storage paths into short-lived signed URLs for the GPU worker.
import { GPU_INPUT_BUCKET, GPU_OUTPUT_BUCKET, WORKER_URL_TTL_SECONDS, outputPathFor, planWorkerMedia } from "./job-media";

type AdminClient = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

export type WorkerInputResult = { ok: true; input: Record<string, unknown> } | { ok: false; reason: "invalid_media_path" | "media_unavailable" };

export async function buildWorkerInput(
  admin: AdminClient,
  userId: string,
  jobId: string,
  kind: string,
  raw: Record<string, unknown>,
): Promise<WorkerInputResult> {
  const plan = planWorkerMedia(userId, raw);
  if (!plan.ok) return plan;
  const input: Record<string, unknown> = { ...plan.cleaned, kind, job_id: jobId };

  for (const [key, path] of Object.entries(plan.paths)) {
    const { data, error } = await admin.storage.from(GPU_INPUT_BUCKET).createSignedUrl(path, WORKER_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return { ok: false, reason: "media_unavailable" };
    input[key.replace(/_path$/, "_url")] = data.signedUrl;
  }

  if (plan.paths.input_path || plan.paths.face_path) {
    const outputPath = outputPathFor(userId, jobId, kind);
    const { data, error } = await admin.storage.from(GPU_OUTPUT_BUCKET).createSignedUploadUrl(outputPath, { upsert: true });
    if (error || !data?.signedUrl) return { ok: false, reason: "media_unavailable" };
    input["output_upload_url"] = data.signedUrl;
    input["output_path"] = outputPath;
  }
  return { ok: true, input };
}

/** Signed link for one file in the caller's own folder (used for the stream face image). */
export async function signedInputUrl(admin: AdminClient, path: string, ttlSeconds = 10 * 60): Promise<string | null> {
  const { data, error } = await admin.storage.from(GPU_INPUT_BUCKET).createSignedUrl(path, ttlSeconds);
  return error ? null : (data?.signedUrl ?? null);
}
