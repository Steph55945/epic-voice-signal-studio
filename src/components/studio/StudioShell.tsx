import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { LayoutDashboard, Video, MonitorPlay, Library, ChevronsLeft, ChevronsRight, Coins, Wand2, UserRound, LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session-store";
import { accountQuery } from "@/lib/account-queries";

const nav = [
  { to: "/", label: "Studio", icon: Video },
  { to: "/voices", label: "Voices", icon: Library },
  { to: "/effects", label: "Effects", icon: Wand2 },
  { to: "/streaming", label: "Streaming", icon: MonitorPlay },
] as const;

const linkCls = "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground";
const activeCls = { className: "!bg-sidebar-accent !text-sidebar-foreground" };

/** Account links driven by the live session; the Admin link only shows for Super Admins. */
function AccountLinks({ collapsed }: { collapsed: boolean }) {
  const { session } = useSession();
  const uid = session?.user.id;
  const { data } = useQuery({ ...accountQuery(uid ?? ""), enabled: !!uid });
  const label = cn(collapsed ? "hidden" : "hidden xl:inline");
  const credits = data && !data.isSuperAdmin ? data.balance?.balance ?? 0 : null;
  if (!session) {
    return (
      <Link to="/auth" title="Sign in" className={linkCls} activeProps={activeCls}>
        <LogIn className="h-5 w-5 shrink-0" /><span className={label}>Sign in</span>
      </Link>
    );
  }
  return (
    <>
      <Link to="/account" title="Credits & account" className={linkCls} activeProps={activeCls}>
        <Coins className="h-5 w-5 shrink-0" />
        <span className={label}>Credits{credits !== null ? ` · ${credits.toLocaleString()}` : data?.isSuperAdmin ? " · Unlimited" : ""}</span>
      </Link>
      {data?.isSuperAdmin && (
        <Link to="/admin" title="Super Admin" className={linkCls} activeProps={activeCls}>
          <LayoutDashboard className="h-5 w-5 shrink-0" /><span className={label}>Admin</span>
        </Link>
      )}
    </>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-brand font-display text-sm font-bold text-primary-foreground">
        EY
      </span>
      {!compact && <span className="font-display text-lg font-semibold tracking-tight">Epic Yo</span>}
    </Link>
  );
}

export function StudioShell({ children, header }: { children: ReactNode; header?: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="flex min-h-screen w-full">
      {/* Sidebar: icon rail on tablet, full on desktop */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex transition-[width] duration-200",
          collapsed ? "w-[72px]" : "w-[72px] xl:w-64",
        )}
      >
        <div className="flex h-16 items-center px-4">
          <span className={cn(collapsed ? "" : "xl:hidden")}><Logo compact /></span>
          {!collapsed && <span className="hidden xl:block"><Logo /></span>}
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
          <p className={cn("panel-label mb-2 px-2", collapsed ? "hidden" : "hidden xl:block")}>Workspace</p>
          {nav.map((i) => (
            <Link
              key={i.to}
              to={i.to}
              title={i.label}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
              activeProps={{ className: "!bg-sidebar-accent !text-sidebar-foreground" }}
              activeOptions={{ exact: i.to === "/" }}
            >
              <i.icon className="h-5 w-5 shrink-0" />
              <span className={cn(collapsed ? "hidden" : "hidden xl:inline")}>{i.label}</span>
            </Link>
          ))}
          <div className="my-3 border-t border-sidebar-border" />
          <AccountLinks collapsed={collapsed} />
        </nav>
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="m-3 hidden items-center justify-center gap-2 rounded-lg border border-sidebar-border py-2 text-xs text-muted-foreground hover:text-foreground xl:flex"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Collapse</>}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-border bg-background/85 px-4 backdrop-blur md:px-6">
          <span className="md:hidden"><Logo compact /></span>
          {header}
        </header>
        <main className="flex-1">{children}</main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-border bg-background/95 py-2 backdrop-blur md:hidden">
        {nav.map((i) => (
          <Link
            key={i.to}
            to={i.to}
            className="flex flex-col items-center gap-0.5 px-2 text-[11px] text-muted-foreground"
            activeProps={{ className: "!text-primary" }}
            activeOptions={{ exact: i.to === "/" }}
          >
            <i.icon className="h-5 w-5" />
            {i.label}
          </Link>
        ))}
        <Link
          to="/account"
          className="flex flex-col items-center gap-0.5 px-2 text-[11px] text-muted-foreground"
          activeProps={{ className: "!text-primary" }}
        >
          <UserRound className="h-5 w-5" />
          Account
        </Link>
      </nav>
    </div>
  );
}
