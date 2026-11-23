import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, Send, Info } from "lucide-react";
import { StudioShell } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FavoriteButtons, PermissionBadge, SamplePlayer, useSendToWorkspace } from "@/components/voices/VoiceParts";
import { findVoice } from "@/lib/voice-catalog";
import { useVoiceLibrary } from "@/lib/voice-library-store";

export const Route = createFileRoute("/voices/$voiceId")({
  loader: ({ params }) => {
    const voice = findVoice(params.voiceId);
    if (!voice) throw notFound();
    return { voice };
  },
  head: ({ loaderData }) => {
    const title = loaderData ? `${loaderData.voice.name} demo voice — Epic Yo` : "Voice unavailable — Epic Yo";
    const description = loaderData ? `${loaderData.voice.language} · ${loaderData.voice.accent} demonstration voice profile with usage permissions.` : "This voice profile is unavailable.";
    return { meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" }] };
  },
  notFoundComponent: () => (
    <StudioShell header={<h1 className="text-base font-semibold">Voice not found</h1>}>
      <div className="p-8 text-center text-muted-foreground"><p>This voice profile doesn't exist.</p><Button asChild className="mt-4"><Link to="/voices">Back to voices</Link></Button></div>
    </StudioShell>
  ),
  component: VoiceDetails,
});

function VoiceDetails() {
  const { voice } = Route.useLoaderData();
  const library = useVoiceLibrary();
  const send = useSendToWorkspace();
  const rows: [string, string][] = [["Gender", voice.gender], ["Language", voice.language], ["Accent", voice.accent], ["Speaking style", voice.styles.join(", ")], ["Age range", voice.age], ["Source", "Demonstration profile"]];
  return (
    <StudioShell header={<div className="flex min-w-0 items-center gap-2"><Button size="icon" variant="ghost" asChild><Link to="/voices" aria-label="Back to voices"><ArrowLeft /></Link></Button><h1 className="truncate text-base font-semibold md:text-lg">{voice.name}</h1></div>}>
      <div className="mx-auto grid max-w-6xl gap-6 p-4 md:p-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="surface space-y-5 p-5 md:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-2xl font-semibold">{voice.name}</h2><Badge variant="outline">Demo profile</Badge></div>
              <p className="mt-2 text-muted-foreground">{voice.description}</p>
            </div>
            <FavoriteButtons voice={voice} favorite={library.favorites.includes(voice.id)} saved={library.saved.includes(voice.id)} />
          </div>
          <div><h3 className="panel-label mb-3">Sample preview</h3><SamplePlayer voice={voice} size="lg" /></div>
          <dl className="grid grid-cols-2 gap-4 border-t border-border pt-5 sm:grid-cols-3">
            {rows.map(([k, val]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 text-sm capitalize">{val}</dd></div>)}
          </dl>
        </section>
        <aside className="space-y-4">
          <section className="surface space-y-3 p-5">
            <h3 className="panel-label">Usage permissions</h3>
            <PermissionBadge voice={voice} />
            <p className="text-sm text-muted-foreground">{voice.permission.notes}</p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>Personal projects: Allowed</li>
              <li>Commercial projects: {voice.permission.commercial ? "Allowed" : "Not allowed"}</li>
              <li>Impersonation of real people: Never allowed</li>
            </ul>
          </section>
          <section className="surface space-y-3 p-5">
            <h3 className="panel-label">Use this voice</h3>
            <div className="flex gap-2 border-l-2 border-warning bg-warning/10 p-3 text-xs text-muted-foreground"><Info className="h-4 w-4 shrink-0 text-warning" />AI voice generation is awaiting integration. Sending prepares your settings only.</div>
            <Button className="w-full" onClick={() => send(voice)}><Send /> Send to Voice Transformation</Button>
          </section>
        </aside>
      </div>
    </StudioShell>
  );
}
