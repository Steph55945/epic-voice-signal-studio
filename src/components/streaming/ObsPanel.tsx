import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, MonitorPlay, Plug, Unplug, Radio, Video, VideoOff, CircleAlert, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import type { ObsState } from "@/hooks/use-obs";
import { Chip, Panel, type Tone } from "./StreamingParts";

const STATUS: Record<ObsState["status"], { label: string; tone: Tone }> = {
  disconnected: { label: "Not connected", tone: "neutral" },
  connecting: { label: "Connecting…", tone: "neutral" },
  authenticating: { label: "Signing in…", tone: "neutral" },
  connected: { label: "Connected", tone: "working" },
  error: { label: "Connection failed", tone: "error" },
};

const SETUP = [
  "Open OBS Studio 28 or newer on this computer.",
  "Go to Tools → WebSocket Server Settings and tick “Enable WebSocket server”.",
  "Click “Show Connect Info”, then copy the port and password here.",
  "Press Connect. If your browser asks about local network access, choose Allow.",
];

export function ObsPanel({ obs }: { obs: ObsState }) {
  const [password, setPassword] = useState("");
  const s = STATUS[obs.status];
  const connected = obs.status === "connected";
  const working = obs.status === "connecting" || obs.status === "authenticating";
  const streaming = !!obs.stream?.outputActive;

  return (
    <Panel id="obs" icon={MonitorPlay} title="OBS Studio" badge={<Chip tone={s.tone}>{s.label}</Chip>}
      description="Connects directly to OBS's built-in WebSocket server on this computer. Status is shown only when OBS confirms the connection.">
      {!connected && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); obs.connect(password); }}>
          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
            <div className="space-y-1"><Label htmlFor="obs-host" className="text-[11px] text-muted-foreground">Host</Label><Input id="obs-host" value={obs.host} onChange={(e) => obs.setHost(e.target.value)} className="h-8" autoComplete="off" /></div>
            <div className="space-y-1"><Label htmlFor="obs-port" className="text-[11px] text-muted-foreground">Port</Label><Input id="obs-port" type="number" value={obs.port} onChange={(e) => obs.setPort(Number(e.target.value))} className="h-8" /></div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="obs-pass" className="text-[11px] text-muted-foreground">Server password <span className="font-normal">(kept in this tab only)</span></Label>
            <PasswordInput id="obs-pass" value={password} onChange={(e) => setPassword(e.target.value)} className="h-8" autoComplete="off" placeholder="Leave empty if authentication is off" />
          </div>
          <Button type="submit" size="sm" className="w-full" disabled={working || !obs.supported}>{working ? <Loader2 className="animate-spin" /> : <Plug />} {working ? s.label : "Connect to OBS"}</Button>
        </form>
      )}

      {obs.error && (
        <div role="alert" className="flex gap-2 rounded-lg border-l-2 border-destructive bg-destructive/10 p-3 text-xs">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div><p className="font-semibold text-destructive">Couldn't connect to OBS</p><p className="mt-1 text-muted-foreground">{obs.error}</p></div>
        </div>
      )}

      {connected && (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-muted/50 p-2"><dt className="text-[11px] text-muted-foreground">OBS version</dt><dd className="font-medium">{obs.version?.obsVersion ?? "…"}</dd></div>
            <div className="rounded-lg bg-muted/50 p-2"><dt className="text-[11px] text-muted-foreground">OBS output</dt><dd className="font-medium">{obs.video ? `${obs.video.outputWidth}×${obs.video.outputHeight} · ${Math.round(obs.video.fpsNumerator / obs.video.fpsDenominator)} fps` : "…"}</dd></div>
          </dl>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5">
              <div><p className="text-xs font-medium">OBS Virtual Camera</p><p className="text-[11px] text-muted-foreground">{obs.virtualCam === null ? "Status unavailable" : obs.virtualCam ? "Running — visible to call apps" : "Stopped"}</p></div>
              {obs.virtualCam
                ? <Button size="sm" variant="outline" onClick={() => void obs.stopVirtualCam()} disabled={!!obs.busy}><VideoOff /> Stop</Button>
                : <Button size="sm" onClick={() => void obs.startVirtualCam()} disabled={!!obs.busy || obs.virtualCam === null}><Video /> Start</Button>}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5">
              <div><p className="text-xs font-medium">OBS stream</p><p className="text-[11px] text-muted-foreground">{streaming ? `Live from OBS${obs.stream?.outputTimecode ? ` · ${obs.stream.outputTimecode.slice(0, 8)}` : ""}` : "Not streaming"}</p></div>
              {streaming
                ? <Button size="sm" variant="outline" onClick={() => void obs.stopStream()} disabled={!!obs.busy}><Radio /> Stop</Button>
                : <Button size="sm" variant="outline" onClick={() => void obs.startStream()} disabled={!!obs.busy}><Radio /> Start</Button>}
            </div>
            <p className="text-[11px] text-muted-foreground">These buttons control whatever your current OBS scene shows. Epic Yo's AI face isn't sent into OBS yet.</p>
            {obs.actionError && <p role="alert" className="text-xs text-destructive">{obs.actionError}</p>}
          </div>
          <Button size="sm" variant="ghost" className="w-full" onClick={obs.disconnect}><Unplug /> Disconnect</Button>
        </div>
      )}

      {!connected && (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="panel-label">Setup</p>
          <ol className="space-y-2">
            {SETUP.map((step, i) => (
              <li key={step} className="flex gap-2.5 text-xs text-muted-foreground">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gradient-brand text-[10px] font-bold text-primary-foreground">{i + 1}</span>{step}
              </li>
            ))}
          </ol>
          <Button size="sm" variant="link" className="h-auto px-0 text-xs" asChild><Link to="/obs-guide"><BookOpen /> Full OBS & video call guide</Link></Button>
        </div>
      )}
    </Panel>
  );
}
