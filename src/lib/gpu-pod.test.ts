import { describe, expect, it } from "vitest";
import { podStatusFromRunpod, streamMaxSeconds } from "./gpu-pod";

describe("RunPod Pod status", () => {
  it("is running only when RunPod reports a live runtime", () => {
    expect(podStatusFromRunpod({ desiredStatus: "RUNNING", runtime: { uptimeInSeconds: 5 } }).state).toBe("running");
    expect(podStatusFromRunpod({ desiredStatus: "RUNNING", runtime: null }).state).toBe("starting");
  });
  it("is stopped when exited", () => {
    expect(podStatusFromRunpod({ desiredStatus: "EXITED" }).state).toBe("stopped");
  });
  it("is unknown for unexpected replies", () => {
    expect(podStatusFromRunpod({}).state).toBe("unknown");
  });
});

describe("live session time limit", () => {
  it("matches the minutes the credits were held for", () => {
    expect(streamMaxSeconds(10)).toBe(600);
  });
});

import { gpuServerUsable as usable2, healthUrlFor as hu2, normalizeStreamUrl as nsu2 } from "./gpu-pod";
describe("shared GPU server check", () => {
  it("accepts the stream URL without /ws", () => {
    expect(nsu2("wss://0k7cs4gdpm57fe-8765.proxy.runpod.net")).toBe("wss://0k7cs4gdpm57fe-8765.proxy.runpod.net/ws");
    expect(nsu2("wss://0k7cs4gdpm57fe-8765.proxy.runpod.net/ws/")).toBe("wss://0k7cs4gdpm57fe-8765.proxy.runpod.net/ws");
  });
  it("derives the health URL from the stream URL", () => {
    expect(hu2("wss://0k7cs4gdpm57fe-8765.proxy.runpod.net")).toBe("https://0k7cs4gdpm57fe-8765.proxy.runpod.net/health");
  });
  it("treats an OK /health as usable even if RunPod's API state is unknown", () => {
    expect(usable2({ health: { ok: true, url: "", status: 200, error: null } })).toBe(true);
    expect(usable2({ health: { ok: false, url: "", status: 502, error: "HTTP 502" } })).toBe(false);
  });
});
