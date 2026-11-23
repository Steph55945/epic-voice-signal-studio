// Signed tokens and request signatures shared by Epic Yo and the GPU worker (gpu-worker/session_token.py).
// Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256(secret, payloadPart)).
// Pure Web Crypto so it runs in the server runtime and tests; never sign in the browser.

export type StreamSessionClaims = {
  v: 1;
  /** processing_jobs.id of the "stream" job that holds the credits. */
  job: string;
  /** Supabase user id. */
  sub: string;
  /** Expiry for opening the session (unix seconds). */
  exp: number;
  /** Hard limit on processed seconds, covered by the credit hold. */
  max: number;
  quality: "low" | "standard" | "high";
};

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function signStreamToken(secret: string, claims: StreamSessionClaims): Promise<string> {
  if (secret.length < 32) throw new Error("GPU stream secret must be at least 32 characters");
  const payload = b64url(enc.encode(JSON.stringify(claims)));
  return `${payload}.${b64url(await hmac(secret, payload))}`;
}

export async function verifyStreamToken(secret: string, token: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<StreamSessionClaims | null> {
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  let given: Uint8Array;
  try { given = fromB64url(sig); } catch { return null; }
  if (!sameBytes(await hmac(secret, payload), given)) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as StreamSessionClaims;
    if (claims.v !== 1 || typeof claims.exp !== "number" || claims.exp < nowSeconds) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Signature the worker sends with usage reports: hex HMAC-SHA256 over `${timestamp}.${rawBody}`. */
export async function signUsageReport(secret: string, timestamp: string, rawBody: string): Promise<string> {
  return Array.from(await hmac(secret, `${timestamp}.${rawBody}`), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const USAGE_REPORT_MAX_SKEW_SECONDS = 300;

export async function verifyUsageReport(
  secret: string | undefined,
  timestamp: string | null,
  rawBody: string,
  signature: string | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!secret || !timestamp || !signature || !/^\d{9,11}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > USAGE_REPORT_MAX_SKEW_SECONDS) return false;
  const expected = await signUsageReport(secret, timestamp, rawBody);
  const got = signature.trim().toLowerCase();
  if (expected.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
