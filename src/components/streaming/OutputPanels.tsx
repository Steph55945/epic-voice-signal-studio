import { useEffect, useState } from "react";
import { Camera, Download, Speaker, Play, Loader2, RefreshCw, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAudioOutput } from "@/hooks/use-audio-output";
import type { OutputSettingsState } from "@/hooks/use-output-settings";
import type { ObsState } from "@/hooks/use-obs";
import { OUTPUT_FPS, OUTPUT_RESOLUTIONS, validateDeviceName, virtualCameraBridge, type OutputResolution } from "@/lib/streaming";
import { Chip, Panel } from "./StreamingParts";

export function VirtualCameraPanel({ out, obs }: { out: OutputSettingsState; obs: ObsState }) {
  const s = out.settings;
  const [name, setName] = useState(s.deviceName);
  const [nameError, setNameError] = useState<string | null>(null);
  useEffect(() => setName(s.deviceName), [s.deviceName]);
  const res = OUTPUT_RESOLUTIONS[s.resolution];
  const obsFps = obs.video ? Math.round(obs.video.fpsNumerator / obs.video.fpsDenominator) : null;
  const mismatch = obs.video && (obs.video.outputWidth !== res.width || obs.video.outputHeight !== res.height || obsFps !== s.fps);

  return (
    <Panel icon={Camera} title="Virtual camera output" badge={<Chip tone="awaiting">Awaiting desktop companion</Chip>}
      description="A website can't create a system camera. These settings are saved for the Epic Yo desktop companion, which will register the camera Zoom, Meet, Discord and Teams can pick.">
      <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border p-3">
        <div><p className="text-xs font-medium">Desktop companion</p><p className="text-[11px] text-muted-foreground">{virtualCameraBridge ? "Detected" : "Not available yet — in development"}</p></div>
        <Button size="sm" variant="outline" disabled><Download /> Coming later</Button>
      </div>

      <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); const err = validateDeviceName(name); setNameError(err); if (!err) out.update({ deviceName: name.trim() }); }}>
        <Label htmlFor="vc-name" className="text-xs">Camera name shown in apps</Label>
        <div className="flex gap-2">
          <Input id="vc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} className="h-8" />
          <Button type="submit" size="sm" variant="secondary" disabled={name.trim() === s.deviceName}>Save</Button>
        </div>
        {nameError && <p role="alert" className="text-xs text-destructive">{nameError}</p>}
      </form>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Resolution</Label>
          <Select value={s.resolution} onValueChange={(v) => out.update({ resolution: v as OutputResolution })}>
            <SelectTrigger className="h-8 text-xs" aria-label="Output resolution"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(OUTPUT_RESOLUTIONS) as OutputResolution[]).map((k) => <SelectItem key={k} value={k}>{OUTPUT_RESOLUTIONS[k].label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Frame rate</Label>
          <Select value={String(s.fps)} onValueChange={(v) => out.update({ fps: Number(v) as typeof s.fps })}>
            <SelectTrigger className="h-8 text-xs" aria-label="Output frame rate"><SelectValue /></SelectTrigger>
            <SelectContent>{OUTPUT_FPS.map((f) => <SelectItem key={f} value={String(f)}>{f} fps</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {s.fps === 60 && <p className="text-[11px] text-warning">60 fps needs a strong GPU; most call apps send 30 fps anyway.</p>}
      {mismatch && <p className="text-[11px] text-warning">OBS is set to {obs.video!.outputWidth}×{obs.video!.outputHeight} at {obsFps} fps. Match OBS (Settings → Video) to avoid scaling.</p>}

      <div className="space-y-1">
        <Label className="text-xs">Video source</Label>
        <Select value={s.source} onValueChange={(v) => out.update({ source: v as typeof s.source })}>
          <SelectTrigger className="h-8 text-xs" aria-label="Video source"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ai-output">AI-transformed face</SelectItem><SelectItem value="camera-passthrough">Camera with browser effects only</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="flex items-center justify-between gap-3"><Label htmlFor="vc-mirror" className="text-xs">Mirror output</Label><Switch id="vc-mirror" checked={s.mirror} onCheckedChange={(mirror) => out.update({ mirror })} /></div>
      <p className="text-[11px] text-muted-foreground">Saved on this device. Most call apps mirror your self-view automatically — leave this off so others see you the right way round.</p>
    </Panel>
  );
}

export function AudioOutputPanel({ out }: { out: OutputSettingsState }) {
  const a = useAudioOutput();
  const s = out.settings;
  const known = !s.audioOutputId || a.devices.some((d) => d.deviceId === s.audioOutputId);
  const unlabeled = a.devices.length > 0 && a.devices.every((d) => !d.label);

  return (
    <Panel icon={Speaker} title="Audio output" badge={a.supported === false ? <Chip tone="neutral">System default only</Chip> : <Chip tone="working">Speaker test works</Chip>}
      description="Choose where Epic Yo previews play and test it. Sending your transformed voice into calls needs the companion's virtual microphone.">
      <div className="space-y-1">
        <div className="flex items-center justify-between"><Label className="text-xs">Speakers / headphones</Label>
          <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Refresh audio devices" onClick={() => void a.refresh()}><RefreshCw className="!size-3" /></Button></div>
        <Select value={known ? s.audioOutputId || "default" : "default"} onValueChange={(v) => out.update({ audioOutputId: v === "default" ? "" : v })} disabled={a.supported === false}>
          <SelectTrigger className="h-8 text-xs" aria-label="Audio output device"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="default">System default</SelectItem>
            {a.devices.map((d, i) => <SelectItem key={d.deviceId} value={d.deviceId}>{d.label || `Output device ${i + 1}`}</SelectItem>)}
          </SelectContent>
        </Select>
        {a.supported === false && <p className="text-[11px] text-muted-foreground">This browser can't switch speakers. Use Chrome or Edge, or change the output in your system sound settings.</p>}
        {unlabeled && <p className="text-[11px] text-muted-foreground">Allow microphone access once (Diagnostics) to see device names.</p>}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between"><Label htmlFor="out-vol" className="text-xs">Preview volume</Label><span className="text-xs tabular-nums text-muted-foreground">{s.audioVolume}%</span></div>
        <Slider id="out-vol" aria-label="Preview volume" min={0} max={100} step={1} value={[s.audioVolume]} onValueChange={(v) => out.update({ audioVolume: v[0] ?? 0 })} />
      </div>
      <Button size="sm" variant="outline" onClick={() => void a.playTest(s.audioOutputId, s.audioVolume)} disabled={a.playing}>{a.playing ? <Loader2 className="animate-spin" /> : <Play />} {a.playing ? "Playing test sound…" : "Play test sound"}</Button>
      {a.error && <p role="alert" className="flex items-center gap-1.5 text-xs text-destructive"><CircleAlert className="h-3.5 w-3.5" />{a.error}</p>}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <div><Label htmlFor="vmic" className="text-xs">Epic Yo virtual microphone</Label><p className="text-[11px] text-muted-foreground">Preference saved · needs the desktop companion</p></div>
        <Switch id="vmic" checked={s.virtualMic} onCheckedChange={(virtualMic) => out.update({ virtualMic })} />
      </div>
    </Panel>
  );
}
