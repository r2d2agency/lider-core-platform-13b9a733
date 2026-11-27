import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { SectionHeader } from "@/components/ui/metric-card";

export const Route = createFileRoute("/_authenticated/app/trajectory")({
  component: TrajectoryPage,
});

type TrajectoryEntry = {
  organization: { id: string; name: string; slug: string; kind: string };
  archivedAt: string | null;
  role: string;
  assessmentAt: string | null;
  cycles: Array<{ id: string; name: string; status: string; createdAt: string }>;
  pdiCount: number;
};

function TrajectoryPage() {
  const q = useQuery({
    queryKey: ["me", "trajectory"],
    queryFn: () => api<TrajectoryEntry[]>("/me/trajectory"),
  });

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <TenantPageHeader
        eyebrow="Líder solo"
        title="Minha trajetória"
        description="O que você construiu em ambientes anteriores. Seu histórico permanece com você."
      />
      {q.isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : !q.data?.length ? (
        <p className="text-sm text-muted-foreground">
          Nenhum ambiente arquivado ainda. Quando você sair de uma empresa, ela aparecerá aqui.
        </p>
      ) : (
        <div className="space-y-4">
          {q.data.map((entry) => (
            <section key={entry.organization.id} className="rounded-xl border border-border bg-card p-5">
              <SectionHeader title={entry.organization.name} description={`Papel: ${entry.role}`} />
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Arquivado em</dt>
                  <dd>{entry.archivedAt ? new Date(entry.archivedAt).toLocaleDateString("pt-BR") : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Ciclos</dt>
                  <dd>{entry.cycles.length}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">PDIs</dt>
                  <dd>{entry.pdiCount}</dd>
                </div>
              </dl>
              {entry.cycles.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                  {entry.cycles.map((cycle) => (
                    <li key={cycle.id}>{cycle.name} · {cycle.status}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
