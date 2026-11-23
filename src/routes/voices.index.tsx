import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Search, SearchX, Upload, Loader2, Trash2, Send, AudioLines, Heart, Bookmark } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { StudioShell } from "@/components/studio/StudioShell";
import { Waveform } from "@/components/studio/VoiceWorkspace";
import { VoiceCard } from "@/components/voices/VoiceParts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_FILTERS, facets, fetchVoiceCatalog, filterVoices, type VoiceFilters } from "@/lib/voice-catalog";
import { useVoiceLibrary, voiceLibrary } from "@/lib/voice-library-store";
import { useVoiceWorkspace } from "@/hooks/use-voice-workspace";
import { cn } from "@/lib/utils";

const catalogQuery = queryOptions({ queryKey: ["voice-catalog"], queryFn: fetchVoiceCatalog });

export const Route = createFileRoute("/voices/")({
  head: () => ({
    meta: [
      { title: "Voice library — Epic Yo" },
      { name: "description", content: "Browse demo voice profiles by gender, language, accent and style, and manage your own uploaded voices." },
      { property: "og:title", content: "Voice library — Epic Yo" },
      { property: "og:description", content: "Discover, favorite and manage voices for Epic Yo's voice transformation workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  pendingComponent: LoadingGrid,
  component: VoicesPage,
});

function LoadingGrid() {
  return (
    <StudioShell header={<h1 className="text-base font-semibold md:text-lg">Voices</h1>}>
      <div className="grid gap-4 p-4 sm:grid-cols-2 md:p-8 xl:grid-cols-3" aria-label="Loading voices">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
      </div>
    </StudioShell>
  );
}

const genders = [["all", "All voices"], ["male", "Male"], ["female", "Female"], ["neutral", "Neutral"]] as const;

function VoicesPage() {
  const { data: voices } = useSuspenseQuery(catalogQuery);
  const library = useVoiceLibrary();
  const [filters, setFilters] = useState<VoiceFilters>(DEFAULT_FILTERS);
  const f = useMemo(() => facets(voices), [voices]);
  const results = filterVoices(voices, filters, library.favorites);
  const saved = voices.filter((v) => library.saved.includes(v.id) || library.favorites.includes(v.id));
  const patch = (p: Partial<VoiceFilters>) => setFilters((c) => ({ ...c, ...p }));
  const filtered = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <StudioShell header={<div className="flex min-w-0 flex-1 items-center justify-between gap-3"><div className="min-w-0"><h1 className="text-base font-semibold md:text-lg">Voices</h1><p className="hidden truncate text-xs text-muted-foreground sm:block">Discover voices · Demo profiles · AI generation awaiting integration</p></div></div>}>
      <Tabs defaultValue="discover" className="mx-auto max-w-7xl gap-0 p-4 md:p-8">
        <TabsList className="mb-6 grid w-full grid-cols-3 sm:w-auto sm:inline-grid">
          <TabsTrigger value="discover">Discover</TabsTrigger>
          <TabsTrigger value="saved">Saved ({saved.length})</TabsTrigger>
          <TabsTrigger value="mine">My voices ({library.uploads.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="discover" className="space-y-5">
          <div className="border-l-2 border-warning bg-warning/10 p-3 text-xs text-muted-foreground"><span className="font-semibold text-warning">Demonstration library.</span> These profiles and their synthetic sample tones are examples only. No external voice provider is connected.</div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={filters.query} onChange={(e) => patch({ query: e.target.value })} placeholder="Search by name, language, accent or style" aria-label="Search voices" className="pl-9" />
            </div>
            <div className="grid grid-cols-3 gap-2 lg:flex">
              <FilterSelect label="Language" value={filters.language} options={f.languages} onChange={(language) => patch({ language })} />
              <FilterSelect label="Accent" value={filters.accent} options={f.accents} onChange={(accent) => patch({ accent })} />
              <FilterSelect label="Style" value={filters.style} options={f.styles} onChange={(style) => patch({ style })} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {genders.map(([value, label]) => (
              <Button key={value} size="sm" variant={filters.gender === value ? "default" : "outline"} aria-pressed={filters.gender === value} onClick={() => patch({ gender: value })}>{label}</Button>
            ))}
            <div className="ml-auto flex items-center gap-2"><Switch id="fav-only" checked={filters.favoritesOnly} onCheckedChange={(favoritesOnly) => patch({ favoritesOnly })} /><Label htmlFor="fav-only" className="text-xs">Favorites only</Label></div>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground"><span role="status">{results.length} of {voices.length} demo voices</span>{filtered && <Button size="sm" variant="ghost" onClick={() => setFilters(DEFAULT_FILTERS)}>Clear filters</Button>}</div>
          {results.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{results.map((v) => <VoiceCard key={v.id} voice={v} favorite={library.favorites.includes(v.id)} saved={library.saved.includes(v.id)} />)}</div>
          ) : (
            <Empty icon={SearchX} title="No voices match" text="Try a different search or clear your filters." action={<Button variant="outline" onClick={() => setFilters(DEFAULT_FILTERS)}>Clear filters</Button>} />
          )}
        </TabsContent>

        <TabsContent value="saved" className="space-y-5">
          {saved.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{saved.map((v) => <VoiceCard key={v.id} voice={v} favorite={library.favorites.includes(v.id)} saved={library.saved.includes(v.id)} />)}</div>
          ) : (
            <Empty icon={Heart} title="No saved voices yet" text="Tap the heart or bookmark on any voice to keep it here. Saved on this device." />
          )}
        </TabsContent>

        <TabsContent value="mine"><MyVoices /></TabsContent>
      </Tabs>
    </StudioShell>
  );
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={`Filter by ${label.toLowerCase()}`} className="w-full lg:w-40"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">All {label.toLowerCase()}s</SelectItem>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function Empty({ icon: Icon, title, text, action }: { icon: typeof Bookmark; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="surface flex flex-col items-center gap-2 px-6 py-14 text-center">
      <Icon className="h-8 w-8 text-muted-foreground" />
      <h2 className="font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

function MyVoices() {
  const workspace = useVoiceWorkspace();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <div className="space-y-5">
      <div className={cn("flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center", dragging ? "border-primary bg-primary/10" : "border-border bg-muted/30")}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void workspace.upload(Array.from(e.dataTransfer.files)); }}>
        <input ref={input} type="file" accept=".wav,.mp3,.m4a,.ogg,.webm,.flac" multiple className="hidden" aria-label="Upload your voice recordings" onChange={(e) => { void workspace.upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <Button onClick={() => input.current?.click()} disabled={workspace.uploading}>{workspace.uploading ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Upload />}{workspace.uploading ? "Decoding recording…" : "Upload voice recordings"}</Button>
        <p className="text-xs text-muted-foreground">WAV, MP3, M4A, OGG, WebM, FLAC · 25 MB · 1 s – 5 min · Only voices you have permission to use</p>
        <p className="text-[11px] text-muted-foreground">Session only · Kept until you close this tab</p>
      </div>
      {workspace.message && <p role="status" className="text-xs text-success">{workspace.message}</p>}
      {workspace.error && <div role="alert" className="break-words border-l-2 border-destructive bg-destructive/10 p-3 text-xs">{workspace.error}</div>}
      {workspace.profiles.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {workspace.profiles.map((p) => (
            <article key={p.id} className="surface min-w-0 space-y-3 p-4">
              <div className="flex items-center gap-2">
                <AudioLines className="h-4 w-4 shrink-0 text-primary" />
                <Input defaultValue={p.name} maxLength={60} aria-label={`Rename voice ${p.name}`} className="h-8 min-w-0 border-transparent bg-transparent px-1 text-sm font-medium shadow-none" onBlur={(e) => workspace.rename(p.id, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`Remove voice ${p.name}`} onClick={() => workspace.remove(p.id)}><Trash2 /></Button>
              </div>
              <div className="rounded-md bg-muted/40 px-2"><Waveform peaks={p.waveform} label={`${p.name} waveform`} /></div>
              <audio src={p.url} controls preload="metadata" className="h-10 w-full" aria-label={`Play ${p.name}`} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>{fmt(p.duration)} · {Math.round(p.sampleRate / 1000)} kHz · Your upload · Not cloned</span>
                <Button size="sm" variant="outline" onClick={() => { voiceLibrary.sendToWorkspace(p.id); void navigate({ to: "/" }); }}><Send /> Use in Studio</Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty icon={AudioLines} title="No personal voices yet" text="Upload a recording above. It will also appear in the Studio's voice workspace." />
      )}
    </div>
  );
}
