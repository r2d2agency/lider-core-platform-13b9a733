import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Logo } from "@/components/brand/Logo";
import { GlobalSearch } from "@/components/admin/GlobalSearch";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHelp } from "@/components/help/PageHelp";
import {
  LogOut,
  LayoutDashboard,
  Building2,
  Store,
  Users,
  CreditCard,
  Receipt,
  Brain,
  Palette,
  BookOpen,
  Package,
  ArrowLeftRight,
  Network,
  KeyRound,
  ShieldCheck,
  ClipboardCheck,
  FileText,
  Boxes,
  Search,
  Settings2,
  Bell,
  Database,
  HelpCircle,
  ToggleRight,
  Library,
  Route as RouteIcon,
  GitBranch,
  History,
  Rocket,
  Inbox,
  MessageSquareHeart,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";

type NavItem = { to: string; label: string; icon: LucideIcon };
type NavSection = { title: string; items: NavItem[] };

const navSections: NavSection[] = [
  {
    title: "Início",
    items: [
      { to: "/admin", label: "Visão geral", icon: LayoutDashboard },
      { to: "/admin/registration-requests", label: "Solicitações", icon: Inbox },
    ],
  },
  {
    title: "Planos",
    items: [
      { to: "/admin/plans", label: "Planos e módulos", icon: Package },
    ],
  },
  {
    title: "Empresas",
    items: [
      { to: "/admin/organizations", label: "Empresas", icon: Building2 },
      { to: "/admin/users", label: "Usuários", icon: Users },
      { to: "/admin/pulses", label: "Pulsos da Neo", icon: MessageSquareHeart },
    ],
  },
  {
    title: "Configurações",
    items: [
      { to: "/admin/billing", label: "Cobrança", icon: CreditCard },
      { to: "/admin/branding", label: "Branding", icon: Palette },
      { to: "/admin/settings", label: "Configurações", icon: Settings2 },
    ],
  },
];

/** Contador leve para os badges do menu (mesma consulta do painel, em cache). */
function useAdminBadges() {
  return useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => api<{ totals: { pendingRequests: number; atRisk: number } }>("/platform/dashboard"),
    staleTime: 60_000,
    retry: false,
  });
}

function isActive(pathname: string, to: string) {
  return to === "/admin" ? pathname === "/admin" || pathname === "/admin/" : pathname.startsWith(to);
}

function NavList({ pathname, badges, onNavigate }: { pathname: string; badges: Record<string, number>; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
      {navSections.map((section) => (
        <div key={section.title} className="space-y-0.5">
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{section.title}</div>
          {section.items.map((item) => {
            const active = isActive(pathname, item.to);
            const badge = badges[item.to];
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all ${
                  active ? "bg-white/10 text-white shadow-inner" : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                {active && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[color:var(--neo-accent)]" />}
                <item.icon className={`h-4 w-4 shrink-0 ${active ? "text-[color:var(--neo-accent-soft)]" : ""}`} strokeWidth={active ? 2 : 1.8} />
                <span className="flex-1 truncate">{item.label}</span>
                {badge ? (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">{badge}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function AdminShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const badgesQ = useAdminBadges();
  const badges: Record<string, number> = {
    "/admin/registration-requests": badgesQ.data?.totals.pendingRequests ?? 0,
    "/admin/organizations": badgesQ.data?.totals.atRisk ?? 0,
  };
  const current = navSections.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title }))).find((i) => isActive(pathname, i.to));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((s) => !s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    signOut();
    toast.success("Até logo.");
    navigate({ to: "/auth", search: {}, replace: true } as any);
  };

  const sidebar = (onNavigate?: () => void) => (
    <>
      <div className="px-5 pb-5 pt-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white shadow-lg ring-1 ring-white/20">
            <Logo className="h-5 w-auto" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">Lider C.O.R.E.</div>
            <div className="text-[11px] text-white/50">Admin da plataforma</div>
          </div>
        </div>
        <button
          onClick={() => setSearchOpen(true)}
          className="mt-5 flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white/60 transition hover:bg-white/10"
        >
          <Search className="h-4 w-4" strokeWidth={1.7} />
          <span className="flex-1 text-left">Buscar em tudo</span>
          <kbd className="rounded-md border border-white/15 px-1.5 py-0.5 text-[10px]">⌘K</kbd>
        </button>
      </div>
      <NavList pathname={pathname} badges={badges} onNavigate={onNavigate} />
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[color:var(--neo-accent)] text-xs font-semibold text-white">
            {(user?.fullName ?? user?.email ?? "?").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-white">{user?.fullName ?? "Admin"}</div>
            <div className="truncate text-[11px] text-white/50">{user?.email}</div>
          </div>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1">
          <Link to="/app" className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] text-white/60 transition hover:bg-white/10 hover:text-white">
            <ArrowLeftRight className="h-3.5 w-3.5" /> Ver como líder
          </Link>
          <button onClick={handleSignOut} className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] text-white/60 transition hover:bg-white/10 hover:text-white">
            <LogOut className="h-3.5 w-3.5" /> Sair
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="neo-admin min-h-screen">
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <div className="flex min-h-screen">
        <aside
          className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col md:flex"
          style={{ background: "linear-gradient(180deg, oklch(0.21 0.03 262), oklch(0.17 0.025 265))" }}
        >
          {sidebar()}
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
            <aside
              className="absolute inset-y-0 left-0 flex w-[280px] flex-col shadow-2xl"
              style={{ background: "linear-gradient(180deg, oklch(0.21 0.03 262), oklch(0.17 0.025 265))" }}
            >
              <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-3 rounded-lg p-1.5 text-white/60 hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
              {sidebar(() => setMobileOpen(false))}
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b neo-hairline bg-white/80 px-5 py-3 backdrop-blur md:px-8">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg border neo-hairline p-1.5 md:hidden">
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-[color:var(--neo-muted)]">{current?.section ?? "Admin"}</div>
              <div className="truncate text-sm font-semibold">{current?.label ?? "Painel"}</div>
            </div>
            <button
              onClick={() => setSearchOpen(true)}
              className="hidden items-center gap-2 rounded-xl border neo-hairline bg-white px-3 py-2 text-xs text-[color:var(--neo-muted)] shadow-sm sm:flex"
            >
              <Search className="h-3.5 w-3.5" /> Buscar <kbd className="rounded border neo-hairline px-1 text-[10px]">⌘K</kbd>
            </button>
            <PageHelp helpCenter="/admin/help" className="border-[color:var(--neo-hairline,var(--border))] bg-white" />
            <Link
              to="/admin/registration-requests"
              className="relative rounded-xl border neo-hairline bg-white p-2 shadow-sm"
              title="Solicitações de cadastro"
            >
              <Bell className="h-4 w-4 text-[color:var(--neo-muted)]" />
              {badges["/admin/registration-requests"] > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">
                  {badges["/admin/registration-requests"]}
                </span>
              )}
            </Link>
          </header>
          <div className="mx-auto max-w-[1440px] px-5 py-8 md:px-8 lg:px-10">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export function AdminPageHeader({
  title,
  eyebrow,
  description,
  action,
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="neo-eyebrow">{eyebrow ?? "Administração"}</div>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-[color:var(--neo-ink)] md:text-[2.5rem]">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[color:var(--neo-muted)]">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
