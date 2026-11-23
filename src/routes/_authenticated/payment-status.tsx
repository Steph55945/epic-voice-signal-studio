import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { StudioShell } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { formatMoney, type Currency } from "@/lib/credits";

export const Route = createFileRoute("/_authenticated/payment-status")({
  validateSearch: z.object({ reference: z.string().max(100).optional(), trxref: z.string().max(100).optional() }),
  head: () => ({
    meta: [
      { title: "Payment status — Epic Yo" },
      { name: "description", content: "Check whether your Epic Yo credit purchase has been confirmed." },
      { property: "og:title", content: "Payment status — Epic Yo" },
      { property: "og:description", content: "Epic Yo payment confirmation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PaymentStatusPage,
});

// Shows the payment as recorded by the backend. Credits are added only by the verified Paystack webhook.
function PaymentStatusPage() {
  const search = Route.useSearch();
  const reference = search.reference ?? search.trxref ?? "";
  const { data, isLoading } = useQuery({
    queryKey: ["payment", reference],
    enabled: !!reference,
    queryFn: async () => {
      const { data, error } = await supabase.from("payments").select("status, credits, amount_minor, currency, created_at").eq("reference", reference).maybeSingle();
      if (error) throw error;
      return data;
    },
    refetchInterval: (q) => (q.state.data?.status === "pending" && Date.now() - new Date(q.state.data.created_at).getTime() < 15 * 60_000 ? 3000 : false),
  });

  const state = !reference || (!isLoading && !data) ? "missing" : isLoading ? "loading" : data!.status;

  return (
    <StudioShell header={<h1 className="text-base font-semibold md:text-lg">Payment status</h1>}>
      <div className="mx-auto max-w-md p-4 md:p-6">
        <div className="surface space-y-4 p-6 text-center">
          {state === "loading" && <Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" />}
          {state === "pending" && <><Clock className="mx-auto h-8 w-8 text-warning" /><p className="font-semibold">Waiting for Paystack to confirm</p><p className="text-xs text-muted-foreground">This page updates automatically. Credits are added as soon as Paystack confirms the payment.</p></>}
          {state === "success" && data && <><CheckCircle2 className="mx-auto h-8 w-8 text-success" /><p className="font-semibold">{data.credits.toLocaleString()} credits added</p><p className="text-xs text-muted-foreground">Paid {formatMoney(data.amount_minor, data.currency as Currency)}.</p></>}
          {(state === "failed" || state === "abandoned") && <><XCircle className="mx-auto h-8 w-8 text-destructive" /><p className="font-semibold">Payment not completed</p><p className="text-xs text-muted-foreground">No credits were added and you weren't charged by Epic Yo.</p></>}
          {state === "missing" && <p className="text-sm text-muted-foreground">We couldn't find this payment on your account.</p>}
          <Button asChild variant="outline" size="sm"><Link to="/account">Back to account</Link></Button>
        </div>
      </div>
    </StudioShell>
  );
}
