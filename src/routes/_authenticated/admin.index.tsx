import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Brain,
  Building2,
  ClipboardList,
  DollarSign,
  FileText,
  History,
  Inbox,
  Library,
  Plus,
  Radio,
  Route as RouteIcon,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminHome,
});

type Health = {
  id: string;
  name: string;
  logoUrl: string | null;
  status: string;
  plan: string;
  subscriptionStatus: string | null;
  mrrCents: number;
  createdAt: string;
  members: number;
  leaders: number;
  leadersActive7d: number;
  adoption: number;
  lastActivityAt: string | null;
  daysIdle: number | null;
  aiTokens30d: number;
  owner: string | null;
  score: number;
  flags: string[];
};
type Dashboard = {
  totals: {
    companies: number;
    solo: number;
    users: number;
    newUsers30d: number;
    newCompanies30d: number;
    online: number;
    active7d: number;
    active30d: number;
    neverAccessed: number;
    pendingRequests: number;
    mrrCents: number;
    arrCents: number;
    trialPipelineCents: number;
    payingCompanies: number;
    pastDue: number;
    activeLicenses: number;
    nr1Active: number;
    aiTokens30d: number;
    aiCostCents30d: number;
    atRisk: number;
  };
  orgByStatus: Record<string, number>;
  subsByStatus: Record<string, number>;
  activity: { online: number; today: number; d7: number; d30: number; d90: number; older: number; never: number };
  growth: Array<{ month: string; companies: number; solo: number; users: number }>;
  revenueByPlan: Array<{ plan: string; count: number; mrrCents: number }>;
  aiDaily: Array<{ day: string; tokens: number; costCents: number }>;
  health: Health[];
  pendingRequests: Array<{ id: string; name: string; email: string; type: string; createdAt: string }>;
  recentCompanies: Array<{ id: string; name: string; status: string; createdAt: string }>;
};
type NeoOverview = { methodology: number; knowledge: number; templates: number; assessments: number; journeys: number; audit: number };

const BRL = (cents: number, compact = false) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", ...(compact ? { notation: "compact", maximumFractionDigits: 1 } : {}) });
const NUM = (n: number) => n.toLocaleString("pt-BR", { notation: n >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 });
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const ago = (iso: string | null) => {
  if (!iso) return "nunca";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`;
};

const ACCENT = "var(--neo-accent)";
const COLORS = {
  accent: "oklch(0.56 0.16 255)",
  accent2: "oklch(0.72 0.12 215)",
  good: "oklch(0.66 0.14 155)",
  warn: "oklch(0.75 0.15 75)",
  bad: "oklch(0.62 0.2 25)",
  muted: "oklch(0.8 0.01 255)",
};
const STATUS_LABEL: Record<string, string> = { trial: "Em teste", active: "Ativa", suspended: "Suspensa", canceled: "Cancelada", past_due: "Atrasada" };

function AdminHome() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => api<Dashboard>("/platform/dashboard"), staleTime: 60_000 });
  const neo = useQuery({ queryKey: ["admin", "neo-overview"], queryFn: () => api<NeoOverview>("/admin/neo/overview").catch(() => null) });
  const d = q.data;
  const t = d?.totals;

  return (
    <div className="space-y-8">
      {/* Cabeçalho */}
      <div className="relative overflow-hidden rounded-3xl p-7 text-white shadow-xl" style={{ background: "linear-gradient(120deg, oklch(0.32 0.11 262), oklch(0.45 0.16 255) 55%, oklch(0.55 0.14 225))" }}>
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">
              {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl" style={{ fontFamily: "var(--font-editorial)" }}>
              Olá, {user?.fullName?.split(" ")[0] ?? "admin"}.
            </h1>
            <p className="mt-1 max-w-xl text-sm text-white/75">
              {t ? `${t.companies} empresas, ${NUM(t.users)} pessoas e ${t.online} online agora.` : "Carregando a plataforma…"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/organizations" className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-[color:var(--neo-ink)] shadow-md hover:bg-white/90">
              <Plus className="h-4 w-4" /> Nova empresa
            </Link>
            <Link to="/admin/registration-requests" className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-medium backdrop-blur hover:bg-white/20">
              <Inbox className="h-4 w-4" /> Solicitações {t?.pendingRequests ? <span className="rounded-full bg-rose-500 px-1.5 text-[11px]">{t.pendingRequests}</span> : null}
            </Link>
          </div>
        </div>
        {t && (
          <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <HeroStat label="MRR" value={BRL(t.mrrCents)} hint={`ARR ${BRL(t.arrCents, true)}`} />
            <HeroStat label="Empresas pagantes" value={String(t.payingCompanies)} hint={`${d?.orgByStatus.trial ?? 0} empresas em teste`} />
            <HeroStat label="Ativos em 7 dias" value={t.users ? `${Math.round((t.active7d / t.users) * 100)}%` : "—"} hint={`${t.active7d} de ${NUM(t.users)} pessoas`} />
            <HeroStat label="Novas empresas (30d)" value={String(t.newCompanies30d)} hint={`${t.newUsers30d} novos usuários`} />
          </div>
        )}
      </div>

      {/* Alertas */}
      {t && (t.pendingRequests > 0 || t.pastDue > 0 || t.atRisk > 0) && (
        <div className="grid gap-3 md:grid-cols-3">
          {t.pendingRequests > 0 && <AlertCard to="/admin/registration-requests" tone="info" icon={Inbox} title={`${plural(t.pendingRequests, "solicitação", "solicitações")} de cadastro`} text="Empresas e líderes aguardando aprovação." />}
          {t.pastDue > 0 && <AlertCard to="/admin/billing" tone="bad" icon={DollarSign} title={`${plural(t.pastDue, "assinatura atrasada", "assinaturas atrasadas")}`} text="Pagamentos pendentes — risco de churn." />}
          {t.atRisk > 0 && <AlertCard to="#saude" tone="warn" icon={AlertTriangle} title={`${plural(t.atRisk, "empresa", "empresas")} em risco`} text="Pouco uso, sem líderes ativos ou cobrança pendente." />}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Kpi icon={Building2} label="Empresas" value={t?.companies} hint={t ? `${d!.orgByStatus.active} ativas · ${t.solo} líderes solo` : undefined} />
        <Kpi icon={Users} label="Usuários" value={t?.users} hint={t ? `+${t.newUsers30d} em 30 dias` : undefined} />
        <Kpi icon={Radio} label="Online agora" value={t?.online} hint="últimos 15 min" live />
        <Kpi icon={Activity} label="Ativos 30 dias" value={t?.active30d} hint={t ? `${t.neverAccessed} nunca acessaram` : undefined} />
        <Kpi icon={ShieldAlert} label="NR-1 ativa" value={t?.nr1Active} hint="empresas com o módulo" />
        <Kpi icon={Brain} label="IA · 30 dias" value={t ? NUM(t.aiTokens30d) : undefined} hint={t ? `${BRL(t.aiCostCents30d)} de custo` : undefined} />
      </div>

      {/* Crescimento + receita */}
      <div className="grid gap-5 xl:grid-cols-5">
        <Panel className="xl:col-span-3" eyebrow="Últimos 12 meses" title="Crescimento" right={<Legend items={[["Empresas", COLORS.accent], ["Líderes solo", COLORS.accent2], ["Usuários", COLORS.good]]} />}>
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={(d?.growth ?? []).map((g) => ({ ...g, label: MONTHS[Number(g.month.slice(5)) - 1] }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--neo-line)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <YAxis yAxisId="l" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <YAxis yAxisId="r" orientation="right" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <Tooltip content={<ChartTip />} cursor={{ fill: "var(--neo-cream)" }} />
                <Bar yAxisId="l" dataKey="companies" name="Empresas" stackId="o" fill={COLORS.accent} radius={[0, 0, 0, 0]} barSize={18} />
                <Bar yAxisId="l" dataKey="solo" name="Líderes solo" stackId="o" fill={COLORS.accent2} radius={[6, 6, 0, 0]} barSize={18} />
                <Line yAxisId="r" type="monotone" dataKey="users" name="Usuários" stroke={COLORS.good} strokeWidth={2.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="xl:col-span-2" eyebrow="Receita recorrente" title="MRR por plano" right={t ? <span className="text-xs text-[color:var(--neo-muted)]">+{BRL(t.trialPipelineCents)} em teste</span> : null}>
          {(d?.revenueByPlan ?? []).length === 0 ? (
            <Empty text="Nenhuma assinatura ativa ainda." />
          ) : (
            <ul className="space-y-4">
              {d!.revenueByPlan.map((p) => {
                const max = Math.max(1, ...d!.revenueByPlan.map((x) => x.mrrCents));
                return (
                  <li key={p.plan}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium">{p.plan}</span>
                      <span className="tabular-nums">{BRL(p.mrrCents)}</span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[color:var(--neo-cream)]">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(3, (p.mrrCents / max) * 100)}%`, background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.accent2})` }} />
                    </div>
                    <div className="mt-1 text-[11px] text-[color:var(--neo-muted)]">{plural(p.count, "assinatura", "assinaturas")}</div>
                  </li>
                );
              })}
            </ul>
          )}
          {d && (
            <div className="mt-5 grid grid-cols-4 gap-2 border-t neo-hairline pt-4 text-center">
              {(["trial", "active", "past_due", "canceled"] as const).map((s) => (
                <div key={s}>
                  <div className={cn("text-xl font-semibold tabular-nums", s === "past_due" && d.subsByStatus[s] ? "text-rose-600" : "")}>{d.subsByStatus[s] ?? 0}</div>
                  <div className="text-[10px] text-[color:var(--neo-muted)]">{STATUS_LABEL[s]}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Engajamento, empresas por status, IA */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel eyebrow="Última atividade" title="Engajamento">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart
                data={
                  d
                    ? [
                        { label: "Hoje", value: d.activity.today, c: COLORS.good },
                        { label: "7d", value: d.activity.d7, c: COLORS.good },
                        { label: "30d", value: d.activity.d30, c: COLORS.accent2 },
                        { label: "90d", value: d.activity.d90, c: COLORS.warn },
                        { label: "+90d", value: d.activity.older, c: COLORS.bad },
                        { label: "Nunca", value: d.activity.never, c: COLORS.muted },
                      ]
                    : []
                }
                margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--neo-line)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <Tooltip content={<ChartTip />} cursor={{ fill: "var(--neo-cream)" }} />
                <Bar dataKey="value" name="Pessoas" radius={[8, 8, 0, 0]} barSize={26}>
                  {(d ? [COLORS.good, COLORS.good, COLORS.accent2, COLORS.warn, COLORS.bad, COLORS.muted] : []).map((c, i) => <Cell key={i} fill={c} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel eyebrow="Carteira" title="Empresas por status">
          {d ? (
            <div className="flex items-center gap-4">
              <div className="h-48 w-48 shrink-0">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={(["active", "trial", "suspended", "canceled"] as const).map((k) => ({ name: STATUS_LABEL[k], value: d.orgByStatus[k] ?? 0, k }))}
                      dataKey="value"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {[COLORS.good, COLORS.warn, COLORS.bad, COLORS.muted].map((c, i) => <Cell key={i} fill={c} />)}
                    </Pie>
                    <Tooltip content={<ChartTip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="flex-1 space-y-2 text-sm">
                {(["active", "trial", "suspended", "canceled"] as const).map((k, i) => (
                  <li key={k} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: [COLORS.good, COLORS.warn, COLORS.bad, COLORS.muted][i] }} />
                      {STATUS_LABEL[k]}
                    </span>
                    <span className="tabular-nums font-medium">{d.orgByStatus[k] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty text="Carregando…" />
          )}
        </Panel>

        <Panel eyebrow="Últimos 30 dias" title="Consumo de IA" right={t ? <span className="text-xs text-[color:var(--neo-muted)]">{BRL(t.aiCostCents30d)}</span> : null}>
          <div className="h-56">
            <ResponsiveContainer>
              <AreaChart data={(d?.aiDaily ?? []).map((x) => ({ ...x, label: x.day.slice(8, 10) + "/" + x.day.slice(5, 7) }))} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="ai-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.accent} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={COLORS.accent} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--neo-line)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={6} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => NUM(Number(v))} tick={{ fontSize: 11, fill: "var(--neo-muted)" }} />
                <Tooltip content={<ChartTip format={(v) => `${NUM(v)} tokens`} />} />
                <Area type="monotone" dataKey="tokens" name="Tokens" stroke={ACCENT} strokeWidth={2} fill="url(#ai-fill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Saúde das empresas */}
      <HealthTable rows={d?.health ?? []} loading={q.isLoading} />

      {/* Solicitações, recentes e Neo */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel eyebrow="Aguardando você" title="Solicitações" right={<Link to="/admin/registration-requests" className="text-xs text-[color:var(--neo-accent)] hover:underline">Ver todas</Link>}>
          {(d?.pendingRequests ?? []).length === 0 ? (
            <Empty text="Nenhuma solicitação pendente." />
          ) : (
            <ul className="divide-y neo-hairline">
              {d!.pendingRequests.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{r.name}</div>
                    <div className="truncate text-[11px] text-[color:var(--neo-muted)]">{r.email} · {r.type === "corporate" ? "Empresa" : "Líder solo"}</div>
                  </div>
                  <span className="shrink-0 text-[11px] text-[color:var(--neo-muted)]">{ago(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel eyebrow="Chegaram agora" title="Empresas recentes" right={<Link to="/admin/organizations" className="text-xs text-[color:var(--neo-accent)] hover:underline">Todas</Link>}>
          {(d?.recentCompanies ?? []).length === 0 ? (
            <Empty text="Nenhuma empresa." />
          ) : (
            <ul className="divide-y neo-hairline">
              {d!.recentCompanies.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="truncate font-medium">{o.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-[11px] text-[color:var(--neo-muted)]">
                    <StatusPill status={o.status} /> {ago(o.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel eyebrow="Conteúdo" title="Inteligência Neo">
          <div className="grid grid-cols-2 gap-2">
            <NeoTile to="/admin/neo/methodology" icon={BookOpen} label="Metodologia" value={neo.data?.methodology} />
            <NeoTile to="/admin/neo/knowledge" icon={Library} label="Conhecimento" value={neo.data?.knowledge} />
            <NeoTile to="/admin/neo/assessments" icon={ClipboardList} label="Assessments" value={neo.data?.assessments} />
            <NeoTile to="/admin/neo/journeys" icon={RouteIcon} label="Jornadas" value={neo.data?.journeys} />
            <NeoTile to="/admin/neo/templates" icon={FileText} label="Templates" value={neo.data?.templates} />
            <NeoTile to="/admin/neo/audit" icon={History} label="Auditoria" value={neo.data?.audit} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------

function HeroStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
      <div className="text-[11px] uppercase tracking-wider text-white/70">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-white/65">{hint}</div>}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, live }: { icon: typeof Users; label: string; value: number | string | undefined; hint?: string; live?: boolean }) {
  return (
    <div className="rounded-2xl border neo-hairline bg-white p-4 shadow-sm transition hover:shadow-md">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--neo-muted)]">{label}</span>
        <span className="relative grid h-7 w-7 place-items-center rounded-lg bg-[color:var(--neo-accent-soft)] text-[color:var(--neo-accent)]">
          <Icon className="h-3.5 w-3.5" />
          {live && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-emerald-500" />}
        </span>
      </div>
      <div className="mt-3 text-3xl font-semibold tabular-nums">{value == null ? "—" : typeof value === "number" ? NUM(value) : value}</div>
      {hint && <div className="mt-0.5 truncate text-[11px] text-[color:var(--neo-muted)]">{hint}</div>}
    </div>
  );
}

function Panel({ eyebrow, title, right, children, className }: { eyebrow: string; title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border neo-hairline bg-white p-5 shadow-sm", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="neo-eyebrow">{eyebrow}</div>
          <h2 className="mt-1 text-xl">{title}</h2>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Legend({ items }: { items: Array<[string, string]> }) {
  return (
    <div className="flex flex-wrap gap-3 text-[11px] text-[color:var(--neo-muted)]">
      {items.map(([l, c]) => (
        <span key={l} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c }} /> {l}</span>
      ))}
    </div>
  );
}

function ChartTip({ active, payload, label, format }: { active?: boolean; payload?: Array<{ name?: string; value: number; color?: string; payload?: { fill?: string } }>; label?: string; format?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border neo-hairline bg-white px-3 py-2 text-xs shadow-lg">
      {label != null && <div className="mb-1 font-medium">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
          <span className="text-[color:var(--neo-muted)]">{p.name}</span>
          <span className="ml-auto font-medium tabular-nums">{format ? format(p.value) : NUM(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

function AlertCard({ to, tone, icon: Icon, title, text }: { to: string; tone: "info" | "warn" | "bad"; icon: typeof Inbox; title: string; text: string }) {
  const cls = tone === "bad" ? "border-rose-200 bg-rose-50 text-rose-900" : tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-sky-200 bg-sky-50 text-sky-900";
  const inner = (
    <>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs opacity-80">{text}</div>
      </div>
      <ArrowUpRight className="h-4 w-4 shrink-0 opacity-60" />
    </>
  );
  return to.startsWith("#") ? (
    <a href={to} className={cn("flex items-start gap-3 rounded-2xl border p-4 transition hover:shadow-md", cls)}>{inner}</a>
  ) : (
    <Link to={to} className={cn("flex items-start gap-3 rounded-2xl border p-4 transition hover:shadow-md", cls)}>{inner}</Link>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed neo-hairline p-6 text-center text-sm text-[color:var(--neo-muted)]">{text}</div>;
}

function StatusPill({ status }: { status: string }) {
  const cls =
    status === "active" ? "bg-emerald-100 text-emerald-700" : status === "trial" ? "bg-amber-100 text-amber-800" : status === "suspended" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600";
  return <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", cls)}>{STATUS_LABEL[status] ?? status}</span>;
}

function NeoTile({ to, icon: Icon, label, value }: { to: string; icon: typeof Users; label: string; value: number | undefined }) {
  return (
    <Link to={to} className="group rounded-xl border neo-hairline p-3 transition hover:border-[color:var(--neo-accent)]/40 hover:bg-[color:var(--neo-accent-soft)]">
      <div className="flex items-center justify-between">
        <Icon className="h-4 w-4 text-[color:var(--neo-accent)]" />
        <span className="text-lg font-semibold tabular-nums">{value ?? "—"}</span>
      </div>
      <div className="mt-1.5 text-xs text-[color:var(--neo-muted)] group-hover:text-[color:var(--neo-ink)]">{label}</div>
    </Link>
  );
}

type HealthFilter = "all" | "risk" | "idle" | "healthy";

function HealthTable({ rows, loading }: { rows: Health[]; loading: boolean }) {
  const [filter, setFilter] = useState<HealthFilter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"score" | "mrr" | "idle" | "members">("score");
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return rows
      .filter((r) =>
        filter === "risk" ? r.score < 40 : filter === "idle" ? r.daysIdle == null || r.daysIdle > 14 : filter === "healthy" ? r.score >= 70 : true,
      )
      .filter((r) => !s || r.name.toLowerCase().includes(s) || (r.owner ?? "").toLowerCase().includes(s))
      .sort((a, b) =>
        sort === "mrr" ? b.mrrCents - a.mrrCents : sort === "members" ? b.members - a.members : sort === "idle" ? (b.daysIdle ?? 9999) - (a.daysIdle ?? 9999) : a.score - b.score,
      );
  }, [rows, filter, search, sort]);
  const counts = {
    all: rows.length,
    risk: rows.filter((r) => r.score < 40).length,
    idle: rows.filter((r) => r.daysIdle == null || r.daysIdle > 14).length,
    healthy: rows.filter((r) => r.score >= 70).length,
  };

  return (
    <section id="saude" className="scroll-mt-20 rounded-2xl border neo-hairline bg-white shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 p-5 pb-3">
        <div>
          <div className="neo-eyebrow">Gestão da carteira</div>
          <h2 className="mt-1 text-xl">Saúde das empresas</h2>
          <p className="mt-1 text-xs text-[color:var(--neo-muted)]">Nota de 0 a 100: adoção dos líderes, uso recente, ter líderes e cobrança em dia.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[color:var(--neo-muted)]" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Empresa ou responsável" className="h-9 w-52 rounded-xl border neo-hairline bg-white pl-8 pr-3 text-sm outline-none focus:border-[color:var(--neo-accent)]" />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-9 rounded-xl border neo-hairline bg-white px-2 text-sm">
            <option value="score">Pior nota primeiro</option>
            <option value="mrr">Maior MRR</option>
            <option value="members">Mais pessoas</option>
            <option value="idle">Mais tempo parada</option>
          </select>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 px-5 pb-3">
        {([["all", "Todas"], ["risk", "Em risco"], ["idle", "Paradas +14d"], ["healthy", "Saudáveis"]] as const).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={cn("rounded-full border px-3 py-1 text-xs transition", filter === k ? "border-[color:var(--neo-ink)] bg-[color:var(--neo-ink)] text-white" : "neo-hairline text-[color:var(--neo-muted)] hover:text-[color:var(--neo-ink)]")}
          >
            {l} <span className="opacity-60">{counts[k]}</span>
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="border-y neo-hairline bg-[color:var(--neo-cream)] text-left text-[11px] uppercase tracking-wider text-[color:var(--neo-muted)]">
              <th className="px-5 py-2.5 font-semibold">Empresa</th>
              <th className="px-3 py-2.5 font-semibold">Saúde</th>
              <th className="px-3 py-2.5 font-semibold">Plano</th>
              <th className="px-3 py-2.5 text-right font-semibold">Pessoas</th>
              <th className="px-3 py-2.5 font-semibold">Adoção líderes</th>
              <th className="px-3 py-2.5 font-semibold">Último uso</th>
              <th className="px-3 py-2.5 font-semibold">Alertas</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-[color:var(--neo-muted)]">Carregando…</td></tr>
            )}
            {!loading && list.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-[color:var(--neo-muted)]">Nenhuma empresa neste filtro.</td></tr>
            )}
            {list.slice(0, 50).map((r) => {
              const tone = r.score >= 70 ? COLORS.good : r.score >= 40 ? COLORS.warn : COLORS.bad;
              return (
                <tr key={r.id} className="border-b neo-hairline last:border-0 hover:bg-[color:var(--neo-surface-hover)]">
                  <td className="px-5 py-3">
                    <Link to="/admin/organizations" className="flex items-center gap-3">
                      {r.logoUrl ? (
                        <img src={r.logoUrl} alt="" className="h-8 w-8 rounded-lg border neo-hairline bg-white object-contain" />
                      ) : (
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[color:var(--neo-accent-soft)] text-xs font-semibold text-[color:var(--neo-accent)]">{r.name.slice(0, 2).toUpperCase()}</span>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="block truncate text-[11px] text-[color:var(--neo-muted)]">{r.owner ?? "Sem responsável"}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[color:var(--neo-cream)]">
                        <div className="h-full rounded-full" style={{ width: `${r.score}%`, background: tone }} />
                      </div>
                      <span className="w-7 tabular-nums text-xs font-semibold" style={{ color: tone }}>{r.score}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-xs">{r.plan}</div>
                    <div className="mt-0.5 flex items-center gap-1"><StatusPill status={r.subscriptionStatus === "past_due" ? "past_due" : r.status} />{r.mrrCents > 0 && <span className="text-[11px] text-[color:var(--neo-muted)]">{BRL(r.mrrCents)}</span>}</div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {r.members}
                    <div className="text-[11px] text-[color:var(--neo-muted)]">{r.leaders} líderes</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-xs tabular-nums">{r.leaders ? `${r.leadersActive7d}/${r.leaders} · ${r.adoption}%` : "—"}</div>
                    <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-[color:var(--neo-cream)]">
                      <div className="h-full rounded-full bg-[color:var(--neo-accent)]" style={{ width: `${r.adoption}%` }} />
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <span className={cn(r.daysIdle == null || r.daysIdle > 14 ? "text-rose-600" : "")}>{ago(r.lastActivityAt)}</span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {r.flags.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700"><TrendingUp className="h-3 w-3" /> Tudo certo</span>
                      ) : (
                        r.flags.map((f) => <span key={f} className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">{f}</span>)
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > 50 && <div className="px-5 py-3 text-xs text-[color:var(--neo-muted)]">Mostrando 50 de {list.length}. Use a busca para encontrar outras.</div>}
    </section>
  );
}
