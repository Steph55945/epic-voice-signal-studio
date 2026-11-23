import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { sessionTransition, validateDeviceName } from "@/lib/streaming";
import { ObsWebSocketClient, obsAuthString, obsCloseMessage, validateObsTarget, type ObsEvent } from "@/lib/obs-websocket";

describe("streaming session", () => {
  it("never goes live without transformed output frames", () => {
    expect(sessionTransition("idle", "start", false)).toBe("awaiting-output");
    expect(sessionTransition("paused", "resume", false)).toBe("awaiting-output");
  });
  it("goes live only when output frames exist", () => expect(sessionTransition("idle", "start", true)).toBe("live"));
  it("pause and stop", () => {
    expect(sessionTransition("awaiting-output", "pause", false)).toBe("paused");
    expect(sessionTransition("paused", "stop", false)).toBe("stopped");
    expect(sessionTransition("idle", "stop", false)).toBe("idle");
  });
  it("validates virtual camera names", () => {
    expect(validateDeviceName("")).toBe("Give the virtual camera a name.");
    expect(validateDeviceName("a".repeat(33))).toBe("Device names can be up to 32 characters.");
    expect(validateDeviceName("Epic Yo Camera")).toBeNull();
  });
});

describe("OBS connection", () => {
  it("computes the obs-websocket auth string", async () => {
    const b64 = (s: string) => createHash("sha256").update(s).digest("base64");
    expect(await obsAuthString("pw", "salt", "chal")).toBe(b64(b64("pwsalt") + "chal"));
  });
  it("rejects bad host/port", () => {
    expect(validateObsTarget("local host", 4455)).not.toBeNull();
    expect(validateObsTarget("localhost", 70000)).not.toBeNull();
    expect(validateObsTarget("localhost", 4455)).toBeNull();
  });
  it("explains a wrong password", () => expect(obsCloseMessage(4009, true, true)).toMatch(/rejected the password/));

  class FakeSocket {
    static last: FakeSocket;
    sent: string[] = [];
    onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: ((e: { code: number }) => void) | null = null;
    constructor(public url: string) { FakeSocket.last = this; }
    send(d: string) { this.sent.push(d); }
    close() {}
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it("reports connected only after OBS confirms identification", async () => {
    const client = new ObsWebSocketClient(FakeSocket as unknown as typeof WebSocket);
    const seen: string[] = [];
    client.subscribe((e: ObsEvent) => { if (e.type === "status") seen.push(e.status); });
    client.connect({ host: "localhost", port: 4455 });
    const ws = FakeSocket.last;
    expect(ws.url).toBe("ws://localhost:4455");
    ws.onopen?.();
    expect(client.status).toBe("connecting");
    ws.onmessage?.({ data: JSON.stringify({ op: 0, d: { rpcVersion: 1 } }) });
    await flush();
    expect(JSON.parse(ws.sent[0]!).op).toBe(1);
    expect(client.status).toBe("connecting");
    ws.onmessage?.({ data: JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }) });
    expect(client.status).toBe("connected");
  });

  it("shows an error, not a connection, when OBS refuses", () => {
    const client = new ObsWebSocketClient(FakeSocket as unknown as typeof WebSocket);
    client.connect({ host: "localhost", port: 4455, password: "x" });
    FakeSocket.last.onclose?.({ code: 1006 });
    expect(client.status).toBe("error");
  });
});
