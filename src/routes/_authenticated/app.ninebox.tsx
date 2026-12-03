import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Grid3X3, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { NineBoxMatrix, type NineBoxMember } from "@/components/ninebox/NineBoxMatrix";
import { QUADRANTS, TONE_CLS, quadrantCode } from "@/lib/ninebox";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/app/ninebox")({
  ssr: false,
  component: NineBoxPage,
  head: () => ({
    meta: [
      { title: "Nine Box do time · Líder C.O.R.E." },
      {
        name: "description",
        content: "Competências e aderência ao cargo × potencial de cada liderado, com plano de desenvolvimento e histórico.",
      },
    ],
  }),
});

/**
 * Nine Box única do app: a mesma matriz da aba 9-box de Minha equipe.
 * A posição vem da avaliação por critérios (competências × potencial) e o
 * histórico fica guardado a cada nova avaliação.
 */
function NineBoxPage() {
  const { orgId } = useCurrentOrg();
  const team = useQuery({
    queryKey: ["team", orgId],
    queryFn: () => api<NineBoxMember[]>(`/organization/${orgId}/team`),
    enabled: !!orgId,
  });

  if (!orgId) return null;
  const members = team.data ?? [];
  const placed = members
    .map((m) => quadrantCode(m.profile?.performanceLevel, m.profile?.potentialLevel))
    .filter((c): c is string => !!c);
  const count = (codes: string[]) => placed.filter((c) => codes.includes(c)).length;
  const highlights = [
    { label: "Talentos de destaque", codes: ["3A"], hint: "Retenção e preparação para novas posições" },
    { label: "Em ascensão", codes: ["3B", "2A"], hint: "Ampliar desafios com acompanhamento" },
    { label: "Em desenvolvimento", codes: ["2B", "3C", "1A"], hint: "Metas progressivas e aprendizagem prática" },
    { label: "Precisam de atenção", codes: ["2C", "1B", "1C"], hint: "Entender causas e intensificar o apoio" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow flex items-center gap-1.5">
            <Grid3X3 className="h-3.5 w-3.5 text-primary" /> Gestão de talentos
          </div>
          <h1 className="mt-1 font-display text-3xl">Nine Box do time</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Avalie competências e potencial de cada liderado. O sistema calcula, posiciona na matriz, sugere o que fazer e guarda o histórico de
            cada avaliação.
          </p>
        </div>
        <Link to="/app/team" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Minha equipe <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {team.isLoading ? (
        <div className="grid place-items-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          Cadastre os liderados em Minha equipe para começar a Nine Box.
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map((h) => (
              <div key={h.label} className="rounded-2xl border border-border bg-card p-4">
                <div className="text-xs text-muted-foreground">{h.label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{count(h.codes)}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {h.codes.map((c) => (
                    <span key={c} className={cn("rounded-md border px-1.5 text-[10px] font-semibold", TONE_CLS[QUADRANTS[c].tone])}>
                      {c}
                    </span>
                  ))}
                </div>
                <div className="mt-1.5 text-[11px] text-muted-foreground">{h.hint}</div>
              </div>
            ))}
          </div>
          <NineBoxMatrix orgId={orgId} members={members} />
        </>
      )}
    </div>
  );
}
