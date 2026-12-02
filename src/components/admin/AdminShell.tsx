import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Logo } from "@/components/brand/Logo";
import { GlobalSearch } from "@/components/admin/GlobalSearch";
import { useEffect, useState } from "react";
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
  type LucideIcon,
} from "lucide-react";

type NavItem = { to: string; label: string; icon: LucideIcon };
type NavSection = { title: string; items: NavItem[] };

const navSections: NavSection[] = [
  {
    title: "Visão geral",
    items: [
      { to: "/admin", label: "Briefing", icon: LayoutDashboard },
      { to: "/admin/registration-requests", label: "Solicitações de cadastro", icon: Inbox },
    ],
  },
  {
    title: "Planos & acesso",
    items: [
      { to: "/admin/plans", label: "Planos (base)", icon: Package },
      { to: "/admin/feature-templates", label: "Templates de módulos", icon: Boxes },
      { to: "/admin/licenses", label: "Licenças", icon: KeyRound },
      { to: "/admin/subscriptions", label: "Assinaturas", icon: CreditCard },
    ],
  },
  {
    title: "Empresas & estrutura",
    items: [
      { to: "/admin/organizations", label: "Empresas", icon: Building2 },
      { to: "/admin/users", label: "Usuários", icon: Users },
      { to: "/admin/hierarchy", label: "Filiais / Áreas / Equipes", icon: Network },
      { to: "/admin/permissions", label: "Permissões (RBAC)", icon: ShieldCheck },
      { to: "/admin/franchises", label: "Franquias", icon: Store },
    ],
  },
  {
    title: "Comercial",
    items: [
      { to: "/admin/billing", label: "Cobrança (Asaas)", icon: CreditCard },
      { to: "/admin/invoices", label: "Faturas", icon: Receipt },
      { to: "/admin/signup-plans", label: "Planos de cadastro público", icon: ToggleRight },
    ],
  },
  {
    title: "Neo — Inteligência",
    items: [
      { to: "/admin/neo/methodology", label: "Metodologia", icon: BookOpen },
      { to: "/admin/neo/knowledge", label: "Base de Conhecimento", icon: Library },
      { to: "/admin/neo/assessments", label: "Assessments", icon: ClipboardCheck },
      { to: "/admin/neo/journeys", label: "Jornadas", icon: RouteIcon },
      { to: "/admin/neo/templates", label: "Templates", icon: FileText },
    ],
  },
  {
    title: "Sistema",
    items: [
      { to: "/admin/ai", label: "Provedor IA", icon: Brain },
      { to: "/admin/branding", label: "Branding", icon: Palette },
      { to: "/admin/modules", label: "Módulos do produto", icon: Boxes },
      { to: "/admin/invites", label: "Convites de líder", icon: KeyRound },
      { to: "/admin/apps", label: "Apps & Versões", icon: Package },
      { to: "/admin/notifications", label: "Notificações", icon: Bell },
      { to: "/admin/data", label: "Dados (Import/Export)", icon: Database },
      { to: "/admin/onboarding", label: "Onboarding", icon: ClipboardCheck },
      { to: "/admin/settings", label: "Configurações", icon: Settings2 },
    ],
  },
  {
    title: "Auditoria",
    items: [
      { to: "/admin/neo/audit", label: "Trilha de mudanças", icon: History },
      { to: "/admin/logs", label: "Logs do sistema", icon: FileText },
      { to: "/admin/methodology", label: "Metodologia (legado)", icon: GitBranch },
      { to: "/admin/help", label: "Documentação", icon: HelpCircle },
      { to: "/admin/roadmap", label: "Changelog & Roadmap", icon: Rocket },
    ],
  },
];

export function AdminShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [searchOpen, setSearchOpen] = useState(false);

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

  return (
    <div className="neo-admin min-h-screen">
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <div className="flex min-h-screen">
        <aside
          className="hidden w-[270px] shrink-0 flex-col border-r neo-hairline md:flex"
          style={{ background: "oklch(1 0 0 / 0.72)", backdropFilter: "blur(12px)" }}
        >
          <div className="px-5 pt-6 pb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color:var(--neo-accent-soft)] text-[color:var(--neo-accent)] ring-1 ring-[color:var(--neo-accent)]/10">
                <Logo className="h-5 w-auto" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight text-[color:var(--neo-ink)]">Lider C.O.R.E.</div>
                <div className="text-[11px] text-[color:var(--neo-muted)]">Painel administrativo</div>
              </div>
            </div>
            <button
              onClick={() => setSearchOpen(true)}
              className="mt-5 flex w-full items-center gap-2 rounded-xl border neo-hairline bg-white px-3 py-2.5 text-xs text-[color:var(--neo-muted)] shadow-sm transition hover:border-[color:var(--neo-accent)]/30 hover:bg-[color:var(--neo-surface-hover)]"
            >
              <Search className="h-4 w-4" strokeWidth={1.7} />
              <span className="flex-1 text-left">Buscar em tudo</span>
              <kbd className="rounded-md border neo-hairline bg-[color:var(--neo-cream)] px-1.5 py-0.5 text-[10px]">⌘K</kbd>
            </button>
          </div>

          <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
            {navSections.map((section) => (
              <div key={section.title} className="space-y-0.5">
                <div className="neo-eyebrow px-3 pb-2">{section.title}</div>
                {section.items.map((item) => {
                  const active =
                    item.to === "/admin"
                      ? pathname === "/admin" || pathname === "/admin/"
                      : pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all ${
                        active
                          ? "bg-[color:var(--neo-accent-soft)] text-[color:var(--neo-accent)] shadow-sm"
                          : "text-[color:var(--neo-muted)] hover:bg-white hover:text-[color:var(--neo-ink)] hover:shadow-sm"
                      }`}
                    >
                      {active && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[color:var(--neo-accent)]" />}
                      <item.icon
                        className="h-4 w-4 shrink-0"
                        strokeWidth={active ? 2 : 1.8}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="border-t neo-hairline p-3">
            <div className="rounded-xl bg-[color:var(--neo-cream)] p-3">
              <div className="mb-2 truncate px-1 text-xs font-medium text-[color:var(--neo-ink)]">
                {user?.email}
              </div>
              <div className="grid gap-1">
                <Link
                  to="/app"
                  className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs text-[color:var(--neo-muted)] transition hover:bg-white hover:text-[color:var(--neo-ink)]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Ver como líder
                </Link>
                <button
                  onClick={handleSignOut}
                  className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs text-[color:var(--neo-muted)] transition hover:bg-white hover:text-[color:var(--neo-ink)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sair
                </button>
              </div>
            </div>
          </div>
        </aside>

        <main className="flex-1 overflow-x-hidden">
          <header className="sticky top-0 z-20 flex items-center justify-between border-b neo-hairline bg-white/75 px-5 py-3 backdrop-blur md:hidden">
            <Logo className="h-6 w-auto max-w-[120px]" />
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 rounded-lg border neo-hairline bg-white px-3 py-1.5 text-xs text-[color:var(--neo-muted)] shadow-sm"
            >
              <LogOut className="h-3.5 w-3.5" /> Sair
            </button>
          </header>
          <div className="mx-auto max-w-[1400px] px-5 py-8 md:px-8 lg:px-10">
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
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4 rounded-2xl border neo-hairline bg-white/80 p-6 shadow-sm backdrop-blur">
      <div>
        <div className="neo-eyebrow">{eyebrow ?? "Administração"}</div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[color:var(--neo-ink)] md:text-4xl">{title}</h1>
        {description && (
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[color:var(--neo-muted)]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
