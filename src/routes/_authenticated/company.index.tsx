import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCurrentOrg } from "@/lib/use-current-org";
import { api } from "@/lib/api";
import { KpiCard, TenantPageHeader } from "@/components/tenant/TenantShell";

export const Route = createFileRoute("/_authenticated/company/")({ component: CompanyDashboard });

type Kpis = {
  members: number;
  leaders: number;
  branches: number;
  areas: number;
  teams: number;
  activeLicenses: number;
  aiTokens30d: number;
  aiCostCents30d: number;
};

function CompanyDashboard() {
  const { current: org } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["company", "kpis", org?.id],
    queryFn: () => api<Kpis>(`/companies/${org!.id}/kpis`),
    enabled: !!org,
  });
  const nr1 = useQuery({
    queryKey: ["company", "nr1", org?.id],
    queryFn: () => api<{ active: boolean }>(`/organization/${org!.id}/nr1-activation`),
    enabled: !!org,
    retry: false,
  });
  if (!org) return null;
  const k = q.data;
  return (
    <>
      <TenantPageHeader eyebrow="Painel da empresa" title={org.name} description={`Plano: ${org.plan}`} />
      <div className="grid gap-4 md:grid-cols-4">
        <KpiCard label="Colaboradores" value={k?.members ?? "—"} />
        <KpiCard label="Líderes" value={k?.leaders ?? "—"} />
        <KpiCard label="Licenças ativas" value={k?.activeLicenses ?? "—"} />
        <KpiCard label="Filiais" value={k?.branches ?? "—"} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <KpiCard label="Áreas" value={k?.areas ?? "—"} />
        <KpiCard label="Equipes" value={k?.teams ?? "—"} />
        <KpiCard label="Tokens IA (30d)" value={(k?.aiTokens30d ?? 0).toLocaleString("pt-BR")} hint={`R$ ${((k?.aiCostCents30d ?? 0) / 100).toFixed(2)}`} />
      </div>
      <div className="mt-4 rounded-2xl border border-border bg-card p-5">
        <div className="text-sm text-muted-foreground">NR-1</div>
        {nr1.isLoading ? (
          <p className="text-sm">Verificando acesso NR-1...</p>
        ) : nr1.data?.active ? (
          <p className="mt-1 text-sm">
            Módulo NR-1 ativo. <a href="/company/nr1" className="font-medium text-primary underline underline-offset-4">Abrir gestão de riscos psicossociais</a>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            Módulo NR-1 não contratado. Fale com o administrador para ativar o add-on.
          </p>
        )}
      </div>
    </>
  );
}
