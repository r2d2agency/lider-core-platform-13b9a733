import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCurrentOrg } from "@/lib/use-current-org";
import { api } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Target } from "lucide-react";

export const Route = createFileRoute("/_authenticated/company/goals")({
  component: CompanyGoalsPage,
});

function CompanyGoalsPage() {
  const { current: org } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["company", "goals", org?.id],
    queryFn: () => api<any>(`/organization/${org!.id}/corporate-briefings/current`),
    enabled: !!org,
    retry: false,
  });

  return (
    <>
      <TenantPageHeader
        eyebrow="Empresa"
        title="Metas corporativas"
        description="Objetivos da organização, cascata para áreas, equipes e líderes."
      />
      <div className="rounded-2xl border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">
          Gestão de metas corporativas da empresa. Use o módulo de Metas da Corporação para criar e publicar briefings.
        </p>
        <div className="mt-4">
          <Button asChild variant="outline" size="sm">
            <a href="/app/goals/corporate">Abrir Metas da Corporação</a>
          </Button>
        </div>
        {q.data && (
          <div className="mt-4 text-sm">
            <span className="text-muted-foreground">Briefing atual:</span>{" "}
            <span className="font-medium">{q.data?.briefing?.context ?? "Sem contexto"}</span>
          </div>
        )}
      </div>
    </>
  );
}