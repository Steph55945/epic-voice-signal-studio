// Interprets RunPod Pod state. A Pod reported "RUNNING" only means the machine is on; the stream
// server must also answer its health check before Epic Yo treats real-time processing as available.

export type GpuPodState = "stopped" | "starting" | "running" | "stopping" | "unknown";
export type GpuPodStatus = { state: GpuPodState; gpu: string | null; costPerHr: number | null; raw: string | null };

export function podStatusFromRunpod(json: Record<string, unknown>): GpuPodStatus {
  const desired = typeof json["desiredStatus"] === "string" ? (json["desiredStatus"] as string) : null;
  const runtime = json["runtime"];
  const hasRuntime = !!runtime && typeof runtime === "object";
  const gpuObj = json["gpu"] as { displayName?: unknown } | undefined;
  const gpu = typeof gpuObj?.displayName === "string" ? gpuObj.displayName : null;
  const cost = typeof json["costPerHr"] === "number" ? (json["costPerHr"] as number) : null;
  let state: GpuPodState = "unknown";
  if (desired === "RUNNING") state = hasRuntime ? "running" : "starting";
  else if (desired === "EXITED" || desired === "TERMINATED") state = hasRuntime ? "stopping" : "stopped";
  return { state, gpu, costPerHr: cost, raw: desired };
}

/** Upper bound for one real-time session, matching the credit hold taken when it starts. */
export function streamMaxSeconds(estimatedMinutes: number): number {
  return Math.max(60, Math.round(estimatedMinutes * 60));
}

/** Accepts the stream URL with or without /ws and returns the WebSocket session address (always ending in /ws). */
export function normalizeStreamUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\/ws$/, "") + "/ws";
}

/** The worker's readiness endpoint that sits next to the WebSocket: wss://host/ws -> https://host/health. */
export function healthUrlFor(streamUrl: string): string {
  return normalizeStreamUrl(streamUrl).replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/ws$/, "/health");
}

export type GpuHealth = { ok: boolean; url: string; status: number | null; error: string | null };
export type GpuServerCheck = GpuPodStatus & { health: GpuHealth; streamUrl: string; podError: string | null };

/** One rule for Admin and Studio: the server is usable when its /health answers OK, whatever RunPod's API reports. */
export function gpuServerUsable(check: Pick<GpuServerCheck, "health">): boolean {
  return check.health.ok;
}

/** Plain-language reason shown when the server isn't usable. */
export function gpuOfflineDetail(check: GpuServerCheck): string {
  const h = check.health;
  const why = h.status !== null ? `answered ${h.status}` : h.error ?? "did not answer";
  const pod = check.podError ? ` RunPod API: ${check.podError}.` : ` Pod state: ${check.state}.`;
  return `GPU health check ${h.url} ${why}.${pod}`;
}
