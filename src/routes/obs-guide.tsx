import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { StudioShell } from "@/components/studio/StudioShell";

export const Route = createFileRoute("/obs-guide")({
  head: () => ({
    meta: [
      { title: "OBS Virtual Camera setup — Epic Yo" },
      { name: "description", content: "Send your AI face to Zoom, Teams, Meet and Discord using OBS Virtual Camera on Windows or macOS." },
      { property: "og:title", content: "OBS Virtual Camera setup — Epic Yo" },
      { property: "og:description", content: "Use your AI-transformed video in any desktop video call app." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Guide,
});

const steps = [
  ["Open the output window", "Once AI output is integrated, the Studio’s “Pop out for OBS” control will make transformed video available for capture. It is currently unavailable."],
  ["Add it to OBS", "In OBS Studio, add a source: Windows → “Window Capture”, macOS → “macOS Screen Capture” → Window. Pick “Epic Yo Output”."],
  ["Fit to canvas", "Right-click the source → Transform → Fit to screen. Set OBS canvas to 1280×720 for the sharpest result."],
  ["Start Virtual Camera", "Click “Start Virtual Camera” in the OBS Controls panel. On macOS, allow the system extension the first time."],
  ["Pick it in your call", "In Zoom, Teams, Meet, Discord or Slack, choose “OBS Virtual Camera” as your camera."],
];

function Guide() {
  return (
    <StudioShell header={<h1 className="text-base font-semibold md:text-lg">OBS & video calls</h1>}>
      <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-8">
        <p className="text-muted-foreground">OBS integration is not connected yet. These are the manual setup steps for when transformed output becomes available.</p>
        <ol className="space-y-3">
          {steps.map(([t, d], i) => (
            <li key={t} className="surface flex gap-4 p-5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-brand font-display text-sm font-bold text-primary-foreground">{i + 1}</span>
              <div>
                <h2 className="font-semibold">{t}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{d}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="surface p-5 text-sm text-muted-foreground">
          <strong className="text-foreground">Note:</strong> Epic Yo can connect to OBS's WebSocket server on the Streaming page to show real virtual camera and stream status. Adding Epic Yo's output to an OBS scene and choosing the camera in your call app remain manual.
          <div className="mt-3"><Button size="sm" variant="outline" asChild><Link to="/streaming">Open Streaming workspace</Link></Button></div>
        </div>
      </div>
    </StudioShell>
  );
}
