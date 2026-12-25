import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { saveIntegrationInput, type IntegrationKey } from "./integration-settings";

/** Public: whether payments and GPU processing are live. Booleans only. */
export const getServiceStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { readFlag } = await import("./supabase-public.server");
  const { paystackSecret } = await import("./paystack.server");
  const { integrationValues } = await import("./integration-config.server");
  const { gpuReady, presenceOf } = await import("./integration-settings");
  const [payments, gpu, values] = await Promise.all([readFlag("payments_enabled"), readFlag("gpu_processing_enabled"), integrationValues()]);
  return {
    paymentsActive: payments && !!paystackSecret(),
    gpuActive: gpu && gpuReady(presenceOf(values)),
  };
});

const checkoutInput = z.object({
  packageId: z.string().uuid(),
  currency: z.enum(["NGN", "USD"]),
});

export type CheckoutResult =
  | { ok: true; authorizationUrl: string; reference: string }
  | { ok: false; reason: "payments_pending" | "currency_unavailable" | "package_unavailable" | "account_suspended" | "provider_error" };

/** Starts a Paystack checkout. Credits are only added later by the verified webhook. */
export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => checkoutInput.parse(input))
  .handler(async ({ data, context }): Promise<CheckoutResult> => {
    const { readFlag, publicOrigin } = await import("./supabase-public.server");
    const { paystackSecret, initializeTransaction } = await import("./paystack.server");

    const secret = paystackSecret();
    if (!secret || !(await readFlag("payments_enabled"))) return { ok: false, reason: "payments_pending" };

    const [{ data: profile }, { data: pkg }] = await Promise.all([
      context.supabase.from("profiles").select("email, status").eq("id", context.userId).maybeSingle(),
      context.supabase.from("pricing_packages").select("id, slug, credits, price_ngn_kobo, price_usd_cents, is_active").eq("id", data.packageId).maybeSingle(),
    ]);
    if (!profile || profile.status !== "active") return { ok: false, reason: "account_suspended" };
    if (!pkg || !pkg.is_active) return { ok: false, reason: "package_unavailable" };
    const amount = data.currency === "NGN" ? pkg.price_ngn_kobo : pkg.price_usd_cents;
    if (!amount) return { ok: false, reason: "currency_unavailable" };

    const email = profile.email ?? (context.claims as { email?: string }).email;
    if (!email) return { ok: false, reason: "account_suspended" };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reference = `EY-${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
    const { data: payment, error } = await supabaseAdmin
      .from("payments")
      .insert({ user_id: context.userId, package_id: pkg.id, reference, currency: data.currency, amount_minor: amount, credits: pkg.credits })
      .select("id")
      .single();
    if (error || !payment) {
      console.error("[checkout] could not record payment", error);
      return { ok: false, reason: "provider_error" };
    }

    try {
      const origin = publicOrigin(getRequest().url);
      const { authorizationUrl } = await initializeTransaction({
        secret,
        email,
        amountMinor: amount,
        currency: data.currency,
        reference,
        callbackUrl: `${origin}/payment-status?reference=${encodeURIComponent(reference)}`,
        metadata: { payment_id: payment.id, package: pkg.slug },
      });
      return { ok: true, authorizationUrl, reference };
    } catch (e) {
      console.error("[checkout]", e);
      await supabaseAdmin.rpc("mark_payment_failed", { _reference: reference, _status: "failed", _reason: "Could not start Paystack checkout" });
      return { ok: false, reason: "provider_error" };
    }
  });

/** Super Admin only: which integration keys are configured. Credentials are never returned, only IDs/URL. */
export const getIntegrationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error("not_authorized");
    const { integrationValues } = await import("./integration-config.server");
    const { presenceOf, VISIBLE_KEYS } = await import("./integration-settings");
    const values = await integrationValues();
    const has = presenceOf(values);
    const visible: Partial<Record<IntegrationKey, string>> = {};
    for (const k of VISIBLE_KEYS) if (values[k]) visible[k] = values[k];
    return {
      paystackSecret: !!process.env["PAYSTACK_SECRET_KEY"],
      publicAppUrl: !!process.env["PUBLIC_APP_URL"],
      storageReady: (process.env["INTEGRATIONS_ENCRYPTION_KEY"]?.length ?? 0) >= 32,
      has,
      visible,
    };
  });

export type SaveIntegrationResult = { ok: true; saved: IntegrationKey[] } | { ok: false; reason: "storage_unavailable" | "save_failed"; projectRef?: string; errorCode?: string };

/** Super Admin only: encrypts and stores GPU keys. Blank fields are not sent, so saved values are kept. */
export const saveIntegrationKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveIntegrationInput.parse(input))
  .handler(async ({ data, context }): Promise<SaveIntegrationResult> => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error("not_authorized");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { saveIntegrationValues } = await import("./integration-config.server");
    let saved: IntegrationKey[];
    try {
      saved = await saveIntegrationValues(supabaseAdmin, context.userId, data);
    } catch (e) {
      console.error("[integrations] save failed", e);
      const projectRef = process.env["SUPABASE_URL"]?.match(/^https?:\\/\\/([^.]+)/)?.[1];
      const errorCode = typeof e === "object" && e !== null && "code" in e && typeof e.code === "string" ? e.code : undefined;
      return {
        ok: false,
        reason: e instanceof Error && e.message === "storage_unavailable" ? "storage_unavailable" : "save_failed",
        ...(projectRef ? { projectRef } : {}),
        ...(errorCode ? { errorCode } : {}),
      };
    }

    // Audit logging is secondary: it must not make a successfully saved integration look failed.
    try {
      const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        action: "integrations.update",
        target_type: "integration",
        target_id: "runpod",
        details: { keys: saved },
      });
      if (auditError) console.error("[integrations] audit log failed after successful save", auditError);
    } catch (auditError) {
      console.error("[integrations] audit log failed after successful save", auditError);
    }
    return { ok: true, saved };
  });
