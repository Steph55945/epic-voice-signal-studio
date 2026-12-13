import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Columns2, Eye, FlipHorizontal2, Loader2, Play, Square, SquareSplitHorizontal, AudioLines } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCamera } from "@/hooks/use-camera";
import type { EffectsWorkspace } from "@/hooks/use-effects-workspace";
import { useVoiceLibrary } from "@/lib/voice-library-store";
import { cssFilter, sharpenKernel } from "@/lib/effects";
import { RECORDING_PREVIEW_SECONDS, renderRecordingEffectPreview, renderVoiceEffectPreview } from "@/lib/voice-effects";
import sampleOriginal from "@/assets/sample-original.jpg";
import { cn } from "@/lib/utils";
import { Segmented } from "./EffectControls";

type CameraState = ReturnType<typeof useCamera>;

function Media({ camera, live, filter, mirror, primaryRef, label }: {
  camera: CameraState; live: boolean; filter: string; mirror: boolean; primaryRef?: React.RefObject<HTMLVideoElement | null>; label: string;
}) {
  const own = useRef<HTMLVideoElement>(null);
  const ref = primaryRef ?? own;
  // Secondary copies show the same camera stream; the primary element is bound by useCamera.
  useEffect(() => {
    if (primaryRef || !own.current) return;
    const v = own.current;
    v.srcObject = camera.stream;
    if (camera.stream) void v.play().catch(() => undefined);
    return () => { v.srcObject = null; };
  }, [camera.stream, primaryRef]);
  return (
    <>
      <video ref={ref} muted playsInline aria-label={label} className={cn("absolute inset-0 h-full w-full object-contain", mirror && "-scale-x-100", !live && "hidden")} style={{ filter }} />
      {!live && <img src={sampleOriginal} alt={label} className={cn("absolute inset-0 h-full w-full object-cover", mirror && "-scale-x-100")} style={{ filter }} />}
    </>
  );
}

export function VideoPreview({ fx }: { fx: EffectsWorkspace }) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useCamera(video);
  const live = camera.phase === "active";
  const s = fx.settings;
  const p = fx.preview;
  const filter = cssFilter(s);
  const engineOnly = (s.enabled.background && s.background !== "none") || s.enabled.face;
  const source = live ? "Live camera" : "Sample image";

  return (
    <section className="space-y-3" aria-label="Live preview">
      <svg width="0" height="0" className="absolute" aria-hidden><filter id="ey-sharpen"><feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix={sharpenKernel(s.values.sharpness)} /></filter></svg>

      <div className={cn("grid gap-3", p.compare === "side" && "sm:grid-cols-2")}>
        {p.compare === "side" && (
          <div className="stage relative aspect-video overflow-hidden rounded-xl border border-border">
            <Media camera={camera} live={live} filter="none" mirror={p.mirror} label="Original preview without effects" />
            <span className="preview-tag absolute left-3 top-3">Original</span>
          </div>
        )}
        <div className="stage relative aspect-video overflow-hidden rounded-xl border border-border">
          <Media camera={camera} live={live} filter={filter} mirror={p.mirror} primaryRef={video} label="Preview with browser effects" />
          {p.compare === "split" && (
            <>
              <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - p.split}% 0 0)` }}>
                <Media camera={camera} live={live} filter="none" mirror={p.mirror} label="Original preview without effects" />
              </div>
              <div className="compare-divider" style={{ left: `${p.split}%` }} aria-hidden />
              <span className="preview-tag absolute bottom-3 left-3">Original</span>
              <span className="preview-tag absolute bottom-3 right-3">With effects</span>
            </>
          )}
          <div className="absolute left-3 right-3 top-3 flex flex-wrap gap-2">
            <span className="preview-tag inline-flex items-center gap-1.5">{live && <span className="h-1.5 w-1.5 animate-live rounded-full bg-success" />}{source} · local preview</span>
            <span className="preview-tag text-muted-foreground">Browser filters only · not AI output</span>
          </div>
          {engineOnly && (
            <div className="absolute inset-x-3 bottom-12 sm:bottom-3 sm:left-auto sm:max-w-xs">
              <p className="preview-tag text-warning">Face / background effects aren't drawn here — they need the AI engine.</p>
            </div>
          )}
        </div>
      </div>

      <div className="surface flex flex-wrap items-center gap-x-5 gap-y-3 p-3">
        {live
          ? <Button variant="outline" size="sm" onClick={camera.stop}><CameraOff /> Stop camera</Button>
          : <Button size="sm" onClick={() => void camera.start({ deviceId: "", resolution: "720p", fps: 30 })} disabled={camera.phase === "starting" || camera.phase === "unsupported"}>
              {camera.phase === "starting" ? <Loader2 className="animate-spin" /> : <Camera />} Preview with camera
            </Button>}
        <div className="w-full sm:w-80">
          <Segmented label="Compare mode" value={p.compare} onChange={(compare) => fx.setPreview({ compare })} options={[
            { value: "off", label: "Effects", icon: Eye }, { value: "split", label: "Split", icon: SquareSplitHorizontal }, { value: "side", label: "Side by side", icon: Columns2 },
          ]} />
        </div>
        {p.compare === "split" && (
          <div className="flex w-full items-center gap-3 sm:w-48">
            <Label htmlFor="split" className="shrink-0 text-xs text-muted-foreground">Split</Label>
            <Slider id="split" aria-label="Split position" min={5} max={95} step={1} value={[p.split]} onValueChange={(v) => fx.setPreview({ split: v[0] ?? 50 })} />
          </div>
        )}
        <div className="flex items-center gap-2">
          <Switch id="mirror" checked={p.mirror} onCheckedChange={(mirror) => fx.setPreview({ mirror })} />
          <Label htmlFor="mirror" className="flex items-center gap-1.5 text-xs"><FlipHorizontal2 className="h-3.5 w-3.5" />Mirror</Label>
        </div>
        {camera.error && <p role="alert" className="w-full text-xs text-destructive">{camera.error}</p>}
      </div>
    </section>
  );
}

export function VoicePreview({ fx }: { fx: EffectsWorkspace }) {
  const { uploads } = useVoiceLibrary();
  const [source, setSource] = useState("tone");
  const [state, setState] = useState<"idle" | "rendering" | "playing">("idle");
  const [playing, setPlaying] = useState<"effects" | "original" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const recording = uploads.find((u) => u.id === source);
  useEffect(() => { if (source !== "tone" && !recording) setSource("tone"); }, [source, recording]);
  useEffect(() => () => { try { src.current?.stop(); } catch { /* stopped */ } void ctx.current?.close(); }, []);

  function stop() { try { src.current?.stop(); } catch { /* already stopped */ } src.current = null; setState("idle"); setPlaying(null); }
  async function play(mode: "effects" | "original") {
    stop(); setError(null); setState("rendering"); setPlaying(mode);
    const settings = mode === "effects" ? fx.settings : { ...fx.settings, enabled: { ...fx.settings.enabled, voice: false } };
    try {
      const buffer = recording ? await renderRecordingEffectPreview(recording.url, settings) : await renderVoiceEffectPreview(settings);
      ctx.current ??= new AudioContext();
      await ctx.current.resume();
      const node = ctx.current.createBufferSource(); node.buffer = buffer; node.connect(ctx.current.destination);
      node.onended = () => { if (src.current === node) { src.current = null; setState("idle"); setPlaying(null); } };
      src.current = node; node.start(); setState("playing");
    } catch (e) { setError(e instanceof Error ? e.message : "Preview could not play."); setState("idle"); setPlaying(null); }
  }
  const busy = (mode: "effects" | "original") => playing === mode && state === "rendering";

  return (
    <section className="surface space-y-3 p-4" aria-label="Voice effect preview">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><AudioLines className="h-4 w-4 text-primary" /></span>
          <div>
            <h2 className="text-sm font-semibold">Voice effect preview</h2>
            <p className="text-[11px] text-muted-foreground">{recording ? `Your recording · first ${RECORDING_PREVIEW_SECONDS} s · effects only, not a cloned voice` : "Synthetic test tone · not speech, not a cloned voice"}</p>
          </div>
        </div>
        <span className="chip-working">Real Web Audio processing</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={source} onValueChange={(v) => { stop(); setSource(v); }}>
          <SelectTrigger className="h-8 w-full text-xs sm:w-56" aria-label="Preview audio source"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="tone">Synthetic test tone</SelectItem>
            {uploads.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {state === "playing"
          ? <Button size="sm" variant="outline" onClick={stop}><Square /> Stop {playing === "original" ? "original" : "preview"}</Button>
          : <>
              <Button size="sm" onClick={() => void play("effects")} disabled={state === "rendering"}>{busy("effects") ? <Loader2 className="animate-spin" /> : <Play />} Play with effects</Button>
              <Button size="sm" variant="outline" onClick={() => void play("original")} disabled={state === "rendering"}>{busy("original") ? <Loader2 className="animate-spin" /> : <Play />} Original</Button>
            </>}
      </div>
      {!uploads.length && <p className="text-[11px] text-muted-foreground">Upload a voice recording in Studio or My Voices to preview effects on your own audio.</p>}
      {recording && fx.settings.values.pitch !== 0 && fx.settings.enabled.voice && <p className="text-[11px] text-muted-foreground">Pitch uses a basic browser shifter, so expect some artefacts. Natural pitch changes need the voice engine.</p>}
      <p className="text-[11px] text-muted-foreground">Live microphone effects are not processed yet — they need the voice engine.</p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </section>
  );
}
