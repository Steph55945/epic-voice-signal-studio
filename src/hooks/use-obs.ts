import { useEffect, useRef, useState } from "react";
import { ObsWebSocketClient, type ObsStats, type ObsStatus, type ObsStreamStatus, type ObsVersion, type ObsVideoSettings } from "@/lib/obs-websocket";

const KEY = "epic-yo-obs-target";

/** Real OBS WebSocket connection state. Every value shown comes from OBS replies. */
export function useObs() {
  const client = useRef<ObsWebSocketClient | null>(null);
  const [status, setStatus] = useState<ObsStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [host, setHost] = useState("localhost");
  const [port, setPort] = useState(4455);
  const [version, setVersion] = useState<ObsVersion | null>(null);
  const [video, setVideo] = useState<ObsVideoSettings | null>(null);
  const [stats, setStats] = useState<ObsStats | null>(null);
  const [stream, setStream] = useState<ObsStreamStatus | null>(null);
  const [virtualCam, setVirtualCam] = useState<boolean | null>(null);
  const [rtt, setRtt] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    try { const t = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (t?.host) setHost(String(t.host)); if (t?.port) setPort(Number(t.port)); } catch { /* ignore */ }
    if (typeof WebSocket === "undefined") { setSupported(false); return; }
    const c = new ObsWebSocketClient();
    client.current = c;
    const off = c.subscribe((e) => {
      if (e.type === "status") {
        setStatus(e.status); setError(e.error ?? null);
        if (e.status !== "connected") { setStats(null); setStream(null); setVirtualCam(null); setRtt(null); setVersion(null); setVideo(null); }
      } else if (e.eventType === "VirtualcamStateChanged") setVirtualCam(Boolean(e.data["outputActive"]));
      else if (e.eventType === "StreamStateChanged") setStream((s) => ({ ...(s ?? { outputReconnecting: false, outputCongestion: 0, outputSkippedFrames: 0, outputTotalFrames: 0 }), outputActive: Boolean(e.data["outputActive"]) }));
      else if (e.eventType === "ExitStarted") c.disconnect();
    });
    return () => { off(); c.disconnect(true); client.current = null; };
  }, []);

  useEffect(() => {
    const c = client.current;
    if (status !== "connected" || !c) return;
    let cancelled = false;
    void Promise.all([c.request<ObsVersion>("GetVersion"), c.request<ObsVideoSettings>("GetVideoSettings")])
      .then(([v, vs]) => { if (!cancelled) { setVersion(v); setVideo(vs); } }).catch(() => undefined);
    const poll = async () => {
      try {
        const t0 = performance.now();
        const s = await c.request<ObsStats>("GetStats");
        const round = performance.now() - t0;
        const [st, vc] = await Promise.all([c.request<ObsStreamStatus>("GetStreamStatus"), c.request<{ outputActive: boolean }>("GetVirtualCamStatus").catch(() => null)]);
        if (cancelled) return;
        setStats(s); setRtt(Math.round(round)); setStream(st); setVirtualCam(vc ? vc.outputActive : null);
      } catch { /* status listener reports disconnects */ }
    };
    void poll();
    const id = setInterval(poll, 2000);
    return () => { cancelled = true; clearInterval(id); };
  }, [status]);

  async function run(label: string, requestType: string, apply: () => void) {
    const c = client.current; if (!c) return;
    setBusy(label); setActionError(null);
    try { await c.request(requestType); apply(); } catch (e) { setActionError(e instanceof Error ? e.message : `OBS could not ${label}.`); } finally { setBusy(null); }
  }

  return {
    status, error, host, port, version, video, stats, stream, virtualCam, rtt, busy, actionError,
    supported,
    setHost, setPort,
    connect(password: string) {
      try { localStorage.setItem(KEY, JSON.stringify({ host, port })); } catch { /* storage unavailable */ }
      setActionError(null);
      client.current?.connect({ host, port, password: password || undefined });
    },
    disconnect() { client.current?.disconnect(); },
    startVirtualCam: () => run("start the virtual camera", "StartVirtualCam", () => setVirtualCam(true)),
    stopVirtualCam: () => run("stop the virtual camera", "StopVirtualCam", () => setVirtualCam(false)),
    startStream: () => run("start streaming", "StartStream", () => undefined),
    stopStream: () => run("stop streaming", "StopStream", () => undefined),
  };
}
export type ObsState = ReturnType<typeof useObs>;
