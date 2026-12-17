import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { useCurrentOrg } from "@/lib/use-current-org";
import { PORTAL_ROLES, homeFor, managesACompany } from "@/lib/portal-access";
import { TenantShell, type TenantNavItem } from "@/components/tenant/TenantShell";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Settings2,
  CreditCard,
  Gauge,
  ShieldAlert,
  Target,
  Calendar,
  Network,
  Building2,
  Heart,
  Activity,
  FileSpreadsheet,
  TrendingUp,
  FolderOpen,
  CalendarClock,
  Plug,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/company")({ component: CompanyLayout });

/**
 * Portal da Empresa.
 *
 * É um ambiente independente do app dos líderes: aqui a empresa define
 * cultura, estrutura, organograma e metas, e libera o acesso ao app para os
 * líderes de cada setor. Nenhuma tela do portal deve abrir rotas de /app.
 */
const PORTAL_NAV: TenantNavItem[] = [
  { to: "/company", label: "Painel", icon: LayoutDashboard },
  { to: "/company/culture", label: "Cultura", icon: Heart, group: "Organização" },
  { to: "/company/admin", label: "Estrutura", icon: Building2, group: "Organização" },
  { to: "/company/org-chart", label: "Organograma", icon: Network, group: "Organização" },
  { to: "/company/import", label: "Importar planilha", icon: FileSpreadsheet, group: "Organização" },
  { to: "/company/goals", label: "Metas", icon: Target, group: "Organização" },
  { to: "/company/results", label: "Central de Resultados", icon: TrendingUp, group: "Organização" },
  { to: "/company/rituals", label: "Ritmos", icon: Calendar, group: "Organização" },
  { to: "/company/documents", label: "Base documental", icon: FolderOpen, group: "Organização" },
  { to: "/company/leaders", label: "Líderes e acessos", icon: UserCheck, group: "Pessoas" },
  { to: "/company/access", label: "Uso do app", icon: Activity, group: "Pessoas" },
  { to: "/company/members", label: "Colaboradores", icon: Users, group: "Pessoas" },
  { to: "/company/leadership", label: "Indicadores de liderança", icon: Gauge, group: "Pessoas" },
  { to: "/company/evolution", label: "Evolução dos líderes", icon: TrendingUp, group: "Pessoas" },
  { to: "/company/reassessment", label: "Reavaliação dos líderes", icon: CalendarClock, group: "Pessoas" },
  { to: "/company/nr1", label: "NR-1", icon: ShieldAlert, group: "Pessoas" },
  { to: "/company/settings", label: "Dados da empresa", icon: Settings2, group: "Conta" },
  { to: "/company/connections", label: "Conexões", icon: Plug, group: "Conta" },
  { to: "/company/billing", label: "Plano e cobrança", icon: CreditCard, group: "Conta" },
];

function CompanyLayout() {
  const { user } = useAuth();
  const { current, orgs, setOrgId } = useCurrentOrg();
  const navigate = useNavigate();
  const isSuper = user?.roles?.includes("super_admin") ?? false;
  // O portal é só de quem gere a empresa (dono/RH). Líderes e colaboradores
  // vinculados usam o app. Não usamos `current` porque o switcher prioriza o
  // espaço pessoal quando o usuário tem os dois ambientes.
  const allowed = !!user && (isSuper || managesACompany(user));
  // Líder/colaborador que caiu no portal (link antigo, favorito) vai para o
  // lugar dele: app do líder ou espaço do colaborador.
  const belongsToApp = !!user && !allowed && (user.memberships?.length ?? 0) > 0;

  useEffect(() => {
    if (belongsToApp && user) navigate({ to: homeFor(user), replace: true });
  }, [belongsToApp, user, navigate]);

  useEffect(() => {
    if (!allowed) return;
    // Dentro do portal o workspace ativo é sempre a empresa que a pessoa gere.
    const managed =
      user?.memberships?.find(
        (m) => m.organization.kind === "corporate" && (PORTAL_ROLES as readonly string[]).includes(m.role),
      )?.organization.id ?? orgs.find((o) => o.kind === "corporate")?.id;
    if (managed && current?.id !== managed) setOrgId(managed);
  }, [allowed, user, orgs, current, setOrgId]);

  if (!user || belongsToApp) return null;
  if (!allowed) return <NoPortalAccess />;

  return (
    <TenantShell
      scopeLabel="Portal da Empresa"
      scopeName={current?.name ?? "Empresa"}
      nav={PORTAL_NAV}
      standalone
    />
  );
}

function NoPortalAccess() {
  const { signOut } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <Logo className="mx-auto h-7 w-auto" />
        <h1 className="mt-6 font-display text-2xl">Sem acesso ao Portal da Empresa</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sua conta não está vinculada a nenhuma empresa. Peça ao responsável da empresa para
          liberar seu acesso ou entre com a conta corporativa.
        </p>
        <Button
          className="mt-6"
          variant="outline"
          onClick={async () => {
            await qc.cancelQueries();
            qc.clear();
            signOut();
            navigate({ to: "/auth", search: {}, replace: true } as any);
          }}
        >
          Entrar com outra conta
        </Button>
      </div>
    </div>
  );
}
