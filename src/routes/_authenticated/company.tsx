import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useCurrentOrg } from "@/lib/use-current-org";
import { TenantShell } from "@/components/tenant/TenantShell";
import { LayoutDashboard, Users, UserCheck, Settings2, CreditCard, Gauge, ShieldAlert, Target, Calendar, Network } from "lucide-react";

export const Route = createFileRoute("/_authenticated/company")({ component: CompanyLayout });

function CompanyLayout() {
  const { user } = useAuth();
  const { current, orgs, setOrgId } = useCurrentOrg();
  const navigate = useNavigate();
  const isSuper = user?.roles?.includes("super_admin");
  // Qualquer membro de um workspace corporativo pode ver o dashboard da
  // empresa (inclusive o líder criado pela solicitação aprovada). Não usamos
  // `current` aqui porque o switcher prioriza o espaço pessoal quando o
  // usuário tem os dois ambientes.
  const isCorporateMember = user?.memberships?.some((m) => m.organization.kind === "corporate") ?? false;

  useEffect(() => {
    if (!user) return;
    if (!isSuper && !isCorporateMember) {
      navigate({ to: "/app", replace: true });
      return;
    }
    // Ao entrar na área da empresa, garante que o workspace corporativo
    // seja o ativo — mesmo que o switcher tenha priorizado o pessoal.
    const corporate = orgs.find((o) => o.kind === "corporate");
    if (corporate && current?.id !== corporate.id) setOrgId(corporate.id);
  }, [user, isSuper, isCorporateMember, orgs, current, setOrgId, navigate]);

  const scopeName = current?.name ?? "Empresa";

  return (
    <TenantShell
      scopeLabel="Empresa"
      scopeName={scopeName}
      nav={[
        { to: "/company", label: "Dashboard", icon: LayoutDashboard },
        { to: "/company/nr1", label: "NR-1", icon: ShieldAlert },
        { to: "/company/leadership", label: "Liderança", icon: Gauge },
        { to: "/company/members", label: "Colaboradores", icon: Users },
        { to: "/company/leaders", label: "Líderes", icon: UserCheck },
        { to: "/company/admin", label: "Estrutura", icon: Settings2 },
        { to: "/company/org-chart", label: "Organograma", icon: Network },
        { to: "/admin/branding", label: "Configurações", icon: Settings2 },
        { to: "/company/goals", label: "Metas", icon: Target },
        { to: "/company/rituals", label: "Ritmos", icon: Calendar },
        { to: "/company/billing", label: "Plano e cobrança", icon: CreditCard },
      ]}
    />
  );
}
