import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Flag,
  GitBranch,
  HandHelping,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  CADENCE_LABEL,
  CONFIDENCE_LABEL,
  FAROL_META,
  FAROL_ORDER,
  STATUS_META,
  fmtDay,
  fmtNum,
  pct,
  sinceLabel,
  type AssignmentView,
  type Cadence,
  type Checkin,
  type CompanyResultsResponse,
  type CycleResults,
  type Farol,
  type ResultsGoal,
} from "@/lib/results";

type Tab = "painel" | "desdobramento" | "ia";
type Search = { aba?: Tab; ciclo?: string };

export const Route = createFileRoute("/_authenticated/company/results")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    aba: s.aba === "desdobramento" || s.aba === "ia" ? s.aba : undefined,
    ciclo: typeof s.ciclo === "string" ? s.ciclo : undefined,
  }),
  component: ResultsCenter,
  head: () => ({ meta: [{ title: "Central de Resultados · Portal da Empresa" }] }),
});

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    color: "var(--popover-foreground)",
    fontSize: 12,
  },
  labelStyle: { color: "var(--muted-foreground)", marginBottom: 4 },
  itemStyle: { color: "var(--popover-foreground)" },
  cursor: { fill: "var(--secondary)", opacity: 0.5 },
};

const TABS: Array<{ key: Tab; label: string; icon: typeof BarChart3 }> = [
  { key: "painel", label: "Painel", icon: BarChart3 },
  { key: "desdobramento", label: "Desdobramento", icon: GitBranch },
  { key: "ia", label: "IA de resultados", icon: Sparkles },
];

function ResultsCenter() {
  const { orgId } = useCurrentOrg();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: Tab = search.aba ?? "painel";
  const [openId, setOpenId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["company", "results", orgId, search.ciclo ?? null],
    queryFn: () => api<CompanyResultsResponse>(`/companies/${orgId}/results${search.ciclo ? `?cycleId=${search.ciclo}` : ""}`),
    enabled: !!orgId,
  });

  if (!orgId) return null;
  const data = q.data;
  const r = data?.result ?? null;
  const go = (aba: Tab) => navigate({ search: (s: Search) => ({ ...s, aba: aba === "painel" ? undefined : aba }), replace: true });

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-sm md:p-7">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-primary/15 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <Target className="h-3.5 w-3.5 text-primary" /> Gestão de resultados
            </div>
            <h1 className="mt-2 font-display text-3xl md:text-4xl">Central de Resultados</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Desdobre as metas da empresa para cada líder, acompanhe os check-ins e saiba, a qualquer momento, quem está entregando.
            </p>
          </div>
          {data && data.cycles.length > 0 && (
            <div className="min-w-[220px]">
              <Label className="text-[11px] text-muted-foreground">Ciclo</Label>
              <Select
                value={data.cycleId ?? undefined}
                onValueChange={(v) => navigate({ search: (s: Search) => ({ ...s, ciclo: v }), replace: true })}
              >
                <SelectTrigger className="mt-1 bg-background">
                  <SelectValue placeholder="Escolha o ciclo" />
                </SelectTrigger>
                <SelectContent>
                  {data.cycles.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} {c.status === "active" ? "· ativo" : c.status === "closed" ? "· encerrado" : "· planejamento"}
                      {c.official ? " · oficial" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        {data && <ExtraActiveCycles orgId={orgId} cycles={data.cycles} current={data.cycleId ?? null} />}
        {r && (
          <div className="relative mt-5">
            <div className="mb-1.5 flex justify-between text-[11px] text-muted-foreground">
              <span>
                {fmtDay(r.cycle.startAt)} – {fmtDay(r.cycle.endAt)}
              </span>
              <span>
                Prazo decorrido <b className="text-foreground">{pct(r.cycle.elapsed)}</b> · progresso médio <b className="text-foreground">{pct(r.summary.avgProgress)}</b>
              </span>
            </div>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (r.summary.avgProgress ?? 0) * 100)}%` }} />
              <div className="absolute top-0 h-full w-0.5 bg-foreground/60" style={{ left: `${r.cycle.elapsed * 100}%` }} title="Prazo decorrido" />
            </div>
          </div>
        )}
        <nav className="relative mt-5 flex gap-1 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => go(t.key)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition-colors",
                tab === t.key ? "bg-foreground text-background shadow" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              <t.icon className="h-4 w-4" /> {t.label}
              {t.key === "desdobramento" && r && r.summary.questioned > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold text-white">{r.summary.questioned}</span>
              )}
            </button>
          ))}
        </nav>
      </section>

      {q.isLoading ? (
        <div className="grid place-items-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : !r ? (
        <EmptyState
          title="Nenhum ciclo de metas ainda"
          text="Crie o ciclo e as metas da empresa em Metas. Depois volte aqui para desdobrar para os líderes."
          to="/company/goals"
          cta="Criar metas da empresa"
        />
      ) : r.goals.length === 0 ? (
        <EmptyState
          title="Este ciclo ainda não tem metas da empresa"
          text="Cadastre as metas do ciclo em Metas. Elas aparecem aqui para você desdobrar para cada líder."
          to="/company/goals"
          cta="Cadastrar metas"
        />
      ) : tab === "painel" ? (
        <Dashboard r={r} weeks={data?.weeks ?? []} onOpen={setOpenId} goTo={go} orgId={orgId} />
      ) : tab === "desdobramento" ? (
        <Breakdown r={r} orgId={orgId} onOpen={setOpenId} />
      ) : (
        <AiPanel orgId={orgId} cycleId={r.cycle.id} hasAssignments={r.summary.assignments > 0} />
      )}

      <AssignmentSheet orgId={orgId} id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function EmptyState({ title, text, to, cta }: { title: string; text: string; to: string; cta: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-border bg-card p-10 text-center">
      <Target className="mx-auto h-8 w-8 text-primary" />
      <h2 className="mt-3 font-display text-2xl">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      <Button asChild className="mt-5">
        <Link to={to}>
          {cta} <ArrowRight className="ml-1.5 h-4 w-4" />
        </Link>
      </Button>
    </div>
  );
}

// =====================================================================
// Painel
// =====================================================================

function Dashboard({
  r,
  weeks,
  onOpen,
  goTo,
  orgId,
}: {
  r: CycleResults;
  weeks: NonNullable<CompanyResultsResponse["weeks"]>;
  onOpen: (id: string) => void;
  goTo: (t: Tab) => void;
  orgId: string;
}) {
  const s = r.summary;
  const all = r.goals.flatMap((g) => g.assignments);
  const onTrack = s.byFarol.green + s.byFarol.done;

  if (s.assignments === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-border bg-card p-10 text-center">
        <GitBranch className="mx-auto h-8 w-8 text-primary" />
        <h2 className="mt-3 font-display text-2xl">Falta desdobrar as metas</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Defina quanto de cada meta da empresa cabe a cada líder. A partir daí o painel mostra, em tempo real, quem está no ritmo.
        </p>
        <Button className="mt-5" onClick={() => goTo("desdobramento")}>
          Desdobrar metas <ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
      </div>
    );
  }

  const farolData = FAROL_ORDER.map((f) => ({ name: FAROL_META[f].label, value: s.byFarol[f], color: FAROL_META[f].color })).filter((x) => x.value > 0);
  const goalBars = r.goals.map((g) => ({
    name: g.title.length > 28 ? `${g.title.slice(0, 26)}…` : g.title,
    progresso: Math.round(Math.min(1, g.progress ?? 0) * 100),
    farol: worstFarol(g),
  }));
  const attention = all
    .filter((a) => a.farol === "red" || a.stale || a.status === "questioned" || (a.lastCheckin?.needHelp && a.farol !== "done"))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8);
  const weekData = weeks.map((w) => ({ ...w, label: `${w.week.slice(8, 10)}/${w.week.slice(5, 7)}`, conf: w.avgConfidence == null ? null : Number(w.avgConfidence.toFixed(1)) }));

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi icon={TrendingUp} label="Progresso médio" value={pct(s.avgProgress)} hint={`${pct(r.cycle.elapsed)} do prazo já passou`} tone={(s.avgProgress ?? 0) >= r.cycle.elapsed * 0.9 ? "good" : "warn"} />
        <Kpi icon={CheckCircle2} label="No ritmo" value={`${onTrack}/${s.assignments}`} hint="metas verdes ou concluídas" tone="good" />
        <Kpi icon={Flag} label="Fora do ritmo" value={s.byFarol.red} hint={`${s.byFarol.yellow} em atenção`} tone={s.byFarol.red ? "bad" : "default"} />
        <Kpi icon={Clock} label="Sem atualização" value={s.stale} hint={`${s.checkins7d} check-ins nos últimos 7 dias`} tone={s.stale ? "warn" : "default"} />
        <Kpi icon={HandHelping} label="Pedidos de ajuda" value={s.needHelp} hint={`${s.pendingAccept} aguardando aceite · ${s.questioned} questionadas`} tone={s.needHelp ? "bad" : "default"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Faróis das metas" sub="Todas as metas desdobradas">
          <div className="relative mx-auto h-44 w-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={farolData} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none" cornerRadius={4}>
                  {farolData.map((x) => (
                    <Cell key={x.name} fill={x.color} />
                  ))}
                </Pie>
                <Tooltip {...tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="text-2xl font-semibold tabular-nums">{s.assignments ? Math.round((onTrack / s.assignments) * 100) : 0}%</div>
                <div className="text-[11px] text-muted-foreground">no ritmo</div>
              </div>
            </div>
          </div>
          <ul className="mt-4 space-y-1.5 text-xs">
            {FAROL_ORDER.map((f) => (
              <li key={f} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2">
                  <span className={cn("h-2.5 w-2.5 rounded-full", FAROL_META[f].dot)} /> {FAROL_META[f].label}
                </span>
                <span className="tabular-nums text-muted-foreground">{s.byFarol[f]}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Metas da empresa × prazo" sub="A linha marca quanto do ciclo já passou" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={Math.max(200, goalBars.length * 46)}>
            <BarChart data={goalBars} layout="vertical" margin={{ left: 0, right: 40, top: 4, bottom: 4 }}>
              <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis type="number" domain={[0, 100]} {...axis} tickFormatter={(v) => `${v}%`} />
              <YAxis type="category" dataKey="name" width={170} {...axis} />
              <Tooltip {...tooltipStyle} formatter={(v) => [`${v}%`, "Progresso"]} />
              <ReferenceLine x={Math.round(r.cycle.elapsed * 100)} stroke="var(--foreground)" strokeDasharray="4 4" strokeOpacity={0.6} />
              <Bar dataKey="progresso" radius={[0, 8, 8, 0]} barSize={18} label={{ position: "right", fontSize: 11, fill: "var(--muted-foreground)", formatter: (v: unknown) => `${v}%` }}>
                {goalBars.map((g) => (
                  <Cell key={g.name} fill={FAROL_META[g.farol].color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <Matrix r={r} onOpen={onOpen} />

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel title="Precisa de atenção" sub="Fora do ritmo, sem atualização, questionadas ou pedindo ajuda" icon={AlertTriangle} className="lg:col-span-3">
          {attention.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Nada fora do ritmo agora. 👏</p>
          ) : (
            <ul className="divide-y divide-border">
              {attention.map((a) => (
                <AttentionRow key={a.id} a={a} goal={r.goals.find((g) => g.id === a.corporateGoalId)?.title ?? ""} orgId={orgId} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Ranking de entrega" sub="Ritmo, metas no verde e disciplina de check-in" icon={Trophy} className="lg:col-span-2">
          <ol className="space-y-3">
            {r.ranking.map((l, i) => (
              <li key={l.userId} className="flex items-center gap-3">
                <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold", i === 0 ? "bg-amber-400 text-amber-950" : "bg-secondary")}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{l.name}</span>
                    <span className="tabular-nums text-xs text-muted-foreground">{l.score}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${l.score}%`, background: l.score >= 70 ? "var(--chart-2)" : l.score >= 45 ? "var(--chart-1)" : "var(--chart-3)" }}
                    />
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {l.onTrack}/{l.assignments} no ritmo · progresso {pct(l.avgProgress)}
                    {l.stale > 0 && ` · ${l.stale} sem atualizar`}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <Panel
        title="Ritmo de check-ins"
        sub="Últimas 8 semanas: quantidade de check-ins e confiança média dos líderes (1 a 5)"
        icon={MessageSquare}
        legend={[
          ["Check-ins", "var(--chart-4)"],
          ["Confiança", "var(--chart-1)"],
        ]}
      >
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={weekData} margin={{ left: -18, right: -10, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="label" {...axis} />
            <YAxis yAxisId="l" allowDecimals={false} {...axis} />
            <YAxis yAxisId="r" orientation="right" domain={[1, 5]} {...axis} />
            <Tooltip {...tooltipStyle} />
            <Bar yAxisId="l" dataKey="checkins" name="Check-ins" fill="var(--chart-4)" radius={[6, 6, 0, 0]} barSize={22} />
            <Line yAxisId="r" dataKey="conf" name="Confiança" stroke="var(--chart-1)" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </Panel>
    </div>
  );
}

function score(a: AssignmentView) {
  return (a.farol === "red" ? 4 : 0) + (a.lastCheckin?.needHelp ? 3 : 0) + (a.status === "questioned" ? 2 : 0) + (a.stale ? 1 : 0);
}

function worstFarol(g: ResultsGoal): Farol {
  for (const f of ["red", "yellow", "no_data", "green", "done"] as Farol[]) if (g.farolCounts[f]) return f;
  return "no_data";
}

function Matrix({ r, onOpen }: { r: CycleResults; onOpen: (id: string) => void }) {
  const leaders = useMemo(() => {
    const m = new Map<string, { id: string; name: string; team: string | null }>();
    for (const g of r.goals) for (const a of g.assignments) m.set(a.leaderUserId, { id: a.leaderUserId, name: a.leaderName, team: a.teamName });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [r]);
  return (
    <Panel title="Metas × líderes" sub="Clique numa célula para ver o histórico de check-ins" icon={Target}>
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[640px] border-separate border-spacing-y-1 text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-2 py-1 font-medium">Líder</th>
              {r.goals.map((g) => (
                <th key={g.id} className="max-w-[180px] px-2 py-1 font-medium" title={g.title}>
                  <span className="line-clamp-2 normal-case tracking-normal">{g.title}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {leaders.map((l) => (
              <tr key={l.id}>
                <td className="rounded-l-xl bg-secondary/40 px-2 py-2">
                  <div className="font-medium">{l.name}</div>
                  {l.team && <div className="text-[11px] text-muted-foreground">{l.team}</div>}
                </td>
                {r.goals.map((g, i) => {
                  const a = g.assignments.find((x) => x.leaderUserId === l.id);
                  return (
                    <td key={g.id} className={cn("bg-secondary/40 px-2 py-2", i === r.goals.length - 1 && "rounded-r-xl")}>
                      {a ? (
                        <button
                          onClick={() => onOpen(a.id)}
                          className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:ring-1 hover:ring-primary/30", FAROL_META[a.farol].cls)}
                        >
                          <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", FAROL_META[a.farol].dot)} />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold tabular-nums">{pct(Math.min(1, a.progress))}</span>
                            <span className="block truncate text-[10px] opacity-80">
                              {a.stale ? "sem atualizar" : a.status === "pending" ? "aguarda aceite" : a.status === "questioned" ? "questionada" : FAROL_META[a.farol].label}
                            </span>
                          </span>
                        </button>
                      ) : (
                        <span className="block px-2 text-xs text-muted-foreground/60">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function AttentionRow({ a, goal, orgId, onOpen }: { a: AssignmentView; goal: string; orgId: string; onOpen: (id: string) => void }) {
  const remind = useRemind(orgId);
  const reasons = [
    a.farol === "red" && "fora do ritmo",
    a.lastCheckin?.needHelp && a.farol !== "done" && "pediu ajuda",
    a.status === "questioned" && "questionou o alvo",
    a.stale && `sem check-in ${sinceLabel(a.daysSinceUpdate)}`,
  ].filter(Boolean) as string[];
  return (
    <li className="flex items-center gap-3 py-3">
      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", FAROL_META[a.farol].dot)} />
      <button onClick={() => onOpen(a.id)} className="min-w-0 flex-1 text-left">
        <div className="truncate text-sm font-medium">
          {a.leaderName} <span className="font-normal text-muted-foreground">· {goal}</span>
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {pct(Math.min(1, a.progress))} do alvo com {pct(a.elapsed)} do prazo · {reasons.join(" · ")}
        </div>
      </button>
      <Button size="sm" variant="outline" disabled={remind.isPending} onClick={() => remind.mutate(a.id)} title="Mandar lembrete ao líder">
        <Bell className="h-3.5 w-3.5" />
      </Button>
    </li>
  );
}

function useRemind(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (aid: string) => api(`/companies/${orgId}/results/assignments/${aid}/remind`, { method: "POST", body: {} }),
    onSuccess: () => {
      toast.success("Lembrete enviado ao líder");
      qc.invalidateQueries({ queryKey: ["company", "results", orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// =====================================================================
// Desdobramento
// =====================================================================

function Breakdown({ r, orgId, onOpen }: { r: CycleResults; orgId: string; onOpen: (id: string) => void }) {
  const [assignGoal, setAssignGoal] = useState<ResultsGoal | null>(null);
  const [edit, setEdit] = useState<AssignmentView | null>(null);
  const qc = useQueryClient();
  const remind = useRemind(orgId);
  const archive = useMutation({
    mutationFn: (aid: string) => api(`/companies/${orgId}/results/assignments/${aid}/archive`, { method: "POST", body: {} }),
    onSuccess: () => {
      toast.success("Desdobramento removido (fica no histórico)");
      qc.invalidateQueries({ queryKey: ["company", "results", orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      {r.briefing?.status === "draft" && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          As metas deste ciclo ainda estão em rascunho. Você já pode desdobrar, mas os líderes só entendem o contexto completo depois que você{" "}
          <Link to="/company/goals" className="font-medium text-primary underline">
            publicar as metas
          </Link>
          .
        </div>
      )}
      <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <b className="text-foreground">Como funciona:</b> para cada meta da empresa, escolha os líderes que vão contribuir e quanto cabe a cada um (ponto de partida e alvo). O
        líder recebe no app, aceita ou questiona o número e passa a fazer check-ins. O farol compara o progresso com o tempo que já passou.
      </div>
      {r.goals.map((g) => (
        <section key={g.id} className="rounded-3xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Target className="h-3.5 w-3.5 text-primary" /> Meta da empresa
              </div>
              <h3 className="mt-1 font-display text-xl">{g.title}</h3>
              <div className="mt-1 text-xs text-muted-foreground">
                Alvo da empresa {fmtNum(g.targetValue, g.unit)}
                {g.indicatorName && ` · indicador ${g.indicatorName}`}
                {g.dueAt && ` · até ${fmtDay(g.dueAt)}`} · {plural(g.assignments.length, "líder", "líderes")} · progresso {pct(g.progress)}
              </div>
            </div>
            <Button size="sm" onClick={() => setAssignGoal(g)}>
              <Plus className="mr-1.5 h-4 w-4" /> Desdobrar para líderes
            </Button>
          </div>
          {g.assignments.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Ainda não desdobrada. Defina quem contribui e com quanto.</p>
          ) : (
            <div className="-mx-5 mt-4 overflow-x-auto px-5">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-2 font-medium">Líder</th>
                    <th className="py-2 pr-2 font-medium">Base → alvo</th>
                    <th className="py-2 pr-2 font-medium">Atual</th>
                    <th className="py-2 pr-2 font-medium">Farol</th>
                    <th className="py-2 pr-2 font-medium">Aceite</th>
                    <th className="py-2 pr-2 font-medium">Check-in</th>
                    <th className="py-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {g.assignments.map((a) => (
                    <tr key={a.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-2">
                        <button onClick={() => onOpen(a.id)} className="text-left hover:underline">
                          <div className="font-medium">{a.leaderName}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {a.title || a.teamName || "—"} · peso {a.weight} · {CADENCE_LABEL[a.cadence]}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {a.team
                              ? `Com a equipe: ${plural(a.team.parts, "parte", "partes")} · ${a.team.actionsDone}/${a.team.actions} ações`
                              : "Ainda não desdobrou com a equipe"}
                          </div>
                        </button>
                        {!a.leaderActive && <div className="text-[11px] text-rose-600">Líder não está mais ativo</div>}
                      </td>
                      <td className="py-2.5 pr-2 tabular-nums">
                        {fmtNum(a.baseline, a.unit)} → <b>{fmtNum(a.target, a.unit)}</b>
                        <div className="text-[11px] text-muted-foreground">até {fmtDay(a.dueAt ?? r.cycle.endAt)}</div>
                      </td>
                      <td className="py-2.5 pr-2 tabular-nums">
                        {fmtNum(a.current, a.unit)}
                        <div className="text-[11px] text-muted-foreground">{pct(Math.min(1, a.progress))}</div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <FarolPill f={a.farol} />
                      </td>
                      <td className="py-2.5 pr-2">
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_META[a.status].cls)}>{STATUS_META[a.status].label}</span>
                        {a.status === "questioned" && a.leaderNote && <div className="mt-1 max-w-[220px] text-[11px] text-muted-foreground">“{a.leaderNote}”</div>}
                      </td>
                      <td className="py-2.5 pr-2 text-xs text-muted-foreground">
                        {a.lastCheckinAt ? sinceLabel(a.daysSinceUpdate) : "nenhum"}
                        {a.stale && <div className="text-amber-600 dark:text-amber-400">atrasado</div>}
                      </td>
                      <td className="py-2.5">
                        <div className="flex justify-end gap-1">
                          <IconBtn title="Lembrar o líder" onClick={() => remind.mutate(a.id)} disabled={remind.isPending}>
                            <Bell className="h-3.5 w-3.5" />
                          </IconBtn>
                          <IconBtn title="Ajustar" onClick={() => setEdit(a)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </IconBtn>
                          <IconBtn
                            title="Remover desdobramento"
                            onClick={() => {
                              if (window.confirm(`Remover o desdobramento de ${a.leaderName}? O histórico fica guardado.`)) archive.mutate(a.id);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconBtn>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      {assignGoal && <AssignDialog r={r} goal={assignGoal} orgId={orgId} onClose={() => setAssignGoal(null)} />}
      {edit && <EditDialog a={edit} orgId={orgId} onClose={() => setEdit(null)} />}
    </div>
  );
}

function IconBtn({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...p} className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50">
      {children}
    </button>
  );
}

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\./g, "").replace(",", ".")));
const numOk = (v: string) => v.trim() === "" || Number.isFinite(num(v));
const toInput = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
const dateInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
const dateOut = (v: string) => (v ? new Date(`${v}T23:59:59`).toISOString() : null);

type Row = { leaderUserId: string; on: boolean; baseline: string; target: string; weight: string; title: string };

function AssignDialog({ r, goal, orgId, onClose }: { r: CycleResults; goal: ResultsGoal; orgId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const taken = new Set(goal.assignments.map((a) => a.leaderUserId));
  const available = r.leaders.filter((l) => !taken.has(l.userId));
  const [rows, setRows] = useState<Row[]>(available.map((l) => ({ leaderUserId: l.userId, on: false, baseline: "", target: "", weight: "1", title: "" })));
  const [unit, setUnit] = useState(goal.unit ?? "");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [dueAt, setDueAt] = useState(dateInput(goal.dueAt ?? r.cycle.endAt));
  const chosen = rows.filter((x) => x.on);
  const sumTargets = chosen.reduce((s, x) => s + (num(x.target) ?? 0), 0);

  const save = useMutation({
    mutationFn: () =>
      api<{ created: number; skipped: number }>(`/companies/${orgId}/results/goals/${goal.id}/assignments`, {
        method: "POST",
        body: {
          rows: chosen.map((x) => ({
            leaderUserId: x.leaderUserId,
            title: x.title || null,
            unit: unit || null,
            baseline: num(x.baseline),
            target: num(x.target),
            weight: num(x.weight) ?? 1,
            dueAt: dateOut(dueAt),
            cadence,
          })),
        },
      }),
    onSuccess: (d) => {
      toast.success(`${plural(d.created, "líder recebeu", "líderes receberam")} a meta no app`);
      qc.invalidateQueries({ queryKey: ["company", "results", orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const invalid = chosen.length === 0 || chosen.some((x) => x.target.trim() === "" || !numOk(x.target) || !numOk(x.baseline) || !numOk(x.weight));
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Desdobrar “{goal.title}”</DialogTitle>
          <DialogDescription>
            Marque os líderes que contribuem e defina o ponto de partida e o alvo de cada um. Alvo da empresa: {fmtNum(goal.targetValue, goal.unit)}.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Unidade</Label>
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="R$, %, un, contratos…" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Prazo</Label>
            <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Check-in</Label>
            <Select value={cadence} onValueChange={(v) => setCadence(v as Cadence)}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CADENCE_LABEL) as Cadence[]).map((c) => (
                  <SelectItem key={c} value={c}>
                    {CADENCE_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {available.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Todos os líderes ativos já têm essa meta. Libere novos líderes em{" "}
            <Link to="/company/leaders" className="text-primary underline">
              Líderes e acessos
            </Link>
            .
          </p>
        ) : (
          <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card">
                <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="p-2 font-medium">Líder</th>
                  <th className="p-2 font-medium">Parte da meta (opcional)</th>
                  <th className="w-24 p-2 font-medium">Base</th>
                  <th className="w-24 p-2 font-medium">Alvo *</th>
                  <th className="w-16 p-2 font-medium">Peso</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => {
                  const l = available[i];
                  return (
                    <tr key={x.leaderUserId} className={cn("border-t border-border", x.on && "bg-primary/5")}>
                      <td className="p-2">
                        <label className="flex cursor-pointer items-center gap-2">
                          <input type="checkbox" checked={x.on} onChange={(e) => set(i, { on: e.target.checked })} className="h-4 w-4 accent-[var(--primary)]" />
                          <span>
                            <span className="block font-medium">{l.name}</span>
                            <span className="block text-[11px] text-muted-foreground">{[l.areaName, l.teamName].filter(Boolean).join(" · ") || "Sem equipe"}</span>
                          </span>
                        </label>
                      </td>
                      <td className="p-2">
                        <Input disabled={!x.on} value={x.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="Ex.: vendas da filial Sul" className="h-8" />
                      </td>
                      <td className="p-2">
                        <Input disabled={!x.on} value={x.baseline} onChange={(e) => set(i, { baseline: e.target.value })} placeholder="0" inputMode="decimal" className="h-8" />
                      </td>
                      <td className="p-2">
                        <Input
                          disabled={!x.on}
                          value={x.target}
                          onChange={(e) => set(i, { target: e.target.value })}
                          inputMode="decimal"
                          className={cn("h-8", x.on && !numOk(x.target) && "border-destructive")}
                        />
                      </td>
                      <td className="p-2">
                        <Input disabled={!x.on} value={x.weight} onChange={(e) => set(i, { weight: e.target.value })} inputMode="decimal" className="h-8" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {chosen.length > 0 && goal.targetValue != null && (
          <p className="text-xs text-muted-foreground">
            Soma dos alvos escolhidos: <b className="text-foreground">{fmtNum(sumTargets, unit)}</b> · alvo da empresa {fmtNum(goal.targetValue, unit)}
            {sumTargets < goal.targetValue && " — a soma ainda não cobre a meta da empresa."}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={invalid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Enviar para {chosen.length ? plural(chosen.length, "líder", "líderes") : "líderes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ a, orgId, onClose }: { a: AssignmentView; orgId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    title: a.title ?? "",
    unit: a.unit ?? "",
    baseline: toInput(a.baseline),
    target: toInput(a.target),
    weight: toInput(a.weight),
    dueAt: dateInput(a.dueAt),
    cadence: a.cadence,
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/companies/${orgId}/results/assignments/${a.id}`, {
        method: "PATCH",
        body: {
          title: f.title || null,
          unit: f.unit || null,
          baseline: num(f.baseline),
          target: num(f.target) ?? a.target,
          weight: num(f.weight) ?? 1,
          dueAt: dateOut(f.dueAt),
          cadence: f.cadence,
        },
      }),
    onSuccess: () => {
      toast.success("Desdobramento atualizado");
      qc.invalidateQueries({ queryKey: ["company", "results", orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Ajustar meta de {a.leaderName}</DialogTitle>
          <DialogDescription>Se você mudar o alvo ou o prazo, o líder é avisado e precisa aceitar de novo.</DialogDescription>
        </DialogHeader>
        {a.status === "questioned" && a.leaderNote && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            <b>O líder questionou:</b> “{a.leaderNote}”
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label className="text-xs">Parte da meta</Label>
            <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Base</Label>
            <Input value={f.baseline} onChange={(e) => setF({ ...f, baseline: e.target.value })} inputMode="decimal" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Alvo</Label>
            <Input value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} inputMode="decimal" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Unidade</Label>
            <Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Peso</Label>
            <Input value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} inputMode="decimal" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Prazo</Label>
            <Input type="date" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Check-in</Label>
            <Select value={f.cadence} onValueChange={(v) => setF({ ...f, cadence: v as Cadence })}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CADENCE_LABEL) as Cadence[]).map((c) => (
                  <SelectItem key={c} value={c}>
                    {CADENCE_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!numOk(f.target) || !numOk(f.baseline) || f.target.trim() === "" || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Detalhe de um desdobramento (histórico de check-ins + comentário)
// =====================================================================

type AssignmentDetail = {
  id: string;
  leaderName: string;
  title: string | null;
  unit: string | null;
  baseline: number | null;
  target: number;
  current: number | null;
  status: "pending" | "accepted" | "questioned";
  leaderNote: string | null;
  corporateGoal: { title: string };
  checkins: Checkin[];
};

function AssignmentSheet({ orgId, id, onClose }: { orgId: string; id: string | null; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["company", "results", orgId, "assignment", id],
    queryFn: () => api<AssignmentDetail>(`/companies/${orgId}/results/assignments/${id}`),
    enabled: !!id,
  });
  const remind = useRemind(orgId);
  const a = q.data;
  const chart = (a?.checkins ?? [])
    .slice()
    .reverse()
    .map((c) => ({ day: fmtDay(c.createdAt), valor: c.value }));
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {!a ? (
          <div className="grid place-items-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-5">
            <SheetHeader>
              <SheetTitle>{a.leaderName}</SheetTitle>
              <SheetDescription>
                {a.corporateGoal.title}
                {a.title ? ` · ${a.title}` : ""}
              </SheetDescription>
            </SheetHeader>
            <div className="grid grid-cols-3 gap-2 text-center">
              <MiniBox label="Base" value={fmtNum(a.baseline, a.unit)} />
              <MiniBox label="Atual" value={fmtNum(a.current, a.unit)} />
              <MiniBox label="Alvo" value={fmtNum(a.target, a.unit)} />
            </div>
            {a.status === "questioned" && a.leaderNote && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                <b>Questionamento do líder:</b> “{a.leaderNote}”
              </div>
            )}
            {chart.length > 1 && (
              <div className="rounded-2xl border border-border p-3">
                <ResponsiveContainer width="100%" height={160}>
                  <ComposedChart data={chart} margin={{ left: -18, right: 8, top: 8 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="day" {...axis} />
                    <YAxis {...axis} />
                    <Tooltip {...tooltipStyle} />
                    <ReferenceLine y={a.target} stroke="var(--chart-2)" strokeDasharray="4 4" label={{ value: "alvo", fill: "var(--muted-foreground)", fontSize: 10, position: "insideTopRight" }} />
                    <Line dataKey="valor" name="Valor" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Check-ins ({a.checkins.length})</h3>
              <Button size="sm" variant="outline" disabled={remind.isPending} onClick={() => remind.mutate(a.id)}>
                <Bell className="mr-1.5 h-3.5 w-3.5" /> Lembrar líder
              </Button>
            </div>
            {a.checkins.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">O líder ainda não fez nenhum check-in.</p>
            ) : (
              <ul className="space-y-3">
                {a.checkins.map((c) => (
                  <CheckinItem key={c.id} c={c} unit={a.unit} orgId={orgId} assignmentId={a.id} />
                ))}
              </ul>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CheckinItem({ c, unit, orgId, assignmentId }: { c: Checkin; unit: string | null; orgId: string; assignmentId: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: () => api(`/companies/${orgId}/results/checkins/${c.id}/comment`, { method: "POST", body: { comment: text } }),
    onSuccess: () => {
      toast.success("Comentário enviado ao líder");
      setText("");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["company", "results", orgId, "assignment", assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <li className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold tabular-nums">{fmtNum(c.value, unit)}</div>
        <div className="text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })}</div>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded-full bg-secondary px-2 py-0.5">
          Confiança {c.confidence}/5 · {CONFIDENCE_LABEL[c.confidence]}
        </span>
        {c.needHelp && <span className="rounded-full bg-rose-500/10 px-2 py-0.5 font-medium text-rose-700 dark:text-rose-300">Pediu ajuda</span>}
      </div>
      {c.progressNote && (
        <p className="mt-2 text-sm">
          <b className="text-xs text-muted-foreground">O que foi feito: </b>
          {c.progressNote}
        </p>
      )}
      {c.blockers && (
        <p className="mt-1 text-sm">
          <b className="text-xs text-muted-foreground">O que está travando: </b>
          {c.blockers}
        </p>
      )}
      {c.companyComment ? (
        <div className="mt-3 rounded-xl bg-primary/5 p-3 text-sm">
          <b className="text-xs text-primary">Comentário da empresa: </b>
          {c.companyComment}
        </div>
      ) : open ? (
        <div className="mt-3 space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Reconheça, oriente ou ofereça ajuda…" rows={3} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button size="sm" disabled={text.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
              <Send className="mr-1.5 h-3.5 w-3.5" /> Enviar
            </Button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          <MessageSquare className="h-3.5 w-3.5" /> Comentar
        </button>
      )}
    </li>
  );
}

// =====================================================================
// IA de resultados
// =====================================================================

const SUGGESTIONS = [
  "Quais metas correm mais risco de não fechar no ciclo?",
  "Quais líderes precisam de apoio agora e de que tipo?",
  "O que os bloqueios relatados têm em comum?",
  "Se nada mudar, onde vamos fechar o ciclo?",
];

/** Mais de um ciclo ativo confunde líderes e a Central: avisa e deixa encerrar os outros. */
function ExtraActiveCycles({
  orgId,
  cycles,
  current,
}: {
  orgId: string;
  cycles: CompanyResultsResponse["cycles"];
  current: string | null;
}) {
  const qc = useQueryClient();
  const close = useMutation({
    mutationFn: (id: string) =>
      api(`/organization/${orgId}/cycles/${id}`, { method: "PATCH", body: { status: "closed" } }),
    onSuccess: () => {
      toast.success("Ciclo encerrado");
      qc.invalidateQueries({ queryKey: ["company", "results", orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const active = cycles.filter((c) => c.status === "active");
  if (active.length < 2) return null;
  const others = active.filter((c) => c.id !== current);
  return (
    <div className="relative mt-4 rounded-2xl border border-amber-300/60 bg-amber-500/10 p-3 text-sm">
      <div className="font-medium">Há {active.length} ciclos ativos ao mesmo tempo.</div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        A Central abre no oficializado. Encerre os que não valem mais (por exemplo, ciclos de teste).
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {others.map((c) => (
          <Button
            key={c.id}
            size="sm"
            variant="outline"
            disabled={close.isPending}
            onClick={() => {
              if (confirm(`Encerrar o ciclo "${c.name}"? Ele deixa de aparecer como ativo.`)) close.mutate(c.id);
            }}
          >
            Encerrar “{c.name}”
          </Button>
        ))}
      </div>
    </div>
  );
}

function AiPanel({ orgId, cycleId, hasAssignments }: { orgId: string; cycleId: string; hasAssignments: boolean }) {
  const qc = useQueryClient();
  const last = useQuery({
    queryKey: ["company", "results", orgId, "insight", cycleId],
    queryFn: () => api<{ markdown: string; createdAt: string } | null>(`/companies/${orgId}/results/insights?cycleId=${cycleId}`),
  });
  const gen = useMutation({
    mutationFn: () => api(`/companies/${orgId}/results/insights`, { method: "POST", body: { cycleId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["company", "results", orgId, "insight", cycleId] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<Array<{ q: string; a: string }>>([]);
  const ask = useMutation({
    mutationFn: (q: string) => api<{ answer: string }>(`/companies/${orgId}/results/ask`, { method: "POST", body: { question: q, cycleId } }),
    onSuccess: (d, q) => {
      setAnswers((xs) => [{ q, a: d.answer }, ...xs]);
      setQuestion("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!hasAssignments)
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-border bg-card p-10 text-center">
        <BrainCircuit className="mx-auto h-8 w-8 text-primary" />
        <h2 className="mt-3 font-display text-2xl">A IA precisa de dados</h2>
        <p className="mt-2 text-sm text-muted-foreground">Desdobre as metas para os líderes e espere os primeiros check-ins. A IA analisa números e o que os líderes escrevem.</p>
      </div>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <section className="rounded-3xl border border-border bg-card p-6 shadow-sm lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-semibold">Análise do ciclo</h3>
              <div className="text-[11px] text-muted-foreground">
                {last.data ? `Gerada em ${new Date(last.data.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : "Ainda não gerada"}
              </div>
            </div>
          </div>
          <Button onClick={() => gen.mutate()} disabled={gen.isPending}>
            {gen.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
            {last.data ? "Gerar nova análise" : "Gerar análise"}
          </Button>
        </div>
        <div className="prose prose-sm mt-5 max-w-none dark:prose-invert prose-headings:font-display prose-h2:mt-5 prose-h2:text-base">
          {gen.isPending ? (
            <p className="text-muted-foreground">Analisando metas, check-ins e ritmo dos líderes…</p>
          ) : last.data ? (
            <ReactMarkdown>{last.data.markdown}</ReactMarkdown>
          ) : (
            <p className="text-muted-foreground">
              Clique em <b>Gerar análise</b> para receber um resumo executivo, as metas em risco, os líderes que precisam de apoio e as ações da semana.
            </p>
          )}
        </div>
      </section>
      <section className="space-y-4 rounded-3xl border border-border bg-card p-6 shadow-sm lg:col-span-2">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
            <MessageSquare className="h-4 w-4" />
          </span>
          <h3 className="font-semibold">Pergunte à IA</h3>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim().length >= 3) ask.mutate(question.trim());
          }}
          className="space-y-2"
        >
          <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} placeholder="Ex.: por que a meta de vendas está atrasada?" />
          <Button type="submit" className="w-full" disabled={question.trim().length < 3 || ask.isPending}>
            {ask.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />} Perguntar
          </Button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              disabled={ask.isPending}
              onClick={() => ask.mutate(s)}
              className="rounded-full border border-border px-2.5 py-1 text-left text-[11px] text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          {answers.map((x, i) => (
            <div key={i} className="rounded-2xl border border-border bg-background p-3">
              <div className="text-xs font-medium text-primary">{x.q}</div>
              <div className="prose prose-sm mt-1 max-w-none dark:prose-invert">
                <ReactMarkdown>{x.a}</ReactMarkdown>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">A IA usa só os números das metas e o que os líderes escreveram nos check-ins — nunca conversas de 1:1 ou feedbacks.</p>
      </section>
    </div>
  );
}

// =====================================================================
// Peças visuais
// =====================================================================

function FarolPill({ f }: { f: Farol }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium", FAROL_META[f].cls)}>
      <span className={cn("h-2 w-2 rounded-full", FAROL_META[f].dot)} /> {FAROL_META[f].label}
    </span>
  );
}

function MiniBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/40 px-2 py-2">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: typeof Target;
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const toneCls = {
    default: "bg-secondary text-muted-foreground",
    good: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    warn: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    bad: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  }[tone];
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className={cn("grid h-7 w-7 place-items-center rounded-lg", toneCls)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Panel({
  title,
  sub,
  icon: Icon = BarChart3,
  className = "",
  legend,
  children,
}: {
  title: string;
  sub?: string;
  icon?: typeof Target;
  className?: string;
  legend?: Array<[string, string]>;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("rounded-3xl border border-border bg-card p-5 shadow-sm", className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold leading-tight">{title}</h3>
            {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
          </div>
        </div>
        {legend && (
          <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
            {legend.map(([l, c]) => (
              <span key={l} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: c }} /> {l}
              </span>
            ))}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
