import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { verifyPaystackSignature } from "@/lib/webhook-signature";

const eventSchema = z.object({
  event: z.string().max(100),
  data: z.object({ reference: z.string().min(1).max(100) }).passthrough(),
});

// Paystack → Epic Yo. Credits are allocated only after the signature AND a direct
// verification call to Paystack both confirm the payment.
export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["PAYSTACK_SECRET_KEY"];
        if (!secret) return new Response("Payments not configured", { status: 503 });

        const raw = await request.text();
        if (raw.length > 100_000) return new Response("Payload too large", { status: 413 });
        const valid = await verifyPaystackSignature(secret, raw, request.headers.get("x-paystack-signature"));
        if (!valid) return new Response("Invalid signature", { status: 401 });

        let parsed: z.infer<typeof eventSchema>;
        try {
          parsed = eventSchema.parse(JSON.parse(raw));
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { verifyTransaction } = await import("@/lib/paystack.server");
        const reference = parsed.data.reference;

        try {
          if (parsed.event === "charge.success") {
            const tx = await verifyTransaction(secret, reference);
            if (tx.status !== "success") return new Response("ok");
            const { error } = await supabaseAdmin.rpc("allocate_payment_credits", {
              _reference: reference,
              _amount_minor: tx.amount,
              _currency: tx.currency,
              _provider_tx_id: tx.id,
              _channel: tx.channel ?? "",
            });
            if (error) {
              if (error.message.includes("payment_not_found")) return new Response("ok");
              console.error("[paystack-webhook] allocate failed", error);
              return new Response("Retry", { status: 500 });
            }
          } else if (parsed.event === "charge.failed") {
            await supabaseAdmin.rpc("mark_payment_failed", { _reference: reference, _status: "failed", _reason: "Paystack reported a failed charge" });
          }
        } catch (e) {
          console.error("[paystack-webhook]", e);
          return new Response("Retry", { status: 500 });
        }
        return new Response("ok");
      },
    },
  },
});
