import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Circle,
  Heart,
  KeyRound,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  UserX,
  Users,
  Wifi,
  ClipboardList,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCurrentOrg } from "@/lib/use-current-org";
import { EvolutionSummaryPanel } from "@/components/growth/evolution";
import { api } from "@/lib/api";
import { MetricCard, SectionHeader } from "@/components/ui/metric-card";
import { useCompanyProfile } from "@/lib/company-profile";
import { ACCESS_META, ROLE_LABEL, accessStatus, lastSeenLabel, pct, useCompanyUsage } from "@/lib/company-usage";

export const Route = createFileRoute("/_authenticated/company/")({
  component: CompanyDashboard,
  head: () => ({ meta: [{ title: "Painel · Portal da Empresa" }] }),
});

type Kpis = {
  members: number;
  leaders: number;
  branches: number;
  areas: number;
  teams: number;
  activeLicenses: number;
};

type BriefingCurrent = { briefing: { status: "draft" | "published" | "ratified"; goals: unknown[] } | null };

type Dashboard = {
  rituals: Array<{ week: string; oneOnOnes: number; feedbacks: number; pdis: number }>;
  oneOnOnes30d: { planned: number; done: number; canceled: number; upcoming: number };
  people: Array<{ month: string; joined: number; left: number; total: number }>;
  byRole: Record<string, number>;
  turnover12m: number;
  cycle: {
    name: string;
    startAt: string;
    endAt: string;
    status: string;
    elapsed: number | null;
    goals: number;
    goalsByStatus: Record<string, number>;
    avgProgress: number | null;
    topGoals: Array<{ title: string; status: string; progress: number | null }>;
  } | null;
  nr1: { active: boolean; openCases: number };
};

const GOAL_STATUS: Record<string, { label: string; color: string }> = {
  on_track: { label: "No ritmo", color: "var(--chart-2)" },
  at_risk: { label: "Em risco", color: "var(--chart-1)" },
  off_track: { label: "Fora do ritmo", color: "var(--chart-3)" },
  done: { label: "Concluídas", color: "var(--chart-4)" },
  dropped: { label: "Canceladas", color: "var(--chart-5)" },
};
const ROLE_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-4)", "var(--chart-3)", "var(--chart-5)"];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = (k: string) => MONTHS[Number(k.slice(5, 7)) - 1] ?? k;
const weekLabel = (k: string) => `${k.slice(8, 10)}/${k.slice(5, 7)}`;
const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    color: "var(--popover-foreground)",
    fontSize: 12,
    boxShadow: "0 10px 30px -10px rgb(0 0 0 / 0.25)",
  },
  labelStyle: { color: "var(--muted-foreground)", marginBottom: 4 },
  itemStyle: { color: "var(--popover-foreground)" },
  cursor: { fill: "var(--secondary)", opacity: 0.5 },
};

function CompanyDashboard() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const kpis = useQuery({
    queryKey: ["company", "kpis", orgId],
    queryFn: () => api<Kpis>(`/companies/${orgId}/kpis`),
    enabled: !!orgId,
  });
  const dash = useQuery({
    queryKey: ["company", "dashboard", orgId],
    queryFn: () => api<Dashboard>(`/companies/${orgId}/dashboard`),
    enabled: !!orgId,
    retry: false,
  });
  const goals = useQuery({
    queryKey: ["company", "corporate-briefing", orgId, null],
    queryFn: () => api<BriefingCurrent>(`/organization/${orgId}/corporate-briefings/current`),
    enabled: !!orgId,
    retry: false,
  });
  const usage = useCompanyUsage();
  const profile = useCompanyProfile();

  if (!org) return null;
  const k = kpis.data;
  const d = dash.data;
  const u = usage.data;
  const s = u?.summary;

  const attention = (u?.people ?? [])
    .filter((p) => p.role === "leader" && (p.daysInactive == null || p.daysInactive >= 7))
    .slice(0, 6);

  const briefingStatus = goals.data?.briefing?.status;
  const hasCulture = !!(profile.data?.mission || profile.data?.vision || (profile.data?.cultureValues?.length ?? 0) > 0);
  const setup = [
    { done: hasCulture, label: "Cultura definida", hint: "Missão, visão e valores", to: "/company/culture" },
    { done: (k?.areas ?? 0) > 0, label: "Estrutura criada", hint: "Filiais, áreas e equipes", to: "/company/admin" },
    { done: (k?.leaders ?? 0) > 0, label: "Líderes com acesso", hint: "Acesso ao app liberado", to: "/company/leaders" },
    {
      done: briefingStatus === "published" || briefingStatus === "ratified",
      label: "Metas publicadas",
      hint: "Metas do ciclo para os líderes",
      to: "/company/goals",
    },
  ];
  const setupDone = setup.filter((x) => x.done).length;

  const adoption = pct(s?.active7d ?? 0, s?.total ?? 0);
  const leaderAdoption = pct(s?.leadersActive7d ?? 0, s?.leaders ?? 0);
  const oo = d?.oneOnOnes30d;
  const ooRate = oo && oo.planned ? Math.round((oo.done / oo.planned) * 100) : null;
  const rituals = (d?.rituals ?? []).map((r) => ({ ...r, label: weekLabel(r.week), total: r.oneOnOnes + r.feedbacks + r.pdis }));
  const ritualsTotal = rituals.reduce((a, r) => a + r.total, 0);
  const people = (d?.people ?? []).map((p) => ({ ...p, label: monthLabel(p.month) }));
  const headcount = people.length ? people[people.length - 1].total : k?.members ?? 0;
  const turnoverRate = headcount ? Math.round(((d?.turnover12m ?? 0) / headcount) * 1000) / 10 : 0;
  const roles = Object.entries(d?.byRole ?? {})
    .filter(([, v]) => v > 0)
    .map(([role, value], i) => ({ name: ROLE_LABEL[role] ?? role, value, color: ROLE_COLORS[i % ROLE_COLORS.length] }))
    .sort((a, b) => b.value - a.value);
  const accessMix = s
    ? [
        { name: "Ativos em 7 dias", value: s.active7d, color: "var(--chart-2)" },
        { name: "7 a 30 dias sem uso", value: s.inactive7to30, color: "var(--chart-1)" },
        { name: "30+ dias sem uso", value: s.inactive30plus, color: "var(--chart-3)" },
        { name: "Nunca acessou", value: s.neverAccessed, color: "var(--chart-5)" },
      ].filter((x) => x.value > 0)
    : [];
  const areas = (u?.byArea ?? []).slice(0, 8).map((a) => ({ area: a.area, pct: pct(a.active7d, a.total), label: `${a.active7d}/${a.total}` }));
  const cycle = d?.cycle;
  const goalMix = cycle
    ? Object.entries(cycle.goalsByStatus)
        .filter(([, v]) => v > 0)
        .map(([st, v]) => ({ name: GOAL_STATUS[st]?.label ?? st, value: v, color: GOAL_STATUS[st]?.color ?? "var(--chart-5)" }))
    : [];
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-sm md:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-[color-mix(in_oklch,var(--chart-2)_18%,transparent)] blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background/70 px-3 py-1 text-[11px] font-medium text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" /> <span className="capitalize">{today}</span>
            </div>
            <h1 className="mt-4 font-display text-3xl leading-tight md:text-4xl">{org.name}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Plano {org.plan} · {statusLabel(profile.data?.status)} · {k?.members ?? 0} pessoas em {k?.teams ?? 0} equipes
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <HeroStat label="Online agora" value={s?.onlineNow ?? 0} dot />
              <HeroStat label="Rituais em 12 sem." value={ritualsTotal} />
              <HeroStat label="1:1s agendados" value={oo?.upcoming ?? 0} />
              <HeroStat label="Turnover 12 meses" value={`${turnoverRate}%`} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Ring label="Adoção geral" sub="pessoas ativas em 7 dias" value={adoption} color="var(--primary)" />
            <Ring label="Líderes ativos" sub={`${s?.leadersActive7d ?? 0} de ${s?.leaders ?? 0} em 7 dias`} value={leaderAdoption} color="var(--chart-2)" />
            <Ring label="1:1s realizados" sub="do que estava marcado em 30 dias" value={ooRate ?? 0} empty={ooRate == null} color="var(--chart-4)" />
            <Ring
              label="Progresso das metas"
              sub={cycle ? `${cycle.goals} metas · ${Math.round((cycle.elapsed ?? 0) * 100)}% do prazo` : "sem ciclo ativo"}
              value={cycle?.avgProgress != null ? Math.round(cycle.avgProgress * 100) : 0}
              empty={cycle?.avgProgress == null}
              color="var(--chart-1)"
            />
          </div>
        </div>
      </section>

      {/* Implantação */}
      {setupDone < setup.length && (
        <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <div className="eyebrow">Implantação</div>
              <h2 className="mt-1 font-display text-xl">Deixe a empresa pronta para os líderes</h2>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden h-2 w-32 overflow-hidden rounded-full bg-secondary sm:block">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(setupDone / setup.length) * 100}%` }} />
              </div>
              <span className="text-sm tabular-nums text-muted-foreground">
                {setupDone}/{setup.length}
              </span>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {setup.map((step) => (
              <Link
                key={step.label}
                to={step.to}
                className={`flex items-start gap-3 rounded-xl border p-3 transition hover:border-primary/40 ${
                  step.done ? "border-emerald-500/20 bg-emerald-500/5" : "border-border bg-background"
                }`}
              >
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <div>
                  <div className="text-sm font-medium">{step.label}</div>
                  <div className="text-xs text-muted-foreground">{step.hint}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Uso do app */}
      <section className="space-y-4">
        <SectionHeader
          eyebrow="Uso do app"
          title="Quem está usando"
          description="Acesso dos líderes e colaboradores vinculados à empresa."
          right={<SectionLink to="/company/access" label="Ver todos os acessos" />}
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard eyebrow="Online agora" value={s?.onlineNow ?? 0} icon={<Wifi className="h-4 w-4" />} tone="good" hint="Ativos nos últimos 15 min" />
          <MetricCard
            eyebrow="Ativos em 7 dias"
            value={adoption}
            suffix="%"
            icon={<Activity className="h-4 w-4" />}
            hint={`${s?.active7d ?? 0} de ${s?.total ?? 0} pessoas · ${s?.activeToday ?? 0} hoje`}
            highlight
            delay={0.05}
          />
          <MetricCard
            eyebrow="30+ dias sem uso"
            value={s?.inactive30plus ?? 0}
            icon={<UserX className="h-4 w-4" />}
            tone={(s?.inactive30plus ?? 0) > 0 ? "bad" : "default"}
            hint={`${s?.inactive7to30 ?? 0} entre 7 e 30 dias`}
            delay={0.1}
          />
          <MetricCard
            eyebrow="Nunca acessaram"
            value={s?.neverAccessed ?? 0}
            icon={<KeyRound className="h-4 w-4" />}
            tone={(s?.neverAccessed ?? 0) > 0 ? "warn" : "default"}
            hint="Acesso liberado sem primeiro login"
            delay={0.15}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Situação dos acessos" icon={Users}>
            {accessMix.length === 0 ? (
              <Empty loading={usage.isLoading} text="Sem pessoas vinculadas ainda." />
            ) : (
              <Donut data={accessMix} center={`${adoption}%`} centerSub="ativos" />
            )}
          </Panel>
          <Panel title="Adoção por área" sub="Pessoas ativas nos últimos 7 dias" icon={Building2} className="lg:col-span-2">
            {areas.length === 0 ? (
              <Empty loading={usage.isLoading} text="Sem pessoas vinculadas ainda." />
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, areas.length * 36)}>
                <BarChart data={areas} layout="vertical" margin={{ left: 0, right: 40, top: 4, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis type="number" domain={[0, 100]} {...axis} tickFormatter={(v) => `${v}%`} />
                  <YAxis type="category" dataKey="area" width={120} {...axis} />
                  <Tooltip {...tooltipStyle} formatter={(v, _n, p) => [`${v}% (${(p as { payload: { label: string } }).payload.label})`, "Ativos"]} />
                  <Bar
                    dataKey="pct"
                    radius={[0, 8, 8, 0]}
                    barSize={16}
                    label={{ position: "right", fontSize: 11, fill: "var(--muted-foreground)", formatter: (v: unknown) => `${v}%` }}
                  >
                    {areas.map((a) => (
                      <Cell key={a.area} fill={a.pct >= 70 ? "var(--chart-2)" : a.pct >= 40 ? "var(--chart-1)" : "var(--chart-3)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>
        </div>
      </section>

      {/* Ritmo de liderança */}
      <section className="space-y-4">
        <SectionHeader
          eyebrow="Ritmo de liderança"
          title="Rituais dos líderes"
          description="Contagem de 1:1s, feedbacks e PDIs feitos no app. A empresa vê só os números — o conteúdo é privado."
          right={<SectionLink to="/company/rituals" label="Ver ritmos" />}
        />
        {orgId && <RitualComplianceStrip orgId={orgId} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            eyebrow="1:1s em 30 dias"
            value={u?.leadership30d.oneOnOnes ?? 0}
            icon={<Users className="h-4 w-4" />}
            hint={oo ? `${oo.canceled} cancelados · ${oo.upcoming} agendados` : undefined}
          />
          <MetricCard eyebrow="Feedbacks" value={u?.leadership30d.feedbacks ?? 0} icon={<MessageSquare className="h-4 w-4" />} hint="Últimos 30 dias" delay={0.05} />
          <MetricCard eyebrow="PDIs criados" value={u?.leadership30d.pdis ?? 0} icon={<ClipboardList className="h-4 w-4" />} hint="Últimos 30 dias" delay={0.1} />
          <MetricCard
            eyebrow="Líderes sem rituais"
            value={u?.leadership30d.leadersWithoutRituals ?? 0}
            suffix={s ? `de ${s.leaders}` : undefined}
            tone={(u?.leadership30d.leadersWithoutRituals ?? 0) > 0 ? "warn" : "good"}
            icon={<AlertTriangle className="h-4 w-4" />}
            hint="Nenhum 1:1, feedback ou PDI em 30 dias"
            delay={0.15}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel
            title="Rituais por semana"
            sub="Últimas 12 semanas"
            icon={CalendarCheck}
            className="lg:col-span-2"
            legend={[
              ["1:1s", "var(--chart-4)"],
              ["Feedbacks", "var(--chart-2)"],
              ["PDIs", "var(--chart-1)"],
            ]}
          >
            {ritualsTotal === 0 ? (
              <Empty loading={dash.isLoading} text="Nenhum ritual registrado nas últimas 12 semanas." />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={rituals} margin={{ left: -18, right: 4, top: 8 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" {...axis} />
                  <YAxis allowDecimals={false} {...axis} />
                  <Tooltip {...tooltipStyle} />
                  <Bar dataKey="oneOnOnes" name="1:1s" stackId="r" fill="var(--chart-4)" />
                  <Bar dataKey="feedbacks" name="Feedbacks" stackId="r" fill="var(--chart-2)" />
                  <Bar dataKey="pdis" name="PDIs" stackId="r" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>
          <Panel title="Líderes que precisam de atenção" sub="Sem usar o app há 7+ dias" icon={AlertTriangle}>
            {attention.length === 0 ? (
              <Empty loading={usage.isLoading} text="Todos os líderes usaram o app nos últimos 7 dias." />
            ) : (
              <ul className="divide-y divide-border">
                {attention.map((p) => {
                  const st = accessStatus(p);
                  const name = p.fullName ?? p.email;
                  return (
                    <li key={p.membershipId} className="flex items-center gap-3 py-2.5">
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">
                        {name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {[p.area, p.team].filter(Boolean).join(" · ") || ROLE_LABEL[p.role]}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${ACCESS_META[st].cls}`}>
                        {lastSeenLabel(p.lastSeenAt)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </section>

      {/* Evolução dos líderes */}
      {orgId && (
        <section className="space-y-4">
          <SectionHeader
            eyebrow="Evolução"
            title="Evolução dos líderes"
            description="Radar Hard · Soft · Heart a cada reavaliação e score de liderança mês a mês. Só números, sem perfil."
            right={<SectionLink to="/company/evolution" label="Ver painel de evolução" />}
          />
          <EvolutionSummaryPanel orgId={orgId} />
        </section>
      )}

      {/* Pessoas e metas */}
      <section className="space-y-4">
        <SectionHeader eyebrow="Pessoas e resultados" title="Equipe e metas do ciclo" right={<SectionLink to="/company/goals" label="Ver metas" />} />
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel
            title="Pessoas na empresa"
            sub="Total, entradas e saídas nos últimos 12 meses"
            icon={TrendingUp}
            className="lg:col-span-2"
            legend={[
              ["Total", "var(--primary)"],
              ["Entradas", "var(--chart-2)"],
              ["Saídas", "var(--chart-3)"],
            ]}
          >
            {people.length === 0 ? (
              <Empty loading={dash.isLoading} text="Sem dados de pessoas ainda." />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <ComposedChart data={people} margin={{ left: -18, right: 4, top: 8 }}>
                  <defs>
                    <linearGradient id="companyPeopleFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" {...axis} />
                  <YAxis allowDecimals={false} {...axis} />
                  <Tooltip {...tooltipStyle} />
                  <Area type="monotone" dataKey="total" name="Total" stroke="var(--primary)" strokeWidth={2} fill="url(#companyPeopleFill)" />
                  <Bar dataKey="joined" name="Entradas" fill="var(--chart-2)" barSize={10} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="left" name="Saídas" fill="var(--chart-3)" barSize={10} radius={[4, 4, 0, 0]} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </Panel>
          <Panel title="Pessoas por papel" sub="Vínculos ativos" icon={Users}>
            {roles.length === 0 ? (
              <Empty loading={dash.isLoading} text="Sem pessoas vinculadas ainda." />
            ) : (
              <Donut data={roles} center={String(roles.reduce((a, r) => a + r.value, 0))} centerSub="pessoas" />
            )}
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title={cycle ? cycle.name : "Ciclo de metas"} sub={cycle ? `${fmtDate(cycle.startAt)} – ${fmtDate(cycle.endAt)}` : undefined} icon={Target}>
            {!cycle || goalMix.length === 0 ? (
              <Empty loading={dash.isLoading} text={cycle ? "O ciclo ainda não tem metas." : "Nenhum ciclo ativo ou em planejamento."} />
            ) : (
              <Donut data={goalMix} center={String(cycle.goals)} centerSub="metas" />
            )}
          </Panel>
          <Panel
            title="Progresso das metas"
            sub={cycle ? `A linha marca quanto do prazo já passou (${Math.round((cycle.elapsed ?? 0) * 100)}%)` : undefined}
            icon={Activity}
            className="lg:col-span-2"
          >
            {!cycle || cycle.topGoals.length === 0 ? (
              <Empty loading={dash.isLoading} text="Publique as metas do ciclo para acompanhar aqui." />
            ) : (
              <ul className="space-y-4">
                {cycle.topGoals.map((g, i) => {
                  const p = g.progress == null ? null : Math.round(g.progress * 100);
                  const meta = GOAL_STATUS[g.status];
                  return (
                    <li key={i}>
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                        <span className="truncate">{g.title}</span>
                        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full" style={{ background: meta?.color }} /> {meta?.label ?? g.status}
                          </span>
                          <span className="w-9 text-right font-medium tabular-nums text-foreground">{p == null ? "—" : `${p}%`}</span>
                        </span>
                      </div>
                      <div className="relative h-2 overflow-hidden rounded-full bg-secondary">
                        <div className="h-full rounded-full transition-all" style={{ width: `${p ?? 0}%`, background: meta?.color ?? "var(--primary)" }} />
                        {cycle.elapsed != null && (
                          <div className="absolute top-0 h-full w-0.5 bg-foreground/40" style={{ left: `${cycle.elapsed * 100}%` }} title="Prazo decorrido" />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </section>

      {/* Organização */}
      <section className="space-y-4">
        <SectionHeader eyebrow="Organização" title="Estrutura e módulos" right={<SectionLink to="/company/org-chart" label="Ver organograma" />} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <MiniStat label="Pessoas" value={k?.members ?? 0} />
          <MiniStat label="Líderes" value={k?.leaders ?? 0} />
          <MiniStat label="Filiais" value={k?.branches ?? 0} />
          <MiniStat label="Áreas" value={k?.areas ?? 0} />
          <MiniStat label="Equipes" value={k?.teams ?? 0} />
          <MiniStat label="Licenças ativas" value={k?.activeLicenses ?? 0} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <StatusTile
            icon={Target}
            label="Metas do ciclo"
            value={
              briefingStatus === "ratified" ? "Oficiais" : briefingStatus === "published" ? "Publicadas" : briefingStatus === "draft" ? "Em rascunho" : "Não definidas"
            }
            tone={briefingStatus === "ratified" || briefingStatus === "published" ? "ok" : "warn"}
            to="/company/goals"
          />
          <StatusTile
            icon={Heart}
            label="Cultura"
            value={hasCulture ? `${profile.data?.cultureValues.length ?? 0} valores definidos` : "Não definida"}
            tone={hasCulture ? "ok" : "warn"}
            to="/company/culture"
          />
          <StatusTile
            icon={ShieldAlert}
            label="NR-1"
            value={d?.nr1.active ? (d.nr1.openCases > 0 ? `${plural(d.nr1.openCases, "denúncia", "denúncias")} em aberto` : "Ativa · sem denúncias abertas") : "Não ativada"}
            tone={d?.nr1.active ? (d.nr1.openCases > 0 ? "warn" : "ok") : "muted"}
            to="/company/nr1"
          />
        </div>
      </section>
    </div>
  );
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

function HeroStat({ label, value, dot }: { label: string; value: number | string; dot?: boolean }) {
  return (
    <div className="rounded-2xl border border-border bg-background/60 px-3 py-2.5 backdrop-blur">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {dot && (
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
        )}
        {label}
      </div>
      <div className="mt-0.5 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Ring({ label, sub, value, color, empty }: { label: string; sub: string; value: number; color: string; empty?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-background/60 p-3 backdrop-blur">
      <div className="relative h-16 w-16 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart innerRadius="74%" outerRadius="100%" data={[{ v: empty ? 0 : value }]} startAngle={90} endAngle={-270}>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar dataKey="v" cornerRadius={10} fill={color} background={{ fill: "var(--secondary)" }} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 grid place-items-center text-sm font-semibold tabular-nums">{empty ? "—" : `${value}%`}</div>
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium leading-tight">{label}</div>
        <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{sub}</div>
      </div>
    </div>
  );
}

function Panel({
  title,
  sub,
  icon: Icon,
  className = "",
  legend,
  children,
}: {
  title: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  className?: string;
  legend?: Array<[string, string]>;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-3xl border border-border bg-card p-5 shadow-sm ${className}`}>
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

function Donut({ data, center, centerSub }: { data: Array<{ name: string; value: number; color: string }>; center: string; centerSub: string }) {
  const total = data.reduce((a, x) => a + x.value, 0);
  return (
    <div>
      <div className="relative mx-auto h-44 w-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none" cornerRadius={4}>
              {data.map((x) => (
                <Cell key={x.name} fill={x.color} />
              ))}
            </Pie>
            <Tooltip {...tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-2xl font-semibold tabular-nums">{center}</div>
            <div className="text-[11px] text-muted-foreground">{centerSub}</div>
          </div>
        </div>
      </div>
      <ul className="mt-4 space-y-1.5 text-xs">
        {data.map((x) => (
          <li key={x.name} className="flex items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-2 truncate">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: x.color }} /> {x.name}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {x.value} · {total ? Math.round((x.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3 shadow-sm">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Empty({ loading, text }: { loading?: boolean; text: string }) {
  return <div className="grid min-h-[140px] place-items-center text-center text-sm text-muted-foreground">{loading ? "Carregando…" : text}</div>;
}

function statusLabel(status?: string) {
  if (status === "active") return "Ativa";
  if (status === "trial") return "Em implantação";
  if (status === "suspended") return "Suspensa";
  if (status === "canceled") return "Cancelada";
  return status ?? "—";
}

/** Cumprimento dos rituais exigidos pela empresa (últimas 4 semanas). */
function RitualComplianceStrip({ orgId }: { orgId: string }) {
  const q = useQuery({
    queryKey: ["ritual-policies", "compliance", orgId, 4],
    queryFn: () =>
      api<{ summary: { policies: number; pct: number | null; onTrack: number; behind: number; missingRituals: number; done: number; missed: number } }>(
        `/organization/${orgId}/ritual-policies/compliance?weeks=4`,
      ),
    staleTime: 5 * 60_000,
  });
  const s = q.data?.summary;
  if (!s) return null;
  if (s.policies === 0) {
    return (
      <Link
        to="/company/rituals"
        className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground hover:bg-muted/40"
      >
        <span>Defina os rituais que todo líder precisa manter (semanal, 1:1, indicadores) e acompanhe quem cumpre.</span>
        <ArrowRight className="h-4 w-4 shrink-0" />
      </Link>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <MetricCard
        eyebrow="Cumprimento dos rituais"
        value={s.pct ?? 0}
        suffix="%"
        tone={s.pct == null ? undefined : s.pct >= 80 ? "good" : "warn"}
        icon={<CalendarCheck className="h-4 w-4" />}
        hint={`${plural(s.policies, "ritual exigido", "rituais exigidos")} · 4 semanas`}
      />
      <MetricCard eyebrow="Encontros realizados" value={s.done} icon={<CheckCircle2 className="h-4 w-4" />} hint={`${s.missed} perdidos ou cancelados`} delay={0.05} />
      <MetricCard eyebrow="Líderes em dia" value={s.onTrack} suffix={`de ${s.onTrack + s.behind}`} icon={<Users className="h-4 w-4" />} hint="80% ou mais do previsto" delay={0.1} />
      <MetricCard
        eyebrow="Rituais não criados"
        value={s.missingRituals}
        tone={s.missingRituals > 0 ? "warn" : "good"}
        icon={<AlertTriangle className="h-4 w-4" />}
        hint="Líderes que ainda não montaram o ritual"
        delay={0.15}
      />
    </div>
  );
}

function SectionLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      {label} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function StatusTile({
  icon: Icon,
  label,
  value,
  tone,
  to,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  tone: "ok" | "warn" | "muted";
  to?: string;
}) {
  const inner = (
    <div
      className={`flex items-center gap-3 rounded-2xl border p-4 transition ${
        tone === "ok" ? "border-emerald-500/20 bg-emerald-500/5" : tone === "warn" ? "border-amber-500/20 bg-amber-500/5" : "border-border bg-card"
      } ${to ? "hover:border-primary/40" : ""}`}
    >
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          tone === "ok"
            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
            : tone === "warn"
              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              : "bg-secondary text-muted-foreground"
        }`}
      >
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="font-medium">{value}</div>
      </div>
      {to && <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground" />}
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}
