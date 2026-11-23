import { useState } from "react";
import { Check, Pencil, RefreshCw, Save, Trash2, X, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { EffectsWorkspace } from "@/hooks/use-effects-workspace";
import { activeEffects, type EffectPreset } from "@/lib/effects";
import { cn } from "@/lib/utils";

function summary(p: EffectPreset) {
  const list = activeEffects(p.settings);
  if (!list.length) return "No adjustments";
  const awaiting = list.filter((e) => e.support === "engine").length;
  return `${list.length} effect${list.length === 1 ? "" : "s"}${awaiting ? ` · ${awaiting} awaiting AI` : ""}`;
}

export function PresetLibrary({ fx }: { fx: EffectsWorkspace }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [deleting, setDeleting] = useState<EffectPreset | null>(null);
  const builtIn = fx.presets.filter((p) => p.builtIn);
  const mine = fx.presets.filter((p) => !p.builtIn);

  const row = (p: EffectPreset) => (
    <li key={p.id} className={cn("flex items-center gap-1 rounded-lg border px-2.5 py-2 transition-colors", fx.activePreset === p.id ? "border-primary/60 bg-primary/10" : "border-border hover:bg-secondary/50")}>
      {editing === p.id ? (
        <form className="flex flex-1 items-center gap-1" onSubmit={(e) => { e.preventDefault(); const err = fx.rename(p.id, editName); setError(err); if (!err) setEditing(null); }}>
          <Input autoFocus value={editName} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }} aria-label={`Rename ${p.name}`} className="h-8" maxLength={40} />
          <Button type="submit" size="icon" variant="ghost" className="h-8 w-8" aria-label="Confirm rename"><Check /></Button>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Cancel rename" onClick={() => { setEditing(null); setError(null); }}><X /></Button>
        </form>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{p.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{fx.activePreset === p.id ? "Applied · " : ""}{summary(p)}</p>
          </div>
          <Button size="sm" variant={fx.activePreset === p.id ? "secondary" : "ghost"} onClick={() => fx.apply(p.id)} aria-label={`Apply ${p.name}`}>Apply</Button>
          {!p.builtIn && (
            <>
              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Update ${p.name} with current settings`} title="Update with current settings" onClick={() => fx.update(p.id)}><RefreshCw /></Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Rename ${p.name}`} title="Rename" onClick={() => { setEditing(p.id); setEditName(p.name); setError(null); }}><Pencil /></Button>
              <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => setDeleting(p)}><Trash2 /></Button>
            </>
          )}
        </>
      )}
    </li>
  );

  return (
    <section className="surface space-y-4 p-4" aria-label="Preset library">
      <div className="flex items-center gap-2"><Layers className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold">Preset library</h2></div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const err = fx.save(name); setError(err); if (!err) setName(""); }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name current settings" aria-label="New preset name" maxLength={40} className="h-8" />
        <Button type="submit" size="sm" className="shrink-0"><Save /> Save</Button>
      </form>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="space-y-2">
        <p className="panel-label">My presets</p>
        {mine.length ? <ul className="space-y-1.5">{mine.map(row)}</ul> : <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">No saved presets yet. Adjust effects, name them and save.</p>}
      </div>
      <div className="space-y-2">
        <p className="panel-label">Built-in</p>
        <ul className="space-y-1.5">{builtIn.map(row)}</ul>
      </div>
      <p className="text-[11px] text-muted-foreground">Presets are saved on this device. Face and background values are stored and will apply once the AI engine connects.</p>

      <AlertDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>This removes the preset from this device. Your current effect settings stay as they are.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { if (deleting) fx.remove(deleting.id); setDeleting(null); }}>Delete preset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
