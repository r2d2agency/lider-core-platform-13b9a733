import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { SectionHeader } from "@/components/ui/metric-card";
import { GrowthView, type Growth } from "@/components/growth/GrowthView";

export const Route = createFileRoute("/_authenticated/app/growth")({
  component: GrowthPage,
});

/**
 * Minha evolução: o histórico de cada avaliação refeita, o score de liderança
 * mês a mês, as metas por ciclo e o plano de carreira.
 */
function GrowthPage() {
  const { orgId } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["growth", "me", orgId],
    enabled: !!orgId,
    queryFn: () => api<Growth>(`/organization/${orgId}/growth/me`),
  });
  if (!orgId) return null;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SectionHeader
        eyebrow="Módulo E · Evolução"
        title="Minha evolução"
        description="Cada vez que você refaz uma avaliação, o resultado fica guardado. Aqui você vê como evoluiu no C.O.R.E., no lado pessoal, nos resultados e no plano de carreira."
      />
      {q.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : q.error ? (
        <p className="text-sm text-destructive">{(q.error as Error).message}</p>
      ) : q.data ? (
        <GrowthView data={q.data} orgId={orgId} intimate />
      ) : null}
    </div>
  );
}
