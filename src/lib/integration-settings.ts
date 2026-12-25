// GPU integration keys a Super Admin can save from the Admin page (client-safe rules only).
// Values are stored encrypted server-side (integration-config.server.ts); the browser only ever
// learns whether a key is saved, plus the non-secret IDs/URL shown as placeholders.
import { z } from "zod";

/** Browsers connect to the stream server directly, so only an encrypted WebSocket URL ending in /ws is allowed. */
export const GPU_STREAM_URL_PATTERN = /^wss:\/\/[A-Za-z0-9.-]+(:\d+)?(\/ws)?\/?$/;
/** The worker refuses secrets shorter than this (gpu-worker/stream_server.py). */
export const GPU_STREAM_SECRET_MIN = 32;

export const INTEGRATION_KEYS = [
  "RUNPOD_API_KEY",
  "RUNPOD_POD_ID",
  "GPU_STREAM_URL",
  "GPU_STREAM_SECRET",
  "RUNPOD_ENDPOINT_ID",
  "RUNPOD_WEBHOOK_SECRET",
  "JOYAI_WS_URL",
] as const;
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

/** Keys whose values may be shown back to a Super Admin (IDs and the public URL, never credentials). */
export const VISIBLE_KEYS: readonly IntegrationKey[] = ["RUNPOD_POD_ID", "GPU_STREAM_URL", "RUNPOD_ENDPOINT_ID", "JOYAI_WS_URL"];

const token = (min: number, max: number) => z.string().min(min).max(max).regex(/^\S+$/, "No spaces allowed");

export const integrationValueSchemas: Record<IntegrationKey, z.ZodType<string>> = {
  RUNPOD_API_KEY: token(10, 200),
  RUNPOD_POD_ID: z.string().regex(/^[A-Za-z0-9]{6,40}$/, "Letters and numbers only"),
  GPU_STREAM_URL: z.string().max(300).regex(GPU_STREAM_URL_PATTERN, "Must look like wss://<pod>-8765.proxy.runpod.net (with or without /ws)"),
  GPU_STREAM_SECRET: token(GPU_STREAM_SECRET_MIN, 256),
  RUNPOD_ENDPOINT_ID: z.string().regex(/^[A-Za-z0-9-]{4,64}$/, "Letters, numbers and dashes only"),
  RUNPOD_WEBHOOK_SECRET: token(16, 256),
  JOYAI_WS_URL: z.string().max(300).regex(/^wss:\/\/[A-Za-z0-9.-]+(:\\d+)?\/ws\/?$/, "Must be a secure WebSocket URL ending in /ws"),
};

/** Only the keys being changed are sent; blank fields mean "keep the saved value". */
export const saveIntegrationInput = z
  .object(Object.fromEntries(INTEGRATION_KEYS.map((k) => [k, integrationValueSchemas[k].optional()])) as Record<IntegrationKey, z.ZodOptional<z.ZodType<string>>>)
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Enter at least one value");
export type SaveIntegrationInput = Partial<Record<IntegrationKey, string>>;

export type IntegrationPresence = Record<IntegrationKey, boolean>;

/** Which keys have a value (saved on the Admin page or set as a project secret). */
export const presenceOf = (values: Partial<Record<IntegrationKey, string | null>>): IntegrationPresence =>
  Object.fromEntries(INTEGRATION_KEYS.map((k) => [k, !!values[k]])) as IntegrationPresence;

/** Batch GPU jobs (RunPod serverless) need the API key, endpoint ID and webhook secret. */
export const serverlessReady = (has: IntegrationPresence) => has.RUNPOD_API_KEY && has.RUNPOD_ENDPOINT_ID && has.RUNPOD_WEBHOOK_SECRET;
/** Live sessions (RunPod Pod) need the API key, Pod ID and the shared stream secret. */
export const podReady = (has: IntegrationPresence) => has.RUNPOD_API_KEY && has.RUNPOD_POD_ID && has.GPU_STREAM_SECRET;
/** GPU processing may be switched on once either kind of GPU work is fully configured. */
export const gpuReady = (has: IntegrationPresence) => serverlessReady(has) || podReady(has);

/** Trims values and drops blanks, so empty fields keep what is already saved. */
export function changedValues(form: Partial<Record<IntegrationKey, string>>): SaveIntegrationInput {
  const out: SaveIntegrationInput = {};
  for (const k of INTEGRATION_KEYS) {
    const v = form[k]?.trim();
    if (v) out[k] = v;
  }
  return out;
}
