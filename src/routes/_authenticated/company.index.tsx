import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Circle,
  Heart,
  KeyRound,
  MessageSquare,
  ShieldAlert,
  Target,
  UserX,
  Users,
  Wifi,
  ClipboardList,
} from "lucide-react";
import { useCurrentOrg } from "@/lib/use-current-org";
import { api } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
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

function CompanyDashboard() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const kpis = useQuery({
    queryKey: ["company", "kpis", orgId],
    queryFn: () => api<Kpis>(`/companies/${orgId}/kpis`),
    enabled: !!orgId,
  });
  const nr1 = useQuery({
    queryKey: ["company", "nr1", orgId],
    queryFn: () => api<{ active: boolean }>(`/organization/${orgId}/nr1-activation`),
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

  return (
    <div className="space-y-10">
      <TenantPageHeader
        eyebrow="Painel da empresa"
        title={org.name}
        description={`Plano ${org.plan} · ${statusLabel(profile.data?.status)}`}
      />

      {/* Implantação */}
      {setupDone < setup.length && (
        <section className="card-elevated p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="eyebrow">Implantação</div>
              <h2 className="mt-1 font-display text-xl">Deixe a empresa pronta para os líderes</h2>
            </div>
            <span className="text-sm text-muted-foreground">{setupDone}/{setup.length} etapas</span>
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
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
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
            value={pct(s?.active7d ?? 0, s?.total ?? 0)}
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

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card-elevated p-5">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h3 className="font-medium">Líderes que precisam de atenção</h3>
            </div>
            {attention.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {usage.isLoading ? "Carregando…" : "Todos os líderes usaram o app nos últimos 7 dias."}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {attention.map((p) => {
                  const st = accessStatus(p);
                  return (
                    <li key={p.membershipId} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{p.fullName ?? p.email}</div>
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
          </div>

          <div className="card-elevated p-5">
            <div className="mb-3 flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Adoção por área (7 dias)</h3>
            </div>
            {(u?.byArea ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{usage.isLoading ? "Carregando…" : "Sem pessoas vinculadas ainda."}</p>
            ) : (
              <div className="space-y-3">
                {(u?.byArea ?? []).slice(0, 7).map((a) => {
                  const p = pct(a.active7d, a.total);
                  return (
                    <div key={a.area}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="truncate">{a.area}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {a.active7d}/{a.total} · {p}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-secondary">
                        <div
                          className={`h-full rounded-full ${p >= 70 ? "bg-emerald-500" : p >= 40 ? "bg-amber-500" : "bg-red-500"}`}
                          style={{ width: `${p}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Ritmo de liderança */}
      <section className="space-y-4">
        <SectionHeader
          eyebrow="Últimos 30 dias"
          title="Ritmo de liderança"
          description="Volume de rituais feitos pelos líderes no app. A empresa vê só as contagens — o conteúdo é privado."
          right={<SectionLink to="/company/leadership" label="Indicadores de liderança" />}
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard eyebrow="1:1s realizados" value={u?.leadership30d.oneOnOnes ?? 0} icon={<Users className="h-4 w-4" />} />
          <MetricCard eyebrow="Feedbacks" value={u?.leadership30d.feedbacks ?? 0} icon={<MessageSquare className="h-4 w-4" />} delay={0.05} />
          <MetricCard eyebrow="PDIs criados" value={u?.leadership30d.pdis ?? 0} icon={<ClipboardList className="h-4 w-4" />} delay={0.1} />
          <MetricCard
            eyebrow="Líderes sem rituais"
            value={u?.leadership30d.leadersWithoutRituals ?? 0}
            suffix={s ? `de ${s.leaders}` : undefined}
            tone={(u?.leadership30d.leadersWithoutRituals ?? 0) > 0 ? "warn" : "good"}
            icon={<AlertTriangle className="h-4 w-4" />}
            hint="Nenhum 1:1, feedback ou PDI no período"
            delay={0.15}
          />
        </div>
      </section>

      {/* Organização */}
      <section className="space-y-4">
        <SectionHeader
          eyebrow="Organização"
          title="Estrutura e acessos"
          right={<SectionLink to="/company/org-chart" label="Ver organograma" />}
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard eyebrow="Pessoas" value={k?.members ?? 0} />
          <MetricCard eyebrow="Líderes" value={k?.leaders ?? 0} hint={s ? `${s.leadersActive7d} ativos em 7 dias` : undefined} />
          <MetricCard eyebrow="Filiais" value={k?.branches ?? 0} />
          <MetricCard eyebrow="Áreas" value={k?.areas ?? 0} />
          <MetricCard eyebrow="Equipes" value={k?.teams ?? 0} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <StatusTile
            icon={Target}
            label="Metas do ciclo"
            value={briefingStatus === "ratified" ? "Oficiais" : briefingStatus === "published" ? "Publicadas" : briefingStatus === "draft" ? "Em rascunho" : "Não definidas"}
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
            value={nr1.data?.active ? "Ativo" : "Não contratado"}
            tone={nr1.data?.active ? "ok" : "muted"}
            to={nr1.data?.active ? "/company/nr1" : undefined}
          />
        </div>
      </section>
    </div>
  );
}

function statusLabel(status?: string) {
  if (status === "active") return "Ativa";
  if (status === "trial") return "Em implantação";
  if (status === "suspended") return "Suspensa";
  if (status === "canceled") return "Cancelada";
  return status ?? "—";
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
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
          tone === "ok" ? "bg-emerald-500/15 text-emerald-600" : tone === "warn" ? "bg-amber-500/15 text-amber-600" : "bg-secondary text-muted-foreground"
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
