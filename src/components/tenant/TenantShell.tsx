import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Logo } from "@/components/brand/Logo";
import { useState } from "react";
import { ArrowLeftRight, LogOut, Menu, Moon, Sun, X, type LucideIcon } from "lucide-react";
import { useAppearance } from "@/lib/appearance-context";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { OrgSwitcher } from "@/components/OrgSwitcher";
import { PageHelp } from "@/components/help/PageHelp";

export type TenantNavItem = { to: string; label: string; icon: LucideIcon; group?: string };

export function TenantShell({
  scopeLabel,
  scopeName,
  nav,
  standalone = false,
}: {
  scopeLabel: string;
  scopeName: string;
  nav: TenantNavItem[];
  /**
   * Portal independente (ex.: Portal da Empresa): não oferece atalhos para o
   * app do líder nem troca de workspace — tudo acontece dentro do portal.
   */
  standalone?: boolean;
}) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isDark, setTheme } = useAppearance();
  const [mobileOpen, setMobileOpen] = useState(false);

  const signOutAll = async () => {
    await qc.cancelQueries();
    qc.clear();
    signOut();
    toast.success("Até logo.");
    navigate({ to: "/auth", search: {}, replace: true } as any);
  };

  const isRoot = (to: string) =>
    (to === "/franchise" && (pathname === "/franchise" || pathname === "/franchise/")) ||
    (to === "/company" && (pathname === "/company" || pathname === "/company/"));
  const isItemActive = (to: string) =>
    isRoot(to) || (to !== "/franchise" && to !== "/company" && pathname.startsWith(to));
  const current = nav.find((i) => isItemActive(i.to));
  const initials = scopeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const navList = (onNavigate?: () => void) => (
    <nav className="flex-1 overflow-y-auto px-3 pb-4">
      {nav.map((item, idx) => {
        const active = isItemActive(item.to);
        const showGroup = item.group && item.group !== nav[idx - 1]?.group;
        return (
          <div key={item.to}>
            {showGroup && (
              <div className="px-3 pb-1.5 pt-5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/70">{item.group}</div>
            )}
            <Link
              to={item.to}
              onClick={onNavigate}
              className={`group relative mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all ${
                active
                  ? "bg-primary/10 text-foreground shadow-sm ring-1 ring-primary/15"
                  : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
              }`}
            >
              {active && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary" />}
              <span className={`grid h-7 w-7 place-items-center rounded-lg transition ${active ? "bg-primary text-primary-foreground" : "bg-secondary/60 group-hover:bg-secondary"}`}>
                <item.icon className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
              <span className="truncate">{item.label}</span>
            </Link>
          </div>
        );
      })}
    </nav>
  );

  const sidebar = (onNavigate?: () => void) => (
    <>
      <div className="px-4 pb-3 pt-5">
        <div className="flex items-center justify-between gap-2">
          <Logo className="h-6 w-auto max-w-[130px]" />
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-widest text-primary">{scopeLabel}</span>
        </div>
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-card to-accent/10 p-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow">{initials || "E"}</div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{scopeName}</div>
            <div className="text-[11px] text-muted-foreground">Ambiente da empresa</div>
          </div>
        </div>
        {!standalone && <OrgSwitcher className="mt-3 w-full" />}
      </div>
      {navList(onNavigate)}
      <div className="border-t border-border p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">
            {(user?.fullName ?? user?.email ?? "?").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium">{user?.fullName ?? "Minha conta"}</div>
            <div className="truncate text-[11px] text-muted-foreground">{user?.email}</div>
          </div>
          <button onClick={signOutAll} title="Sair" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        {!standalone && (
          <Link to="/app" className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground">
            <ArrowLeftRight className="h-3.5 w-3.5" /> Ver como líder
          </Link>
        )}
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(1100px_480px_at_15%_-10%,color-mix(in_oklch,var(--primary)_10%,transparent),transparent_60%)]" />
      <div className="relative flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col border-r border-border bg-card/80 backdrop-blur md:flex">
          {sidebar()}
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-border bg-card shadow-2xl">
              <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:bg-secondary">
                <X className="h-4 w-4" />
              </button>
              {sidebar(() => setMobileOpen(false))}
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/75 px-4 py-3 backdrop-blur-xl md:px-8">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg border border-border p-1.5 md:hidden" aria-label="Abrir menu">
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] text-muted-foreground">{current?.group ?? scopeLabel}</div>
              <div className="truncate text-sm font-semibold">{current?.label ?? scopeName}</div>
            </div>
            <button
              onClick={() => setTheme(isDark ? "light" : "dark")}
              className="relative grid h-9 w-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-sm transition hover:text-foreground"
              title={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
              aria-label="Alternar tema claro e escuro"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <PageHelp />
            <NotificationBell variant="tenant" />
          </header>
          <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 md:py-10">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export function TenantPageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">{eyebrow}</div>
        <h1 className="mt-1 font-display text-3xl md:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function KpiCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="text-xs uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-2 font-display text-3xl">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
