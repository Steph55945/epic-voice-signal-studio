// Paystack API helpers (server only). Docs: https://paystack.com/docs/api/transaction/
const BASE = "https://api.paystack.co";

export function paystackSecret(): string | null {
  return process.env["PAYSTACK_SECRET_KEY"] || null;
}

type InitInput = {
  secret: string;
  email: string;
  amountMinor: number;
  currency: "NGN" | "USD";
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
};

export async function initializeTransaction(i: InitInput): Promise<{ authorizationUrl: string }> {
  const res = await fetch(`${BASE}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${i.secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: i.email,
      amount: i.amountMinor,
      currency: i.currency,
      reference: i.reference,
      callback_url: i.callbackUrl,
      metadata: i.metadata,
    }),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: { authorization_url?: string } } | null;
  if (!res.ok || !json?.status || !json.data?.authorization_url) {
    throw new Error(`Paystack initialize failed (${res.status}): ${json?.message ?? "no message"}`);
  }
  return { authorizationUrl: json.data.authorization_url };
}

export type VerifiedTransaction = { status: string; amount: number; currency: string; id: string; channel: string | null; reference: string };

/** Asks Paystack directly for the transaction's real state. */
export async function verifyTransaction(secret: string, reference: string): Promise<VerifiedTransaction> {
  const res = await fetch(`${BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const json = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: { status?: string; amount?: number; currency?: string; id?: number | string; channel?: string; reference?: string };
  } | null;
  if (!res.ok || !json?.status || !json.data) {
    throw new Error(`Paystack verify failed (${res.status}): ${json?.message ?? "no message"}`);
  }
  const d = json.data;
  return {
    status: String(d.status ?? ""),
    amount: Number(d.amount ?? 0),
    currency: String(d.currency ?? ""),
    id: String(d.id ?? ""),
    channel: d.channel ?? null,
    reference: String(d.reference ?? reference),
  };
}
