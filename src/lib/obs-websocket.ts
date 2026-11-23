/**
 * Minimal obs-websocket v5 client (built into OBS Studio 28+).
 * Status becomes "connected" only after OBS replies "Identified" — never before.
 * Docs: https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md
 */
export type ObsStatus = "disconnected" | "connecting" | "authenticating" | "connected" | "error";

export interface ObsStats {
  activeFps: number; averageFrameRenderTime: number; cpuUsage: number;
  renderSkippedFrames: number; renderTotalFrames: number; outputSkippedFrames: number; outputTotalFrames: number;
}
export interface ObsStreamStatus { outputActive: boolean; outputReconnecting: boolean; outputCongestion: number; outputSkippedFrames: number; outputTotalFrames: number; outputTimecode?: string }
export interface ObsVideoSettings { baseWidth: number; baseHeight: number; outputWidth: number; outputHeight: number; fpsNumerator: number; fpsDenominator: number }
export interface ObsVersion { obsVersion: string; obsWebSocketVersion: string; platformDescription?: string }

export type ObsEvent =
  | { type: "status"; status: ObsStatus; error?: string | undefined }
  | { type: "event"; eventType: string; data: Record<string, unknown> };

export interface ObsConnectOptions { host: string; port: number; password?: string | undefined }

const OP = { Hello: 0, Identify: 1, Identified: 2, Event: 5, Request: 6, RequestResponse: 7 } as const;
/** General (1) + Outputs (64) event subscriptions. */
const EVENT_SUBS = 1 | 64;

async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let bin = "";
  new Uint8Array(digest).forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
/** obs-websocket auth: base64(sha256(base64(sha256(password + salt)) + challenge)). */
export async function obsAuthString(password: string, salt: string, challenge: string): Promise<string> {
  return sha256Base64((await sha256Base64(password + salt)) + challenge);
}

/** Turns WebSocket close codes into plain guidance. */
export function obsCloseMessage(code: number, hadPassword: boolean, everOpened: boolean): string {
  if (code === 4009) return hadPassword ? "OBS rejected the password. Copy it again from Tools → WebSocket Server Settings → Show Connect Info." : "OBS requires a password. Enter the server password from Tools → WebSocket Server Settings.";
  if (code === 4010) return "This OBS WebSocket version isn't supported. Update OBS Studio to version 28 or newer.";
  if (code === 4011) return "OBS ended the session. Reconnect to continue.";
  if (!everOpened) return "Couldn't reach OBS. Make sure OBS Studio is open, the WebSocket server is enabled (Tools → WebSocket Server Settings) and the port matches. Your browser may also block local connections — allow them if asked.";
  return "The connection to OBS was lost. Check that OBS is still open, then reconnect.";
}

export function validateObsTarget(host: string, port: number): string | null {
  if (!/^[a-z0-9.-]+$/i.test(host.trim())) return "Enter a host name such as localhost or 127.0.0.1.";
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "Enter a port between 1 and 65535 (OBS uses 4455 by default).";
  return null;
}

interface ObsMessageData {
  authentication?: { challenge: string; salt: string };
  eventType?: string; eventData?: Record<string, unknown>;
  requestId?: string; requestType?: string;
  requestStatus?: { result: boolean; code: number; comment?: string };
  responseData?: Record<string, unknown>;
}
type Pending = { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };
type SocketCtor = new (url: string) => WebSocket;

export class ObsWebSocketClient {
  status: ObsStatus = "disconnected";
  private ws: WebSocket | null = null;
  private listeners = new Set<(e: ObsEvent) => void>();
  private pending = new Map<string, Pending>();
  private seq = 0;
  constructor(private Socket: SocketCtor = WebSocket) {}

  subscribe(listener: (e: ObsEvent) => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private emit(e: ObsEvent) { this.listeners.forEach((l) => l(e)); }
  private setStatus(status: ObsStatus, error?: string) { this.status = status; this.emit({ type: "status", status, error }); }

  connect({ host, port, password }: ObsConnectOptions) {
    this.disconnect(true);
    const invalid = validateObsTarget(host, port);
    if (invalid) { this.setStatus("error", invalid); return; }
    this.setStatus("connecting");
    let opened = false;
    let ws: WebSocket;
    try { ws = new this.Socket(`ws://${host.trim()}:${port}`); } catch { this.setStatus("error", "Your browser blocked the connection to OBS. Try Chrome or Edge, or allow local network access for this site."); return; }
    this.ws = ws;
    ws.onopen = () => { opened = true; };
    ws.onmessage = (ev) => { if (this.ws === ws) void this.handle(ws, String(ev.data), password); };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null; this.failPending("Connection closed.");
      this.setStatus("error", obsCloseMessage(ev.code, !!password, opened));
    };
  }

  private async handle(ws: WebSocket, raw: string, password?: string) {
    let msg: { op: number; d: ObsMessageData };
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.op === OP.Hello) {
      const identify: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: EVENT_SUBS };
      const auth = msg.d.authentication;
      if (auth) {
        this.setStatus("authenticating");
        if (!password) { this.ws = null; ws.close(); this.setStatus("error", obsCloseMessage(4009, false, true)); return; }
        identify["authentication"] = await obsAuthString(password, auth.salt, auth.challenge);
      }
      if (this.ws === ws) ws.send(JSON.stringify({ op: OP.Identify, d: identify }));
    } else if (msg.op === OP.Identified) {
      this.setStatus("connected");
    } else if (msg.op === OP.Event) {
      this.emit({ type: "event", eventType: msg.d.eventType ?? "", data: msg.d.eventData ?? {} });
    } else if (msg.op === OP.RequestResponse) {
      const id = msg.d.requestId ?? ""; const p = this.pending.get(id); if (!p) return;
      this.pending.delete(id); clearTimeout(p.timer);
      if (msg.d.requestStatus?.result) p.resolve(msg.d.responseData ?? {});
      else p.reject(new Error(msg.d.requestStatus?.comment || `OBS could not run ${msg.d.requestType} (code ${msg.d.requestStatus?.code}).`));
    }
  }

  request<T = Record<string, unknown>>(requestType: string, requestData?: Record<string, unknown>, timeoutMs = 5000): Promise<T> {
    const ws = this.ws;
    if (!ws || this.status !== "connected") return Promise.reject(new Error("OBS is not connected."));
    const requestId = `ey-${++this.seq}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(new Error(`OBS did not answer ${requestType} in time.`)); }, timeoutMs);
      this.pending.set(requestId, { resolve: resolve as (v: Record<string, unknown>) => void, reject, timer });
      ws.send(JSON.stringify({ op: OP.Request, d: { requestType, requestId, ...(requestData ? { requestData } : {}) } }));
    });
  }

  private failPending(reason: string) { this.pending.forEach((p) => { clearTimeout(p.timer); p.reject(new Error(reason)); }); this.pending.clear(); }

  disconnect(silent = false) {
    const ws = this.ws; this.ws = null; this.failPending("Disconnected.");
    if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch { /* already closed */ } }
    if (!silent) this.setStatus("disconnected");
  }
}
