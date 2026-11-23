// Server only: releases credit holds of real-time sessions that never connected or stopped reporting.
// Uses the existing refund_job_credits / settle_job_credits SQL functions, which lock the job row and
// ignore jobs that are already settled, so a late usage report and this sweep can never both charge.
import { STREAM_UNCLAIMED_EXPIRY_SECONDS, reconcileDecision, type StreamJobRow } from "./stream-billing";

type AdminClient = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

export async function sweepStreamSessions(admin: AdminClient, nowMs = Date.now(), limit = 25): Promise<number> {
  const cutoff = new Date(nowMs - STREAM_UNCLAIMED_EXPIRY_SECONDS * 1000).toISOString();
  const cols = "id, status, created_at, started_at, estimated_minutes, output";
  const [queued, running] = await Promise.all([
    admin.from("processing_jobs").select(cols).eq("kind", "stream").eq("status", "queued").lt("created_at", cutoff).order("created_at").limit(limit),
    admin.from("processing_jobs").select(cols).eq("kind", "stream").eq("status", "running").order("created_at").limit(limit),
  ]);
  if (queued.error || running.error) throw queued.error ?? running.error;

  let handled = 0;
  for (const job of [...(queued.data ?? []), ...(running.data ?? [])] as StreamJobRow[]) {
    const decision = reconcileDecision(job, nowMs);
    if (decision.action === "none") continue;
    const { error } = decision.action === "refund"
      ? await admin.rpc("refund_job_credits", { _job_id: job.id, _reason: decision.reason })
      : await admin.rpc("settle_job_credits", {
          _job_id: job.id,
          _actual_seconds: decision.seconds,
          _charge: decision.charge,
          _output: { frames: decision.frames, reconciled: true, error: "No final usage report; charged from the last signed report" } as never,
        });
    if (error) {
      console.error("[stream-reconcile]", job.id, error.message);
      continue;
    }
    handled++;
    await admin.rpc("write_audit", {
      _actor: null as never,
      _action: decision.action === "refund" ? "stream.reconcile_refund" : "stream.reconcile_settle",
      _target_type: "processing_job",
      _target_id: job.id,
      _details: (decision.action === "refund" ? { reason: decision.reason } : { seconds: decision.seconds, charge: decision.charge, frames: decision.frames }) as never,
    });
  }
  return handled;
}
