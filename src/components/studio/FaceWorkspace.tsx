import { useRef, useState } from "react";
import { Upload, Trash2, ScanFace, Check, ImageIcon, Loader2, Play, Pause, Square, RotateCcw, Cpu, Activity, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SAMPLE_DETECTION, type FaceWorkspaceState } from "@/hooks/use-face-workspace";
import type { GpuStreamPhase, GpuStreamStats, SettingsSyncPhase } from "@/hooks/use-gpu-stream";
import type { FaceAsset } from "@/lib/face-transformation";
import { QUALITY_PRESETS, type Quality } from "@/lib/gpu-stream";
import { cn } from "@/lib/utils";

export type FaceLiveSession = {
  phase: GpuStreamPhase;
  activeFace: FaceAsset | null;
  stats: GpuStreamStats;
  settingsPhase: SettingsSyncPhase;
  settingsError: string | null;
  framesReceived: number;
};

export function FaceLibrary({ workspace, cameraOn, liveSession }: { workspace: FaceWorkspaceState; cameraOn: boolean; liveSession?: FaceLiveSession }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [sampleDetection, setSampleDetection] = useState(false);
  const live = liveSession?.phase === "live";
  return (
    <section className="min-w-0 border-y border-border py-5" aria-label="Face transformation workspace">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Face workspace</h2>
          <p className="mt-1 text-xs text-muted-foreground">{live ? "AI engine · Connected to live session" : "AI engine · Awaiting integration"}</p>
        </div>
        <span className="text-xs text-muted-foreground">{workspace.faces.length} library image{workspace.faces.length === 1 ? "" : "s"}</span>
      </div>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="panel-label">Face library</h3>
            <Button size="sm" variant="ghost" onClick={() => input.current?.click()} disabled={workspace.uploading}><Upload /> Upload</Button>
          </div>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" aria-label="Upload face images" onChange={(event) => { void workspace.upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <div
            className={cn("mb-4 flex min-h-24 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-4 text-center transition-colors", dragging ? "border-primary bg-primary/10" : "border-border bg-muted/30")}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); void workspace.upload(Array.from(event.dataTransfer.files)); }}
          >
            <Button variant="ghost" className="max-w-full" onClick={() => input.current?.click()} disabled={workspace.uploading}>
              {workspace.uploading ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Upload />}
              {workspace.uploading ? "Validating images…" : "Choose or drop face images"}
            </Button>
            <p className="text-[11px] text-muted-foreground">JPG, PNG, WebP · Up to 10 MB · 128 × 128 minimum</p>
          </div>
          {workspace.uploadMessage && <p role="status" className="mb-3 text-xs text-success">{workspace.uploadMessage}</p>}
          <p className="mb-3 text-[11px] text-muted-foreground">Session only · Images stay in this browser tab.</p>
          {workspace.faces.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3">
              {workspace.faces.map((face) => {
                const selected = workspace.selected?.id === face.id;
                const liveFace = live && liveSession.activeFace?.id === face.id;
                return (
                  <div key={face.id} className={cn("min-w-0 overflow-hidden rounded-lg border bg-card", selected ? "border-primary" : "border-border")}>
                    <Button variant="ghost" className="relative block h-auto w-full overflow-hidden rounded-none p-0" onClick={() => workspace.select(face.id)} aria-label={`Select ${face.name}`} aria-pressed={selected}>
                      <img src={face.url} alt={face.name} className="aspect-square w-full object-cover" />
                      {face.sample && <span className="absolute left-2 top-2 rounded-sm bg-background/90 px-1.5 py-1 text-[10px] text-muted-foreground">Sample image</span>}
                      {liveFace && <span className="absolute right-2 top-2 rounded-sm bg-success px-1.5 py-1 text-[10px] font-medium text-success-foreground">Live now</span>}
                      {selected && <span className="absolute bottom-2 left-2 rounded-sm bg-background/90 px-1.5 py-1 text-[10px] font-medium">Active target face</span>}
                      {selected && <span className="absolute bottom-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground"><Check /></span>}
                    </Button>
                    <div className="flex items-center gap-1 p-2">
                      <Input key={`${face.id}-name`} defaultValue={face.name} maxLength={60} aria-label={`Rename ${face.name}`} className="h-8 min-w-0 border-transparent bg-transparent px-1 text-xs shadow-none" onBlur={(event) => workspace.rename(face.id, event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
                      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" title={`Remove ${face.name}`} aria-label={`Remove ${face.name}`} onClick={() => workspace.remove(face.id)}><Trash2 /></Button>
                    </div>
                    <p className="px-3 pb-2 text-[10px] text-muted-foreground">{face.width} × {face.height} · {face.sample ? "Sample" : "Not face-verified"}</p>
                  </div>
                );
              })}
            </div>
          ) : <div className="flex min-h-36 flex-col items-center justify-center gap-2 text-sm text-muted-foreground"><ImageIcon /><p>No face images</p></div>}
        </div>
        <div className="min-w-0 lg:border-l lg:border-border lg:pl-6">
          <h3 className="panel-label mb-4">Target face detection</h3>
          <div className="mb-4 flex items-center gap-3 border-b border-border pb-4">
            <ScanFace className="h-6 w-6 shrink-0 text-accent" />
            <div>
              <p className="text-sm">{sampleDetection ? "Sample detection" : live ? "Worker face detection active" : "Live detection unavailable"}</p>
              <p className="mt-1 text-xs text-muted-foreground">{sampleDetection ? "Not detected from your camera" : live ? "The GPU tracks a face in each camera frame" : cameraOn ? "Camera connected · Detector not connected" : "Camera off · Detector not connected"}</p>
            </div>
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <Button variant={sampleDetection ? "secondary" : "outline"} size="sm" onClick={() => { setSampleDetection((value) => !value); workspace.selectTarget(undefined); }}>{sampleDetection ? "Live camera targets" : "View sample target"}</Button>
          </div>
          {sampleDetection ? (
            <>
              <Button variant="outline" className={cn("flex h-auto w-full justify-start gap-3 whitespace-normal p-3 text-left", workspace.target ? "border-primary bg-primary/10" : "")} onClick={() => workspace.selectTarget(SAMPLE_DETECTION)} aria-label="Select sample target face" aria-pressed={!!workspace.target}>
                <img src={SAMPLE_DETECTION.thumbnailUrl} alt="Sample target portrait" className="h-16 w-16 shrink-0 rounded-md object-cover" />
                <span className="min-w-0 flex-1"><span className="block text-sm">Face 01</span><span className="mt-1 block text-xs text-muted-foreground">Sample target · Not live</span></span>
                {workspace.target && <Check className="text-primary" />}
              </Button>
              <p className="mt-3 text-xs text-muted-foreground">Sample selection only · No camera analysis or AI processing.</p>
            </>
          ) : live ? (
            <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-lg border border-success/40 bg-success/5 p-4 text-center"><ScanFace className="h-8 w-8 text-success" /><p className="text-sm">Detection running on GPU</p><span className="text-xs text-muted-foreground">Individual camera detections are not returned to this panel.</span></div>
          ) : (
            <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-4 text-center"><ScanFace className="h-8 w-8 text-muted-foreground" /><p className="text-sm text-muted-foreground">No live detections available</p><span className="text-xs text-muted-foreground">Awaiting face detection integration</span></div>
          )}
          <dl className="mt-5 space-y-3 text-xs">
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Active target face</dt><dd className="max-w-[60%] truncate">{workspace.selected?.name ?? "Not selected"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Camera target</dt><dd>{live ? "Tracked by GPU worker" : workspace.target ? "Face 01 · Sample" : "Not selected"}</dd></div>
            {live && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Live worker face</dt><dd className="max-w-[60%] truncate">{liveSession.activeFace?.name ?? "Not selected"}</dd></div>}
          </dl>
        </div>
      </div>
    </section>
  );
}

export function TransformationControls({ workspace, liveSession, onRestart, onStop }: { workspace: FaceWorkspaceState; liveSession?: FaceLiveSession; onRestart?: () => void; onStop?: () => void }) {
  const { settings, phase } = workspace;
  const live = liveSession?.phase === "live";
  const faceChanged = live && !!workspace.selected && liveSession.activeFace?.id !== workspace.selected.id;
  const status = live ? faceChanged ? "Face change pending" : "GPU session live" : { idle: "Ready for setup", "awaiting-engine": "Awaiting AI integration", paused: "Request paused", stopped: "Request stopped" }[phase];
  const syncStatus = liveSession?.settingsPhase === "sending" ? "Sending settings to GPU…" : liveSession?.settingsPhase === "error" ? "Last settings update was rejected" : "Strength and Quality updates confirmed by GPU";
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold">Face transformation</h2></div>
      {live ? (
        <div className={cn("border-l-2 p-3", faceChanged ? "border-warning bg-warning/10" : "border-success bg-success/10")}>
          <p className={cn("text-xs font-semibold", faceChanged ? "text-warning" : "text-success")}>{faceChanged ? "Restart to use the selected face" : "GPU engine connected"}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {faceChanged ? `${workspace.selected?.name} is the active target face. ${liveSession.activeFace?.name ?? "The previous face"} remains on the worker until restart.` : syncStatus}
          </p>
        </div>
      ) : (
        <div className="border-l-2 border-warning bg-warning/10 p-3"><p className="text-xs font-semibold text-warning">GPU engine not connected</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Preferences only · No face transformation is running.</p></div>
      )}
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-muted">{workspace.selected ? <img src={workspace.selected.url} alt="Selected active target face" className="h-full w-full object-cover" /> : <ImageIcon className="text-muted-foreground" />}</div>
        <div className="min-w-0"><p className="truncate text-sm">{workspace.selected?.name ?? "No source selected"}</p><p className="mt-1 text-xs text-muted-foreground">{workspace.selected ? "Active target face" : "Choose a face from the library"}{workspace.target ? " · Camera target: Face 01 · Sample" : ""}</p></div>
      </div>
      {([["strength", "Transformation strength"], ["blending", "Blending"]] as const).map(([key, label]) => (
        <div key={key}>
          <div className="mb-3 flex justify-between gap-2"><Label htmlFor={`face-${key}`} className="text-xs">{label}</Label><span className="text-xs tabular-nums text-muted-foreground">{settings[key]}%</span></div>
          <Slider id={`face-${key}`} aria-label={label} value={[settings[key]]} min={0} max={100} step={1} onValueChange={(value) => workspace.updateSettings({ [key]: value[0] ?? 0 })} />
        </div>
      ))}
      <div>
        <Label htmlFor="face-quality" className="mb-2 block text-xs">Quality preference</Label>
        <Select value={settings.quality} onValueChange={(value) => workspace.updateSettings({ quality: value as Quality })}>
          <SelectTrigger id="face-quality" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{(Object.keys(QUALITY_PRESETS) as Quality[]).map((quality) => <SelectItem key={quality} value={quality}>{QUALITY_PRESETS[quality].label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="flex items-center justify-between gap-3"><Label htmlFor="preserve-expression" className="text-xs">Preserve expression</Label><Switch id="preserve-expression" checked={settings.preserveExpression} onCheckedChange={(preserveExpression) => workspace.updateSettings({ preserveExpression })} /></div>
      {live && <p className="text-[11px] leading-relaxed text-muted-foreground">The current Inswapper model applies Strength and Quality. Blending and Preserve expression are sent to the worker, but need a model with separate controls for those effects.</p>}
      <div className="border-t border-border pt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="panel-label">Processing status</p><span role="status" className={cn("text-xs", live && !faceChanged ? "text-success" : "text-warning")}>{status}</span></div>
        <p className="mb-4 text-xs text-muted-foreground">
          {live
            ? liveSession.framesReceived ? `${liveSession.framesReceived.toLocaleString()} transformed frames received from the GPU.` : "Connected to the GPU · Waiting for transformed frames."
            : phase === "awaiting-engine" ? "Setup prepared. No processing begins until a real engine is integrated."
              : phase === "paused" ? "Preparation request paused. No AI frames were generated."
                : phase === "stopped" ? "Preparation request stopped. No AI frames were generated."
                  : "No transformed frames received."}
        </p>
        {live ? (
          <div className="grid grid-cols-2 gap-2">
            {faceChanged && <Button onClick={onRestart} disabled={!onRestart}><RotateCcw /> Restart with selected face</Button>}
            <Button variant={faceChanged ? "outline" : "destructive"} onClick={onStop} disabled={!onStop}><Square /> Stop live</Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2"><Button onClick={() => workspace.control("start")} disabled={workspace.uploading || phase === "awaiting-engine"}><Play /> {phase === "paused" ? "Resume request" : "Start request"}</Button><Button variant="outline" onClick={() => workspace.control("pause")} disabled={phase !== "awaiting-engine"}><Pause /> Pause</Button><Button variant="outline" onClick={() => workspace.control("stop")} disabled={phase === "idle" || phase === "stopped"}><Square /> Stop</Button><Button variant="ghost" onClick={() => workspace.control("reset")}><RotateCcw /> Reset</Button></div>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4">
          {[[Activity, "Output FPS"], [Cpu, "Latency"]].map(([Icon, label]) => {
            const MetricIcon = Icon as typeof Activity;
            const value = label === "Output FPS" ? live ? String(liveSession.stats.recvFps) : "—" : live && liveSession.stats.latencyMs != null ? `${liveSession.stats.latencyMs} ms` : "—";
            return <div key={String(label)}><p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><MetricIcon className="h-3 w-3" />{String(label)}</p><p className="mt-1 font-display text-lg">{value}</p></div>;
          })}
        </div>
      </div>
      {liveSession?.settingsError && <div role="alert" className="break-words border-l-2 border-destructive bg-destructive/10 p-3 text-xs leading-relaxed">Settings update failed: {liveSession.settingsError}</div>}
      {workspace.error && <div role="alert" className="break-words border-l-2 border-destructive bg-destructive/10 p-3 text-xs leading-relaxed">{workspace.error}</div>}
    </div>
  );
}
