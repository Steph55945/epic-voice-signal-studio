import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Undo2, Redo2, RotateCcw, Sparkles, Sun, Image as ImageIcon, AudioLines, Upload, X, Droplets, Ban, Replace } from "lucide-react";
import { StudioShell } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EffectGroupCard, EffectSlider, Segmented } from "@/components/effects/EffectControls";
import { VideoPreview, VoicePreview } from "@/components/effects/EffectsPreview";
import { PresetLibrary } from "@/components/effects/PresetLibrary";
import { EffectsStatus } from "@/components/effects/EffectsStatus";
import { useEffectsWorkspace, type EffectsWorkspace } from "@/hooks/use-effects-workspace";
import { activeEffects, type BackgroundMode } from "@/lib/effects";

export const Route = createFileRoute("/effects")({
  head: () => ({
    meta: [
      { title: "Effects & advanced controls — Epic Yo" },
      { name: "description", content: "Adjust video filters, voice effects, face and background controls, and manage effect presets in Epic Yo." },
      { property: "og:title", content: "Effects & advanced controls — Epic Yo" },
      { property: "og:description", content: "Browser video filters and voice effects with presets, undo/redo and clear AI integration status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EffectsPage,
});

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function useShortcuts(fx: EffectsWorkspace) {
  const ref = useRef(fx); ref.current = fx;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { if (ref.current.canUndo) { e.preventDefault(); ref.current.undo(); } }
      else if ((k === "z" && e.shiftKey) || k === "y") { if (ref.current.canRedo) { e.preventDefault(); ref.current.redo(); } }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function BackgroundControls({ fx }: { fx: EffectsWorkspace }) {
  const s = fx.settings;
  const [error, setError] = useState<string | null>(null);
  const disabled = !s.enabled.background;
  return (
    <>
      <Segmented<BackgroundMode> label="Background mode" value={s.background} disabled={disabled} onChange={(background) => fx.patch({ background })} options={[
        { value: "none", label: "None", icon: Ban }, { value: "blur", label: "Blur", icon: Droplets }, { value: "replace", label: "Replace", icon: Replace },
      ]} />
      {s.background !== "none" && <EffectSlider fx={fx} k="bgBlur" note={s.background === "blur" ? "Blur strength applied behind you." : "How fully the replacement covers your real background."} />}
      {s.background === "replace" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="bg-color" className="text-xs">Replacement colour</Label>
            <input id="bg-color" type="color" value={s.backgroundColor} disabled={disabled} onChange={(e) => fx.patch({ backgroundColor: e.target.value })} className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent disabled:cursor-not-allowed" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Replacement image <span className="font-normal text-muted-foreground">(this session only)</span></Label>
            {fx.bgImage ? (
              <div className="flex items-center gap-3 rounded-lg border border-border p-2">
                <img src={fx.bgImage.url} alt="Chosen background" className="h-12 w-20 rounded object-cover" />
                <p className="min-w-0 flex-1 truncate text-xs">{fx.bgImage.name}</p>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Remove background image" onClick={fx.clearBackgroundImage}><X /></Button>
              </div>
            ) : (
              <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground hover:bg-secondary/50 ${disabled ? "pointer-events-none opacity-50" : ""}`}>
                <Upload className="h-4 w-4" /> Choose JPG, PNG or WebP · up to 10 MB
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={disabled} aria-label="Upload background image"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) setError(fx.chooseBackgroundImage(f)); e.target.value = ""; }} />
              </label>
            )}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">Separating you from your background needs person segmentation from the AI engine, so blur and replacement are not drawn in the preview.</p>
    </>
  );
}

function Controls({ fx }: { fx: EffectsWorkspace }) {
  return (
    <Tabs defaultValue="video" className="gap-0">
      <TabsList className="mb-4 grid h-auto w-full grid-cols-4">
        <TabsTrigger value="face" className="text-xs">Face</TabsTrigger>
        <TabsTrigger value="video" className="text-xs">Video</TabsTrigger>
        <TabsTrigger value="background" className="text-xs">Background</TabsTrigger>
        <TabsTrigger value="voice" className="text-xs">Voice</TabsTrigger>
      </TabsList>
      <TabsContent value="face">
        <EffectGroupCard fx={fx} group="face" title="Face enhancement & blending" description="Applied to the face you selected in Studio once the AI face engine is connected." icon={Sparkles} support="engine">
          <EffectSlider fx={fx} k="faceEnhance" /><EffectSlider fx={fx} k="faceBlend" /><EffectSlider fx={fx} k="faceSmoothing" />
        </EffectGroupCard>
      </TabsContent>
      <TabsContent value="video">
        <EffectGroupCard fx={fx} group="video" title="Video filters" description="Rendered live on the preview with browser colour filters." icon={Sun} support="browser">
          {(["brightness", "contrast", "saturation", "sharpness", "hue", "warmth"] as const).map((k) => <EffectSlider key={k} fx={fx} k={k} />)}
        </EffectGroupCard>
      </TabsContent>
      <TabsContent value="background">
        <EffectGroupCard fx={fx} group="background" title="Background blur & replacement" description="Settings are saved now and applied when the segmentation engine connects." icon={ImageIcon} support="engine">
          <BackgroundControls fx={fx} />
        </EffectGroupCard>
      </TabsContent>
      <TabsContent value="voice">
        <EffectGroupCard fx={fx} group="voice" title="Voice effects" description="Heard in the voice preview below the video. Live microphone processing awaits the voice engine." icon={AudioLines} support="browser">
          {(["pitch", "echo", "reverb", "enhance"] as const).map((k) => <EffectSlider key={k} fx={fx} k={k} />)}
        </EffectGroupCard>
      </TabsContent>
    </Tabs>
  );
}

function EffectsPage() {
  const fx = useEffectsWorkspace();
  useShortcuts(fx);
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => { if (isMac()) setMod("⌘"); }, []);
  const active = activeEffects(fx.settings);
  const working = active.filter((e) => e.support === "browser").length;
  const awaiting = active.length - working;

  const header = (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold md:text-lg">Effects</h1>
        <p className="hidden truncate text-xs text-muted-foreground sm:block">{working} working in browser · {awaiting} awaiting AI integration</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={fx.undo} disabled={!fx.canUndo} title={`Undo (${mod}+Z)`} aria-label="Undo"><Undo2 /><span className="hidden lg:inline">Undo</span></Button>
        <Button size="sm" variant="outline" onClick={fx.redo} disabled={!fx.canRedo} title={`Redo (${mod}+Shift+Z)`} aria-label="Redo"><Redo2 /><span className="hidden lg:inline">Redo</span></Button>
        <Button size="sm" variant="ghost" onClick={fx.reset} title="Reset all effects to defaults" aria-label="Reset all effects"><RotateCcw /><span className="hidden sm:inline">Reset</span></Button>
      </div>
    </div>
  );

  return (
    <StudioShell header={header}>
      <div className="mx-auto grid max-w-[1600px] items-start gap-5 p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)] 2xl:grid-cols-[minmax(0,1fr)_400px_340px]">
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          <VideoPreview fx={fx} />
          <VoicePreview fx={fx} />
        </div>
        <aside className="min-w-0 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1" aria-label="Effect controls">
          <Controls fx={fx} />
          <p className="mt-3 hidden text-[11px] text-muted-foreground lg:block">Shortcuts: {mod}+Z undo · {mod}+Shift+Z redo</p>
        </aside>
        <div className="grid min-w-0 gap-5 md:grid-cols-2 lg:col-start-1 lg:row-start-2 2xl:col-start-3 2xl:row-span-2 2xl:row-start-1 2xl:grid-cols-1">
          <PresetLibrary fx={fx} />
          <EffectsStatus fx={fx} />
        </div>
      </div>
    </StudioShell>
  );
}
