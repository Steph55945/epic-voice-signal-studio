// Billing rules for real-time GPU sessions, shared by the usage webhook, reconciliation and tests.
// The GPU worker (gpu-worker/stream_server.py) must use the same measure and timings.
import { creditsForSeconds } from "./credits";
import { streamMaxSeconds } from "./gpu-pod";

/**
 * What a session is charged for: wall-clock seconds from the worker's "ready" message until the session
 * ends (elapsed connected time), capped by the credit hold. Sessions that produce no transformed frames
 * are refunded. The worker sends this value with every report; a different value is rejected, so the
 * measure can never change silently on one side only.
 */
export const STREAM_BILLING_MEASURE = "elapsed_connected";

/** Session tokens can be used to open a session for this long (see startStreamSession). */
export const STREAM_TOKEN_TTL_SECONDS = 120;
/** A session must be claimed by the worker within this long after it was created. */
export const STREAM_CLAIM_WINDOW_SECONDS = 300;
/** Unclaimed sessions older than this are refunded (strictly after the claim window, so they never race). */
export const STREAM_UNCLAIMED_EXPIRY_SECONDS = 360;
/** The worker sends a signed progress report this often while a session runs. */
export const STREAM_HEARTBEAT_SECONDS = 30;
/** A running session with no report for this long is treated as disconnected and settled. */
export const STREAM_STALE_REPORT_SECONDS = 300;
/** Extra time after the hard session limit for the final report to arrive. */
export const STREAM_FINAL_REPORT_GRACE_SECONDS = 600;

/**
 * Super Admins are never charged or held (reserve_job_credits marks their jobs unlimited), so their sessions
 * don't depend on a chosen length. They still get a long safety stop, so a forgotten session can't keep a
 * paid GPU busy forever; they can start a new session right away.
 */
export const SUPER_ADMIN_STREAM_MAX_MINUTES = 24 * 60;
/** Longest session any usage report may describe (Super Admin limit plus the final-report grace). */
export const STREAM_MAX_REPORT_SECONDS = SUPER_ADMIN_STREAM_MAX_MINUTES * 60 + STREAM_FINAL_REPORT_GRACE_SECONDS;

/** Session length the server uses: what the person chose, or the Super Admin limit (they pay nothing). */
export function streamSessionMinutes(isSuperAdmin: boolean, requestedMinutes: number): number {
  return isSuperAdmin ? SUPER_ADMIN_STREAM_MAX_MINUTES : requestedMinutes;
}

/** Random per-connection id the worker generates and sends with every report. */
export const SESSION_NONCE_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

/** Progress kept in processing_jobs.output while a stream job runs. */
export type StreamProgress = {
  claim: string;
  billing: string;
  last_seconds: number;
  last_frames: number;
  last_report_at: string;
};

export function readProgress(output: unknown): Partial<StreamProgress> {
  if (!output || typeof output !== "object" || Array.isArray(output)) return {};
  const o = output as Record<string, unknown>;
  return {
    ...(typeof o["claim"] === "string" ? { claim: o["claim"] } : {}),
    ...(typeof o["billing"] === "string" ? { billing: o["billing"] } : {}),
    ...(typeof o["last_seconds"] === "number" ? { last_seconds: o["last_seconds"] } : {}),
    ...(typeof o["last_frames"] === "number" ? { last_frames: o["last_frames"] } : {}),
    ...(typeof o["last_report_at"] === "string" ? { last_report_at: o["last_report_at"] } : {}),
  };
}

/** A queued session may still be claimed (opened on the GPU) only inside the claim window. */
export function claimAllowed(createdAt: string, nowMs: number): boolean {
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && nowMs - created < STREAM_CLAIM_WINDOW_SECONDS * 1000;
}

/** Seconds that may be charged: never more than the time the credit hold covered. */
export function billableSeconds(reportedSeconds: number, estimatedMinutes: number): number {
  if (!Number.isFinite(reportedSeconds) || reportedSeconds <= 0) return 0;
  return Math.min(reportedSeconds, estimatedMinutes * 60);
}

export type StreamSettlement =
  | { action: "refund"; reason: string }
  | { action: "settle"; seconds: number; charge: number; frames: number };

/** Turns reported usage into a refund (nothing transformed) or a settlement at the standard rate. */
export function settlementFor(reportedSeconds: number, frames: number, estimatedMinutes: number, refundReason: string): StreamSettlement {
  const seconds = billableSeconds(reportedSeconds, estimatedMinutes);
  if (frames <= 0 || seconds <= 0) return { action: "refund", reason: refundReason };
  return { action: "settle", seconds, charge: creditsForSeconds(seconds), frames };
}

export type StreamJobRow = {
  id: string;
  status: string;
  created_at: string;
  started_at: string | null;
  estimated_minutes: number | string;
  output: unknown;
};

export type ReconcileDecision = { action: "none" } | StreamSettlement;

/**
 * Releases holds that would otherwise stay locked: sessions that never connected are refunded, and
 * sessions that stopped reporting (worker crash, lost network) are settled from their last signed report.
 */
export function reconcileDecision(job: StreamJobRow, nowMs: number): ReconcileDecision {
  const created = Date.parse(job.created_at);
  if (job.status === "queued") {
    if (Number.isFinite(created) && nowMs - created >= STREAM_UNCLAIMED_EXPIRY_SECONDS * 1000) {
      return { action: "refund", reason: "Session never connected to the GPU server" };
    }
    return { action: "none" };
  }
  if (job.status !== "running") return { action: "none" };
  const estimated = Number(job.estimated_minutes);
  const progress = readProgress(job.output);
  const started = Date.parse(job.started_at ?? job.created_at);
  const lastReport = progress.last_report_at ? Date.parse(progress.last_report_at) : started;
  const hardEnd = started + (streamMaxSeconds(estimated) + STREAM_FINAL_REPORT_GRACE_SECONDS) * 1000;
  const stale = Number.isFinite(lastReport) && nowMs - lastReport >= STREAM_STALE_REPORT_SECONDS * 1000;
  if (!stale && !(Number.isFinite(hardEnd) && nowMs >= hardEnd)) return { action: "none" };
  return settlementFor(progress.last_seconds ?? 0, progress.last_frames ?? 0, estimated, "GPU session ended without a usage report");
}
