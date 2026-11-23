import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "working" | "awaiting" | "neutral" | "error";
export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  const cls = tone === "working" ? "chip-working" : tone === "awaiting" ? "chip-awaiting" : tone === "error" ? "chip-error" : "chip-neutral";
  return <span className={cls}>{children}</span>;
}

export function Panel({ icon: Icon, title, badge, description, children, className, id }: {
  icon: LucideIcon; title: string; badge?: ReactNode; description?: ReactNode; children: ReactNode; className?: string; id?: string;
}) {
  return (
    <section id={id} className={cn("surface space-y-4 p-4 md:p-5", className)} aria-label={title}>
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Icon className="h-4 w-4 text-primary" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">{title}</h2>{badge}</div>
          {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function Sparkline({ values, max }: { values: number[]; max: number }) {
  if (values.length < 2) return <div className="h-8" aria-hidden />;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${32 - (Math.min(v, max) / max) * 30}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-8 w-full text-primary" aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Metric({ label, value, unit, tone, note, spark, max }: {
  label: string; value: string | number | null; unit?: string | undefined; tone: Tone; note: string; spark?: number[] | undefined; max?: number | undefined;
}) {
  return (
    <div className="rounded-lg border border-border bg-background/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
        <Chip tone={tone}>{tone === "working" ? "Measured" : tone === "awaiting" ? "Awaiting" : tone === "error" ? "Issue" : "Off"}</Chip>
      </div>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{value ?? "—"}{value !== null && unit ? <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span> : null}</p>
      {spark && <Sparkline values={spark} max={max ?? 60} />}
      <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{note}</p>
    </div>
  );
}

export function CheckRow({ label, detail, tone, result }: { label: string; detail?: string | undefined; tone: Tone; result: string }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0"><p className="text-xs font-medium">{label}</p>{detail && <p className="text-[11px] text-muted-foreground">{detail}</p>}</div>
      <Chip tone={tone}>{result}</Chip>
    </li>
  );
}
