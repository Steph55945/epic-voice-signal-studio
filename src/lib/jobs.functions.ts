import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_JOB_MINUTES, holdForEstimate } from "./credits";
import { planWorkerMedia } from "./job-media";

const createInput = z.object({
  kind: z.enum(["video", "voice", "face", "effects", "stream"]),
  estimatedMinutes: z.number().positive().max(MAX_JOB_MINUTES),
  input: z.record(z.string(), z.unknown()).default({}),
});

export type CreateJobResult =
  | { ok: true; jobId: string }
  | { ok: false; reason: "gpu_pending" | "account_suspended" | "insufficient_credits" | "invalid_media" | "provider_error" };

/**
 * Creates a GPU job on RunPod: holds credits, submits, and refunds automatically if submission fails.
 * Returns gpu_pending (and charges nothing) until RunPod is configured and enabled.
 */
export const createProcessingJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createInput.parse(input))
  .handler(async ({ data, context }): Promise<CreateJobResult> => {
    const { readFlag, publicOrigin } = await import("./supabase-public.server");
    const { runpodConfig, submitRunpodJob } = await import("./runpod.server");
    const cfg = await runpodConfig();
    if (!cfg || !(await readFlag("gpu_processing_enabled"))) return { ok: false, reason: "gpu_pending" };
    if (!planWorkerMedia(context.userId, data.input).ok) return { ok: false, reason: "invalid_media" };

    const { data: profile } = await context.supabase.from("profiles").select("status").eq("id", context.userId).maybeSingle();
    if (!profile || profile.status !== "active") return { ok: false, reason: "account_suspended" };

    const hold = holdForEstimate(data.estimatedMinutes);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: job, error } = await supabaseAdmin
      .from("processing_jobs")
      .insert({ user_id: context.userId, kind: data.kind, estimated_minutes: data.estimatedMinutes, input: data.input as never })
      .select("id")
      .single();
    if (error || !job) {
      console.error("[jobs] insert failed", error);
      return { ok: false, reason: "provider_error" };
    }

    const reserve = await supabaseAdmin.rpc("reserve_job_credits", { _job_id: job.id, _credits: hold });
    if (reserve.error) {
      await supabaseAdmin.from("processing_jobs").delete().eq("id", job.id);
      if (reserve.error.message.includes("insufficient_credits")) return { ok: false, reason: "insufficient_credits" };
      if (reserve.error.message.includes("account_suspended")) return { ok: false, reason: "account_suspended" };
      console.error("[jobs] reserve failed", reserve.error);
      return { ok: false, reason: "provider_error" };
    }

    try {
      const origin = publicOrigin(getRequest().url);
      const webhook = `${origin}/api/public/runpod-webhook?job=${job.id}&token=${encodeURIComponent(cfg.webhookSecret)}`;
      const { buildWorkerInput } = await import("./job-media.server");
      const prepared = await buildWorkerInput(supabaseAdmin, context.userId, job.id, data.kind, data.input);
      if (!prepared.ok) throw new Error(`worker input: ${prepared.reason}`);
      const { id } = await submitRunpodJob(cfg, prepared.input, webhook);
      await supabaseAdmin.from("processing_jobs").update({ provider_job_id: id }).eq("id", job.id);
      return { ok: true, jobId: job.id };
    } catch (e) {
      console.error("[jobs] submit failed", e);
      await supabaseAdmin.rpc("refund_job_credits", { _job_id: job.id, _reason: "Could not reach the GPU service" });
      return { ok: false, reason: "provider_error" };
    }
  });

/** Refreshes a job's status from RunPod (fallback when the webhook can't reach this app). */
export const syncProcessingJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ jobId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    // RLS: only the owner (or a Super Admin) can read the job.
    const { data: job } = await context.supabase.from("processing_jobs").select("id, status, provider_job_id").eq("id", data.jobId).maybeSingle();
    if (!job) throw new Error("job_not_found");
    if (["completed", "failed", "cancelled"].includes(job.status) || !job.provider_job_id) return { status: job.status };
    const { runpodConfig, getRunpodJob, applyRunpodStatus } = await import("./runpod.server");
    const cfg = await runpodConfig();
    if (!cfg) return { status: job.status };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const status = await applyRunpodStatus(supabaseAdmin, job.id, await getRunpodJob(cfg, job.provider_job_id));
    return { status };
  });

/** Stops a job on demand. RunPod reports it CANCELLED and the normal status rules settle the credits. */
export const cancelProcessingJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ jobId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    // RLS: only the owner (or a Super Admin) can see the job, so nobody can cancel someone else's.
    const { data: job } = await context.supabase.from("processing_jobs").select("id, status, kind, provider_job_id").eq("id", data.jobId).maybeSingle();
    if (!job) throw new Error("job_not_found");
    if (["completed", "failed", "cancelled"].includes(job.status)) return { status: job.status };
    if (job.kind === "stream") return { status: job.status, note: "Close the live session; the GPU server reports its usage." };
    const { runpodConfig, cancelRunpodJob, getRunpodJob, applyRunpodStatus } = await import("./runpod.server");
    const cfg = await runpodConfig();
    if (!cfg || !job.provider_job_id) return { status: job.status };
    await cancelRunpodJob(cfg, job.provider_job_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const status = await applyRunpodStatus(supabaseAdmin, job.id, await getRunpodJob(cfg, job.provider_job_id));
    return { status };
  });
