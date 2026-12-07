import { toast } from "sonner";
import { GraduationCap } from "lucide-react";
import { ddmm, useMemberPdi, useMemberPdiMutations } from "@/lib/member-pdi";
import { GoalRow } from "@/components/pdi/MemberPdiTab";
import { Button } from "@/components/ui/button";

/** PDI dentro do 1:1: atualiza o andamento das metas e registra a revisão ali mesmo. */
export function OneOnOnePdi({ orgId, membershipId, oneOnOneId }: { orgId: string; membershipId: string; oneOnOneId: string }) {
  const q = useMemberPdi(orgId, membershipId);
  const m = useMemberPdiMutations(orgId, membershipId);
  const d = q.data;
  const cur = d?.current;
  if (!d || !cur || cur.status !== "ativo" || !d.canSee) return null;
  const goals = cur.goals
    .filter((g) => g.status !== "cancelado" && g.status !== "concluido")
    .sort((a, b) => Number(b.late) - Number(a.late) || +new Date(a.dueAt ?? 0) - +new Date(b.dueAt ?? 0));
  return (
    <section className="rounded-2xl border border-border bg-background p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <GraduationCap className="h-3.5 w-3.5 text-violet-600" /> PDI · {d.summary?.pct ?? 0}% · revisão em {ddmm(cur.reviewAt)}
        </div>
        {d.canEdit && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            disabled={m.review.isPending}
            onClick={() =>
              m.review.mutate(
                { pdiId: cur.id, oneOnOneId },
                {
                  onSuccess: (r) => toast.success(`PDI revisado neste 1:1. Próxima revisão em ${ddmm(r.nextReviewAt)}.`),
                  onError: (e: Error) => toast.error(e.message),
                },
              )
            }
          >
            Registrar revisão do PDI
          </Button>
        )}
      </div>
      {goals.length === 0 ? (
        <p className="text-xs text-muted-foreground">Todas as metas do PDI estão concluídas.</p>
      ) : (
        <ul className="space-y-2">
          {goals.map((g) => (
            <GoalRow key={`${g.id}-${g.progress}-${g.status}`} goal={g} canEdit={d.canEdit} orgId={orgId} membershipId={membershipId} />
          ))}
        </ul>
      )}
    </section>
  );
}
