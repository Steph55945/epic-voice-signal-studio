import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/studio/StudioShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/lib/session-store";

const searchSchema = z.object({ redirect: z.string().optional() });

/** Only same-origin paths are allowed as post-login destinations. */
function safeRedirect(target: string | undefined): string {
  if (!target) return "/account";
  try {
    const url = new URL(target, "http://x");
    const path = `${url.pathname}${url.search}`;
    return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/auth") ? path : "/account";
  } catch {
    return "/account";
  }
}

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Sign in — Epic Yo" },
      { name: "description", content: "Sign in or create your Epic Yo account to manage credits, purchases and processing history." },
      { property: "og:title", content: "Sign in — Epic Yo" },
      { property: "og:description", content: "Access your Epic Yo studio account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { session } = useSession();
  const dest = safeRedirect(search.redirect);
  const [tab, setTab] = useState("signin");

  useEffect(() => {
    if (session) void navigate({ to: dest, replace: true });
  }, [session, dest, navigate]);

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-glow px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center"><Logo /></div>
        <div className="surface p-5 md:p-6">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Create account</TabsTrigger>
            </TabsList>
            <TabsContent value="signin" className="pt-4"><SignIn onForgot={() => setTab("forgot")} /></TabsContent>
            <TabsContent value="signup" className="pt-4"><SignUp /></TabsContent>
            <TabsContent value="forgot" className="pt-4"><Forgot onBack={() => setTab("signin")} /></TabsContent>
          </Tabs>
        </div>
        <p className="text-center text-xs text-muted-foreground">Your studio works without an account. Sign in to buy credits and keep processing history.</p>
      </div>
    </div>
  );
}

function FormError({ message }: { message: string | null }) {
  return message ? <p role="alert" className="text-xs text-destructive">{message}</p> : null;
}

function SignIn({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message.includes("Email not confirmed") ? "Confirm your email first — check your inbox." : "Wrong email or password.");
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label htmlFor="si-email">Email</Label><Input id="si-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between"><Label htmlFor="si-pass">Password</Label><button type="button" onClick={onForgot} className="text-xs text-primary hover:underline">Forgot password?</button></div>
        <PasswordInput id="si-pass" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <FormError message={error} />
      <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Sign in</Button>
    </form>
  );
}

function SignUp() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters for your password.");
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/account`, data: { display_name: name.trim().slice(0, 60) } },
    });
    setBusy(false);
    if (error) return setError(error.message.includes("registered") ? "An account with this email already exists." : error.message);
    if (!data.session) setSent(true);
  };

  if (sent) {
    return (
      <div className="space-y-2 py-4 text-center">
        <MailCheck className="mx-auto h-8 w-8 text-primary" />
        <p className="text-sm font-semibold">Check your email</p>
        <p className="text-xs text-muted-foreground">We sent a confirmation link to {email}. Open it to finish creating your account.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label htmlFor="su-name">Display name</Label><Input id="su-name" autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="su-email">Email</Label><Input id="su-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="su-pass">Password</Label><PasswordInput id="su-pass" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <FormError message={error} />
      <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Create account</Button>
    </form>
  );
}

function Forgot({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) setError("Couldn't send the reset email. Try again in a minute.");
    else setSent(true);
  };

  return sent ? (
    <div className="space-y-3 py-2 text-center">
      <MailCheck className="mx-auto h-8 w-8 text-primary" />
      <p className="text-xs text-muted-foreground">If an account exists for {email}, a reset link is on its way.</p>
      <Button variant="outline" size="sm" onClick={onBack}>Back to sign in</Button>
    </div>
  ) : (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-xs text-muted-foreground">Enter your email and we'll send you a link to choose a new password.</p>
      <div className="space-y-1.5"><Label htmlFor="fp-email">Email</Label><Input id="fp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <FormError message={error} />
      <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Send reset link</Button>
      <button type="button" onClick={onBack} className="w-full text-center text-xs text-muted-foreground hover:text-foreground">Back to sign in</button>
    </form>
  );
}
