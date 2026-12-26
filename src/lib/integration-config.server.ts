// Server-only: resolves GPU integration keys. A value saved by a Super Admin (encrypted with
// INTEGRATIONS_ENCRYPTION_KEY in public.integration_secrets, service_role only) wins over the
// project secret of the same name, so keys can be added or rotated from the Admin page.
import { INTEGRATION_KEYS, type IntegrationKey } from "./integration-settings";

type AdminClient = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

const CACHE_MS = 15_000;
let cache: { at: number; values: Partial<Record<IntegrationKey, string>> } | null = null;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(): Promise<CryptoKey | null> {
  const secret = process.env["INTEGRATIONS_ENCRYPTION_KEY"];
  if (!secret || secret.length < 32) return null;
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encrypt(key: CryptoKey, name: string, value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // The key name is bound as associated data so a ciphertext can't be moved to another key.
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(name) }, key, new TextEncoder().encode(value));
  return `v1:${b64(iv)}:${b64(new Uint8Array(ct))}`;
}

async function decrypt(key: CryptoKey, name: string, payload: string): Promise<string | null> {
  const [v, iv, ct] = payload.split(":");
  if (v !== "v1" || !iv || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: new TextEncoder().encode(name) }, key, unb64(ct));
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

async function loadSaved(): Promise<Partial<Record<IntegrationKey, string>>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.values;
  const values: Partial<Record<IntegrationKey, string>> = {};
  try {
    const key = await aesKey();
    if (key) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin.from("integration_secrets").select("name, ciphertext");
      if (error) throw error;
      for (const row of data ?? []) {
        if (!(INTEGRATION_KEYS as readonly string[]).includes(row.name)) continue;
        const v = await decrypt(key, row.name, row.ciphertext);
        if (v) values[row.name as IntegrationKey] = v;
        else console.error(`[integrations] could not decrypt ${row.name}`);
      }
    }
  } catch (e) {
    console.error("[integrations] load failed", e);
  }
  cache = { at: Date.now(), values };
  return values;
}

/** Saved value first, then the project secret; null when neither is set. */
export async function integrationValue(name: IntegrationKey): Promise<string | null> {
  const saved = (await loadSaved())[name];
  return saved || process.env[name] || null;
}

export async function integrationValues(): Promise<Record<IntegrationKey, string | null>> {
  const saved = await loadSaved();
  return Object.fromEntries(INTEGRATION_KEYS.map((k) => [k, saved[k] || process.env[k] || null])) as Record<IntegrationKey, string | null>;
}

/** Encrypts and upserts the given keys. Callers must have verified the Super Admin first. */
export async function saveIntegrationValues(admin: AdminClient, actorId: string, values: Partial<Record<IntegrationKey, string | undefined>>): Promise<IntegrationKey[]> {
  const key = await aesKey();
  if (!key) throw new Error("storage_unavailable");
  // If a value exactly matches a project secret, keep it in the runtime secret store
  // instead of attempting a duplicate database write. This also lets JOYAI_WS_URL work
  // while an older production CHECK constraint is waiting for its migration.
  const requested = INTEGRATION_KEYS.filter((k) => values[k]);
  const names = requested.filter((k) => values[k] !== process.env[k]);
  const rows = await Promise.all(names.map(async (name) => ({
    name,
    ciphertext: await encrypt(key, name, values[name]!),
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  })));
  if (rows.length > 0) {
    const { error } = await admin.from("integration_secrets").upsert(rows, { onConflict: "name" });
    if (error) throw error;
  }
  cache = null;
  return requested;
}
