import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, Bookmark, Loader2, Play, Pause, Send, ShieldCheck, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Waveform } from "@/components/studio/VoiceWorkspace";
import { sampleTone } from "@/lib/sample-tone";
import { voiceLibrary } from "@/lib/voice-library-store";
import type { CatalogVoice } from "@/lib/voice-catalog";
import { cn } from "@/lib/utils";

// One preview at a time across the page.
let activeAudio: HTMLAudioElement | null = null;

export function SamplePlayer({ voice, size = "sm" }: { voice: CatalogVoice; size?: "sm" | "lg" }) {
  const [state, setState] = useState<"idle" | "loading" | "playing" | "error">("idle");
  const [waveform, setWaveform] = useState<number[]>(Array(48).fill(0.04));
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audio.current?.pause(); }, []);
  async function toggle() {
    if (state === "playing") { audio.current?.pause(); setState("idle"); return; }
    setState("loading");
    try {
      const sample = await sampleTone(voice);
      setWaveform(sample.waveform);
      if (!audio.current) {
        audio.current = new Audio(sample.url);
        audio.current.onended = () => setState("idle");
        audio.current.onpause = () => setState((s) => (s === "playing" ? "idle" : s));
      }
      if (activeAudio && activeAudio !== audio.current) activeAudio.pause();
      activeAudio = audio.current;
      audio.current.currentTime = 0;
      await audio.current.play();
      setState("playing");
    } catch {
      setState("error");
    }
  }
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-3">
        <Button size={size === "lg" ? "default" : "icon"} variant={state === "playing" ? "secondary" : "default"} onClick={() => void toggle()} aria-label={`${state === "playing" ? "Pause" : "Play"} demo sample for ${voice.name}`} disabled={state === "loading"}>
          {state === "loading" ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : state === "playing" ? <Pause /> : <Play />}
          {size === "lg" && (state === "loading" ? "Preparing sample…" : state === "playing" ? "Pause sample" : "Play sample")}
        </Button>
        <div className={cn("min-w-0 flex-1 rounded-md bg-muted/40 px-2", state === "playing" && "animate-pulse motion-reduce:animate-none")}>
          <Waveform peaks={waveform} label={`Demo sample waveform for ${voice.name}`} />
        </div>
      </div>
      <p className={cn("mt-1.5 text-[11px]", state === "error" ? "text-destructive" : "text-muted-foreground")} role={state === "error" ? "alert" : undefined}>
        {state === "error" ? "Sample preview couldn't play in this browser." : "Synthetic demo tone · not a recorded or cloned voice"}
      </p>
    </div>
  );
}

export function FavoriteButtons({ voice, favorite, saved }: { voice: CatalogVoice; favorite: boolean; saved: boolean }) {
  return (
    <div className="flex shrink-0 gap-1">
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-pressed={favorite} aria-label={`${favorite ? "Remove" : "Add"} ${voice.name} ${favorite ? "from" : "to"} favorites`} onClick={() => voiceLibrary.toggle("favorites", voice.id)}>
        <Heart className={cn(favorite && "fill-primary text-primary")} />
      </Button>
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-pressed={saved} aria-label={`${saved ? "Unsave" : "Save"} ${voice.name}`} onClick={() => { voiceLibrary.toggle("saved", voice.id); toast(saved ? `${voice.name} removed from saved voices` : `${voice.name} saved to My Voice Library`); }}>
        <Bookmark className={cn(saved && "fill-accent text-accent")} />
      </Button>
    </div>
  );
}

export function PermissionBadge({ voice }: { voice: CatalogVoice }) {
  const Icon = voice.permission.commercial ? ShieldCheck : ShieldAlert;
  return <span className={cn("inline-flex items-center gap-1 text-[11px]", voice.permission.commercial ? "text-success" : "text-warning")}><Icon className="h-3.5 w-3.5" />{voice.permission.label}</span>;
}

export function useSendToWorkspace() {
  const navigate = useNavigate();
  return (voice: CatalogVoice) => {
    voiceLibrary.sendToWorkspace(voice.id);
    toast(`${voice.name} sent to Voice Transformation`, { description: "Demo profile · AI processing awaiting integration" });
    void navigate({ to: "/" });
  };
}

export function VoiceCard({ voice, favorite, saved }: { voice: CatalogVoice; favorite: boolean; saved: boolean }) {
  const send = useSendToWorkspace();
  return (
    <article className="surface flex min-w-0 flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/voices/$voiceId" params={{ voiceId: voice.id }} className="truncate font-display text-base font-semibold hover:text-primary">{voice.name}</Link>
            <Badge variant="outline" className="text-[10px]">Demo</Badge>
          </div>
          <p className="mt-0.5 text-xs capitalize text-muted-foreground">{voice.gender} · {voice.language} · {voice.accent}</p>
        </div>
        <FavoriteButtons voice={voice} favorite={favorite} saved={saved} />
      </div>
      <p className="line-clamp-2 text-sm text-muted-foreground">{voice.description}</p>
      <div className="flex flex-wrap gap-1.5">{voice.styles.map((style) => <Badge key={style} variant="secondary" className="text-[10px]">{style}</Badge>)}</div>
      <SamplePlayer voice={voice} />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <PermissionBadge voice={voice} />
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" asChild><Link to="/voices/$voiceId" params={{ voiceId: voice.id }}>Details</Link></Button>
          <Button size="sm" variant="outline" onClick={() => send(voice)}><Send /> Use</Button>
        </div>
      </div>
    </article>
  );
}
