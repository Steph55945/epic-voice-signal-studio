import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SESSION_NONCE_PATTERN, STREAM_BILLING_MEASURE, STREAM_CLAIM_WINDOW_SECONDS, STREAM_MAX_REPORT_SECONDS, readProgress, settlementFor } from "@/lib/stream-billing";

const bodySchema = z.object({
  job_id: z.string().uuid(),
  event: z.enum(["start", "progress", "final"]),
  session_nonce: z.string().regex(SESSION_NONCE_PATTERN),
  billing: z.literal(STREAM_BILLING_MEASURE),
  // Charges are still capped by each job's own hold (billableSeconds); this only bounds the payload.
  seconds: z.number().min(0).max(STREAM_MAX_REPORT_SECONDS),
  frames: z.number().int().min(0).max(10_000_000),
  processed_seconds: z.number().min(0).max(STREAM_MAX_REPORT_SECONDS).optional(),
  error: z.string().max(300).optional(),
});

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// GPU stream server → Epic Yo usage reports for a real-time session. The caller must sign
// `${timestamp}.${body}` with GPU_STREAM_SECRET.
//  start    atomically claims the session once (single use); a replayed token gets 409 and the worker stops.
//  progress heartbeat with elapsed seconds/frames, so a crashed session can be settled from its last report.
//  final    settles or refunds through the existing SQL functions (idempotent: settled jobs are ignored).
export const Route = createFileRoute("/api/public/gpu-stream-usage")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { integrationValue } = await import("@/lib/integration-config.server");
        const secret = await integrationValue("GPU_STREAM_SECRET");
        if (!secret) return new Response("GPU not configured", { status: 503 });
        const raw = await request.text();
        if (raw.length > 4096) return new Response("Too large", { status: 413 });
        const { verifyUsageReport } = await import("@/lib/gpu-session");
        const ok = await verifyUsageReport(secret, request.headers.get("x-epicyo-timestamp"), raw, request.headers.get("x-epicyo-signature"));
        if (!ok) return new Response("Unauthorized", { status: 401 });

        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(JSON.parse(raw));
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: job } = await supabaseAdmin
          .from("processing_jobs")
          .select("id, kind, status, created_at, started_at, estimated_minutes, output")
          .eq("id", parsed.job_id)
          .maybeSingle();
        if (!job || job.kind !== "stream") return new Response("Unknown job", { status: 404 });
        const progress = readProgress(job.output);
        const ownsClaim = job.status === "running" && progress.claim === parsed.session_nonce;

        try {
          if (parsed.event === "start") {
            if (ownsClaim) return json({ claimed: true }); // retry of a claim that already succeeded
            const now = new Date();
            const cutoff = new Date(now.getTime() - STREAM_CLAIM_WINDOW_SECONDS * 1000).toISOString();
            // One UPDATE guarded by status = 'queued': only the first connection can claim the session.
            const { data: claimed, error } = await supabaseAdmin
              .from("processing_jobs")
              .update({
                status: "running",
                started_at: now.toISOString(),
                output: { claim: parsed.session_nonce, billing: STREAM_BILLING_MEASURE, last_seconds: 0, last_frames: 0, last_report_at: now.toISOString() } as never,
              })
              .eq("id", job.id)
              .eq("kind", "stream")
              .eq("status", "queued")
              .gt("created_at", cutoff)
              .select("id");
            if (error) throw error;
            if (claimed && claimed.length === 1) return json({ claimed: true });
            return json({ claimed: false, reason: "session_already_used_or_expired" }, 409);
          }

          if (parsed.event === "progress") {
            if (!ownsClaim) return json({ ok: false, reason: "not_session_owner" }, 409);
            const { error } = await supabaseAdmin
              .from("processing_jobs")
              .update({
                output: {
                  ...progress,
                  last_seconds: Math.max(progress.last_seconds ?? 0, parsed.seconds),
                  last_frames: Math.max(progress.last_frames ?? 0, parsed.frames),
                  last_report_at: new Date().toISOString(),
                } as never,
              })
              .eq("id", job.id)
              .eq("status", "running");
            if (error) throw error;
            return json({ ok: true });
          }

          // final
          if (["completed", "failed", "cancelled"].includes(job.status)) return json({ ok: true, already: true });
          if (!ownsClaim) return json({ ok: false, reason: "not_session_owner" }, 409);
          const outcome = settlementFor(parsed.seconds, parsed.frames, Number(job.estimated_minutes), parsed.error ?? "No frames were processed");
          if (outcome.action === "refund") {
            const { error } = await supabaseAdmin.rpc("refund_job_credits", { _job_id: job.id, _reason: outcome.reason });
            if (error) throw error;
          } else {
            const { error } = await supabaseAdmin.rpc("settle_job_credits", {
              _job_id: job.id,
              _actual_seconds: outcome.seconds,
              _charge: outcome.charge,
              _output: {
                frames: outcome.frames,
                billing: STREAM_BILLING_MEASURE,
                processed_seconds: parsed.processed_seconds ?? null,
                error: parsed.error ?? null,
              } as never,
            });
            if (error) throw error;
          }
        } catch (e) {
          console.error("[gpu-stream-usage]", e);
          return new Response("Retry", { status: 500 });
        }

        // Any finished session is a good moment to release holds left by sessions that never reported.
        try {
          const { sweepStreamSessions } = await import("@/lib/stream-reconcile.server");
          await sweepStreamSessions(supabaseAdmin);
        } catch (e) {
          console.error("[gpu-stream-usage] sweep", e);
        }
        return json({ ok: true });
      },
    },
  },
});
