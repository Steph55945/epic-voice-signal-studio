// RunPod GPU Pod control for real-time streaming (server only).
// Docs: https://docs.runpod.io/api-reference/pods/POST/pods/podId/start (REST v1, Bearer API key).
// Starting a Pod is billed by RunPod, so only Super Admin server functions call startPod.
import { healthUrlFor, normalizeStreamUrl, podStatusFromRunpod, type GpuHealth, type GpuPodStatus, type GpuServerCheck } from "./gpu-pod";
import { GPU_STREAM_URL_PATTERN } from "./integration-settings";

export type PodConfig = { apiKey: string; podId: string; streamSecret: string; port: number; streamUrl: string };

/** Keys saved on the Admin page win over project secrets (integration-config.server.ts). */
export async function podConfig(): Promise<PodConfig | null> {
  const { integrationValues } = await import("./integration-config.server");
  const v = await integrationValues();
  const apiKey = v.RUNPOD_API_KEY;
  const podId = v.RUNPOD_POD_ID;
  const streamSecret = v.GPU_STREAM_SECRET;
  if (!apiKey || !podId || !streamSecret) return null;
  const port = Number(process.env["GPU_STREAM_PORT"] ?? 8765) || 8765;
  const configured = v.GPU_STREAM_URL?.trim();
  // Browsers connect here directly, so only an encrypted WebSocket URL ending in /ws is accepted.
  if (configured && !GPU_STREAM_URL_PATTERN.test(configured)) return null;
  const streamUrl = normalizeStreamUrl(configured || `wss://${podId}-${port}.proxy.runpod.net`);
  return { apiKey, podId, streamSecret, port, streamUrl };
}

const REST = "https://rest.runpod.io/v1";

async function call(cfg: PodConfig, method: "GET" | "POST", path: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${REST}${path}`, { method, headers: { Authorization: `Bearer ${cfg.apiKey}` } });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`RunPod ${method} ${path.split("/").slice(-1)[0]} failed (${res.status})`);
  return json;
}

export async function getPod(cfg: PodConfig): Promise<GpuPodStatus> {
  return podStatusFromRunpod(await call(cfg, "GET", `/pods/${encodeURIComponent(cfg.podId)}`));
}
export async function startPod(cfg: PodConfig): Promise<void> {
  await call(cfg, "POST", `/pods/${encodeURIComponent(cfg.podId)}/start`);
}
export async function stopPod(cfg: PodConfig): Promise<void> {
  await call(cfg, "POST", `/pods/${encodeURIComponent(cfg.podId)}/stop`);
}

/** Calls the stream server's /health endpoint through the RunPod proxy and reports exactly what happened. */
export async function streamServerHealth(cfg: PodConfig): Promise<GpuHealth> {
  const url = healthUrlFor(cfg.streamUrl);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return { ok: res.ok, url, status: res.status, error: res.ok ? null : `HTTP ${res.status}` };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "timed out after 8s" : e.message) : "network error";
    return { ok: false, url, status: null, error: msg.slice(0, 160) };
  }
}

export async function streamServerHealthy(cfg: PodConfig): Promise<boolean> {
  return (await streamServerHealth(cfg)).ok;
}

/** The single status check used by both the Admin page and Live Studio. */
export async function checkGpuServer(cfg: PodConfig): Promise<GpuServerCheck> {
  const [pod, health] = await Promise.all([
    getPod(cfg).then((p) => ({ p, err: null as string | null })).catch((e: unknown) => ({ p: null, err: e instanceof Error ? e.message : "RunPod API error" })),
    streamServerHealth(cfg),
  ]);
  const base: GpuPodStatus = pod.p ?? { state: "unknown", gpu: null, costPerHr: null, raw: null };
  return { ...base, health, streamUrl: cfg.streamUrl, podError: pod.err };
}
