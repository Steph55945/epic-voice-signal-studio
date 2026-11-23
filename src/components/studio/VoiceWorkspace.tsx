import { useRef, useState } from "react";
import { AudioLines, Upload, Loader2, Trash2, Check, Mic, MicOff, Play, Pause, Square, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { VoiceWorkspaceState } from "@/hooks/use-voice-workspace";
import type { MicrophoneState } from "@/hooks/use-microphone";
import type { VoiceSettings } from "@/lib/voice-transformation";
import { cn } from "@/lib/utils";

function duration(seconds: number) { return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`; }
export function Waveform({ peaks, label, accent = false }: { peaks: number[]; label: string; accent?: boolean }) {
  return <svg role="img" aria-label={label} viewBox={`0 0 ${peaks.length * 4} 64`} preserveAspectRatio="none" className={cn("h-16 w-full", accent ? "text-accent" : "text-primary")}>
    <line x1="0" y1="32" x2={peaks.length * 4} y2="32" stroke="currentColor" opacity="0.2" />
    {peaks.map((peak, index) => <rect key={index} x={index * 4} y={32 - Math.max(1, peak * 30)} width="2" height={Math.max(2, peak * 60)} rx="1" fill="currentColor" />)}
  </svg>;
}
export function VoiceLibrary({ workspace }: { workspace: VoiceWorkspaceState }) {
  const upload = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  return <section className="min-w-0 border-y border-border py-5" aria-label="Voice cloning workspace">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Voice workspace</h2><p className="mt-1 text-xs text-muted-foreground">Voice cloning & transformation · Awaiting integration</p></div><span className="text-xs text-muted-foreground">{workspace.profiles.length} reference profile{workspace.profiles.length === 1 ? "" : "s"}</span></div>
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="min-w-0"><div className="mb-3 flex items-center justify-between"><h3 className="panel-label">Voice library</h3><Button size="sm" variant="ghost" onClick={() => upload.current?.click()} disabled={workspace.uploading}><Upload /> Upload audio</Button></div>
        <input ref={upload} type="file" accept=".wav,.mp3,.m4a,.ogg,.webm,.flac" multiple className="hidden" aria-label="Upload voice recordings" onChange={(event) => { void workspace.upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <div className={cn("mb-3 flex min-h-28 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-center", dragging ? "border-primary bg-primary/10" : "border-border bg-muted/30")} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void workspace.upload(Array.from(event.dataTransfer.files)); }}>
          <Button variant="ghost" className="h-auto max-w-full whitespace-normal" disabled={workspace.uploading} onClick={() => upload.current?.click()}>{workspace.uploading ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Upload />}{workspace.uploading ? "Decoding recording…" : "Choose or drop recordings"}</Button><p className="text-[11px] text-muted-foreground">WAV, MP3, M4A, OGG, WebM, FLAC · 25 MB max<br />1 second – 5 minutes · Browser-supported audio</p>
        </div>
        <p className="mb-4 text-[11px] text-muted-foreground">Session only · Reference recordings stay in this tab. Upload only voices you have permission to use.</p>
        {workspace.message && <p role="status" className="mb-3 text-xs text-success">{workspace.message}</p>}
        <div className="max-h-80 space-y-2 overflow-y-auto">{workspace.profiles.map((profile) => <div key={profile.id} className={cn("rounded-lg border p-3", workspace.selected?.id === profile.id ? "border-primary bg-primary/5" : "border-border")}>
          <div className="flex items-center gap-2"><Button size="icon" variant="ghost" className="shrink-0" title={`Select voice ${profile.name}`} aria-label={`Select voice ${profile.name}`} aria-pressed={workspace.selected?.id === profile.id} onClick={() => { workspace.select(profile.id); setPlayerError(null); }}>{workspace.selected?.id === profile.id ? <Check className="text-primary" /> : <AudioLines />}</Button><Input defaultValue={profile.name} maxLength={60} aria-label={`Rename voice ${profile.name}`} className="h-8 min-w-0 border-transparent bg-transparent px-1 text-xs shadow-none" onBlur={(event) => workspace.rename(profile.id, event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" title={`Remove voice ${profile.name}`} aria-label={`Remove voice ${profile.name}`} onClick={() => { workspace.remove(profile.id); setPlayerError(null); }}><Trash2 /></Button></div>
          <p className="mt-1 text-[11px] text-muted-foreground">{duration(profile.duration)} · {Math.round(profile.sampleRate / 1000)} kHz · Reference only · Not cloned</p>
        </div>)}</div>
        {!workspace.profiles.length && <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-muted-foreground"><AudioLines /> No voice profiles yet</div>}
      </div>
      <div className="min-w-0 lg:border-l lg:border-border lg:pl-6">
        <h3 className="panel-label mb-3">Audio previews</h3>
        <div className="grid min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
          <div className="min-w-0"><div className="flex items-center gap-2 text-sm"><Volume2 className="h-4 w-4 text-primary" />Original recording</div><p className="mt-1 truncate text-xs text-muted-foreground">{workspace.selected?.name ?? "No recording selected"}</p>
            <div className="my-3 rounded-md bg-muted/40 px-2"><Waveform peaks={workspace.selected?.waveform ?? Array(80).fill(0)} label="Original recording waveform" /></div>
            {workspace.selected ? <audio key={workspace.selected.id} src={workspace.selected.url} controls preload="metadata" className="h-10 w-full min-w-0" aria-label="Original audio preview" onError={() => setPlayerError("Playback unavailable for this recording. Try WAV or MP3.")} /> : <p className="flex h-10 items-center text-xs text-muted-foreground">Upload a recording to preview.</p>}
            <p className="mt-2 text-[11px] text-muted-foreground">Unmodified source audio</p>
          </div>
          <div className="min-w-0"><div className="flex items-center gap-2 text-sm"><AudioLines className="h-4 w-4 text-accent" />Transformed audio</div><p className="mt-1 text-xs text-warning">Awaiting AI integration</p><div className="my-3 rounded-md bg-muted/40 px-2"><Waveform peaks={Array(80).fill(0)} accent label="No transformed audio received" /></div><audio controls className="h-10 w-full min-w-0 opacity-50" aria-label="Transformed audio preview unavailable" /><p className="mt-2 text-[11px] text-muted-foreground">No generated audio · Playback unavailable</p></div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs"><div><dt className="text-muted-foreground">AI latency</dt><dd className="mt-1 text-lg">—</dd></div><div><dt className="text-muted-foreground">Processed audio</dt><dd className="mt-1 text-lg">—</dd></div></dl>
      </div>
    </div>
    {(workspace.error || playerError) && <div role="alert" className="mt-4 break-words border-l-2 border-destructive bg-destructive/10 p-3 text-xs">{workspace.error || playerError}</div>}
  </section>;
}

const sliders: { key: "pitch" | "tone" | "speed" | "volume" | "similarity" | "warmth" | "clarity"; label: string; min: number; max: number; unit: string }[] = [
  { key: "pitch", label: "Pitch", min: -12, max: 12, unit: " st" },
  { key: "tone", label: "Tone · dark to bright", min: -100, max: 100, unit: "" },
  { key: "speed", label: "Speed", min: 50, max: 150, unit: "%" },
  { key: "volume", label: "Output volume", min: 0, max: 200, unit: "%" },
  { key: "similarity", label: "Voice similarity", min: 0, max: 100, unit: "%" },
  { key: "warmth", label: "Warmth", min: 0, max: 100, unit: "%" },
  { key: "clarity", label: "Clarity", min: 0, max: 100, unit: "%" },
];
export function VoiceControls({ workspace, mic }: { workspace: VoiceWorkspaceState; mic: MicrophoneState }) {
  const statuses = { idle: "Ready for setup", "awaiting-engine": "Awaiting AI integration", paused: "Request paused", stopped: "Request stopped" };
  return <div className="space-y-5">
    <div className="flex items-center gap-2"><AudioLines className="h-4 w-4 text-accent" /><h2 className="text-sm font-semibold">Voice transformation</h2></div>
    <div className="border-l-2 border-warning bg-warning/10 p-3"><p className="text-xs font-semibold text-warning">GPU voice engine not connected</p><p className="mt-1 text-xs text-muted-foreground">Preferences only · No voice cloning or transformation is running.</p></div>
    {workspace.target && <div className="rounded-lg border border-primary/40 bg-primary/5 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="panel-label">Library voice</p><p className="mt-1 truncate text-sm font-medium">{workspace.target.name}</p><p className="text-[11px] text-muted-foreground">Demo profile · {workspace.target.language} · {workspace.target.accent} · Not cloned</p></div><Button size="sm" variant="ghost" onClick={workspace.clearTarget} aria-label="Clear library voice">Clear</Button></div></div>}
    <div><Label className="mb-2 block text-xs" htmlFor="voice-reference">Reference voice</Label><Select value={workspace.selected?.id ?? ""} onValueChange={workspace.select}><SelectTrigger id="voice-reference" className="w-full"><SelectValue placeholder={workspace.target ? "Or choose an uploaded recording" : "Upload a reference recording"} /></SelectTrigger><SelectContent>{workspace.profiles.map((profile) => <SelectItem value={profile.id} key={profile.id}>{profile.name}</SelectItem>)}</SelectContent></Select></div>
    <div><Label className="mb-2 block text-xs">Transformation input</Label><div className="grid grid-cols-2 gap-2"><Button size="sm" variant={workspace.input === "recording" ? "secondary" : "outline"} aria-pressed={workspace.input === "recording"} onClick={() => workspace.changeInput("recording")}><AudioLines /> Recording</Button><Button size="sm" variant={workspace.input === "microphone" ? "secondary" : "outline"} aria-pressed={workspace.input === "microphone"} onClick={() => workspace.changeInput("microphone")}><Mic /> Live mic</Button></div></div>
    <div className="space-y-4 border-y border-border py-4">
      <div className="flex items-center justify-between gap-2"><h3 className="panel-label">Microphone input</h3><span role="status" className={cn("text-xs", mic.active ? "text-success" : "text-muted-foreground")}>{mic.phase === "starting" ? "Starting…" : mic.active ? mic.muted ? "On · muted" : "Monitoring" : mic.phase === "error" ? "Microphone error" : "Off"}</span></div>
      <Select value={mic.deviceId} onValueChange={mic.changeDevice} onOpenChange={(open) => { if (open) void mic.refreshDevices(); }}><SelectTrigger className="w-full" aria-label="Microphone device"><SelectValue placeholder="Default microphone" /></SelectTrigger><SelectContent>{mic.devices.map((device, index) => <SelectItem key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</SelectItem>)}</SelectContent></Select>
      <Waveform peaks={mic.waveform} label="Live microphone waveform" accent />
      <div><div className="mb-2 flex justify-between text-xs"><span className="text-muted-foreground">Input level</span><span className="tabular-nums">{Math.round(mic.level)}%</span></div><div role="meter" aria-label="Microphone input level" aria-valuenow={Math.round(mic.level)} aria-valuemin={0} aria-valuemax={100} className="flex h-2 gap-0.5">{Array.from({ length: 24 }, (_, index) => <span key={index} className={cn("flex-1 rounded-sm", mic.active && !mic.muted && mic.level > index / 24 * 100 ? index > 19 ? "bg-destructive" : index > 15 ? "bg-warning" : "bg-success" : "bg-muted")} />)}</div></div>
      <div className="grid grid-cols-2 gap-2"><Button onClick={mic.active || mic.phase === "starting" ? mic.stop : () => void mic.start()} variant={mic.active ? "outline" : "default"}>{mic.active || mic.phase === "starting" ? <><MicOff />{mic.phase === "starting" ? "Cancel" : "Mic off"}</> : <><Mic />Mic on</>}</Button><Button variant="secondary" disabled={!mic.active} onClick={() => mic.changeMute(!mic.muted)}>{mic.muted ? "Unmute" : "Mute"}</Button></div>
      <div className="flex items-center justify-between"><Label htmlFor="voice-noise" className="text-xs">Noise suppression</Label><Switch id="voice-noise" checked={mic.noise} onCheckedChange={mic.changeNoise} /></div>
      <div><div className="mb-3 flex justify-between text-xs"><Label htmlFor="voice-gain" className="text-xs">Mic gain</Label><span className="text-muted-foreground">{mic.gain}%</span></div><Slider id="voice-gain" aria-label="Microphone gain" min={0} max={200} value={[mic.gain]} onValueChange={(values) => mic.changeGain(values[0] ?? 100)} /></div>
      {mic.error && <p role="alert" className="break-words text-xs text-destructive">{mic.error}</p>}
    </div>
    <h3 className="panel-label">Transformation preferences</h3>
    {sliders.map(({ key, label, min, max, unit }) => <div key={key}><div className="mb-3 flex justify-between gap-2"><Label htmlFor={`voice-${key}`} className="text-xs">{label}</Label><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{workspace.settings[key]}{unit}</span></div><Slider id={`voice-${key}`} aria-label={label} min={min} max={max} value={[workspace.settings[key]]} onValueChange={(values) => workspace.updateSettings({ [key]: values[0] ?? 0 })} /></div>)}
    <div className="flex items-center justify-between gap-3"><Label htmlFor="voice-emotion" className="text-xs">Preserve emotion</Label><Switch id="voice-emotion" checked={workspace.settings.preserveEmotion} onCheckedChange={(preserveEmotion) => workspace.updateSettings({ preserveEmotion })} /></div>
    <div><Label htmlFor="voice-quality" className="mb-2 block text-xs">Quality preference</Label><Select value={workspace.settings.quality} onValueChange={(quality) => workspace.updateSettings({ quality: quality as VoiceSettings["quality"] })}><SelectTrigger id="voice-quality" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="realtime">Low latency</SelectItem><SelectItem value="balanced">Balanced</SelectItem><SelectItem value="studio">Studio quality</SelectItem></SelectContent></Select></div>
    <div className="border-t border-border pt-4"><p className="panel-label mb-2">Processing status</p><p role="status" className="text-xs text-warning">{statuses[workspace.phase]}</p><p className="my-3 text-xs text-muted-foreground">{workspace.phase === "awaiting-engine" ? "Request prepared. No audio processing begins until a real engine is integrated." : "No transformed audio received."}</p><div className="grid grid-cols-2 gap-2"><Button disabled={workspace.uploading || workspace.phase === "awaiting-engine"} onClick={() => workspace.control("start", mic.active && !mic.muted)}><Play />{workspace.phase === "paused" ? "Resume voice" : "Start voice"}</Button><Button variant="outline" disabled={workspace.phase !== "awaiting-engine"} onClick={() => workspace.control("pause", mic.active)}><Pause />Pause</Button><Button variant="outline" disabled={workspace.phase === "idle" || workspace.phase === "stopped"} onClick={() => workspace.control("stop", mic.active)}><Square />Stop voice</Button><Button variant="ghost" onClick={() => workspace.control("reset", mic.active)}><RotateCcw />Reset voice</Button></div></div>
    {workspace.error && <div role="alert" className="break-words border-l-2 border-destructive bg-destructive/10 p-3 text-xs">{workspace.error}</div>}
  </div>;
}