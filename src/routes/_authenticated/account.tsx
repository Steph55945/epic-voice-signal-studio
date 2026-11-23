import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Coins, CreditCard, History, Infinity as InfinityIcon, Loader2, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { StudioShell } from "@/components/studio/StudioShell";
import { Chip, Panel } from "@/components/streaming/StreamingParts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { accountQuery, historyQuery, packagesQuery, serviceStatusQuery } from "@/lib/account-queries";
import { startCheckout } from "@/lib/billing.functions";
import { CREDITS_PER_MINUTE, formatMoney, friendlyError, minutesForCredits, type Currency } from "@/lib/credits";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "Account & credits — Epic Yo" },
      { name: "description", content: "Your Epic Yo credit balance, credit packages, profile and processing history." },
      { property: "og:title", content: "Account & credits — Epic Yo" },
      { property: "og:description", content: "Manage your Epic Yo credits and account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(accountQuery(context.user.id)),
      context.queryClient.ensureQueryData(packagesQuery),
      context.queryClient.ensureQueryData(historyQuery(context.user.id)),
      context.queryClient.ensureQueryData(serviceStatusQuery),
    ]),
  component: AccountPage,
});

function AccountPage() {
  const { user } = Route.useRouteContext();
  const { data: account } = useSuspenseQuery(accountQuery(user.id));
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };

  const header = (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold md:text-lg">Account</h1>
        <p className="hidden truncate text-xs text-muted-foreground sm:block">{account.profile?.email}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {account.isSuperAdmin && <Button asChild size="sm" variant="outline"><Link to="/admin"><ShieldCheck /><span className="hidden sm:inline">Admin</span></Link></Button>}
        <Button size="sm" variant="ghost" onClick={signOut} aria-label="Sign out"><LogOut /><span className="hidden sm:inline">Sign out</span></Button>
      </div>
    </div>
  );

  return (
    <StudioShell header={header}>
      <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
        {account.profile?.status === "suspended" && (
          <div role="alert" className="surface border-destructive/40 p-4 text-sm text-destructive">This account is suspended. Purchases and processing are disabled.</div>
        )}
        <BalanceCard />
        <PackagesPanel />
        <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
          <ProfilePanel />
          <HistoryPanel />
        </div>
      </div>
    </StudioShell>
  );
}

function BalanceCard() {
  const { user } = Route.useRouteContext();
  const { data: account } = useSuspenseQuery(accountQuery(user.id));
  const { data: status } = useSuspenseQuery(serviceStatusQuery);
  const bal = account.balance;
  return (
    <section className="surface relative overflow-hidden p-5 md:p-6" aria-label="Credit balance">
      <div className="pointer-events-none absolute inset-0 bg-glow opacity-60" aria-hidden />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="panel-label">Credit balance</p>
          {account.isSuperAdmin ? (
            <p className="mt-1 flex items-center gap-2 font-display text-4xl font-semibold"><InfinityIcon className="h-8 w-8 text-primary" />Unlimited</p>
          ) : (
            <p className="mt-1 font-display text-4xl font-semibold tabular-nums">{(bal?.balance ?? 0).toLocaleString()}<span className="ml-2 text-sm font-normal text-muted-foreground">credits</span></p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {account.isSuperAdmin
              ? "Super Admin — processing is free."
              : `≈ ${minutesForCredits(bal?.balance ?? 0).toFixed(1)} min of processing at ${CREDITS_PER_MINUTE} credits/min · ${(bal?.reserved ?? 0).toLocaleString()} held for running jobs`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip tone={status.paymentsActive ? "working" : "awaiting"}>{status.paymentsActive ? "Payments live" : "Payments pending"}</Chip>
          <Chip tone={status.gpuActive ? "working" : "awaiting"}>{status.gpuActive ? "GPU processing switched on" : "GPU processing pending"}</Chip>
        </div>
      </div>
    </section>
  );
}

function PackagesPanel() {
  const { user } = Route.useRouteContext();
  const { data: account } = useSuspenseQuery(accountQuery(user.id));
  const { data: packages } = useSuspenseQuery(packagesQuery);
  const { data: status } = useSuspenseQuery(serviceStatusQuery);
  const [currency, setCurrency] = useState<Currency>((account.profile?.preferred_currency as Currency) ?? "NGN");
  const [busy, setBusy] = useState<string | null>(null);
  const checkout = useServerFn(startCheckout);
  const active = packages.filter((p) => p.is_active);

  const buy = async (packageId: string) => {
    setBusy(packageId);
    try {
      const res = await checkout({ data: { packageId, currency } });
      if (res.ok) {
        window.location.href = res.authorizationUrl;
        return;
      }
      toast.error(
        res.reason === "payments_pending" ? "Payments aren't switched on yet." :
        res.reason === "currency_unavailable" ? `This package isn't priced in ${currency} yet.` :
        res.reason === "account_suspended" ? "This account can't make purchases." :
        "Couldn't start checkout. Please try again.",
      );
    } catch (e) {
      toast.error(friendlyError(e));
    }
    setBusy(null);
  };

  return (
    <Panel
      icon={Coins}
      title="Credit packages"
      badge={<Chip tone={status.paymentsActive ? "working" : "awaiting"}>{status.paymentsActive ? "Paystack" : "Activation pending"}</Chip>}
      description={status.paymentsActive
        ? "Secure checkout with Paystack. Credits arrive once Paystack confirms your payment."
        : "Purchases open after GPU cost testing. Prices and credit amounts may change before launch."}
    >
      <div className="flex items-center justify-end gap-2">
        <Label htmlFor="cur" className="text-xs text-muted-foreground">Currency</Label>
        <Select value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
          <SelectTrigger id="cur" className="h-8 w-28"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="NGN">₦ NGN</SelectItem><SelectItem value="USD">$ USD</SelectItem></SelectContent>
        </Select>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {active.map((p, i) => {
          const price = currency === "NGN" ? p.price_ngn_kobo : p.price_usd_cents;
          return (
            <li key={p.id} className={cn("flex flex-col rounded-xl border border-border bg-background/40 p-4", i === 1 && "shadow-glow")}>
              <p className="text-sm font-semibold">{p.name}</p>
              <p className="mt-2 font-display text-xl font-semibold">{price ? formatMoney(price, currency) : "—"}</p>
              {!price && <p className="text-[11px] text-muted-foreground">USD price pending</p>}
              <p className="mt-2 text-sm"><span className="font-semibold tabular-nums">{p.credits.toLocaleString()}</span> <span className="text-muted-foreground">credits</span></p>
              <p className="text-[11px] text-muted-foreground">≈ {minutesForCredits(p.credits)} min processing</p>
              <Button
                className="mt-4"
                size="sm"
                variant={i === 1 ? "default" : "secondary"}
                disabled={!status.paymentsActive || !price || account.isSuperAdmin || account.profile?.status !== "active" || busy !== null}
                onClick={() => void buy(p.id)}
              >
                {busy === p.id && <Loader2 className="animate-spin" />}
                {account.isSuperAdmin ? "Unlimited" : status.paymentsActive ? "Buy" : "Coming soon"}
              </Button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function ProfilePanel() {
  const { user } = Route.useRouteContext();
  const { data: account } = useSuspenseQuery(accountQuery(user.id));
  const queryClient = useQueryClient();
  const p = account.profile;
  const [name, setName] = useState(p?.display_name ?? "");
  const [country, setCountry] = useState(p?.country ?? "");
  const [currency, setCurrency] = useState(p?.preferred_currency ?? "NGN");
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from("profiles").update({
      display_name: name.trim().slice(0, 60) || null,
      country: country.trim().slice(0, 60) || null,
      preferred_currency: currency,
    }).eq("id", user.id);
    setBusy(false);
    if (error) { toast.error("Couldn't save your profile."); return; }
    toast.success("Profile saved");
    void queryClient.invalidateQueries({ queryKey: ["account", user.id] });
  };

  const sendReset = async () => {
    if (!p?.email) return;
    const { error } = await supabase.auth.resetPasswordForEmail(p.email, { redirectTo: `${window.location.origin}/reset-password` });
    if (error) toast.error("Couldn't send the reset email.");
    else toast.success("Password reset link sent to your email");
  };

  return (
    <Panel icon={UserRound} title="Profile" badge={account.isSuperAdmin ? <Chip tone="working">Super Admin</Chip> : undefined}>
      <form onSubmit={save} className="space-y-3">
        <div className="space-y-1.5"><Label>Email</Label><Input value={p?.email ?? ""} disabled /></div>
        <div className="space-y-1.5"><Label htmlFor="pn">Display name</Label><Input id="pn" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="pc">Country</Label><Input id="pc" maxLength={60} value={country} onChange={(e) => setCountry(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="pcur">Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger id="pcur"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="NGN">NGN</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Save</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void sendReset()}>Change password</Button>
        </div>
      </form>
    </Panel>
  );
}

const TX_LABEL: Record<string, string> = {
  purchase: "Purchase", reservation: "Held", usage: "Used", release: "Released", refund: "Refund", admin_grant: "Admin credit", admin_deduct: "Admin debit",
};

function HistoryPanel() {
  const { user } = Route.useRouteContext();
  const { data } = useSuspenseQuery(historyQuery(user.id));
  const date = (d: string) => new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <Panel icon={History} title="History">
      <Tabs defaultValue="credits">
        <TabsList><TabsTrigger value="credits">Credits</TabsTrigger><TabsTrigger value="payments">Payments</TabsTrigger><TabsTrigger value="jobs">Processing</TabsTrigger></TabsList>
        <TabsContent value="credits">
          <Rows empty="No credit activity yet." items={data.transactions.map((t) => ({
            id: t.id, title: TX_LABEL[t.type] ?? t.type, sub: `${t.description ?? ""} · ${date(t.created_at)}`,
            value: `${t.amount > 0 ? "+" : ""}${t.amount.toLocaleString()}`, tone: t.amount > 0 ? "working" as const : "neutral" as const,
          }))} />
        </TabsContent>
        <TabsContent value="payments">
          <Rows empty="No payments yet." items={data.payments.map((p) => ({
            id: p.id, title: `${p.pricing_packages?.name ?? "Package"} · ${formatMoney(p.amount_minor, p.currency as Currency)}`, sub: `${p.reference} · ${date(p.created_at)}`,
            value: p.status, tone: p.status === "success" ? "working" as const : p.status === "pending" ? "awaiting" as const : "error" as const,
          }))} />
        </TabsContent>
        <TabsContent value="jobs">
          <Rows empty="No GPU processing jobs yet. Jobs appear here once GPU processing is live." items={data.jobs.map((j) => ({
            id: j.id, title: `${j.kind} job`, sub: `${j.charged_credits.toLocaleString()} credits${j.error ? ` · ${j.error}` : ""} · ${date(j.created_at)}`,
            value: j.status, tone: j.status === "completed" ? "working" as const : j.status === "failed" ? "error" as const : "awaiting" as const,
          }))} />
        </TabsContent>
      </Tabs>
    </Panel>
  );
}

function Rows({ items, empty }: { items: { id: string; title: string; sub: string; value: string; tone: "working" | "awaiting" | "neutral" | "error" }[]; empty: string }) {
  if (!items.length) return <p className="py-6 text-center text-xs text-muted-foreground"><CreditCard className="mx-auto mb-2 h-5 w-5" />{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((i) => (
        <li key={i.id} className="flex items-start justify-between gap-3 py-2.5">
          <div className="min-w-0"><p className="text-xs font-medium capitalize">{i.title}</p><p className="truncate text-[11px] text-muted-foreground">{i.sub}</p></div>
          <Chip tone={i.tone}>{i.value}</Chip>
        </li>
      ))}
    </ul>
  );
}
