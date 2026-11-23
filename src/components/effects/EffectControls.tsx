import type { ReactNode } from "react";
import { CircleCheck, Clock, RotateCcw, type LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import type { EffectsWorkspace } from "@/hooks/use-effects-workspace";
import { DEFAULT_EFFECTS, EFFECT_META, type EffectGroup, type EffectKey, type EffectSupport } from "@/lib/effects";

export function SupportBadge({ support, short }: { support: EffectSupport; short?: boolean }) {
  return support === "browser"
    ? <span className="chip-working"><CircleCheck className="h-3 w-3" />{short ? "Working" : "Working in browser"}</span>
    : <span className="chip-awaiting"><Clock className="h-3 w-3" />{short ? "Awaiting AI" : "Awaiting AI integration"}</span>;
}

export function EffectSlider({ fx, k, note }: { fx: EffectsWorkspace; k: EffectKey; note?: string }) {
  const m = EFFECT_META[k];
  const value = fx.settings.values[k];
  const changed = value !== DEFAULT_EFFECTS.values[k];
  const disabled = !fx.settings.enabled[m.group];
  return (
    <div className="group/slider">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Label htmlFor={`fx-${k}`} className="text-xs font-medium">{m.label}</Label>
        <div className="flex items-center gap-1">
          <span className="min-w-10 text-right text-xs tabular-nums text-muted-foreground">{value > 0 && m.min < 0 ? "+" : ""}{value}{m.unit}</span>
          <Button type="button" size="icon" variant="ghost" className="h-6 w-6 text-muted-foreground" aria-label={`Reset ${m.label}`} title={`Reset ${m.label}`}
            disabled={!changed || disabled} onClick={() => fx.resetValue(k)}><RotateCcw className="!size-3" /></Button>
        </div>
      </div>
      <Slider id={`fx-${k}`} aria-label={m.label} min={m.min} max={m.max} step={1} value={[value]} disabled={disabled}
        onValueChange={(v) => fx.previewValue(k, v[0] ?? 0)} onValueCommit={(v) => fx.setValue(k, v[0] ?? 0)} />
      {(note ?? m.hint) && <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{note ?? m.hint}</p>}
    </div>
  );
}

export function EffectGroupCard({ fx, group, title, description, icon: Icon, support, children }: {
  fx: EffectsWorkspace; group: EffectGroup; title: string; description: string; icon: LucideIcon; support: EffectSupport; children: ReactNode;
}) {
  const on = fx.settings.enabled[group];
  return (
    <section className="surface space-y-5 p-4" aria-label={title}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Icon className="h-4 w-4 text-primary" /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">{title}</h2><SupportBadge support={support} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <Switch aria-label={`Enable ${title}`} checked={on} onCheckedChange={(v) => fx.setEnabled(group, v)} />
      </div>
      <div className={on ? "space-y-5" : "space-y-5 opacity-60"}>{children}</div>
    </section>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, disabled }: {
  value: T; options: { value: T; label: string; icon?: LucideIcon }[]; onChange: (v: T) => void; label: string; disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-lg bg-muted p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}
          className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm">
          {o.icon && <o.icon className="h-3.5 w-3.5" />}{o.label}
        </button>
      ))}
    </div>
  );
}
