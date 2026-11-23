// Publishable-key Supabase client for public reads from server code (RLS applies as anon).
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export function createPublicServerClient() {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export async function readFlag(key: "payments_enabled" | "gpu_processing_enabled"): Promise<boolean> {
  const { data } = await createPublicServerClient().from("app_settings").select("value").eq("key", key).maybeSingle();
  return data?.value === true;
}

/** Public origin used for payment callbacks and GPU webhooks. */
export function publicOrigin(requestUrl: string): string {
  const configured = process.env["PUBLIC_APP_URL"];
  return (configured || new URL(requestUrl).origin).replace(/\/$/, "");
}
