import { AppWindow, LifeBuoy } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { COMPAT_APPS, TROUBLESHOOTING } from "@/lib/streaming";
import { Chip, Panel } from "./StreamingParts";

export function CompatibilityPanel() {
  return (
    <Panel icon={AppWindow} title="Desktop app compatibility" description="Today you reach these apps through OBS Virtual Camera. The Epic Yo camera will appear directly once the desktop companion ships.">
      <div className="flex flex-wrap gap-2 text-[11px]">
        <Chip tone="working">Via OBS Virtual Camera · available now</Chip>
        <Chip tone="awaiting">“Epic Yo Camera” direct · awaiting companion</Chip>
        <Chip tone="awaiting">AI face in output · awaiting engine</Chip>
      </div>
      <div className="hidden overflow-hidden rounded-lg border border-border md:block">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-[11px] text-muted-foreground">
            <tr><th className="px-3 py-2 font-medium">App</th><th className="px-3 py-2 font-medium">Where to pick the camera</th><th className="px-3 py-2 font-medium">Windows</th><th className="px-3 py-2 font-medium">macOS</th><th className="px-3 py-2 font-medium">Notes</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {COMPAT_APPS.map((a) => (
              <tr key={a.name} className="align-top">
                <td className="px-3 py-2.5 font-semibold">{a.name}</td>
                <td className="px-3 py-2.5 text-muted-foreground">{a.where}</td>
                <td className="px-3 py-2.5">{a.windows}</td>
                <td className="px-3 py-2.5">{a.mac}</td>
                <td className="px-3 py-2.5 text-muted-foreground">{a.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 md:hidden">
        {COMPAT_APPS.map((a) => (
          <li key={a.name} className="rounded-lg border border-border p-3 text-xs">
            <div className="flex items-center justify-between"><p className="font-semibold">{a.name}</p><span className="text-[11px] text-muted-foreground">Win {a.windows} · Mac {a.mac}</span></div>
            <p className="mt-1 text-muted-foreground">{a.where}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{a.note}</p>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted-foreground">“Supported” means the app accepts OBS Virtual Camera as a regular webcam. Pick “OBS Virtual Camera” in the app after starting it in OBS.</p>
    </Panel>
  );
}

export function TroubleshootingPanel() {
  return (
    <Panel icon={LifeBuoy} title="Troubleshooting" description="Common connection problems and how to fix them on Windows and macOS.">
      <Accordion type="single" collapsible className="w-full">
        {TROUBLESHOOTING.map((t) => (
          <AccordionItem key={t.problem} value={t.problem} className="border-border">
            <AccordionTrigger className="py-3 text-left text-xs font-semibold hover:no-underline">{t.problem}</AccordionTrigger>
            <AccordionContent>
              <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Panel>
  );
}
