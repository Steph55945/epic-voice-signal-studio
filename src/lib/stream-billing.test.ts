import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STREAM_BILLING_MEASURE, STREAM_HEARTBEAT_SECONDS, STREAM_MAX_REPORT_SECONDS, billableSeconds, streamSessionMinutes, claimAllowed, reconcileDecision, settlementFor, type StreamJobRow,
} from "./stream-billing";

const T0 = Date.parse("2026-11-21T10:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const job = (patch: Partial<StreamJobRow>): StreamJobRow => ({ id: "j", status: "queued", created_at: iso(T0), started_at: null, estimated_minutes: 10, output: null, ...patch });

describe("real-time session claims", () => {
  it("allows a claim within 5 minutes of creating the session", () => {
    expect(claimAllowed(iso(T0), T0 + 299_000)).toBe(true);
  });
  it("refuses a claim 5 minutes or more after creating the session", () => {
    expect(claimAllowed(iso(T0), T0 + 300_000)).toBe(false);
  });
});

describe("real-time session charges", () => {
  it("charges 2 credits per started second of connected time", () => {
    expect(settlementFor(61, 100, 10, "x")).toEqual({ action: "settle", seconds: 61, charge: 122, frames: 100 });
  });
  it("never charges beyond the minutes the hold covered", () => {
    expect(billableSeconds(900, 10)).toBe(600);
  });
  it("refunds a session that produced no transformed frames", () => {
    expect(settlementFor(120, 0, 10, "No frames were processed")).toEqual({ action: "refund", reason: "No frames were processed" });
  });
});

describe("Super Admin sessions", () => {
  it("gives Super Admins a 24-hour session whatever length was picked", () => {
    expect(streamSessionMinutes(true, 10)).toBe(1440);
  });
  it("keeps the chosen length for everyone else", () => {
    expect(streamSessionMinutes(false, 10)).toBe(10);
  });
  it("accepts usage reports for a full 24-hour session", () => {
    expect(STREAM_MAX_REPORT_SECONDS).toBeGreaterThanOrEqual(86_400);
  });
});

describe("stale session reconciliation", () => {
  it("leaves a fresh unclaimed session alone", () => {
    expect(reconcileDecision(job({}), T0 + 300_000).action).toBe("none");
  });
  it("refunds a session that never connected after 6 minutes", () => {
    expect(reconcileDecision(job({}), T0 + 360_000)).toEqual({ action: "refund", reason: "Session never connected to the GPU server" });
  });
  it("leaves a running session with a recent report alone", () => {
    const running = job({ status: "running", started_at: iso(T0), output: { claim: "n", last_seconds: 60, last_frames: 900, last_report_at: iso(T0 + 60_000) } });
    expect(reconcileDecision(running, T0 + 120_000).action).toBe("none");
  });
  it("settles a session silent for 5 minutes from its last signed report", () => {
    const running = job({ status: "running", started_at: iso(T0), output: { claim: "n", last_seconds: 90, last_frames: 1500, last_report_at: iso(T0 + 90_000) } });
    expect(reconcileDecision(running, T0 + 390_000)).toEqual({ action: "settle", seconds: 90, charge: 180, frames: 1500 });
  });
  it("refunds a silent session that never returned a transformed frame", () => {
    const running = job({ status: "running", started_at: iso(T0), output: { claim: "n", last_seconds: 0, last_frames: 0, last_report_at: iso(T0) } });
    expect(reconcileDecision(running, T0 + 300_000).action).toBe("refund");
  });
  it("ignores sessions that are already settled", () => {
    expect(reconcileDecision(job({ status: "completed" }), T0 + 86_400_000).action).toBe("none");
  });
});

describe("worker and app agree on billing", () => {
  const worker = readFileSync(resolve(__dirname, "../../gpu-worker/stream_server.py"), "utf8");
  it("uses the same billing measure", () => {
    expect(worker).toContain(`BILLING_MEASURE = "${STREAM_BILLING_MEASURE}"`);
  });
  it("uses the same heartbeat interval", () => {
    expect(worker).toContain(`HEARTBEAT_SECONDS = ${STREAM_HEARTBEAT_SECONDS}`);
  });
});
