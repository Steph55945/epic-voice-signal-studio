import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Camera, CameraOff, ImageIcon, ExternalLink, Maximize2, Radio, Sparkles, Cpu, Activity,
  RotateCw, FlipHorizontal, MonitorPlay, CheckCircle2, Circle, Square, Loader2,
} from "lucide-react";
import { StudioShell } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FaceLibrary, TransformationControls } from "@/components/studio/FaceWorkspace";
import { useFaceWorkspace } from "@/hooks/use-face-workspace";
import { VoiceLibrary, VoiceControls } from "@/components/studio/VoiceWorkspace";
import { useVoiceWorkspace } from "@/hooks/use-voice-workspace";
import { voiceLibrary } from "@/lib/voice-library-store";
import { useMicrophone } from "@/hooks/use-microphone";
import { cn } from "@/lib/utils";
import { useCamera } from "@/hooks/use-camera";
import { CAMERA_RESOLUTIONS, type CameraResolution } from "@/lib/camera";
import { VideoOutputPipeline } from "@/lib/video-output";
import { useSession } from "@/lib/session-store";
import { useGpuStream } from "@/hooks/use-gpu-stream";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { creditsForMinutes } from "@/lib/credits";
import { accountQuery } from "@/lib/account-queries";
import { getIntegrationStatus } from "@/lib/billing.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Epic Yo Studio — Face & voice workspace" },
      { name: "description", content: "Desktop face and voice workspace with validated recordings, voice profiles, audio previews, microphone monitoring and live camera controls. Authenticated GPU face transformation uses private uploads and real returned camera frames." },
      { property: "og:title", content: "Epic Yo Studio — Face & voice workspace" },
      { property: "og:description", content: "Prepare face and voice transformations in Epic Yo with live camera capture and microphone monitoring. Start authenticated GPU sessions with private face uploads and view actual transformed camera output." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Studio,
});

type Status = "idle" | "connecting" | "live" | "paused" | "error";

const RESOLUTIONS = CAMERA_RESOLUTIONS;

function Studio() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const outRef = useRef<HTMLCanvasElement>(null);
  const outputPipeline = useRef<VideoOutputPipeline | null>(null);
  const camera = useCamera(videoRef);
  const { devices, refreshDevices } = camera;
  const [deviceId, setDeviceId] = useState("");
  const [res, setRes] = useState<CameraResolution>("720p");
  const [fps, setFps] = useState(30);
  const camOn = camera.phase === "active" || camera.phase === "paused";
  const cameraBusy = camera.phase === "starting";
  const cameraStatus = camera.phase === "starting" ? "Starting…" : camera.phase === "paused" ? "Camera paused" : camera.phase === "active" ? "Connected" : camera.phase === "unsupported" ? "Unsupported browser" : camera.error ? "Camera error" : "Camera off";
  const actualFormat = camera.actual ? `${camera.actual.width ?? "—"} × ${camera.actual.height ?? "—"} · ${camera.actual.frameRate != null ? Math.round(camera.actual.frameRate) : "—"} fps` : "";
  const popRef = useRef<Window | null>(null);
  const [mirror, setMirror] = useState(true);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [clean, setClean] = useState(false);
  const [popped, setPopped] = useState(false);
  const { session } = useSession();
  const navigate = useNavigate();
  const [sessionMinutes, setSessionMinutes] = useState(10);
  // Display only: the server re-checks the Super Admin role before skipping the credit hold.
  const { data: account } = useQuery({ ...accountQuery(session?.user.id ?? ""), enabled: !!session });
  const isSuperAdmin = !!account?.isSuperAdmin;
  const getIntegrations = useServerFn(getIntegrationStatus);
  const { data: integrationStatus } = useQuery({ queryKey: ["admin", "integrations"], queryFn: () => getIntegrations(), enabled: isSuperAdmin });
  const joyAiEndpoint = integrationStatus?.visible?.JOYAI_WS_URL ?? "";
  const [engine, setEngine] = useState<"inswapper" | "joyai">("inswapper");
  const [hasFrames, setHasFrames] = useState(false);
  const stream = useGpuStream({
    videoRef,
    signedIn: !!session,
    joyAiEndpoint,
    onFrame: (bmp) => {
      if (outputPipeline.current?.receiveFrame(bmp, bmp.width, bmp.height)) setHasFrames(true);
      bmp.close();
    },
  });
  const faceWorkspace = useFaceWorkspace({ onSettingsChange: stream.updateSettings });
  const status: Status = stream.phase === "paused" ? "paused" : stream.phase === "live" && hasFrames ? "live" : stream.phase === "preparing" || stream.phase === "connecting" || stream.phase === "stopping" ? "connecting" : stream.phase === "error" ? "error" : "idle";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!stream.startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stream.startedAt]);

  const voiceWorkspace = useVoiceWorkspace();
  const [panelTab, setPanelTab] = useState("ai");
  useEffect(() => { if (voiceLibrary.consumeOpenVoiceTab()) setPanelTab("voice"); }, []);
  const mic = useMicrophone();

  useEffect(() => {
    const active = camera.actual?.deviceId;
    if (active) setDeviceId(active);
  }, [camera.actual]);

  useEffect(() => {
    if (outRef.current) outputPipeline.current = new VideoOutputPipeline(outRef.current);
    return () => { outputPipeline.current?.reset(); outputPipeline.current = null; popRef.current?.close(); };
  }, []);

  useEffect(() => { outputPipeline.current?.reset(); setHasFrames(false); }, [camera.stream]);

  // Without a camera there is nothing to transform, so the GPU session (and its billing) ends too.
  const streamActive = stream.active;
  const stopStream = stream.stop;
  useEffect(() => { if (camera.phase !== "active" && streamActive) stopStream(); }, [camera.phase, streamActive, stopStream]);

  function startCamera(id = deviceId, resolution = res, frameRate = fps) {
    return camera.start({ deviceId: id, resolution, fps: frameRate });
  }
  function stopCamera() { camera.stop(); }
  function startTransformation() {
    if (!session) { toast("Sign in to go live", { description: "Live AI sessions use credits from your account.", action: { label: "Sign in", onClick: () => { void navigate({ to: "/auth" }); } } }); return; }
    if (camera.phase !== "active") { toast("Turn on your camera first", { description: "The AI engine transforms your live camera feed." }); return; }
    if (!faceWorkspace.selected) { toast("Choose a face first", { description: "Select a face image in the face library." }); return; }
    if (engine === "joyai" && !isSuperAdmin) { toast("JoyAI is restricted", { description: "Only the Super Admin can use this experimental engine." }); return; }
    if (engine === "joyai" && !joyAiEndpoint) { toast("JoyAI is not configured", { description: "The app needs its VITE_JOYAI_WS_URL setting before JoyAI can connect." }); return; }
    outputPipeline.current?.reset();
    setHasFrames(false);
    void (stream.phase === "paused" ? stream.resume : stream.start)({ face: faceWorkspace.selected, userId: session.user.id, settings: faceWorkspace.settings, quality: faceWorkspace.settings.quality, minutes: sessionMinutes, engine });
  }
  function goLive() { if (stream.active) stream.stop(); else startTransformation(); }
  useEffect(() => {
    if (stream.phase !== "idle" && stream.phase !== "paused" && stream.phase !== "error") return;
    outputPipeline.current?.reset(); setHasFrames(false);
  }, [stream.phase]);

  function restartWithSelectedFace() {
    if (!session || !camOn || !faceWorkspace.selected) return;
    outputPipeline.current?.reset();
    setHasFrames(false);
    stream.restart({ face: faceWorkspace.selected, userId: session.user.id, settings: faceWorkspace.settings, quality: faceWorkspace.settings.quality, minutes: sessionMinutes, engine });
  }
  function popOut() { toast("OBS output awaits integration", { description: "No transformed video is available to send to OBS yet." }); }

  const live = stream.phase === "live";
  const elapsed = stream.startedAt ? Math.max(0, Math.floor((now - stream.startedAt) / 1000)) : 0;
  const time = stream.startedAt ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : "—";
  const streamBusy = stream.phase === "preparing" || stream.phase === "connecting" || stream.phase === "stopping";
  const goLiveLabel = stream.phase === "preparing" ? "Preparing…" : stream.phase === "connecting" ? "Connecting…" : stream.phase === "stopping" ? "Stopping…" : stream.active ? "Stop" : stream.phase === "paused" ? "Resume" : "Go live";
  const GoLiveIcon = streamBusy ? Loader2 : stream.active ? Square : Radio;
  const outputSub = stream.phase === "paused" ? "Paused · Session closed" : live ? (hasFrames ? `Live · ${stream.framesReceived.toLocaleString()} AI frames` : "Connected · Waiting for a face in view") : stream.phase === "connecting" ? "Connecting to the GPU…" : stream.phase === "preparing" ? "Preparing authenticated session…" : stream.phase === "stopping" ? "Ending session…" : "Not streaming";

  const header = (
    <>
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold md:text-lg">Live Studio</h1>
        <p className="hidden text-xs text-muted-foreground sm:block">Windows & macOS · Face & voice workspace</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <StatusPill status={status} time={time} />
        <Button variant="outline" size="sm" className="hidden lg:inline-flex" onClick={popOut} disabled>
          <ExternalLink /> Pop out for OBS
        </Button>
        <Button size="sm" variant={live ? "destructive" : "default"} onClick={goLive} disabled={streamBusy}><GoLiveIcon className={cn(streamBusy && "animate-spin motion-reduce:animate-none")} /> {goLiveLabel}</Button>
      </div>
    </>
  );

  return (
    <StudioShell header={header}>
      <div className="grid gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Previews + stream bar */}
        <section className="contents xl:block xl:min-w-0 xl:space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Preview label="Original Camera" sub={camOn ? `${cameraStatus} · ${actualFormat}` : cameraStatus}>
              <video
                ref={videoRef}
                muted
                playsInline
                className={cn("h-full w-full object-contain", mirror && "-scale-x-100", !camOn && "opacity-0")}
                style={{ filter: `brightness(${brightness}%) contrast(${contrast}%)` }}
              />
              {!camOn && <div className="absolute inset-0 grid place-items-center bg-muted"><Button size="lg" onClick={() => startCamera()} disabled={cameraBusy || camera.phase === "unsupported"}><Camera />{cameraBusy ? "Starting camera…" : "Turn on camera"}</Button></div>}
            </Preview>
            <Preview
              label="AI Output"
              sub={outputSub}
              highlight={live && hasFrames}

            >
              <canvas ref={outRef} className={cn("h-full w-full object-contain", !hasFrames && "opacity-0")} />
              {!hasFrames && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted px-4 text-center text-muted-foreground"><ImageIcon className="h-8 w-8" /><p className="text-sm">{stream.phase === "paused" ? "Transformation paused" : stream.active ? `Waiting for transformed GPU frames${stream.skipped ? ` · ${stream.skipped} skipped` : ""}` : "No transformed frames received"}</p></div>}
              {live && hasFrames && !clean && (
                <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-md bg-destructive px-2 py-1 text-xs font-semibold text-destructive-foreground">
                  <span className="h-1.5 w-1.5 animate-live rounded-full bg-destructive-foreground" /> LIVE
                </span>
              )}
            </Preview>
          </div>

          {camera.error && <div role="alert" className="border-l-2 border-destructive bg-destructive/10 p-4 text-sm text-foreground">{camera.error}</div>}
          {camera.phase === "paused" && <p role="status" className="text-sm text-warning">Camera temporarily paused by the browser or device. Restart if the feed does not resume.</p>}
          {faceWorkspace.error && <div role="alert" className="break-words border-l-2 border-destructive bg-destructive/10 p-3 text-sm">{faceWorkspace.error}</div>}
          {stream.error && <div role="alert" className="break-words border-l-2 border-destructive bg-destructive/10 p-3 text-sm">{stream.error}</div>}
          {stream.notice && !stream.error && <p role="status" className="text-sm text-muted-foreground">{stream.notice}</p>}
          <FaceLibrary workspace={faceWorkspace} cameraOn={camOn} liveSession={stream} />
          <VoiceLibrary workspace={voiceWorkspace} />

          {/* Streaming control bar */}
          <div className="surface order-2 flex flex-col flex-wrap gap-4 p-4 xl:order-none 2xl:flex-row 2xl:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="lg"
                variant={live ? "destructive" : "default"}
                className="h-14 px-4 text-sm font-semibold"
                onClick={goLive}
                disabled={streamBusy}
              >
                <GoLiveIcon className={cn(streamBusy && "animate-spin motion-reduce:animate-none")} /> {goLiveLabel}
              </Button>
              {isSuperAdmin ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={engine} onValueChange={(value) => setEngine(value as "inswapper" | "joyai")} disabled={stream.active}>
                    <SelectTrigger className="h-14 w-auto min-w-36" aria-label="AI engine"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inswapper">InSwapper</SelectItem>
                      <SelectItem value="joyai" disabled={!joyAiEndpoint}>JoyAI{!joyAiEndpoint ? " · Not configured" : ""}</SelectItem>
                    </SelectContent>
                  </Select>
                  <span className="flex h-14 items-center rounded-md border border-input px-3 text-sm text-muted-foreground" title={engine === "joyai" ? "JoyAI runs outside Epic Yo credit billing; GPU provider charges still apply." : "Super Admin sessions do not use Epic Yo credits."}>{engine === "joyai" ? "JoyAI · GPU costs apply" : "No time limit · no app credits"}</span>
                </div>
              ) : (
                <Select value={String(sessionMinutes)} onValueChange={(v) => setSessionMinutes(Number(v))} disabled={stream.active}>
                  <SelectTrigger className="h-14 w-auto min-w-36" aria-label="Session length"><SelectValue /></SelectTrigger>
                  <SelectContent>{[5, 10, 15, 30, 60].map((m) => <SelectItem key={m} value={String(m)}>{m} min · holds {creditsForMinutes(m).toLocaleString()} credits</SelectItem>)}</SelectContent>
                </Select>
              )}
              <Button size="lg" variant="outline" className="h-14 rounded-xl" onClick={camOn || cameraBusy ? stopCamera : () => startCamera()} disabled={camera.phase === "unsupported"} aria-label={camOn || cameraBusy ? "Stop camera" : "Start camera"}>
                {camOn || cameraBusy ? <CameraOff /> : <Camera />}
              </Button>
              <Button size="lg" variant="outline" className="h-14" onClick={() => startCamera()} disabled={!camOn} aria-label="Restart camera" title="Restart camera"><RotateCw /></Button>
            </div>
            <div className="grid flex-1 grid-cols-3 gap-2 text-center sm:max-w-sm">
              <Stat icon={Activity} label="Out FPS" value={live ? String(stream.stats.recvFps) : "—"} />
              <Stat icon={Cpu} label="Latency" value={live && stream.stats.latencyMs != null ? `${stream.stats.latencyMs} ms` : "—"} />
              <Stat icon={Radio} label="Time" value={live ? time : "—"} />
            </div>
            <div className="flex gap-2 sm:ml-auto">
              <Button variant="secondary" className="h-14 flex-1" onClick={popOut} disabled>
                <ExternalLink /> {popped ? "Output open" : "Pop out for OBS"}
              </Button>
            </div>
          </div>

          <div className="order-3 grid gap-4 lg:grid-cols-2 xl:order-none">
            <div className="surface p-5">
              <p className="panel-label mb-4">Connections</p>
              <ul className="space-y-3">
                <Conn label="Camera" ok={camOn} okText={camera.phase === "paused" ? "Paused" : actualFormat} offText={cameraStatus} warn={cameraBusy} warnText="Starting…" />
                <Conn label="Microphone" ok={mic.active} okText={mic.muted ? "On · muted" : "Monitoring"} offText={mic.phase === "starting" ? "Starting…" : mic.phase === "error" ? "Microphone error" : "Off"} />
                <Conn
                  label="AI engine"
                  ok={live}
                  warn={stream.phase === "preparing" || stream.phase === "connecting"}
                  okText={hasFrames ? "Transforming" : "Connected"}
                  offText={stream.phase === "error" ? "Error" : "Not connected"}
                  warnText="Connecting…"
                />
                <Conn label="Voice engine" ok={false} offText="Awaiting integration" />
                <Conn label="OBS Virtual Camera" ok={popped} okText="Open" offText="Not connected" />
              </ul>
            </div>
            <div className="surface p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="panel-label flex items-center gap-2"><MonitorPlay className="h-4 w-4 text-accent" /> OBS Virtual Camera</p>
                <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground">Not connected</span>
              </div>
              <ol className="space-y-2.5 text-sm">
                {[
                  ["Pop out the output window", popped],
                  ["Capture “Epic Yo Output” in OBS", false],
                  ["Click Start Virtual Camera in OBS", false],
                  ["Pick “OBS Virtual Camera” in Zoom, Teams or Meet", false],
                ].map(([t, done], i) => (
                  <li key={String(t)} className="flex items-center gap-3">
                    <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold", done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                    <span className={cn(done ? "text-foreground" : "text-muted-foreground")}>{t}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-xs text-muted-foreground">These steps aren't tracked here. Connect OBS on the Streaming page to see its real virtual camera status.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={popOut} disabled><ExternalLink /> Pop out output</Button>
                <Button size="sm" variant="outline" asChild><Link to="/streaming">Open Streaming</Link></Button>
                <Button size="sm" variant="ghost" asChild><Link to="/obs-guide">Full guide</Link></Button>
              </div>
            </div>
          </div>
        </section>

        {/* Control panel */}
        <aside className="surface order-1 h-fit min-w-0 xl:order-none xl:sticky xl:top-20">
          <Tabs value={panelTab} onValueChange={setPanelTab} className="gap-0">
            <TabsList className="m-3 grid w-[calc(100%-1.5rem)] grid-cols-4">
              <TabsTrigger value="ai">AI</TabsTrigger>
              <TabsTrigger value="camera">Camera</TabsTrigger>
              <TabsTrigger value="voice">Voice</TabsTrigger>
              <TabsTrigger value="output">Output</TabsTrigger>
            </TabsList>

            <TabsContent value="ai" className="px-5 pb-5">
              <TransformationControls workspace={faceWorkspace} liveSession={stream} engine={engine} onStart={startTransformation} onPause={stream.pause} onResume={startTransformation} onRestart={restartWithSelectedFace} onStop={stream.stop} />
            </TabsContent>

            <TabsContent value="camera" className="space-y-6 px-5 pb-5">
              <Field label="Camera">
                <Select
                  value={deviceId}
                  onValueChange={(v) => { setDeviceId(v); if (camOn || cameraBusy) void startCamera(v); }}
                  onOpenChange={(o) => { if (o) void refreshDevices(); }}
                >
                  <SelectTrigger className="w-full"><SelectValue placeholder={devices.length ? "Choose camera" : "Turn on camera to list devices"} /></SelectTrigger>
                  <SelectContent>
                    {devices.filter((d) => d.deviceId).map((d, i) => (
                      <SelectItem key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Resolution">
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(RESOLUTIONS) as (keyof typeof RESOLUTIONS)[]).map((r) => (
                    <Button
                      variant="outline"
                      key={r}
                      onClick={() => { setRes(r); if (camOn || cameraBusy) void startCamera(deviceId, r); }}
                      className={cn("rounded-lg border py-2 text-xs font-medium", res === r ? "border-primary bg-primary/10" : "border-border text-muted-foreground")}
                    >{r}</Button>
                  ))}
                </div>
              </Field>
              <Field label="Frame rate">
                <Select value={String(fps)} onValueChange={(value) => { const next = Number(value); setFps(next); if (camOn || cameraBusy) void startCamera(deviceId, res, next); }}>
                  <SelectTrigger className="w-full" aria-label="Camera frame rate"><SelectValue /></SelectTrigger>
                  <SelectContent>{[15, 24, 30, 60].map((value) => <SelectItem key={value} value={String(value)}>{value} fps</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <p role="status" className="text-xs text-muted-foreground">{cameraStatus}{actualFormat ? ` · Actual: ${actualFormat}` : ""}. Requested settings depend on camera support.</p>
              <Field label="Brightness" value={`${brightness}%`}>
                <Slider value={[brightness]} min={50} max={150} onValueChange={(v) => setBrightness(v[0] ?? 0)} />
              </Field>
              <Field label="Contrast" value={`${contrast}%`}>
                <Slider value={[contrast]} min={50} max={150} onValueChange={(v) => setContrast(v[0] ?? 0)} />
              </Field>
              <ToggleRow icon={FlipHorizontal} label="Mirror video" checked={mirror} onChange={setMirror} />
              <Button variant="outline" className="w-full" onClick={camOn || cameraBusy ? stopCamera : () => startCamera()} disabled={camera.phase === "unsupported"}>
                {camOn || cameraBusy ? <><CameraOff /> {cameraBusy ? "Cancel camera start" : "Stop camera"}</> : <><Camera /> Start camera</>}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => startCamera()} disabled={!camOn}><RotateCw /> Restart camera</Button>
            </TabsContent>

            <TabsContent value="voice" className="px-5 pb-5">
              <VoiceControls workspace={voiceWorkspace} mic={mic} />
            </TabsContent>

            <TabsContent value="output" className="space-y-6 px-5 pb-5">
              <ToggleRow icon={Sparkles} label="Clean output (awaiting integration)" checked={clean} onChange={setClean} />
              <div className="space-y-2">
                <Button className="w-full" onClick={popOut} disabled><ExternalLink /> Pop out output window</Button>
                <Button variant="outline" className="w-full" onClick={() => outRef.current?.requestFullscreen()} disabled><Maximize2 /> Fullscreen output</Button>
              </div>
              <div className="rounded-lg bg-muted p-4 text-xs leading-relaxed text-muted-foreground">
                <p className="mb-1 font-semibold text-foreground">OBS source</p>
                Windows: Window Capture → “Epic Yo Output”<br />
                macOS: macOS Screen Capture → Window → “Epic Yo Output”
              </div>
            </TabsContent>
          </Tabs>
        </aside>
      </div>
    </StudioShell>
  );
}

function Preview({ label, sub, children, highlight, actions }: { label: string; sub: string; children: React.ReactNode; highlight?: boolean; actions?: React.ReactNode }) {
  return (
    <div className={cn("surface overflow-hidden", highlight && "shadow-glow")}>
      <div className="flex items-center justify-between px-4 py-3">
        <div>
          <p className="panel-label">{label}</p>
          <p className="text-sm">{sub}</p>
        </div>
        {actions}
      </div>
      <div className="stage relative aspect-video">{children}</div>
    </div>
  );
}

function Conn({ label, ok, warn, okText = "", offText, warnText = "" }: { label: string; ok: boolean; warn?: boolean; okText?: string; offText: string; warnText?: string }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <Circle className={cn("h-4 w-4 shrink-0", warn ? "animate-live text-warning" : "text-muted-foreground")} />}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={cn("max-w-[60%] text-right text-xs", ok ? "text-success" : warn ? "text-warning" : "text-muted-foreground")}>{ok ? okText : warn ? warnText : offText}</span>
    </li>
  );
}

function StatusPill({ status, time }: { status: Status; time: string }) {
  const map = {
    paused: ["Paused", "bg-muted text-muted-foreground"],
    idle: ["Offline", "bg-muted text-muted-foreground"],
    connecting: ["Connecting…", "bg-warning/15 text-warning"],
    live: [`Live · ${time}`, "bg-destructive/15 text-destructive"],
    error: ["Engine error", "bg-destructive/15 text-destructive"],
  } as const;
  const [text, cls] = map[status];
  return (
    <span className={cn("hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium sm:flex", cls)}>
      <span className={cn("h-1.5 w-1.5 rounded-full bg-current", status === "live" && "animate-live")} />
      {text}
    </span>
  );
}

function Stat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted px-2 py-2">
      <p className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground"><Icon className="h-3 w-3" />{label}</p>
      <p className="font-display text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Field({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between">
        <Label className="panel-label">{label}</Label>
        {value && <span className="text-xs tabular-nums text-muted-foreground">{value}</span>}
      </div>
      {children}
    </div>
  );
}

function ToggleRow({ icon: Icon, label, checked, onChange }: { icon: React.ComponentType<{ className?: string }>; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="flex-1">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
