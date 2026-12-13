import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Camera, CameraOff, Loader2, Pause, Play, Square, MonitorOff, Radio } from "lucide-react";
import { StudioShell } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { ObsPanel } from "@/components/streaming/ObsPanel";
import { AudioOutputPanel, VirtualCameraPanel } from "@/components/streaming/OutputPanels";
import { DiagnosticsPanel, PerformancePanel } from "@/components/streaming/MonitoringPanels";
import { CompatibilityPanel, TroubleshootingPanel } from "@/components/streaming/GuidePanels";
import { Chip, type Tone } from "@/components/streaming/StreamingParts";
import { useCamera } from "@/hooks/use-camera";
import { useObs } from "@/hooks/use-obs";
import { useOutputSettings } from "@/hooks/use-output-settings";
import { useFrameMeter } from "@/hooks/use-frame-meter";
import { OUTPUT_RESOLUTIONS, sessionTransition, type SessionAction, type SessionPhase, type OutputSettings } from "@/lib/streaming";
import type { CameraResolution } from "@/lib/camera";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/streaming")({
  head: () => ({
    meta: [
      { title: "Streaming & virtual camera — Epic Yo" },
      { name: "description", content: "Configure Epic Yo's virtual camera output, connect OBS Studio, monitor FPS and latency, test your camera and microphone, and fix connection problems." },
      { property: "og:title", content: "Streaming & virtual camera — Epic Yo" },
      { property: "og:description", content: "OBS connection, output settings, performance monitoring and device diagnostics for Zoom, Meet, Discord and Teams." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StreamingPage,
});

const SESSION: Record<SessionPhase, { label: string; tone: Tone; detail: string }> = {
  idle: { label: "Not streaming", tone: "neutral", detail: "Nothing is being sent to OBS or call apps." },
  "awaiting-output": { label: "Waiting for AI output", tone: "awaiting", detail: "Session requested, but the face engine isn't connected — no video is being sent." },
  live: { label: "Live", tone: "working", detail: "Sending transformed video." },
  paused: { label: "Paused", tone: "neutral", detail: "Session paused. Nothing is being sent." },
  stopped: { label: "Stopped", tone: "neutral", detail: "Session ended. Nothing is being sent." },
};

function cameraResolution(r: OutputSettings["resolution"]): CameraResolution {
  return r === "480p" ? "480p" : r === "720p" ? "720p" : "1080p";
}

function StreamingPage() {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useCamera(video);
  const obs = useObs();
  const out = useOutputSettings();
  const camOn = camera.phase === "active" || camera.phase === "paused";
  const meter = useFrameMeter(video, camera.phase === "active");
  const [phase, setPhase] = useState<SessionPhase>("idle");
  // No transformed frames exist until an AI engine and output bridge deliver them.
  const hasOutputFrames = false;
  const act = (a: SessionAction) => setPhase((p) => sessionTransition(p, a, hasOutputFrames));
  const session = SESSION[phase];
  const running = phase === "awaiting-output" || phase === "live";
  const startCamera = () => void camera.start({ deviceId: "", resolution: cameraResolution(out.settings.resolution), fps: out.settings.fps });
  const res = OUTPUT_RESOLUTIONS[out.settings.resolution];

  const header = (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold md:text-lg">Streaming</h1>
        <p className="hidden truncate text-xs text-muted-foreground sm:block">Virtual camera, OBS and call apps · Windows & macOS</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden md:inline-flex"><Chip tone={session.tone}>{session.label}</Chip></span>
        {phase === "paused"
          ? <Button size="sm" onClick={() => act("resume")} aria-label="Resume session"><Play /><span className="hidden sm:inline">Resume</span></Button>
          : <Button size="sm" onClick={() => act("start")} disabled={running} aria-label="Start session"><Play /><span className="hidden sm:inline">Start</span></Button>}
        <Button size="sm" variant="outline" onClick={() => act("pause")} disabled={!running} aria-label="Pause session"><Pause /><span className="hidden lg:inline">Pause</span></Button>
        <Button size="sm" variant="outline" onClick={() => act("stop")} disabled={phase === "idle" || phase === "stopped"} aria-label="Stop session"><Square /><span className="hidden lg:inline">Stop</span></Button>
      </div>
    </div>
  );

  return (
    <StudioShell header={header}>
      <div className="mx-auto max-w-[1600px] space-y-5 p-4 md:p-6">
        <div role="status" aria-live="polite" className={cn("flex flex-wrap items-center gap-3 rounded-xl border p-3 text-xs",
          phase === "awaiting-output" ? "border-warning/40 bg-warning/10" : "border-border bg-card")}>
          <Radio className={cn("h-4 w-4", phase === "awaiting-output" ? "text-warning" : "text-muted-foreground")} />
          <p className="min-w-0 flex-1"><span className="font-semibold">Epic Yo output: {session.label}.</span> <span className="text-muted-foreground">{session.detail}</span></p>
          <span className="md:hidden"><Chip tone={session.tone}>{session.label}</Chip></span>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
          <div className="min-w-0 space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <figure className="space-y-2">
                <div className="stage relative aspect-video overflow-hidden rounded-xl border border-border">
                  <video ref={video} muted playsInline aria-label="Camera input" className={cn("absolute inset-0 h-full w-full object-contain -scale-x-100", !camOn && "hidden")} />
                  {!camOn && (
                    <div className="absolute inset-0 grid place-items-center p-4 text-center">
                      <div className="space-y-3">
                        <p className="text-xs text-muted-foreground">Camera is off</p>
                        <Button size="sm" onClick={startCamera} disabled={camera.phase === "starting" || camera.phase === "unsupported"}>{camera.phase === "starting" ? <Loader2 className="animate-spin" /> : <Camera />} Turn on camera</Button>
                      </div>
                    </div>
                  )}
                  <span className="preview-tag absolute left-3 top-3 inline-flex items-center gap-1.5">{camera.phase === "active" && <span className="h-1.5 w-1.5 animate-live rounded-full bg-success" />}Camera input · not AI output</span>
                  {camOn && <Button size="sm" variant="outline" className="absolute bottom-3 right-3" onClick={camera.stop}><CameraOff /> Stop</Button>}
                </div>
                <figcaption className="text-[11px] text-muted-foreground">{camOn && camera.actual ? `${camera.actual.width}×${camera.actual.height} · ${meter.cameraFps ?? "…"} fps measured` : camera.error ?? "Your real camera, used for diagnostics and as input to the AI engine."}</figcaption>
              </figure>
              <figure className="space-y-2">
                <div className="stage relative grid aspect-video place-items-center overflow-hidden rounded-xl border border-dashed border-border p-4 text-center">
                  <div className="space-y-2">
                    <MonitorOff className="mx-auto h-8 w-8 text-muted-foreground" />
                    <p className="text-sm font-medium">No virtual camera feed</p>
                    <p className="text-[11px] text-muted-foreground">No transformed frames are being produced or sent.</p>
                  </div>
                  <span className="preview-tag absolute left-3 top-3">“{out.settings.deviceName}” output</span>
                </div>
                <figcaption className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">Planned: {res.width}×{res.height} · {out.settings.fps} fps <Chip tone="awaiting">Awaiting engine & companion</Chip></figcaption>
              </figure>
            </div>
            <PerformancePanel meter={meter} obs={obs} cameraOn={camera.phase === "active"} />
            <DiagnosticsPanel camera={camera} onStartCamera={startCamera} cameraFps={meter.cameraFps} />
          </div>
          <aside className="min-w-0 space-y-5" aria-label="Output and OBS settings">
            <ObsPanel obs={obs} />
            <VirtualCameraPanel out={out} obs={obs} />
            <AudioOutputPanel out={out} />
          </aside>
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <CompatibilityPanel />
          <TroubleshootingPanel />
        </div>
      </div>
    </StudioShell>
  );
}
