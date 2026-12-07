import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CheckCircle2, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type RetestRow = {
  instrument: string;
  label: string;
  takenAt: string | null;
  dueAt: string | null;
  intervalDays: number;
  overdueDays: number;
  route: string;
  status: "current" | "warning" | "overdue" | "never";
};

export type Growth = {
  retests: RetestRow[];
  core: Array<{ takenAt: string; hard?: number; soft?: number; heart?: number }>;
  personal: Array<{
    instrument: string;
    label: string;
    history: Array<{ takenAt: string; summary: Record<string, unknown> | null }>;
  }>;
  results: {
    scoreTrend: Array<{
      period: string;
      score: number;
      hard: number;
      soft: number;
      heart: number;
      rituals: number;
      delegations: number;
      indicators: number;
    }>;
    cycles: Array<{
      cycleId: string;
      name: string;
      startAt: string;
      endAt: string;
      status: string;
      total: number;
      done: number;
      atRisk: number;
      progress: number | null;
    }>;
  };
  career: {
    items: CareerItem[];
    events: Array<{ id: string; type: string; title: string; fromLabel: string | null; toLabel: string | null; occurredAt: string }>;
    pdis: Array<{ id: string; title: string; status: string }>;
  };
};

type CareerItem = {
  id: string;
  title: string;
  description: string | null;
  targetRole: string | null;
  dueAt: string | null;
  status: "planned" | "in_progress" | "done" | "dropped";
  pdiId: string | null;
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
const short = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export const RETEST_STATUS: Record<RetestRow["status"], { label: string; cls: string }> = {
  current: { label: "Em dia", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  warning: { label: "Vence logo", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  overdue: { label: "Atrasada", cls: "bg-red-500/10 text-red-600 dark:text-red-400" },
  never: { label: "Nunca feita", cls: "bg-muted text-muted-foreground" },
};

export function intervalLabel(days: number) {
  if (days % 365 === 0) return days === 365 ? "1 ano" : `${days / 365} anos`;
  if (days % 30 === 0) return days === 30 ? "1 mês" : `${days / 30} meses`;
  return `${days} dias`;
}

const DISC: Record<string, string> = { D: "Dominância", I: "Influência", S: "Estabilidade", C: "Conformidade" };
const CAREER_STATUS: Record<CareerItem["status"], string> = {
  planned: "Planejado",
  in_progress: "Em andamento",
  done: "Concluído",
  dropped: "Deixado de lado",
};
const EVENT_TYPE: Record<string, string> = {
  promotion: "Promoção",
  lateral_move: "Movimentação",
  area_change: "Mudança de área",
  hire: "Admissão",
  recognition: "Reconhecimento",
  exit: "Saída",
};

function nice(key: string) {
  const s = key.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{children}</p>;
}

function Lines({
  data,
  xKey,
  lines,
  height = 240,
}: {
  data: Array<Record<string, number | string>>;
  xKey: string;
  lines: Array<{ key: string; name: string; color: string }>;
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} opacity={0.5} />
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} fontSize={11} />
          <YAxis tickLine={false} axisLine={false} width={40} domain={[0, 100]} fontSize={11} />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {lines.map((l) => (
            <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={{ r: 3 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Prazos das avaliações (o que a empresa pede para refazer). */
export function RetestList({ retests, showAction }: { retests: RetestRow[]; showAction?: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {retests.map((r) => {
        const st = RETEST_STATUS[r.status];
        return (
          <div key={r.instrument} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{r.label}</div>
              <div className="text-xs text-muted-foreground">
                {r.takenAt ? `Feita em ${fmt(r.takenAt)} · refazer até ${fmt(r.dueAt)}` : "Ainda não feita"}
                {" · a cada "}
                {intervalLabel(r.intervalDays)}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{st.label}</span>
              {showAction && r.status !== "current" && (
                <Button asChild size="sm" variant="outline">
                  <a href={r.route}>Fazer</a>
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function GrowthView({
  data,
  orgId,
  intimate,
}: {
  data: Growth;
  orgId: string;
  /** true = o próprio líder (vê tudo e edita o plano de carreira) */
  intimate: boolean;
}) {
  const core = data.core.map((c) => ({ label: short(c.takenAt), hard: c.hard ?? 0, soft: c.soft ?? 0, heart: c.heart ?? 0 }));
  const first = data.core[0];
  const last = data.core[data.core.length - 1];
  const delta =
    first && last && data.core.length > 1
      ? (["hard", "soft", "heart"] as const).map((k) => ({ k, d: (last[k] ?? 0) - (first[k] ?? 0) }))
      : null;

  return (
    <div className="space-y-6">
      <Card
        title="Prazos das avaliações"
        hint="A empresa define de quanto em quanto tempo cada avaliação é refeita. Cada vez que você refaz, o resultado entra no histórico abaixo."
      >
        <RetestList retests={data.retests} showAction={intimate} />
      </Card>

      <Tabs defaultValue="core">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="core">C.O.R.E.</TabsTrigger>
          <TabsTrigger value="personal">Pessoal</TabsTrigger>
          <TabsTrigger value="results">Resultados</TabsTrigger>
          <TabsTrigger value="career">Plano de carreira</TabsTrigger>
        </TabsList>

        <TabsContent value="core" className="mt-4 space-y-4">
          <Card title="Radar Hard · Soft · Heart ao longo do tempo" hint="Uma marca a cada vez que o radar foi feito.">
            {core.length === 0 ? (
              <Empty>Ainda não há radar registrado. {intimate ? "Faça o assessment para começar o histórico." : ""}</Empty>
            ) : (
              <>
                <Lines
                  data={core}
                  xKey="label"
                  lines={[
                    { key: "hard", name: "Hard", color: "var(--pilar-c)" },
                    { key: "soft", name: "Soft", color: "var(--pilar-o)" },
                    { key: "heart", name: "Heart", color: "var(--pilar-r)" },
                  ]}
                />
                {delta && (
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {delta.map(({ k, d }) => (
                      <span key={k} className="rounded-full border border-border px-2 py-1">
                        {nice(k)}: {d > 0 ? `+${d}` : d} desde a primeira vez
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="personal" className="mt-4 space-y-4">
          {!intimate && (
            <p className="text-xs text-muted-foreground">
              O perfil e os sabotadores são do líder. A empresa vê só quando cada avaliação foi feita.
            </p>
          )}
          {data.personal.map((p) => (
            <Card key={p.instrument} title={p.label}>
              {p.history.length === 0 ? (
                <Empty>Ainda não feita.</Empty>
              ) : (
                <ol className="space-y-2">
                  {p.history
                    .slice()
                    .reverse()
                    .map((h, i) => (
                      <li key={h.takenAt + i} className="rounded-xl border border-border p-3 text-sm">
                        <div className="text-xs text-muted-foreground">
                          {fmt(h.takenAt)}
                          {i === 0 ? " · mais recente" : ""}
                        </div>
                        {h.summary && <PersonalSummary instrument={p.instrument} summary={h.summary} />}
                      </li>
                    ))}
                </ol>
              )}
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="results" className="mt-4 space-y-4">
          <Card title="Score de liderança por mês" hint="Rituais, delegações e indicadores do time. Registrado uma vez por mês.">
            {data.results.scoreTrend.length === 0 ? (
              <Empty>Ainda não há meses registrados.</Empty>
            ) : (
              <Lines
                data={data.results.scoreTrend}
                xKey="period"
                lines={[
                  { key: "score", name: "Score", color: "var(--pilar-e)" },
                  { key: "rituals", name: "Rituais", color: "var(--pilar-o)" },
                  { key: "delegations", name: "Delegações", color: "var(--pilar-c)" },
                  { key: "indicators", name: "Indicadores", color: "var(--pilar-r)" },
                ]}
              />
            )}
          </Card>
          <Card title="Metas por ciclo">
            {data.results.cycles.length === 0 ? (
              <Empty>Nenhuma meta própria em ciclos ainda.</Empty>
            ) : (
              <div className="space-y-2">
                {data.results.cycles.map((c) => (
                  <div key={c.cycleId} className="rounded-xl border border-border p-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium">{c.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {fmt(c.startAt)} – {fmt(c.endAt)}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-[var(--pilar-r)]" style={{ width: `${c.progress ?? 0}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {c.done} de {c.total === 1 ? "meta concluída" : "metas concluídas"}
                      {c.atRisk > 0 ? ` · ${c.atRisk} em risco` : ""}
                      {c.progress != null ? ` · ${c.progress}% do alvo` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="career" className="mt-4 space-y-4">
          <CareerPlan orgId={orgId} items={data.career.items} pdis={data.career.pdis} editable={intimate} />
          <Card title="Marcos da carreira" hint="Promoções, mudanças de área e reconhecimentos registrados pela empresa.">
            {data.career.events.length === 0 ? (
              <Empty>Nenhum marco registrado.</Empty>
            ) : (
              <ol className="space-y-2">
                {data.career.events.map((e) => (
                  <li key={e.id} className="rounded-xl border border-border p-3 text-sm">
                    <div className="text-xs text-muted-foreground">
                      {fmt(e.occurredAt)} · {EVENT_TYPE[e.type] ?? e.type}
                    </div>
                    <div className="font-medium">{e.title}</div>
                    {(e.fromLabel || e.toLabel) && (
                      <div className="text-xs text-muted-foreground">
                        {e.fromLabel ?? "—"} → {e.toLabel ?? "—"}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PersonalSummary({ instrument, summary }: { instrument: string; summary: Record<string, unknown> }) {
  if (instrument === "disc") {
    const p = summary.primary as string | undefined;
    const s = summary.secondary as string | undefined;
    return (
      <div className="mt-1">
        <div className="font-medium">
          {p ? `${p} · ${DISC[p] ?? p}` : "—"}
          {s ? ` com ${s} · ${DISC[s] ?? s}` : ""}
        </div>
        {typeof summary.profile === "string" && <div className="text-xs text-muted-foreground">{summary.profile}</div>}
      </div>
    );
  }
  const scores = (summary.scores ?? {}) as Record<string, number>;
  const entries = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return (
    <div className="mt-1 space-y-1">
      {instrument === "herrmann" && summary.primary ? (
        <div className="font-medium">Predominante: {nice(String(summary.primary))}</div>
      ) : null}
      {instrument === "autogestao" && typeof summary.average === "number" ? (
        <div className="font-medium">Média dos sabotadores: {summary.average}/100</div>
      ) : null}
      {entries.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {entries.slice(0, 6).map(([k, v]) => (
            <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
              {nice(k)} {v}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function CareerPlan({
  orgId,
  items,
  pdis,
  editable,
}: {
  orgId: string;
  items: CareerItem[];
  pdis: Growth["career"]["pdis"];
  editable: boolean;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<CareerItem> | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["growth"] });

  const save = useMutation({
    mutationFn: (v: Partial<CareerItem>) => {
      const body = {
        title: v.title ?? "",
        description: v.description || null,
        targetRole: v.targetRole || null,
        dueAt: v.dueAt || null,
        status: v.status ?? "planned",
        pdiId: v.pdiId || null,
      };
      return v.id
        ? api(`/organization/${orgId}/growth/career-plan/${v.id}`, { method: "PATCH", body })
        : api(`/organization/${orgId}/growth/career-plan`, { method: "POST", body });
    },
    onSuccess: () => {
      setEditing(null);
      refresh();
      toast.success("Plano de carreira salvo.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/organization/${orgId}/growth/career-plan/${id}`, { method: "DELETE" }),
    onSuccess: () => refresh(),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card title="Plano de carreira" hint="Onde você quer chegar e até quando. Ligue cada objetivo ao PDI que leva até ele.">
      {editable && (
        <div className="mb-3">
          <Button size="sm" onClick={() => setEditing({ status: "planned" })}>
            <Plus className="h-4 w-4" /> Novo objetivo
          </Button>
        </div>
      )}
      {items.length === 0 ? (
        <Empty>{editable ? "Comece com um objetivo: um cargo, uma competência ou um marco." : "Nenhum objetivo no plano."}</Empty>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={it.id} className="flex items-start justify-between gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium">
                  {it.status === "done" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <CalendarClock className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className={it.status === "dropped" ? "line-through opacity-60" : ""}>{it.title}</span>
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {CAREER_STATUS[it.status]}
                  {it.targetRole ? ` · cargo-alvo: ${it.targetRole}` : ""}
                  {it.dueAt ? ` · até ${fmt(it.dueAt)}` : ""}
                  {it.pdiId ? ` · PDI: ${pdis.find((p) => p.id === it.pdiId)?.title ?? "vinculado"}` : ""}
                </div>
                {it.description && <p className="mt-1 text-xs">{it.description}</p>}
              </div>
              {editable && (
                <div className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" onClick={() => setEditing({ ...it, dueAt: it.dueAt?.slice(0, 10) ?? null })}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      if (confirm("Excluir este objetivo do plano?")) remove.mutate(it.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar objetivo" : "Novo objetivo"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Objetivo</Label>
                <Input
                  value={editing.title ?? ""}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder="Ex.: assumir a coordenação da área"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Cargo-alvo</Label>
                  <Input
                    value={editing.targetRole ?? ""}
                    onChange={(e) => setEditing({ ...editing, targetRole: e.target.value })}
                    placeholder="Opcional"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Até quando</Label>
                  <Input
                    type="date"
                    value={editing.dueAt ?? ""}
                    onChange={(e) => setEditing({ ...editing, dueAt: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Situação</Label>
                  <Select
                    value={editing.status ?? "planned"}
                    onValueChange={(v) => setEditing({ ...editing, status: v as CareerItem["status"] })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(CAREER_STATUS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>PDI ligado</Label>
                  <Select
                    value={editing.pdiId ?? "none"}
                    onValueChange={(v) => setEditing({ ...editing, pdiId: v === "none" ? null : v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {pdis.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Como chegar lá</Label>
                <Textarea
                  rows={3}
                  value={editing.description ?? ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder="Competências, experiências e apoio que você precisa"
                />
              </div>
              {pdis.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Você ainda não tem PDI. <Link to="/app/pdis" search={{ subjectUserId: undefined, status: undefined }} className="underline">Criar um PDI</Link>
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button
              disabled={save.isPending || !(editing?.title ?? "").trim()}
              onClick={() => editing && save.mutate(editing)}
            >
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Detalhe da evolução de um líder para a empresa (só números e tendências). */
export function LeaderGrowthSheet({
  orgId,
  leader,
  onClose,
}: {
  orgId: string;
  leader: { userId: string; name: string } | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!leader} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Evolução · {leader?.name}</SheetTitle>
        </SheetHeader>
        {leader && <LeaderGrowth orgId={orgId} userId={leader.userId} />}
      </SheetContent>
    </Sheet>
  );
}

function LeaderGrowth({ orgId, userId }: { orgId: string; userId: string }) {
  const q = useQuery({
    queryKey: ["growth", "leader", orgId, userId],
    queryFn: () => api<Growth>(`/organization/${orgId}/growth/leaders/${userId}`),
  });
  if (q.isLoading)
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (q.error) return <p className="mt-4 text-sm text-destructive">{(q.error as Error).message}</p>;
  if (!q.data) return null;
  return (
    <div className="mt-4">
      <GrowthView data={q.data} orgId={orgId} intimate={false} />
    </div>
  );
}
