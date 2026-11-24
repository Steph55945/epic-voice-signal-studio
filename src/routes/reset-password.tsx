import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — Epic Yo" },
      { name: "description", content: "Set a new password for your Epic Yo account." },
      { property: "og:title", content: "Choose a new password — Epic Yo" },
      { property: "og:description", content: "Reset your Epic Yo password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const isRecovery = window.location.hash.includes("type=recovery") || window.location.search.includes("code=");
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    void supabase.auth.getSession().then(({ data: s }) => {
      if (isRecovery && s.session) setReady(true);
      else if (!isRecovery) setReady((r) => r ?? false);
    });
    const t = window.setTimeout(() => setReady((r) => r ?? false), 4000);
    return () => { data.subscription.unsubscribe(); window.clearTimeout(t); };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("Passwords don't match.");
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError("Couldn't update your password. Request a new reset link.");
    toast.success("Password updated");
    void navigate({ to: "/account", replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-glow px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center"><Logo /></div>
        <div className="surface space-y-4 p-5 md:p-6">
          <h1 className="text-lg font-semibold">Choose a new password</h1>
          {ready === null && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking your reset link…</p>}
          {ready === false && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">This reset link is invalid or has expired.</p>
              <Button asChild variant="outline" size="sm"><Link to="/auth">Request a new link</Link></Button>
            </div>
          )}
          {ready && (
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-1.5"><Label htmlFor="np">New password</Label><PasswordInput id="np" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="npc">Confirm password</Label><PasswordInput id="npc" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
              {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Update password</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
