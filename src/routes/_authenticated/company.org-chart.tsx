import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Building2, Users, User, FileSpreadsheet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/company/org-chart")({
  component: CompanyOrgChartPage,
});

type Overview = {
  branches: Array<{ id: string; name: string; active: boolean }>;
  areas: Array<{ id: string; name: string; branchId: string | null; active: boolean }>;
  teams: Array<{ id: string; name: string; areaId: string; active: boolean }>;
  members: Array<{
    id: string; role: string; teamId: string | null; areaId: string | null; branchId: string | null;
    user: { id: string; email: string; profile: { fullName: string | null } | null };
  }>;
};

const NO_BRANCH = "__no_branch__";

function CompanyOrgChartPage() {
  const { current: org } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["company", "org-chart", org?.id],
    queryFn: () => api<Overview>(`/companies/${org!.id}/admin/overview`),
    enabled: !!org,
  });

  if (!org) return null;
  const d = q.data;
  // Áreas sem filial (ex.: importadas sem a coluna filial) aparecem num grupo próprio.
  const hasOrphanAreas = (d?.areas ?? []).some((a) => !a.branchId);
  const groups = [
    ...(d?.branches ?? []),
    ...(hasOrphanAreas ? [{ id: NO_BRANCH, name: "Sem filial", active: true }] : []),
  ];

  return (
    <>
      <TenantPageHeader
        eyebrow="Empresa"
        title="Organograma"
        description="Visualização hierárquica: filiais, áreas, equipes e pessoas."
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/company/import">
              <FileSpreadsheet className="mr-1 h-3.5 w-3.5" /> Importar planilha
            </Link>
          </Button>
        }
      />
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando estrutura…</p>}
      <div className="space-y-4">
        {groups.map((b) => {
          const areas = (d?.areas ?? []).filter((a) => (b.id === NO_BRANCH ? !a.branchId : a.branchId === b.id));
          return (
            <div key={b.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center gap-2 font-medium"><Building2 className="h-4 w-4 text-muted-foreground" /> {b.name}</div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {areas.map((a) => {
                  const teams = (d?.teams ?? []).filter((t) => t.areaId === a.id);
                  return (
                    <div key={a.id} className="rounded-xl border border-border/70 bg-background p-3">
                      <div className="text-sm font-medium">{a.name}</div>
                      <div className="mt-2 space-y-2">
                        {teams.map((t) => {
                          const members = (d?.members ?? []).filter((m) => m.teamId === t.id);
                          return (
                            <div key={t.id} className="rounded-lg bg-secondary/40 p-2">
                              <div className="flex items-center gap-1 text-xs font-medium"><Users className="h-3.5 w-3.5" /> {t.name}</div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {members.map((m) => (
                                  <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[11px]">
                                    <User className="h-3 w-3" /> {m.user.profile?.fullName ?? m.user.email}
                                  </span>
                                ))}
                                {members.length === 0 && <span className="text-[11px] text-muted-foreground">Sem membros</span>}
                              </div>
                            </div>
                          );
                        })}
                        {teams.length === 0 && <p className="text-xs text-muted-foreground">Sem equipes</p>}
                      </div>
                    </div>
                  );
                })}
                {areas.length === 0 && <p className="text-xs text-muted-foreground">Sem áreas nesta filial</p>}
              </div>
            </div>
          );
        })}
        {!q.isLoading && groups.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Nenhuma filial cadastrada. Configure a estrutura em <strong>Estrutura</strong> ou{" "}
            <Link to="/company/import" className="font-medium text-primary underline-offset-2 hover:underline">
              importe uma planilha
            </Link>
            .
          </div>
        )}
      </div>
    </>
  );
}