import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useCurrentOrg } from "@/lib/use-current-org";
import { TenantShell } from "@/components/tenant/TenantShell";
import { LayoutDashboard, Users, UserCheck, Settings2, CreditCard, Gauge, ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/_authenticated/company")({ component: CompanyLayout });

function CompanyLayout() {
  const { user } = useAuth();
  const { current } = useCurrentOrg();
  const navigate = useNavigate();
  const isSuper = user?.roles?.includes("super_admin");
  const canManage = !!current && current.kind !== "personal" && user?.memberships?.some(
    (m) => m.organization.id === current.id && ["franchise_owner", "hr_admin"].includes(m.role),
  );

  useEffect(() => {
    if (!user) return;
    if (!isSuper && !canManage) navigate({ to: "/app", replace: true });
  }, [user, isSuper, canManage, navigate]);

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
        { to: "/company/admin", label: "Admin corporativo", icon: Settings2 },
        { to: "/company/billing", label: "Plano e cobrança", icon: CreditCard },
        { to: "/admin/branding", label: "Configurações", icon: Settings2 },
      ]}
    />
  );
}
