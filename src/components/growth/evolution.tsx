import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowRight, ArrowUp, Minus } from "lucide-react";
import { Sparkline } from "@/components/charts";
import { api } from "@/lib/api";

export type Trend = "up" | "down" | "flat" | "none";

export type EvolutionDashboard = {
  summary: { leaders: number; up: number; down: number; flat: number; none: number; score: number | null; radar: number | null; threshold: number };
  trend: Array<{ month: string; score: number | null; rituals: number | null; delegations: number | null; indicators: number | null; radar: number | null }>;
  byArea: Array<{ area: string; leaders: number; score: number | null; radar: number | null; change: number | null; up: number; down: number; flat: number; none: number }>;
  leaders: Array<{
    userId: string;
    name: string;
    area: string | null;
    radar: number | null;
    radarDelta: number | null;
    radarSinceFirst: number | null;
    radarCount: number;
    lastRadarAt: string | null;
    score: number | null;
    scoreDelta: number | null;
    trend: Trend;
    change: number | null;
    spark: number[];
  }>;
};

export const TREND: Record<Trend, { label: string; cls: string }> = {
  up: { label: "Evoluiu", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  down: { label: "Caiu", cls: "bg-red-500/10 text-red-600 dark:text-red-400" },
  flat: { label: "Parado", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  none: { label: "Sem comparação", cls: "bg-muted text-muted-foreground" },
};

export function Delta({ value }: { value: number | null }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  const Icon = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  return (
    <span
      className={`inline-flex items-center gap-0.5 ${value > 0 ? "text-emerald-600 dark:text-emerald-400" : value < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}
    >
      <Icon className="h-3 w-3" />
      {value > 0 ? "+" : ""}
      {value}
    </span>
  );
}


/** Bloco do Painel da empresa: resumo da evolução dos líderes. */
export function EvolutionSummaryPanel({ orgId }: { orgId: string }) {
  const q = useQuery({
    queryKey: ["growth", "dashboard", orgId],
    queryFn: () => api<EvolutionDashboard>(`/organization/${orgId}/growth/dashboard`),
    staleTime: 5 * 60_000,
  });
  const d = q.data;
  if (q.isLoading) return <div className="h-40 animate-pulse rounded-3xl border border-border bg-muted/40" />;
  if (!d) return null;
  const series = d.trend.filter((t) => t.score != null).map((t) => ({ value: t.score as number }));
  const top = d.leaders.filter((l) => l.change != null).sort((x, y) => (y.change ?? 0) - (x.change ?? 0));
  const best = top.slice(0, 3).filter((l) => (l.change ?? 0) > 0);
  const worst = top.slice(-3).reverse().filter((l) => (l.change ?? 0) < 0);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="text-sm font-semibold">Score médio dos líderes</div>
        <div className="mt-1 font-display text-3xl font-semibold">{d.summary.score ?? "—"}</div>
        <div className="mt-2">
          {series.length > 1 ? <Sparkline data={series} height={48} /> : <p className="text-xs text-muted-foreground">O histórico se forma mês a mês.</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(["up", "flat", "down", "none"] as Trend[]).map((t) => (
            <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TREND[t].cls}`}>
              {TREND[t].label}: {d.summary[t]}
            </span>
          ))}
        </div>
      </div>
      <PeopleList title="Mais evoluíram" people={best} empty="Ninguém com evolução clara ainda." />
      <PeopleList title="Precisam de atenção" people={worst} empty="Nenhuma queda clara." />
    </div>
  );
}

function PeopleList({ title, people, empty }: { title: string; people: EvolutionDashboard["leaders"]; empty: string }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
      <div className="text-sm font-semibold">{title}</div>
      {people.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {people.map((p) => (
            <li key={p.userId} className="flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{p.name}</div>
                <div className="text-[11px] text-muted-foreground">{p.area ?? "Sem área"}</div>
              </div>
              <span className="text-xs">
                <Delta value={p.change} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link to="/company/evolution" className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        Ver todos <ArrowRight className="h-3 w-3" />
      </Link>
    </div>
  );
}
