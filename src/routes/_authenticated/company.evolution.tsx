import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, Loader2, Search } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sparkline } from "@/components/charts";
import { LeaderGrowthSheet } from "@/components/growth/GrowthView";
import { Delta, TREND, type EvolutionDashboard, type Trend } from "@/components/growth/evolution";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";

export const Route = createFileRoute("/_authenticated/company/evolution")({
  ssr: false,
  component: CompanyEvolutionPage,
});

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

type SortKey = "change" | "score" | "radar" | "name";

function CompanyEvolutionPage() {
  const { orgId } = useCurrentOrg();
  const [trendFilter, setTrendFilter] = useState<Trend | "all">("all");
  const [area, setArea] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("change");
  const [open, setOpen] = useState<{ userId: string; name: string } | null>(null);

  const q = useQuery({
    queryKey: ["growth", "dashboard", orgId],
    enabled: !!orgId,
    queryFn: () => api<EvolutionDashboard>(`/organization/${orgId}/growth/dashboard`),
  });

  const leaders = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = (q.data?.leaders ?? []).filter((l) => {
      if (trendFilter !== "all" && l.trend !== trendFilter) return false;
      if (area && (l.area ?? "Sem área") !== area) return false;
      if (term && !`${l.name} ${l.area ?? ""}`.toLowerCase().includes(term)) return false;
      return true;
    });
    const val = (n: number | null) => (n == null ? -Infinity : n);
    return list.sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name, "pt-BR") : val(b[sort]) - val(a[sort]),
    );
  }, [q.data, trendFilter, area, search, sort]);

  if (!orgId) return null;
  const s = q.data?.summary;

  return (
    <>
      <TenantPageHeader
        eyebrow="Pessoas"
        title="Evolução dos líderes"
        description="Como os líderes estão evoluindo: o Radar Hard · Soft · Heart a cada reavaliação e o score de liderança mês a mês. Clique num líder para ver o detalhe. Perfil e sabotadores não aparecem aqui."
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/company/reassessment">
              <CalendarClock className="h-3.5 w-3.5" /> Prazos de reavaliação
            </Link>
          </Button>
        }
      />

      {q.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : q.error ? (
        <p className="text-sm text-destructive">{(q.error as Error).message}</p>
      ) : q.data && s ? (
        <div className="space-y-6">
          <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Tile label="Score médio" value={s.score} />
            <Tile label="Radar médio" value={s.radar} />
            {(["up", "flat", "down", "none"] as Trend[]).map((t) => (
              <button
                key={t}
                onClick={() => setTrendFilter(trendFilter === t ? "all" : t)}
                className={`rounded-2xl border p-4 text-left transition ${trendFilter === t ? "border-accent bg-accent/5" : "border-border bg-card hover:bg-muted/40"}`}
              >
                <div className="text-xs text-muted-foreground">{TREND[t].label}</div>
                <div className="mt-1 font-display text-2xl font-semibold">{s[t]}</div>
              </button>
            ))}
          </section>
          <p className="-mt-3 text-xs text-muted-foreground">
            Evoluiu ou caiu = mudança de {s.threshold} pontos ou mais desde a reavaliação e o mês anteriores.
          </p>

          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="font-display text-lg font-semibold">Tendência da empresa</h3>
            <p className="mt-1 text-xs text-muted-foreground">Média dos líderes mês a mês.</p>
            {q.data.trend.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                Ainda não há meses registrados. O histórico se forma conforme os líderes usam o app e refazem as avaliações.
              </p>
            ) : (
              <div className="mt-4" style={{ width: "100%", height: 260 }}>
                <ResponsiveContainer>
                  <LineChart data={q.data.trend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border)" vertical={false} opacity={0.5} />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis tickLine={false} axisLine={false} width={40} domain={[0, 100]} fontSize={11} />
                    <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="score" name="Score de liderança" stroke="var(--pilar-e)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                    <Line type="monotone" dataKey="radar" name="Radar H·S·H" stroke="var(--pilar-c)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                    <Line type="monotone" dataKey="rituals" name="Rituais" stroke="var(--pilar-o)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
                    <Line type="monotone" dataKey="indicators" name="Indicadores" stroke="var(--pilar-r)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card">
            <div className="border-b border-border p-4">
              <h3 className="font-display text-lg font-semibold">Por área</h3>
              <p className="mt-1 text-xs text-muted-foreground">Clique numa área para filtrar os líderes.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase tracking-widest text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">Área</th>
                    <th className="px-4 py-2 text-right">Líderes</th>
                    <th className="px-4 py-2 text-right">Score</th>
                    <th className="px-4 py-2 text-right">Radar</th>
                    <th className="px-4 py-2 text-right">Mudança</th>
                    <th className="px-4 py-2 text-left">Evoluíram · parados · caíram</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.byArea.map((a) => (
                    <tr
                      key={a.area}
                      onClick={() => setArea(area === a.area ? null : a.area)}
                      className={`cursor-pointer border-t border-border hover:bg-muted/40 ${area === a.area ? "bg-accent/5" : ""}`}
                    >
                      <td className="px-4 py-3 font-medium">{a.area}</td>
                      <td className="px-4 py-3 text-right">{a.leaders}</td>
                      <td className="px-4 py-3 text-right">{a.score ?? "—"}</td>
                      <td className="px-4 py-3 text-right">{a.radar ?? "—"}</td>
                      <td className="px-4 py-3 text-right text-xs">
                        <Delta value={a.change} />
                      </td>
                      <td className="px-4 py-3">
                        <AreaBar up={a.up} flat={a.flat} down={a.down} none={a.none} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div>
                <h3 className="font-display text-lg font-semibold">Líderes</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {leaders.length} de {q.data.leaders.length}
                  {area ? ` · área ${area}` : ""}
                  {trendFilter !== "all" ? ` · ${TREND[trendFilter].label.toLowerCase()}` : ""}
                  {(area || trendFilter !== "all") && (
                    <button
                      className="ml-2 underline"
                      onClick={() => {
                        setArea(null);
                        setTrendFilter("all");
                      }}
                    >
                      limpar filtros
                    </button>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                >
                  <option value="change">Ordenar por mudança</option>
                  <option value="score">Ordenar por score</option>
                  <option value="radar">Ordenar por radar</option>
                  <option value="name">Ordenar por nome</option>
                </select>
                <div className="relative w-56">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-8" placeholder="Buscar líder" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase tracking-widest text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">Líder</th>
                    <th className="px-4 py-2 text-left">Situação</th>
                    <th className="px-4 py-2 text-right">Radar</th>
                    <th className="px-4 py-2 text-right">Δ reavaliação</th>
                    <th className="px-4 py-2 text-right">Score</th>
                    <th className="px-4 py-2 text-right">Δ mês</th>
                    <th className="px-4 py-2 text-left">Últimos meses</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {leaders.map((l) => (
                    <tr
                      key={l.userId}
                      onClick={() => setOpen({ userId: l.userId, name: l.name })}
                      className="cursor-pointer border-t border-border hover:bg-muted/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium">{l.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {l.area ?? "Sem área"} · radar feito {l.radarCount}x{l.lastRadarAt ? `, último em ${fmt(l.lastRadarAt)}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TREND[l.trend].cls}`}>{TREND[l.trend].label}</span>
                      </td>
                      <td className="px-4 py-3 text-right">{l.radar ?? "—"}</td>
                      <td className="px-4 py-3 text-right text-xs">
                        <Delta value={l.radarDelta} />
                      </td>
                      <td className="px-4 py-3 text-right">{l.score ?? "—"}</td>
                      <td className="px-4 py-3 text-right text-xs">
                        <Delta value={l.scoreDelta} />
                      </td>
                      <td className="w-28 px-4 py-3">
                        {l.spark.length > 1 ? <Sparkline data={l.spark.map((v) => ({ value: v }))} height={28} /> : <span className="text-xs text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground" />
                      </td>
                    </tr>
                  ))}
                  {leaders.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-sm text-muted-foreground">
                        Nenhum líder neste filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      <LeaderGrowthSheet orgId={orgId} leader={open} onClose={() => setOpen(null)} />
    </>
  );
}

function Tile({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold">{value ?? "—"}</div>
    </div>
  );
}

function AreaBar({ up, flat, down, none }: { up: number; flat: number; down: number; none: number }) {
  const total = up + flat + down + none || 1;
  const seg = (n: number, cls: string, title: string) =>
    n > 0 ? <div className={cls} style={{ width: `${(n / total) * 100}%` }} title={`${title}: ${n}`} /> : null;
  return (
    <div className="flex items-center gap-2">
      <div className="flex h-2 w-32 overflow-hidden rounded-full bg-muted">
        {seg(up, "bg-emerald-500", "Evoluíram")}
        {seg(flat, "bg-amber-500", "Parados")}
        {seg(down, "bg-red-500", "Caíram")}
      </div>
      <span className="text-xs text-muted-foreground">
        {up} · {flat} · {down}
      </span>
    </div>
  );
}
