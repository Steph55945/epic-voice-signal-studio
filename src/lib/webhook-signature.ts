// Web Crypto helpers for verifying webhook callers (works in the server runtime and tests).

export async function hmacSha512Hex(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Paystack signs the raw body with HMAC-SHA512 using the secret key (x-paystack-signature). */
export async function verifyPaystackSignature(secret: string | undefined, rawBody: string, signature: string | null): Promise<boolean> {
  if (!secret || !signature) return false;
  const expected = await hmacSha512Hex(secret, rawBody);
  return timingSafeEqualString(expected, signature.trim().toLowerCase());
}
