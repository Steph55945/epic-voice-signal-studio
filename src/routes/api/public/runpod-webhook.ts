import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { timingSafeEqualString } from "@/lib/webhook-signature";

const bodySchema = z.object({ id: z.string().min(1).max(200) }).passthrough();

// RunPod → Epic Yo job callback. The caller is verified with a secret token, and the
// job's real state is re-read from RunPod's API rather than trusted from the body.
export const Route = createFileRoute("/api/public/runpod-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { runpodConfig, getRunpodJob, applyRunpodStatus } = await import("@/lib/runpod.server");
        const cfg = await runpodConfig();
        if (!cfg) return new Response("GPU not configured", { status: 503 });

        const url = new URL(request.url);
        const token = url.searchParams.get("token") ?? "";
        const jobId = url.searchParams.get("job") ?? "";
        if (!timingSafeEqualString(token, cfg.webhookSecret)) return new Response("Unauthorized", { status: 401 });
        if (!z.string().uuid().safeParse(jobId).success) return new Response("Bad job", { status: 400 });

        const body = bodySchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return new Response("Bad payload", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: job } = await supabaseAdmin.from("processing_jobs").select("id, provider_job_id").eq("id", jobId).maybeSingle();
        if (!job || job.provider_job_id !== body.data.id) return new Response("Unknown job", { status: 404 });

        try {
          await applyRunpodStatus(supabaseAdmin, job.id, await getRunpodJob(cfg, body.data.id));
        } catch (e) {
          console.error("[runpod-webhook]", e);
          return new Response("Retry", { status: 500 });
        }
        return new Response("ok");
      },
    },
  },
});
