// RunPod serverless GPU helpers (server only). Docs: https://docs.runpod.io/serverless/endpoints/operations
import { creditsForSeconds } from "./credits";

export type RunpodConfig = { apiKey: string; endpointId: string; webhookSecret: string };

/** Keys saved on the Admin page win over project secrets (integration-config.server.ts). */
export async function runpodConfig(): Promise<RunpodConfig | null> {
  const { integrationValues } = await import("./integration-config.server");
  const v = await integrationValues();
  const apiKey = v.RUNPOD_API_KEY;
  const endpointId = v.RUNPOD_ENDPOINT_ID;
  const webhookSecret = v.RUNPOD_WEBHOOK_SECRET;
  if (!apiKey || !endpointId || !webhookSecret) return null;
  return { apiKey, endpointId, webhookSecret };
}

const base = (cfg: RunpodConfig) => `https://api.runpod.ai/v2/${encodeURIComponent(cfg.endpointId)}`;

export async function submitRunpodJob(cfg: RunpodConfig, input: Record<string, unknown>, webhookUrl: string): Promise<{ id: string }> {
  const res = await fetch(`${base(cfg)}/run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ input, webhook: webhookUrl }),
  });
  const json = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
  if (!res.ok || !json?.id) throw new Error(`RunPod submit failed (${res.status}): ${json?.error ?? "no id"}`);
  return { id: json.id };
}

/** Stops an in-progress job or removes a queued one (RunPod bills only time already used). */
export async function cancelRunpodJob(cfg: RunpodConfig, id: string): Promise<void> {
  const res = await fetch(`${base(cfg)}/cancel/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
  });
  if (!res.ok) throw new Error(`RunPod cancel failed (${res.status})`);
}

export type RunpodStatus = { status: string; executionTime: number | null; output: unknown; error: string | null };

export async function getRunpodJob(cfg: RunpodConfig, id: string): Promise<RunpodStatus> {
  const res = await fetch(`${base(cfg)}/status/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
  });
  const json = (await res.json().catch(() => null)) as { status?: string; executionTime?: number; output?: unknown; error?: string } | null;
  if (!res.ok || !json?.status) throw new Error(`RunPod status failed (${res.status})`);
  return {
    status: json.status,
    executionTime: typeof json.executionTime === "number" ? json.executionTime : null,
    output: json.output ?? null,
    error: json.error ?? null,
  };
}

type AdminClient = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

/** Applies RunPod's reported state to a job: charges actual usage on success, refunds on failure. */
export async function applyRunpodStatus(admin: AdminClient, jobId: string, s: RunpodStatus): Promise<string> {
  const failed = ["FAILED", "CANCELLED", "TIMED_OUT"].includes(s.status);
  const outputError = s.output && typeof s.output === "object" && "error" in (s.output as Record<string, unknown>);
  if (failed || (s.status === "COMPLETED" && outputError)) {
    const { error } = await admin.rpc("refund_job_credits", { _job_id: jobId, _reason: s.error ?? `GPU job ${s.status.toLowerCase()}` });
    if (error) throw error;
    return "failed";
  }
  if (s.status === "COMPLETED") {
    if (s.executionTime === null) {
      // Without a measured run time we can't charge actual usage — refund instead of guessing.
      const { error } = await admin.rpc("refund_job_credits", { _job_id: jobId, _reason: "GPU did not report processing time" });
      if (error) throw error;
      return "failed";
    }
    const seconds = s.executionTime / 1000;
    const { error } = await admin.rpc("settle_job_credits", {
      _job_id: jobId,
      _actual_seconds: seconds,
      _charge: creditsForSeconds(seconds),
      _output: (s.output ?? null) as never,
    });
    if (error) throw error;
    return "completed";
  }
  if (s.status === "IN_PROGRESS") {
    await admin.from("processing_jobs").update({ status: "running", started_at: new Date().toISOString() }).eq("id", jobId).eq("status", "queued");
    return "running";
  }
  return "queued";
}
