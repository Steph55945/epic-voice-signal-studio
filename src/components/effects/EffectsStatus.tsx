import { Cpu, MonitorPlay, PlugZap, Unplug, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EffectsWorkspace } from "@/hooks/use-effects-workspace";
import { activeEffects, engineState, type EngineQuality, type EngineState } from "@/lib/effects";
import { SupportBadge } from "./EffectControls";

const STATE_LABEL: Record<EngineState, string> = { "not-connected": "Not connected", connecting: "Connecting", ready: "Ready", processing: "Processing", error: "Error" };

function Pipeline({ icon: Icon, title, detail, state }: { icon: typeof Cpu; title: string; detail: string; state: "running" | EngineState | "idle" }) {
  const chip = state === "running" ? "chip-working" : state === "not-connected" || state === "error" ? "chip-awaiting" : "chip-neutral";
  const label = state === "running" ? "Running" : state === "idle" ? "Not receiving" : STATE_LABEL[state];
  return (
    <li className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1"><p className="text-xs font-medium">{title}</p><p className="text-[11px] text-muted-foreground">{detail}</p></div>
      <span className={chip}>{label}</span>
    </li>
  );
}

export function EffectsStatus({ fx }: { fx: EffectsWorkspace }) {
  const active = activeEffects(fx.settings);
  const working = active.filter((e) => e.support === "browser");
  const awaiting = active.filter((e) => e.support === "engine");
  const video = engineState("video"), voice = engineState("voice");
  const r = fx.routing;

  return (
    <section className="surface space-y-4 p-4" aria-label="Processing and integration status">
      <div className="flex items-center gap-2"><Cpu className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold">Processing status</h2></div>

      <div className="rounded-lg border-l-2 border-warning bg-warning/10 p-3">
        <p className="text-xs font-semibold text-warning">AI effects engines not connected</p>
        <p className="mt-1 text-xs text-muted-foreground">Nothing on this page reaches OBS or your calls yet. Previews run only in this browser tab.</p>
      </div>

      <ul className="divide-y divide-border">
        <Pipeline icon={Eye} title="Browser preview" detail="Video filters and voice effects rendered locally" state="running" />
        <Pipeline icon={PlugZap} title="Video effects engine" detail="Face enhancement, blending, background" state={video} />
        <Pipeline icon={PlugZap} title="Voice effects engine" detail="Live microphone and cloned-voice effects" state={voice} />
        <Pipeline icon={MonitorPlay} title="OBS & call output" detail="Receives effects only after an engine connects" state="idle" />
      </ul>

      <div className="space-y-2">
        <div className="flex items-center justify-between"><p className="panel-label">Active effects</p><span className="text-[11px] text-muted-foreground">{working.length} working · {awaiting.length} awaiting</span></div>
        {active.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {active.map((e) => <li key={e.key} className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px]">{e.label}<SupportBadge support={e.support} short /></li>)}
          </ul>
        ) : <p className="text-xs text-muted-foreground">No effects adjusted — the preview shows your unmodified image.</p>}
        {awaiting.length > 0 && <p className="text-[11px] text-warning">Awaiting effects are saved settings only. They are not applied anywhere yet.</p>}
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2"><p className="panel-label">Engine routing</p><span className="chip-neutral">Saved for later</span></div>
        <div className="flex items-center justify-between gap-3"><Label htmlFor="route-video" className="text-xs">Send video effects to output</Label><Switch id="route-video" checked={r.routeVideo} onCheckedChange={(routeVideo) => fx.setRouting({ routeVideo })} /></div>
        <div className="flex items-center justify-between gap-3"><Label htmlFor="route-voice" className="text-xs">Send voice effects to output</Label><Switch id="route-voice" checked={r.routeVoice} onCheckedChange={(routeVoice) => fx.setRouting({ routeVoice })} /></div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Processing quality</Label>
            <Select value={r.quality} onValueChange={(v) => fx.setRouting({ quality: v as EngineQuality })}>
              <SelectTrigger className="h-8 text-xs" aria-label="Processing quality"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="realtime">Realtime</SelectItem><SelectItem value="balanced">Balanced</SelectItem><SelectItem value="quality">Best quality</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Latency target</Label>
            <Select value={String(r.latencyMs)} onValueChange={(v) => fx.setRouting({ latencyMs: Number(v) as 80 | 150 | 300 })}>
              <SelectTrigger className="h-8 text-xs" aria-label="Latency target"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="80">80 ms</SelectItem><SelectItem value="150">150 ms</SelectItem><SelectItem value="300">300 ms</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        <Button variant="outline" size="sm" className="w-full" disabled><Unplug /> Connect engine — not available yet</Button>
        <p className="text-[11px] text-muted-foreground">These preferences are stored on this device and handed to the engines when integration is added.</p>
      </div>

      {fx.message && <p role="status" aria-live="polite" className="text-xs text-success">{fx.message}</p>}
    </section>
  );
}
