import { createFileRoute, redirect } from "@tanstack/react-router";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type ReactNode } from "react";
import { Ban, CheckCircle2, Coins, Cpu, Power, PowerOff, RefreshCw, FileClock, Loader2, Plug, ReceiptText, Search, Settings2, ShieldCheck, Tags, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { StudioShell } from "@/components/studio/StudioShell";
import { Chip, Panel } from "@/components/streaming/StreamingParts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getIntegrationStatus, saveIntegrationKeys } from "@/lib/billing.functions";
import { getGpuPodStatus, setGpuPodPower } from "@/lib/gpu.functions";
import { changedValues, gpuReady, integrationValueSchemas, podReady, VISIBLE_KEYS, type IntegrationKey, type IntegrationPresence } from "@/lib/integration-settings";
import { formatMoney, friendlyError, toMinor, type Currency } from "@/lib/credits";

// All reads here go through RLS (Super Admin policies); all writes go through
// admin_* database functions that re-check the caller is a Super Admin.

const usersQuery = queryOptions({
  queryKey: ["admin", "users"],
  queryFn: async () => {
    const [p, b, r] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("credit_balances").select("*"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (p.error) throw p.error;
    if (b.error) throw b.error;
    if (r.error) throw r.error;
    const bal = new Map(b.data.map((x) => [x.user_id, x]));
    const supers = new Set(r.data.filter((x) => x.role === "super_admin").map((x) => x.user_id));
    return p.data.map((u) => ({ ...u, balance: bal.get(u.id)?.balance ?? 0, reserved: bal.get(u.id)?.reserved ?? 0, isSuperAdmin: supers.has(u.id) }));
  },
});

const allPackagesQuery = queryOptions({
  queryKey: ["admin", "packages"],
  queryFn: async () => {
    const { data, error } = await supabase.from("pricing_packages").select("*").order("sort_order");
    if (error) throw error;
    return data;
  },
});

const settingsQuery = queryOptions({
  queryKey: ["admin", "settings"],
  queryFn: async () => {
    const { data, error } = await supabase.from("app_settings").select("*");
    if (error) throw error;
    return Object.fromEntries(data.map((s) => [s.key, s.value === true])) as Record<string, boolean>;
  },
});

const recordsQuery = queryOptions({
  queryKey: ["admin", "records"],
  queryFn: async () => {
    const [pay, tx, jobs, audit] = await Promise.all([
      supabase.from("payments").select("*, profiles(email), pricing_packages(name)").order("created_at", { ascending: false }).limit(200),
      supabase.from("credit_transactions").select("*, profiles(email)").order("created_at", { ascending: false }).limit(200),
      supabase.from("processing_jobs").select("*, profiles(email)").order("created_at", { ascending: false }).limit(200),
      supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200),
    ]);
    for (const r of [pay, tx, jobs, audit]) if (r.error) throw r.error;
    return { payments: pay.data ?? [], transactions: tx.data ?? [], jobs: jobs.data ?? [], audit: audit.data ?? [] };
  },
});

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Super Admin — Epic Yo" },
      { name: "description", content: "Manage Epic Yo users, pricing, credits, payments and transaction records." },
      { property: "og:title", content: "Super Admin — Epic Yo" },
      { property: "og:description", content: "Epic Yo administration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.rpc("is_super_admin", { _user_id: context.user.id });
    if (!data) throw redirect({ to: "/account" });
  },
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(usersQuery),
      context.queryClient.ensureQueryData(allPackagesQuery),
      context.queryClient.ensureQueryData(settingsQuery),
      context.queryClient.ensureQueryData(recordsQuery),
    ]),
  component: AdminPage,
});

const date = (d: string) => new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function AdminPage() {
  const header = (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <ShieldCheck className="h-5 w-5 text-primary" />
      <h1 className="truncate text-base font-semibold md:text-lg">Super Admin</h1>
    </div>
  );
  return (
    <StudioShell header={header}>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <Overview />
        <Tabs defaultValue="users">
          <div className="overflow-x-auto">
            <TabsList>
              <TabsTrigger value="users">Users</TabsTrigger>
              <TabsTrigger value="pricing">Pricing</TabsTrigger>
              <TabsTrigger value="payments">Payments</TabsTrigger>
              <TabsTrigger value="transactions">Transactions</TabsTrigger>
              <TabsTrigger value="jobs">Jobs</TabsTrigger>
              <TabsTrigger value="audit">Audit log</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="users"><UsersPanel /></TabsContent>
          <TabsContent value="pricing"><PricingPanel /></TabsContent>
          <TabsContent value="payments"><PaymentsPanel /></TabsContent>
          <TabsContent value="transactions"><TransactionsPanel /></TabsContent>
          <TabsContent value="jobs"><JobsPanel /></TabsContent>
          <TabsContent value="audit"><AuditPanel /></TabsContent>
        </Tabs>
      </div>
    </StudioShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background/40 p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Overview() {
  const { data: users } = useSuspenseQuery(usersQuery);
  const { data: records } = useSuspenseQuery(recordsQuery);
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const fetchStatus = useServerFn(getIntegrationStatus);
  const { data: keys } = useQuery({ queryKey: ["admin", "integrations"], queryFn: () => fetchStatus() });
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);

  const paid = records.payments.filter((p) => p.status === "success");
  const ngn = paid.filter((p) => p.currency === "NGN").reduce((s, p) => s + p.amount_minor, 0);
  const supers = users.filter((u) => u.isSuperAdmin).length;

  const toggle = async (key: "payments_enabled" | "gpu_processing_enabled", value: boolean) => {
    setSaving(key);
    const { error } = await supabase.rpc("admin_set_setting", { _key: key, _value: value });
    setSaving(null);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success("Setting saved");
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
    void queryClient.invalidateQueries({ queryKey: ["service-status"] });
  };

  const paystackReady = !!keys?.paystackSecret;
  const has = keys?.has;
  const runpodReady = !!has && gpuReady(has);
  const realtimeReady = !!has && podReady(has);
  const gpuOn = !!settings["gpu_processing_enabled"];

  const integrations: { name: string; detail: string; tone: "working" | "awaiting"; label: string; form?: ReactNode }[] = [
    { name: "Accounts & sign-in", detail: "Email sign-up, sign-in, password recovery, profiles and roles.", tone: "working", label: "Live" },
    { name: "Credits ledger", detail: "120 credits/min on actual usage, holds, refunds for failed jobs, no negative balances.", tone: "working", label: "Live" },
    { name: "Paystack payments (NGN + USD)", detail: paystackReady ? "Secret key added. Turn on below when pricing is final." : "Needs the Paystack secret key. Credits only arrive after a verified webhook.", tone: paystackReady && settings["payments_enabled"] ? "working" : "awaiting", label: paystackReady && settings["payments_enabled"] ? "Live" : "Pending" },
    {
      name: "RunPod GPU processing",
      detail: runpodReady ? (gpuOn ? "Keys saved and GPU processing is on." : "Keys saved. You can now turn on GPU processing.") : "Needs the RunPod API key plus either the endpoint ID and webhook secret, or the Pod ID and stream secret.",
      tone: runpodReady ? "working" : "awaiting",
      label: runpodReady ? "Keys saved" : "Pending",
      form: <IntegrationKeysForm idPrefix="rp" fields={["RUNPOD_API_KEY", "RUNPOD_POD_ID", "GPU_STREAM_URL", "GPU_STREAM_SECRET", "RUNPOD_ENDPOINT_ID", "RUNPOD_WEBHOOK_SECRET"]} has={has} visible={keys?.visible} disabled={!keys} />,
    },
    {
      name: "Real-time GPU server (RunPod Pod)",
      detail: realtimeReady ? "Pod ID and stream secret saved. Live Studio sessions connect to this Pod." : has?.RUNPOD_POD_ID && has.GPU_STREAM_SECRET ? "Pod ID and stream secret saved. Add the RunPod API key above to finish." : "Needs the RunPod Pod ID and a shared stream secret (the same value set on the Pod).",
      tone: realtimeReady ? "working" : "awaiting",
      label: realtimeReady ? "Keys saved" : "Pending",
      form: <IntegrationKeysForm idPrefix="pod" fields={["RUNPOD_POD_ID", "GPU_STREAM_SECRET"]} has={has} visible={keys?.visible} disabled={!keys} />,
    },
    { name: "JoyAI video engine", detail: has?.JOYAI_WS_URL ? "Separate JoyAI endpoint saved. InSwapper settings remain unchanged." : "Add the JoyAI Pod WebSocket address when its service is ready. This does not start the Pod.", tone: has?.JOYAI_WS_URL ? "working" : "awaiting", label: has?.JOYAI_WS_URL ? "Endpoint saved" : "Awaiting endpoint", form: <IntegrationKeysForm idPrefix="joyai" fields={["JOYAI_WS_URL"]} has={has} visible={keys?.visible} disabled={!keys} /> },
    { name: "OBS live sessions", detail: "Job type reserved for streamed sessions; needs the GPU worker and desktop companion.", tone: "awaiting", label: "Pending" },
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <Panel icon={Coins} title="Overview" description={`Super Admin seats used: ${supers} of 2. Seats are assigned only by the database owner.`}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Users" value={users.length.toLocaleString()} />
          <Stat label="Suspended" value={users.filter((u) => u.status === "suspended").length.toLocaleString()} />
          <Stat label="Paid orders" value={paid.length.toLocaleString()} />
          <Stat label="NGN revenue" value={formatMoney(ngn, "NGN")} />
        </div>
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <div><Label htmlFor="pe">Accept payments</Label><p className="text-[11px] text-muted-foreground">{paystackReady ? "Pending final credit economics." : "Add the Paystack key first."}</p></div>
            <Switch id="pe" checked={!!settings["payments_enabled"]} disabled={!paystackReady || saving !== null} onCheckedChange={(v) => void toggle("payments_enabled", v)} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div><Label htmlFor="ge">GPU processing</Label><p className="text-[11px] text-muted-foreground">{runpodReady ? "Pending GPU cost testing." : "Add the RunPod keys first."}</p></div>
            <Switch id="ge" checked={!!settings["gpu_processing_enabled"]} disabled={!runpodReady || saving !== null} onCheckedChange={(v) => void toggle("gpu_processing_enabled", v)} />
          </div>
        </div>
      </Panel>
      {realtimeReady && <GpuServerPanel gpuOn={gpuOn} />}
      <Panel icon={Plug} title="Integrations">
        <ul className="divide-y divide-border">
          {integrations.map((i) => (
            <li key={i.name} className="py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-xs font-medium">{i.name}</p><p className="text-[11px] text-muted-foreground">{i.detail}</p></div>
                <Chip tone={i.tone}>{i.label}</Chip>
              </div>
              {i.form}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

const FIELD_META: Record<IntegrationKey, { label: string; hint: string; secret: boolean }> = {
  RUNPOD_API_KEY: { label: "RunPod API Key", hint: "rpa_...", secret: true },
  RUNPOD_POD_ID: { label: "RunPod Pod ID", hint: "e.g. abc123xyz", secret: false },
  GPU_STREAM_URL: { label: "GPU Stream URL", hint: "wss://<pod>-8765.proxy.runpod.net/ws", secret: false },
  GPU_STREAM_SECRET: { label: "GPU Stream Secret", hint: "At least 32 characters, same as on the Pod", secret: true },
  RUNPOD_ENDPOINT_ID: { label: "Endpoint ID", hint: "Serverless endpoint ID", secret: false },
  RUNPOD_WEBHOOK_SECRET: { label: "Webhook Secret", hint: "At least 16 characters", secret: true },
  JOYAI_WS_URL: { label: "JoyAI WebSocket URL", hint: "wss://<joyai-pod>-8080.proxy.runpod.net/ws", secret: false },
};

/** Saves GPU keys encrypted on the server. Blank fields keep what is already saved; secrets are never shown back. */
function IntegrationKeysForm({ idPrefix, fields, has, visible, disabled }: {
  idPrefix: string; fields: IntegrationKey[]; has: IntegrationPresence | undefined; visible: Partial<Record<IntegrationKey, string>> | undefined; disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const saveFn = useServerFn(saveIntegrationKeys);
  const [form, setForm] = useState<Partial<Record<IntegrationKey, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<IntegrationKey, string>>>({});
  const [busy, setBusy] = useState(false);

  const placeholder = (k: IntegrationKey) => {
    if (has?.[k]) return VISIBLE_KEYS.includes(k) && visible?.[k] ? visible[k]! : "Saved (hidden)";
    return FIELD_META[k].hint;
  };

  const save = async () => {
    const values = changedValues(form);
    const errs: Partial<Record<IntegrationKey, string>> = {};
    for (const [k, v] of Object.entries(values) as [IntegrationKey, string][]) {
      const r = integrationValueSchemas[k].safeParse(v);
      if (!r.success) errs[k] = r.error.issues[0]?.message ?? "Invalid value";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (!Object.keys(values).length) { toast.error("Enter at least one value."); return; }
    setBusy(true);
    try {
      const res = await saveFn({ data: values });
      if (!res.ok) {
        if (res.reason === "storage_unavailable") toast.error("Secure key storage isn't ready yet.");
        else {
          const details = [res.errorCode ? "database code " + res.errorCode : null, res.errorConstraint ? "constraint " + res.errorConstraint : null, res.errorTable ? "table " + res.errorTable : null, res.projectRef ? "Supabase project " + res.projectRef : null].filter(Boolean).join(" · ");
          toast.error(details ? "Save failed — " + details : "Couldn't save the keys. Try again.");
        }
        return;
      }
      toast.success("Keys saved securely");
      setForm({});
      void queryClient.invalidateQueries({ queryKey: ["admin", "integrations"] });
      void queryClient.invalidateQueries({ queryKey: ["service-status"] });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mt-2.5 space-y-2.5 rounded-lg border border-border bg-background/40 p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {fields.map((k) => (
          <div key={k} className="space-y-1">
            <Label htmlFor={`${idPrefix}-${k}`} className="text-[11px]">{FIELD_META[k].label}</Label>
            {FIELD_META[k].secret ? (
              <PasswordInput
                id={`${idPrefix}-${k}`}
                autoComplete="off"
                spellCheck={false}
                placeholder={placeholder(k)}
                value={form[k] ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                aria-invalid={!!errors[k]}
              />
            ) : (
              <Input
                id={`${idPrefix}-${k}`}
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder={placeholder(k)}
                value={form[k] ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                aria-invalid={!!errors[k]}
              />
            )}
            {errors[k] && <p className="text-[11px] text-destructive">{errors[k]}</p>}
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={busy || disabled}>{busy && <Loader2 className="animate-spin" />}Save</Button>
      </div>
    </form>
  );
}

type AdminUser = Awaited<ReturnType<NonNullable<typeof usersQuery.queryFn>>>[number];

function UsersPanel() {
  const { user: me } = Route.useRouteContext();
  const { data: users } = useSuspenseQuery(usersQuery);
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [adjusting, setAdjusting] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? users.filter((u) => `${u.email ?? ""} ${u.display_name ?? ""}`.toLowerCase().includes(s)) : users;
  }, [users, q]);

  const setStatus = async (u: AdminUser, status: "active" | "suspended") => {
    setBusy(u.id);
    const { error } = await supabase.rpc("admin_set_user_status", { _user_id: u.id, _status: status });
    setBusy(null);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success(status === "suspended" ? "User suspended" : "User reactivated");
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
  };

  return (
    <Panel icon={Users} title="Users" description="Roles can't be changed here — every account is a user, and the two Super Admin seats are fixed by the database owner.">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search by email or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
      </div>
      <ul className="divide-y divide-border">
        {list.map((u) => {
          const locked = u.id === me.id || u.isSuperAdmin;
          return (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-sm font-medium">{u.display_name || u.email}</p>
                  {u.isSuperAdmin && <Chip tone="working">Super Admin</Chip>}
                  {u.status === "suspended" && <Chip tone="error">Suspended</Chip>}
                  {u.id === me.id && <Chip tone="neutral">You</Chip>}
                </div>
                <p className="truncate text-[11px] text-muted-foreground">{u.email} · joined {date(u.created_at)}</p>
              </div>
              <div className="flex items-center gap-2">
                <p className="text-xs tabular-nums text-muted-foreground">{u.isSuperAdmin ? "Unlimited" : `${u.balance.toLocaleString()} credits`}</p>
                <Button size="sm" variant="outline" disabled={locked} onClick={() => setAdjusting(u)}>Credits</Button>
                {u.status === "active" ? (
                  <Button size="sm" variant="ghost" disabled={locked || busy === u.id} onClick={() => void setStatus(u, "suspended")} aria-label={`Suspend ${u.email}`}><Ban /></Button>
                ) : (
                  <Button size="sm" variant="ghost" disabled={locked || busy === u.id} onClick={() => void setStatus(u, "active")} aria-label={`Reactivate ${u.email}`}><CheckCircle2 /></Button>
                )}
              </div>
            </li>
          );
        })}
        {!list.length && <li className="py-6 text-center text-xs text-muted-foreground">No users match.</li>}
      </ul>
      <AdjustCreditsDialog user={adjusting} onClose={() => setAdjusting(null)} />
    </Panel>
  );
}

function AdjustCreditsDialog({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (sign: 1 | -1) => {
    if (!user) return;
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n <= 0) { toast.error("Enter a whole number of credits."); return; }
    setBusy(true);
    const { error } = await supabase.rpc("admin_adjust_credits", { _user_id: user.id, _amount: sign * n, _reason: reason });
    setBusy(false);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success(sign > 0 ? "Credits added" : "Credits removed");
    setAmount("");
    setReason("");
    onClose();
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
  };

  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust credits</DialogTitle>
          <DialogDescription>{user?.email} · current balance {user?.balance.toLocaleString()} credits. Every change is recorded in the audit log.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="adj-amt">Credits</Label><Input id="adj-amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} /></div>
          <div className="space-y-1.5"><Label htmlFor="adj-reason">Reason</Label><Input id="adj-reason" maxLength={300} placeholder="e.g. Refund for support ticket #42" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void submit(-1)}>Remove</Button>
          <Button disabled={busy} onClick={() => void submit(1)}>{busy && <Loader2 className="animate-spin" />}Add credits</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PricingPanel() {
  const { data: packages } = useSuspenseQuery(allPackagesQuery);
  return (
    <Panel icon={Tags} title="Pricing packages" badge={<Chip tone="awaiting">Economics pending GPU tests</Chip>} description="Changes apply to new checkouts only. USD prices stay empty until you set them.">
      <ul className="space-y-3">{packages.map((p) => <PackageRow key={p.id} pkg={p} />)}</ul>
    </Panel>
  );
}

function PackageRow({ pkg }: { pkg: Awaited<ReturnType<NonNullable<typeof allPackagesQuery.queryFn>>>[number] }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(pkg.name);
  const [credits, setCredits] = useState(String(pkg.credits));
  const [ngn, setNgn] = useState(String(pkg.price_ngn_kobo / 100));
  const [usd, setUsd] = useState(pkg.price_usd_cents ? String(pkg.price_usd_cents / 100) : "");
  const [active, setActive] = useState(pkg.is_active);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_update_package", {
      _package_id: pkg.id,
      _name: name,
      _credits: Math.floor(Number(credits)),
      _price_ngn_kobo: toMinor(Number(ngn)),
      _price_usd_cents: usd.trim() ? toMinor(Number(usd)) : (null as unknown as number),
      _is_active: active,
    });
    setBusy(false);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success(`${name} saved`);
    void queryClient.invalidateQueries({ queryKey: ["admin", "packages"] });
    void queryClient.invalidateQueries({ queryKey: ["packages"] });
  };

  return (
    <li className="grid gap-3 rounded-lg border border-border bg-background/40 p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto_auto] lg:items-end">
      <div className="space-y-1"><Label className="text-[11px]">Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1"><Label className="text-[11px]">Credits</Label><Input inputMode="numeric" value={credits} onChange={(e) => setCredits(e.target.value.replace(/[^\d]/g, ""))} /></div>
      <div className="space-y-1"><Label className="text-[11px]">Price ₦</Label><Input inputMode="decimal" value={ngn} onChange={(e) => setNgn(e.target.value.replace(/[^\d.]/g, ""))} /></div>
      <div className="space-y-1"><Label className="text-[11px]">Price $ (optional)</Label><Input inputMode="decimal" placeholder="Not set" value={usd} onChange={(e) => setUsd(e.target.value.replace(/[^\d.]/g, ""))} /></div>
      <div className="flex items-center gap-2 pb-2"><Switch id={`a-${pkg.id}`} checked={active} onCheckedChange={setActive} /><Label htmlFor={`a-${pkg.id}`} className="text-xs">Active</Label></div>
      <Button size="sm" onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="animate-spin" />}Save</Button>
    </li>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | ReactNode)[][]; empty: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead><tr className="border-b border-border text-muted-foreground">{head.map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-2 align-top">{c}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-2 py-6 text-center text-muted-foreground">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const statusTone = (s: string) => (s === "success" || s === "completed" ? "working" : s === "pending" || s === "queued" || s === "running" ? "awaiting" : "error") as "working" | "awaiting" | "error";

function PaymentsPanel() {
  const { data } = useSuspenseQuery(recordsQuery);
  return (
    <Panel icon={ReceiptText} title="Payments" description="Only Paystack-verified payments add credits.">
      <Table head={["Date", "User", "Package", "Amount", "Credits", "Reference", "Status"]} empty="No payments yet." rows={data.payments.map((p) => [
        date(p.created_at), p.profiles?.email ?? "—", p.pricing_packages?.name ?? "—", formatMoney(p.amount_minor, p.currency as Currency),
        p.credits.toLocaleString(), <span className="font-mono">{p.reference}</span>, <Chip tone={statusTone(p.status)}>{p.status}</Chip>,
      ])} />
    </Panel>
  );
}

function TransactionsPanel() {
  const { data } = useSuspenseQuery(recordsQuery);
  return (
    <Panel icon={Coins} title="Credit transactions">
      <Table head={["Date", "User", "Type", "Amount", "Balance after", "Note"]} empty="No credit activity yet." rows={data.transactions.map((t) => [
        date(t.created_at), t.profiles?.email ?? "—", t.type.replace("_", " "), `${t.amount > 0 ? "+" : ""}${t.amount.toLocaleString()}`, t.balance_after.toLocaleString(), t.description ?? "",
      ])} />
    </Panel>
  );
}

function JobsPanel() {
  const { data } = useSuspenseQuery(recordsQuery);
  return (
    <Panel icon={Settings2} title="Processing jobs" description="Real GPU jobs only. Empty until RunPod processing is live.">
      <Table head={["Date", "User", "Kind", "Est. min", "Held", "Charged", "Status"]} empty="No GPU jobs yet." rows={data.jobs.map((j) => [
        date(j.created_at), j.profiles?.email ?? "—", j.kind, String(j.estimated_minutes), j.reserved_credits.toLocaleString(),
        j.unlimited ? "Unlimited" : j.charged_credits.toLocaleString(), <Chip tone={statusTone(j.status)}>{j.status}</Chip>,
      ])} />
    </Panel>
  );
}

function AuditPanel() {
  const { data } = useSuspenseQuery(recordsQuery);
  const { data: users } = useSuspenseQuery(usersQuery);
  const email = (id: string | null) => (id ? users.find((u) => u.id === id)?.email ?? id.slice(0, 8) : "System");
  return (
    <Panel icon={FileClock} title="Audit log">
      <Table head={["Date", "Actor", "Action", "Target", "Details"]} empty="Nothing recorded yet." rows={data.audit.map((a) => [
        date(a.created_at), email(a.actor_id), a.action, a.target_type === "user" ? email(a.target_id) : `${a.target_type ?? ""} ${a.target_id?.slice(0, 12) ?? ""}`,
        <code className="break-all text-[10px] text-muted-foreground">{JSON.stringify(a.details)}</code>,
      ])} />
    </Panel>
  );
}

/** Live status of the real-time GPU server, using the same check Live Studio uses before Go live. */
function GpuServerPanel({ gpuOn }: { gpuOn: boolean }) {
  const fetchPod = useServerFn(getGpuPodStatus);
  const powerFn = useServerFn(setGpuPodPower);
  const [busy, setBusy] = useState<"start" | "stop" | null>(null);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["admin", "gpu-pod"],
    queryFn: () => fetchPod(),
    // Poll while the Pod is changing state so the status settles without manual refresh.
    refetchInterval: (q) => {
      const d = q.state.data;
      return d && d.configured && (d.state === "starting" || d.state === "stopping" || (d.state === "running" && !d.usable)) ? 5000 : false;
    },
  });

  const power = async (on: boolean) => {
    setBusy(on ? "start" : "stop");
    try {
      const res = await powerFn({ data: { on } });
      if (!res.ok) toast.error("Turn on GPU processing first, then start the server.");
      else toast.success(on ? "Start requested. The server usually needs 1–3 minutes to load its models." : "Stop requested.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "RunPod request failed");
    } finally {
      setBusy(null);
      void refetch();
    }
  };

  const check = data && data.configured ? data : null;
  const tone = check?.usable ? "working" : check && (check.state === "starting" || check.state === "running") ? "awaiting" : "error";
  const label = !data ? "Checking…" : !check ? "Not configured" : check.usable ? "Online" : check.state === "starting" ? "Starting" : check.state === "running" ? "Loading models" : check.state === "stopping" ? "Stopping" : "Offline";

  return (
    <Panel icon={Cpu} title="Real-time GPU server" badge={<Chip tone={tone}>{label}</Chip>} description="Live Studio uses this exact check before Go live. Running the Pod is billed by RunPod.">
      {check && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
          <dt className="text-muted-foreground">Pod state</dt><dd>{check.podError ? `Unknown (${check.podError})` : check.state}{check.gpu ? ` · ${check.gpu}` : ""}</dd>
          <dt className="text-muted-foreground">Health check</dt><dd className={check.health.ok ? "text-success" : "text-destructive"}>{check.health.ok ? `OK (${check.health.status})` : check.health.error ?? "No answer"}</dd>
          <dt className="text-muted-foreground">Health URL</dt><dd className="break-all">{check.health.url}</dd>
          <dt className="text-muted-foreground">Stream URL</dt><dd className="break-all">{check.streamUrl}</dd>
          {check.costPerHr !== null && <><dt className="text-muted-foreground">Cost</dt><dd>${check.costPerHr.toFixed(2)}/hr</dd></>}
        </dl>
      )}
      {!gpuOn && <p className="text-[11px] text-warning">GPU processing is off. Turn it on above before starting the server.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void power(true)} disabled={busy !== null || !gpuOn || check?.state === "running" || check?.state === "starting"}>
          {busy === "start" ? <Loader2 className="animate-spin" /> : <Power />} Start GPU server
        </Button>
        <Button size="sm" variant="outline" onClick={() => void power(false)} disabled={busy !== null || !check || check.state === "stopped"}>
          {busy === "stop" ? <Loader2 className="animate-spin" /> : <PowerOff />} Stop GPU server
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw className={isFetching ? "animate-spin" : undefined} /> Check health
        </Button>
      </div>
    </Panel>
  );
}
