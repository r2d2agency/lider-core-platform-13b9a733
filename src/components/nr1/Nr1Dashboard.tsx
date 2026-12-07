import { plural } from "@/lib/plural";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Clock,
  Inbox,
  Lightbulb,
  Siren,
  Timer,
  UsersRound,
} from "lucide-react";
import { api } from "@/lib/api";
import { MetricCard, SectionHeader } from "@/components/ui/metric-card";
import {
  OPEN_STATUSES,
  STATUS_META,
  ageLabel,
  fmtDate,
  useCaseStats,
  useCases,
  useCommittee,
  type CaseStatus,
  type CommitteeRole,
} from "@/lib/nr1-cases";
import { cn } from "@/lib/utils";

type Overview = {
  surveys: Array<{ id: string; title: string; status: "open" | "closed"; createdAt: string; closedAt: string | null; _count: { responses: number }; resultAvailable: boolean }>;
  actions: Array<{ id: string; situation: string; status: string; dueDate: string | null }>;
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Painel da NR-1 para o comitê. `base` decide para onde os atalhos levam
 * (portal: /company/nr1, app: /app/comite-nr1).
 */
export type Nr1Tab = "painel" | "denuncias" | "diagnostico" | "riscos" | "comite" | "canal" | "relatorio";

export function Nr1Dashboard({ orgId, role, go }: { orgId: string; role: CommitteeRole; go: (tab: Nr1Tab, caseId?: string) => void }) {
  const links = { cases: "denuncias", committee: "comite", risks: "riscos", surveys: "diagnostico", channel: "canal" } as const;
  const stats = useCaseStats(orgId);
  const canSeeCases = role !== "observer";
  const cases = useCases(orgId, canSeeCases);
  const committee = useCommittee(orgId);
  const overview = useQuery({
    queryKey: ["nr1", "overview", orgId],
    queryFn: () => api<Overview>(`/organization/${orgId}/nr1/overview`),
    retry: false,
  });

  const s = stats.data;
  const ov = overview.data;
  const now = Date.now();
  const openActions = ov?.actions ?? [];
  const lateActions = openActions.filter((a) => a.dueDate && new Date(a.dueDate).getTime() < now);
  const lastSurvey = ov?.surveys?.[0];
  const surveyAgeDays = lastSurvey ? Math.floor((now - new Date(lastSurvey.createdAt).getTime()) / 86_400_000) : null;
  const committeeSize = (committee.data?.native.length ?? 0) + (committee.data?.members.length ?? 0);
  const hasNonExecMembers = (committee.data?.members.length ?? 0) > 0;

  const attention = (cases.data ?? [])
    .filter((c) => (OPEN_STATUSES as string[]).includes(c.status) && (c.urgent || c.ackOverdue || c.overdue || !c.assigneeUserId))
    .slice(0, 6);

  // Análise e sugestões a partir dos dados reais.
  const checks: Array<{ ok: boolean; title: string; hint: string; to?: Nr1Tab }> = [
    {
      ok: hasNonExecMembers,
      title: "Comitê com mais gente além de dono e RH",
      hint: hasNonExecMembers ? `${committeeSize} pessoas no comitê.` : "Inclua gerentes ou líderes de áreas diferentes como apuradores — evita que tudo dependa de uma pessoa e reduz conflito de interesse.",
      to: links.committee,
    },
    {
      ok: !!s && s.ackOverdue === 0,
      title: "Toda denúncia com recebimento confirmado no prazo",
      hint: s?.ackOverdue ? `${plural(s.ackOverdue, "denúncia", "denúncias")} sem confirmação vencida. Quem denunciou ainda não sabe que foi ouvido.` : "Nenhuma confirmação atrasada.",
      to: links.cases,
    },
    {
      ok: !!s && s.overdue === 0,
      title: "Apurações dentro do prazo",
      hint: s?.overdue ? `${plural(s.overdue, "caso passou", "casos passaram")} do prazo de conclusão.` : "Nenhuma apuração atrasada.",
      to: links.cases,
    },
    {
      ok: surveyAgeDays != null && surveyAgeDays <= 365,
      title: "Diagnóstico psicossocial nos últimos 12 meses",
      hint: surveyAgeDays == null ? "Nenhuma rodada de diagnóstico ainda. A NR-1 pede identificação e avaliação periódica dos riscos." : surveyAgeDays > 365 ? `Última rodada há ${surveyAgeDays} dias. Programe uma nova.` : `Última rodada há ${surveyAgeDays} dias.`,
      to: links.surveys,
    },
    {
      ok: openActions.length > 0 && lateActions.length === 0,
      title: "Plano de ação ativo e em dia",
      hint: openActions.length === 0 ? "Nenhuma ação aberta no plano de riscos. Transforme resultados do diagnóstico e aprendizados das denúncias em ações." : lateActions.length ? `${plural(lateActions.length, "ação atrasada", "ações atrasadas")}.` : `${plural(openActions.length, "ação em andamento", "ações em andamento")}, nenhuma atrasada.`,
      to: links.risks,
    },
    {
      ok: (s?.total ?? 0) > 0 || (ov?.surveys.length ?? 0) > 0,
      title: "Canal divulgado para as equipes",
      hint: (s?.total ?? 0) > 0 ? "O canal já recebeu relatos." : "Nenhum relato até agora. Pode ser ótimo — ou sinal de que ninguém conhece o canal. Imprima o cartaz e divulgue.",
      to: links.channel,
    },
  ];
  const score = checks.filter((c) => c.ok).length;

  const monthly = (s?.monthly ?? []).map((m) => ({ ...m, label: MONTHS[Number(m.month.slice(5)) - 1] }));
  const statusTotal = s ? Object.values(s.byStatus).reduce((a, b) => a + b, 0) : 0;
  const maxCat = Math.max(1, ...(s?.byCategory ?? []).map((c) => c.value));
  const maxArea = Math.max(1, ...(s?.byArea ?? []).map((c) => c.value));

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard eyebrow="Denúncias em aberto" value={s?.open ?? 0} icon={<Inbox className="h-4 w-4" />} hint={`${s?.last30 ?? 0} nos últimos 30 dias · ${s?.total ?? 0} no total`} highlight={(s?.open ?? 0) > 0} />
        <MetricCard
          eyebrow="Fora do prazo"
          value={(s?.overdue ?? 0) + (s?.ackOverdue ?? 0)}
          tone={(s?.overdue ?? 0) + (s?.ackOverdue ?? 0) > 0 ? "bad" : "good"}
          icon={<Clock className="h-4 w-4" />}
          hint={`${s?.ackOverdue ?? 0} sem confirmação · ${s?.overdue ?? 0} apuração atrasada`}
          delay={0.05}
        />
        <MetricCard eyebrow="Urgentes em aberto" value={s?.urgentOpen ?? 0} tone={(s?.urgentOpen ?? 0) > 0 ? "bad" : "default"} icon={<Siren className="h-4 w-4" />} hint="Relatos com risco imediato" delay={0.1} />
        <MetricCard
          eyebrow="Tempo médio"
          value={s?.avgDaysToConclude != null ? s.avgDaysToConclude : "—"}
          suffix={s?.avgDaysToConclude != null ? "dias p/ concluir" : undefined}
          icon={<Timer className="h-4 w-4" />}
          hint={s?.avgDaysToAck != null ? `${s.avgDaysToAck} dias para confirmar o recebimento` : "Sem casos concluídos ainda"}
          delay={0.15}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="card-elevated p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="eyebrow">Últimos 12 meses</div>
              <div className="mt-1 font-display text-xl">Denúncias recebidas × concluídas</div>
            </div>
          </div>
          <div className="mt-4 h-64">
            <ResponsiveContainer>
              <BarChart data={monthly} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} opacity={0.5} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <Tooltip
                  cursor={{ fill: "var(--secondary)", opacity: 0.5 }}
                  contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="received" name="Recebidas" fill="var(--accent)" radius={[6, 6, 0, 0]} barSize={14} />
                <Bar dataKey="concluded" name="Concluídas" fill="var(--success)" radius={[6, 6, 0, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-elevated p-5 lg:col-span-2">
          <div className="eyebrow">Onde estão os casos</div>
          <div className="mt-1 font-display text-xl">Status</div>
          {statusTotal === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">Nenhuma denúncia registrada.</p>
          ) : (
            <>
              <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-secondary">
                {(Object.keys(STATUS_META) as CaseStatus[]).map((k) =>
                  s!.byStatus[k] ? <div key={k} className={STATUS_META[k].dot} style={{ width: `${(s!.byStatus[k] / statusTotal) * 100}%` }} title={STATUS_META[k].label} /> : null,
                )}
              </div>
              <ul className="mt-4 space-y-2">
                {(Object.keys(STATUS_META) as CaseStatus[]).map((k) => (
                  <li key={k} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", STATUS_META[k].dot)} /> {STATUS_META[k].label}</span>
                    <span className="metric-number">{s!.byStatus[k] ?? 0}</span>
                  </li>
                ))}
              </ul>
              {s!.byOutcome.length > 0 && (
                <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                  Pareceres: {s!.byOutcome.map((o) => `${o.label} ${o.value}`).join(" · ")}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <HBars title="Por tipo de denúncia" eyebrow="Categorias" data={s?.byCategory ?? []} max={maxCat} />
        <HBars title="Por unidade / área" eyebrow="Onde acontece" data={s?.byArea ?? []} max={maxArea} />
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="card-elevated p-5 lg:col-span-3">
          <SectionHeader eyebrow="Análise do comitê" title={`Saúde da NR-1 · ${score}/${checks.length}`} description="O que já está bom e o que sugerimos fazer agora." />
          <ul className="mt-4 space-y-2.5">
            {checks.map((c) => (
              <li key={c.title} className={cn("flex items-start gap-3 rounded-xl border p-3", c.ok ? "border-emerald-500/20 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5")}>
                {c.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{c.title}</div>
                  <div className="text-xs text-muted-foreground">{c.hint}</div>
                </div>
                {!c.ok && c.to && (
                  <button onClick={() => go(c.to!)} className="shrink-0 text-xs font-medium text-primary hover:underline">
                    Resolver
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-5 lg:col-span-2">
          {canSeeCases && (
            <div className="card-elevated p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-rose-600" /> Precisa de atenção</div>
                <button onClick={() => go(links.cases)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Ver casos <ArrowRight className="h-3 w-3" /></button>
              </div>
              {attention.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nada pendente. 👏</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {attention.map((c) => (
                    <li key={c.id}>
                      <button onClick={() => go("denuncias", c.id)} className="block w-full rounded-lg border border-border p-2.5 text-left hover:border-foreground/30">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold">{c.protocol}</span>
                          <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", STATUS_META[c.status].cls)}>{STATUS_META[c.status].label}</span>
                          <span className="ml-auto text-muted-foreground">{ageLabel(c.createdAt)}</span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {[c.urgent && "urgente", c.ackOverdue && "recebimento atrasado", c.overdue && "apuração atrasada", !c.assigneeUserId && "sem responsável"].filter(Boolean).join(" · ")}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="card-elevated p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-medium"><ClipboardCheck className="h-4 w-4 text-primary" /> Plano de ação</div>
              <button onClick={() => go(links.risks)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Abrir <ArrowRight className="h-3 w-3" /></button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-secondary/60 p-2"><div className="metric-number text-2xl">{openActions.length}</div><div className="text-[11px] text-muted-foreground">em aberto</div></div>
              <div className="rounded-lg bg-secondary/60 p-2"><div className={cn("metric-number text-2xl", lateActions.length && "text-destructive")}>{lateActions.length}</div><div className="text-[11px] text-muted-foreground">atrasadas</div></div>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs">
              {openActions.slice(0, 4).map((a) => (
                <li key={a.id} className="flex justify-between gap-2">
                  <span className="truncate">{a.situation}</span>
                  <span className={cn("shrink-0 text-muted-foreground", a.dueDate && new Date(a.dueDate).getTime() < now && "text-destructive")}>{fmtDate(a.dueDate)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card-elevated p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-medium"><CircleDashed className="h-4 w-4 text-primary" /> Diagnóstico</div>
              <button onClick={() => go(links.surveys)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Abrir <ArrowRight className="h-3 w-3" /></button>
            </div>
            {lastSurvey ? (
              <div className="mt-2 text-sm">
                {lastSurvey.title}
                <div className="text-xs text-muted-foreground">
                  {lastSurvey.status === "open" ? "Aberta" : "Encerrada"} · {lastSurvey._count.responses} respostas · {fmtDate(lastSurvey.createdAt)}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Nenhuma rodada criada.</p>
            )}
            <div className="mt-2 text-xs text-muted-foreground">{plural(ov?.surveys.length ?? 0, "rodada", "rodadas")} no total</div>
          </div>

          <div className="card-elevated flex items-center justify-between p-5">
            <div className="flex items-center gap-2 text-sm"><UsersRound className="h-4 w-4 text-primary" /> {plural(committeeSize, "pessoa", "pessoas")} no comitê</div>
            <button onClick={() => go(links.committee)} className="text-xs text-primary hover:underline">Ver comitê</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function HBars({ title, eyebrow, data, max }: { title: string; eyebrow: string; data: Array<{ label: string; value: number }>; max: number }) {
  return (
    <div className="card-elevated p-5">
      <div className="eyebrow">{eyebrow}</div>
      <div className="mt-1 font-display text-xl">{title}</div>
      {data.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">Sem dados ainda.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {data.slice(0, 8).map((d) => (
            <li key={d.label}>
              <div className="flex items-center justify-between text-xs">
                <span>{d.label}</span>
                <span className="metric-number text-sm">{d.value}</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-secondary">
                <div className="h-full rounded-full bg-accent-gradient transition-[width] duration-700" style={{ width: `${(d.value / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
