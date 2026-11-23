import { useEffect, useState } from "react";
import { Activity, Stethoscope, Camera, CameraOff, Mic, MicOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useMicrophone } from "@/hooks/use-microphone";
import type { ObsState } from "@/hooks/use-obs";
import type { useCamera } from "@/hooks/use-camera";
import { CheckRow, Chip, Metric, Panel, type Tone } from "./StreamingParts";

type CameraState = ReturnType<typeof useCamera>;
type Meter = { renderFps: number | null; cameraFps: number | null; history: { render: number[]; camera: number[] }; cameraMeterSupported: boolean };

export function PerformancePanel({ meter, obs, cameraOn }: { meter: Meter; obs: ObsState; cameraOn: boolean }) {
  const connected = obs.status === "connected";
  const st = obs.stats;
  const skipped = st && st.renderTotalFrames ? (st.renderSkippedFrames / st.renderTotalFrames) * 100 : null;
  const congestion = obs.stream?.outputActive ? Math.round((obs.stream.outputCongestion ?? 0) * 100) : null;
  return (
    <Panel icon={Activity} title="Performance" badge={<Chip tone="working">Live measurements only</Chip>}
      description="Every number here is measured right now. AI output values stay empty until the engine sends real frames.">
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Metric label="Page render" value={meter.renderFps} unit="fps" tone={meter.renderFps === null ? "neutral" : "working"} note="How smoothly this tab draws" spark={meter.history.render} max={120} />
        <Metric label="Camera input" value={cameraOn ? meter.cameraFps : null} unit="fps" tone={cameraOn && meter.cameraFps !== null ? "working" : "neutral"} note={!meter.cameraMeterSupported ? "Not measurable in this browser" : cameraOn ? "Frames arriving from your camera" : "Start the camera to measure"} spark={cameraOn ? meter.history.camera : undefined} max={60} />
        <Metric label="AI output" value={null} tone="awaiting" note="Awaiting face engine — no transformed frames" />
        <Metric label="End-to-end latency" value={null} tone="awaiting" note="Camera → AI → output; needs the engine" />
        <Metric label="OBS render" value={connected && st ? Math.round(st.activeFps) : null} unit="fps" tone={connected && st ? "working" : "neutral"} note={connected ? `Frame time ${st ? st.averageFrameRenderTime.toFixed(1) : "…"} ms` : "Connect OBS to measure"} />
        <Metric label="OBS round-trip" value={connected ? obs.rtt : null} unit="ms" tone={connected && obs.rtt !== null ? (obs.rtt > 200 ? "error" : "working") : "neutral"} note={connected ? "Control message to OBS and back" : "Connect OBS to measure"} />
        <Metric label="OBS skipped frames" value={connected && skipped !== null ? skipped.toFixed(1) : null} unit="%" tone={connected && skipped !== null ? (skipped > 2 ? "error" : "working") : "neutral"} note={connected ? "Frames OBS couldn't render in time" : "Connect OBS to measure"} />
        <Metric label="Stream congestion" value={congestion} unit="%" tone={congestion === null ? "neutral" : congestion > 20 ? "error" : "working"} note={obs.stream?.outputActive ? "Network pressure on OBS's stream" : "Only while OBS is streaming"} />
      </div>
    </Panel>
  );
}

type Check = { label: string; tone: Tone; result: string; detail?: string | undefined };
function useBrowserChecks(): Check[] {
  const [checks, setChecks] = useState<Check[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const yes = (ok: boolean, good: string, bad: string, detail?: string): Check => ({ label: "", tone: ok ? "working" : "error", result: ok ? good : bad, detail });
      const perm = async (name: string): Promise<Check> => {
        try { const s = await navigator.permissions.query({ name: name as PermissionName }); return { label: "", tone: s.state === "granted" ? "working" : s.state === "denied" ? "error" : "neutral", result: s.state === "granted" ? "Allowed" : s.state === "denied" ? "Blocked" : "Will ask" }; }
        catch { return { label: "", tone: "neutral", result: "Unknown" }; }
      };
      const list: Check[] = [
        { ...yes(window.isSecureContext, "Secure", "Not secure", "Camera and mic need HTTPS"), label: "Secure connection" },
        { ...yes(!!navigator.mediaDevices?.getUserMedia, "Supported", "Missing"), label: "Camera & microphone access" },
        { ...(await perm("camera")), label: "Camera permission" },
        { ...(await perm("microphone")), label: "Microphone permission" },
        { ...yes(typeof WebSocket !== "undefined", "Supported", "Missing", "Needed to talk to OBS"), label: "Local OBS connection" },
        { label: "Speaker selection", tone: "setSinkId" in HTMLMediaElement.prototype ? "working" : "neutral", result: "setSinkId" in HTMLMediaElement.prototype ? "Supported" : "Default only" },
      ];
      if (!cancelled) setChecks(list);
    })();
    return () => { cancelled = true; };
  }, []);
  return checks;
}

export function DiagnosticsPanel({ camera, onStartCamera, cameraFps }: { camera: CameraState; onStartCamera: () => void; cameraFps: number | null }) {
  const checks = useBrowserChecks();
  const mic = useMicrophone();
  const [heard, setHeard] = useState(false);
  useEffect(() => { if (mic.level > 6) setHeard(true); }, [mic.level]);
  useEffect(() => { if (!mic.active) setHeard(false); }, [mic.active]);
  const camOn = camera.phase === "active" || camera.phase === "paused";
  const a = camera.actual;
  const camLabel = camera.devices.find((d) => d.deviceId === a?.deviceId)?.label;

  return (
    <Panel icon={Stethoscope} title="Camera & microphone diagnostics" description="Run real device tests and check what this browser supports.">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-semibold"><Camera className="h-4 w-4 text-accent" />Camera</p>
            <Chip tone={camera.error ? "error" : camOn ? "working" : "neutral"}>{camera.error ? "Problem" : camera.phase === "paused" ? "No frames" : camOn ? "Working" : camera.phase === "starting" ? "Starting" : "Not tested"}</Chip>
          </div>
          {camOn && a ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <dt className="text-muted-foreground">Device</dt><dd className="truncate">{camLabel || "Camera"}</dd>
              <dt className="text-muted-foreground">Delivered</dt><dd>{a.width}×{a.height}</dd>
              <dt className="text-muted-foreground">Reported fps</dt><dd>{a.frameRate ? Math.round(a.frameRate) : "—"}</dd>
              <dt className="text-muted-foreground">Measured fps</dt><dd>{cameraFps ?? "measuring…"}</dd>
            </dl>
          ) : <p className="text-[11px] text-muted-foreground">{camera.devices.length ? `${camera.devices.length} camera${camera.devices.length > 1 ? "s" : ""} found.` : "Cameras appear after you allow access."}</p>}
          {camera.error && <p role="alert" className="text-xs text-destructive">{camera.error}</p>}
          {camOn
            ? <Button size="sm" variant="outline" onClick={camera.stop}><CameraOff /> Stop camera test</Button>
            : <Button size="sm" onClick={onStartCamera} disabled={camera.phase === "starting" || camera.phase === "unsupported"}>{camera.phase === "starting" ? <Loader2 className="animate-spin" /> : <Camera />} Test camera</Button>}
        </div>
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-semibold"><Mic className="h-4 w-4 text-accent" />Microphone</p>
            <Chip tone={mic.error ? "error" : mic.active ? (heard ? "working" : "neutral") : "neutral"}>{mic.error ? "Problem" : mic.active ? (heard ? "Sound detected" : "Listening…") : "Not tested"}</Chip>
          </div>
          {mic.active ? (
            <div className="space-y-1">
              <Progress value={mic.level} aria-label="Microphone level" className="h-2" />
              <p className="text-[11px] text-muted-foreground">{heard ? "Your microphone is picking up sound." : "Say something — the bar should move."} Not played through speakers.</p>
            </div>
          ) : <p className="text-[11px] text-muted-foreground">{mic.devices.length ? `${mic.devices.length} microphone${mic.devices.length > 1 ? "s" : ""} found.` : "Microphones appear after you allow access."}</p>}
          {mic.error && <p role="alert" className="text-xs text-destructive">{mic.error}</p>}
          {mic.active
            ? <Button size="sm" variant="outline" onClick={mic.stop}><MicOff /> Stop mic test</Button>
            : <Button size="sm" onClick={() => void mic.start()} disabled={mic.phase === "starting"}>{mic.phase === "starting" ? <Loader2 className="animate-spin" /> : <Mic />} Test microphone</Button>}
        </div>
      </div>
      <div>
        <p className="panel-label mb-1">Browser checks</p>
        <ul className="grid divide-y divide-border md:grid-cols-2 md:gap-x-6 md:divide-y-0">
          {checks.map((c) => <CheckRow key={c.label} {...c} />)}
        </ul>
      </div>
    </Panel>
  );
}
