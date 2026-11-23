import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getServiceStatus } from "./billing.functions";

export const serviceStatusQuery = queryOptions({ queryKey: ["service-status"], queryFn: () => getServiceStatus() });

// Browser reads go through RLS: people see only their own rows; Super Admins see all.

export const accountQuery = (userId: string) =>
  queryOptions({
    queryKey: ["account", userId],
    queryFn: async () => {
      const [p, b, r] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("credit_balances").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      if (p.error) throw p.error;
      if (b.error) throw b.error;
      if (r.error) throw r.error;
      return {
        profile: p.data,
        balance: b.data,
        isSuperAdmin: (r.data ?? []).some((x) => x.role === "super_admin"),
      };
    },
  });

export const packagesQuery = queryOptions({
  queryKey: ["packages"],
  queryFn: async () => {
    const { data, error } = await supabase.from("pricing_packages").select("*").order("sort_order");
    if (error) throw error;
    return data;
  },
});

export const historyQuery = (userId: string) =>
  queryOptions({
    queryKey: ["history", userId],
    queryFn: async () => {
      const [t, p, j] = await Promise.all([
        supabase.from("credit_transactions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
        supabase.from("payments").select("*, pricing_packages(name)").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
        supabase.from("processing_jobs").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      ]);
      if (t.error) throw t.error;
      if (p.error) throw p.error;
      if (j.error) throw j.error;
      return { transactions: t.data, payments: p.data, jobs: j.data };
    },
  });
