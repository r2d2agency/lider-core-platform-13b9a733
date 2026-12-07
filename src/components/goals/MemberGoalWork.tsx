import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Building2, CheckCircle2, Circle, Loader2, Target } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type GoalRef = { id: string; title: string; unit: string | null; cycleId: string; goalAssignmentId: string | null; isPrivate: boolean };
type Part = {
  id: string;
  title: string;
  targetValue: number | null;
  currentValue: number | null;
  dueAt: string | null;
  status: string;
  goal: GoalRef;
};
type Action = {
  id: string;
  title: string;
  dueAt: string | null;
  status: "pending" | "in_progress" | "done";
  goal: GoalRef;
};

function fmt(v: number | null | undefined, unit?: string | null) {
  if (v == null) return "—";
  const n = v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (!unit) return n;
  return unit === "R$" ? `R$ ${n}` : `${n} ${unit}`;
}
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : null);

/**
 * A parte das metas do time e as ações de um liderado. Aparece no painel do
 * liderado e na pauta do 1:1, para a conversa partir do combinado.
 */
export function MemberGoalWork({
  orgId,
  userId,
  compact = false,
  emptyText = "Nenhuma parte de meta ou ação do plano com esta pessoa.",
}: {
  orgId: string;
  userId: string;
  compact?: boolean;
  emptyText?: string;
}) {
  const q = useQuery({
    queryKey: ["member-goal-work", orgId, userId],
    queryFn: () => api<{ parts: Part[]; actions: Action[] }>(`/organization/${orgId}/members/${userId}/goal-work`),
    enabled: !!orgId && !!userId,
  });
  if (q.isLoading)
    return (
      <div className="grid place-items-center py-6">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  const parts = q.data?.parts ?? [];
  const actions = q.data?.actions ?? [];
  const open = actions.filter((a) => a.status !== "done");
  const done = actions.filter((a) => a.status === "done");
  if (parts.length === 0 && actions.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;

  return (
    <div className="space-y-3">
      {parts.length > 0 && (
        <div className="space-y-2">
          {parts.map((p) => {
            const pc = p.targetValue ? Math.min(1, (p.currentValue ?? 0) / p.targetValue) : null;
            return (
              <Link
                key={p.id}
                to="/app/organization/cycles"
                search={{ goal: p.goal.id }}
                className="block rounded-xl border border-border bg-background p-3 transition hover:border-primary/40"
              >
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <Target className="h-3.5 w-3.5 text-primary" />
                  <span className="truncate">{p.goal.title}</span>
                  {p.goal.goalAssignmentId && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 text-[10px] text-primary">
                      <Building2 className="h-3 w-3" /> empresa
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{p.title}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {fmt(p.currentValue, p.goal.unit)} / <b className="text-foreground">{fmt(p.targetValue, p.goal.unit)}</b>
                    {day(p.dueAt) ? ` · até ${day(p.dueAt)}` : ""}
                  </span>
                </div>
                {pc != null && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pc * 100}%` }} />
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
      {actions.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Ações do plano · {open.length} em aberto
          </div>
          <ul className="space-y-1">
            {[...open, ...(compact ? [] : done.slice(0, 5))].map((a) => {
              const late = a.status !== "done" && a.dueAt && new Date(a.dueAt).getTime() < Date.now();
              return (
                <li key={a.id} className="flex items-start gap-2 text-sm">
                  {a.status === "done" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className={cn("mt-0.5 h-4 w-4 shrink-0", a.status === "in_progress" ? "text-sky-500" : "text-muted-foreground")} />
                  )}
                  <span className={cn("min-w-0 flex-1", a.status === "done" && "text-muted-foreground line-through")}>
                    {a.title}
                    <span className="ml-1.5 text-[11px] text-muted-foreground">
                      {a.goal.title}
                      {day(a.dueAt) ? ` · ${day(a.dueAt)}` : ""}
                    </span>
                    {late && <span className="ml-1.5 text-[11px] font-medium text-rose-600">atrasada</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
