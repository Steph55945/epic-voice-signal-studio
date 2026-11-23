import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_JOB_MINUTES, holdForEstimate } from "./credits";
import { isOwnMediaPath } from "./job-media";
import { gpuOfflineDetail, gpuServerUsable, streamMaxSeconds } from "./gpu-pod";

type AuthedSupabase = { rpc: (fn: "is_super_admin", args: { _user_id: string }) => PromiseLike<{ data: boolean | null }> };
async function assertSuperAdmin(supabase: AuthedSupabase, userId: string) {
  const { data } = await supabase.rpc("is_super_admin", { _user_id: userId });
  if (!data) throw new Error("not_authorized");
}

/** Super Admin: real-time GPU server state, straight from RunPod (no cost to check). */
export const getGpuPodStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase as unknown as AuthedSupabase, context.userId);
    const { podConfig, checkGpuServer } = await import("./runpod-pods.server");
    const cfg = await podConfig();
    if (!cfg) return { configured: false as const };
    const check = await checkGpuServer(cfg);
    return { configured: true as const, ...check, usable: gpuServerUsable(check), detail: gpuServerUsable(check) ? null : gpuOfflineDetail(check) };
  });

/** Super Admin: switch the real-time GPU server on or off. Turning it on starts RunPod billing. */
export const setGpuPodPower = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ on: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase as unknown as AuthedSupabase, context.userId);
    const { podConfig, startPod, stopPod } = await import("./runpod-pods.server");
    const cfg = await podConfig();
    if (!cfg) return { ok: false as const, reason: "gpu_pending" as const };
    if (data.on) {
      const { readFlag } = await import("./supabase-public.server");
      if (!(await readFlag("gpu_processing_enabled"))) return { ok: false as const, reason: "gpu_pending" as const };
      await startPod(cfg);
    } else {
      await stopPod(cfg);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      action: data.on ? "gpu_pod_start" : "gpu_pod_stop",
      target_type: "gpu_pod",
      target_id: cfg.podId,
    });
    return { ok: true as const };
  });

const streamInput = z.object({
  estimatedMinutes: z.number().positive().max(MAX_JOB_MINUTES),
  quality: z.enum(["low", "standard", "high"]),
  facePath: z.string().min(3).max(300),
  settings: z
    .object({ strength: z.number().min(0).max(100), blending: z.number().min(0).max(100), preserveExpression: z.boolean() })
    .optional(),
});

export type StartStreamResult =
  | { ok: true; jobId: string; endpoint: string; token: string; faceImageUrl: string; maxSeconds: number; unlimited: boolean }
  | { ok: false; reason: "gpu_pending" | "gpu_keys_missing" | "gpu_offline" | "account_suspended" | "insufficient_credits" | "invalid_media" | "provider_error"; detail?: string };

/**
 * Opens a real-time session: holds credits for the requested time and returns a signed, short-lived,
 * single-use token for the GPU stream server (GPU_STREAM_SECRET never leaves the server). The worker must
 * claim the session through /api/public/gpu-stream-usage before processing; usage is charged only from
 * the worker's signed reports.
 */
export const startStreamSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => streamInput.parse(input))
  .handler(async ({ data, context }): Promise<StartStreamResult> => {
    const { readFlag } = await import("./supabase-public.server");
    const { podConfig, checkGpuServer } = await import("./runpod-pods.server");
    const cfg = await podConfig();
    if (!(await readFlag("gpu_processing_enabled"))) return { ok: false, reason: "gpu_pending" };
    if (!cfg) return { ok: false, reason: "gpu_keys_missing" };
    if (!isOwnMediaPath(context.userId, data.facePath)) return { ok: false, reason: "invalid_media" };

    const { data: profile } = await context.supabase.from("profiles").select("status").eq("id", context.userId).maybeSingle();
    if (!profile || profile.status !== "active") return { ok: false, reason: "account_suspended" };

    // Super Admins (role row checked in the database, never an email list) pay nothing and get the long
    // session limit; reserve_job_credits marks their job unlimited and settle_job_credits charges 0.
    const { data: isSuperAdmin } = await context.supabase.rpc("is_super_admin", { _user_id: context.userId });
    const { streamSessionMinutes } = await import("./stream-billing");
    const sessionMinutes = streamSessionMinutes(!!isSuperAdmin, data.estimatedMinutes);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Release holds of earlier sessions that never connected or stopped reporting before holding new credits.
    try {
      const { sweepStreamSessions } = await import("./stream-reconcile.server");
      await sweepStreamSessions(supabaseAdmin);
    } catch (e) {
      console.error("[stream] sweep failed", e);
    }

    // Same rule as the Admin page: usable when the worker's /health answers OK.
    const check = await checkGpuServer(cfg);
    if (!gpuServerUsable(check)) return { ok: false, reason: "gpu_offline", detail: gpuOfflineDetail(check) };

    // Sign the face link before holding credits, so a missing upload never locks a hold.
    const { signedInputUrl } = await import("./job-media.server");
    const faceImageUrl = await signedInputUrl(supabaseAdmin, data.facePath);
    if (!faceImageUrl) return { ok: false, reason: "invalid_media" };

    const { data: job, error } = await supabaseAdmin
      .from("processing_jobs")
      .insert({
        user_id: context.userId,
        kind: "stream",
        provider: "runpod-pod",
        estimated_minutes: sessionMinutes,
        input: { quality: data.quality, face_path: data.facePath, settings: data.settings ?? null } as never,
      })
      .select("id")
      .single();
    if (error || !job) return { ok: false, reason: "provider_error" };

    const reserve = await supabaseAdmin.rpc("reserve_job_credits", { _job_id: job.id, _credits: holdForEstimate(data.estimatedMinutes) });
    if (reserve.error) {
      await supabaseAdmin.from("processing_jobs").delete().eq("id", job.id);
      if (reserve.error.message.includes("insufficient_credits")) return { ok: false, reason: "insufficient_credits" };
      if (reserve.error.message.includes("account_suspended")) return { ok: false, reason: "account_suspended" };
      return { ok: false, reason: "provider_error" };
    }

    try {
      const { signStreamToken } = await import("./gpu-session");
      const { STREAM_TOKEN_TTL_SECONDS } = await import("./stream-billing");
      const maxSeconds = streamMaxSeconds(sessionMinutes);
      const token = await signStreamToken(cfg.streamSecret, {
        v: 1,
        job: job.id,
        sub: context.userId,
        exp: Math.floor(Date.now() / 1000) + STREAM_TOKEN_TTL_SECONDS,
        max: maxSeconds,
        quality: data.quality,
      });
      return { ok: true, jobId: job.id, endpoint: cfg.streamUrl, token, faceImageUrl, maxSeconds, unlimited: !!isSuperAdmin };
    } catch (e) {
      console.error("[stream] start failed", e);
      await supabaseAdmin.rpc("refund_job_credits", { _job_id: job.id, _reason: "Could not open the GPU session" });
      return { ok: false, reason: "provider_error" };
    }
  });

/** Releases credit holds left by real-time sessions that never connected or stopped reporting. */
export const reconcileStreamSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sweepStreamSessions } = await import("./stream-reconcile.server");
    try {
      return { released: await sweepStreamSessions(supabaseAdmin) };
    } catch (e) {
      console.error("[stream] reconcile failed", e);
      return { released: 0 };
    }
  });
