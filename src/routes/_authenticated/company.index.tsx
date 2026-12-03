import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCurrentOrg } from "@/lib/use-current-org";
import { api } from "@/lib/api";
import { KpiCard, TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import {
  Building2,
  Users,
  UserCheck,
  Gauge,
  ShieldAlert,
  CreditCard,
  Target,
  Calendar,
  MessageSquare,
  ArrowRight,
  Settings2,
  Sparkles,
  BarChart3,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/company/")({ component: CompanyDashboard });

type Kpis = {
  members: number;
  leaders: number;
  branches: number;
  areas: number;
  teams: number;
  activeLicenses: number;
  aiTokens30d: number;
  aiCostCents30d: number;
};

type OrgFull = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  kind: string;
  employeeCount: number | null;
  leaderCount: number | null;
  licenseCount: number | null;
  createdAt: string;
};

function CompanyDashboard() {
  const { current: org, orgs } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["company", "kpis", org?.id],
    queryFn: () => api<Kpis>(`/companies/${org!.id}/kpis`),
    enabled: !!org,
  });
  const nr1 = useQuery({
    queryKey: ["company", "nr1", org?.id],
    queryFn: () => api<{ active: boolean }>(`/organization/${org!.id}/nr1-activation`),
    enabled: !!org,
    retry: false,
  });
  if (!org) return null;
  const k = q.data;

  const shortcuts = [
    { to: "/company/members", icon: Users, label: "Convidar colaborador", hint: "Adicione membros ao ambiente" },
    { to: "/company/leaders", icon: UserCheck, label: "Cadastrar líder", hint: "Novos líderes e supervisores" },
    { to: "/company/admin", icon: Building2, label: "Estrutura da empresa", hint: "Filiais, áreas e equipes" },
    { to: "/app/goals/corporate", icon: Target, label: "Metas corporativas", hint: "Objetivos da organização" },
    { to: "/company/leadership", icon: Gauge, label: "Liderança", hint: "Painel de líderes e indicadores" },
    { to: "/company/billing", icon: CreditCard, label: "Plano e cobrança", hint: "Assinatura e faturas" },
  ];

  return (
    <div className="space-y-6">
      <TenantPageHeader
        eyebrow="Painel da empresa"
        title={org.name}
        description={`Plano: ${org.plan} · Status: ${org.status ?? "trial"}`}
      />

      {/* Status strip */}
      <section className="grid gap-3 md:grid-cols-3">
        <StatusCard
          icon={Sparkles}
          label="Status da organização"
          value={org.status === "active" ? "Ativa" : org.status === "trial" ? "Em implantação" : (org.status ?? "—")}
          hint="Aprovada e com acessos liberados"
          tone={org.status === "active" ? "ok" : "warn"}
        />
        <StatusCard
          icon={BarChart3}
          label="Licenças"
          value={k?.activeLicenses ?? "—"}
          hint="Licenças ativas no plano"
          tone="ok"
        />
        <StatusCard
          icon={nr1.data?.active ? ShieldAlert : Settings2}
          label="NR-1"
          value={nr1.data?.active ? "Ativo" : "Não contratado"}
          hint={nr1.data?.active ? "Gestão de riscos psicossociais liberada" : "Fale com o administrador para ativar"}
          tone={nr1.data?.active ? "ok" : "muted"}
          to={nr1.data?.active ? "/company/nr1" : undefined}
        />
      </section>

      {/* KPIs */}
      <section className="grid gap-3 md:grid-cols-4">
        <KpiCard label="Colaboradores" value={k?.members ?? "—"} />
        <KpiCard label="Líderes" value={k?.leaders ?? "—"} />
        <KpiCard label="Filiais" value={k?.branches ?? "—"} />
        <KpiCard label="Áreas" value={k?.areas ?? "—"} />
      </section>
      <section className="grid gap-3 md:grid-cols-3">
        <KpiCard label="Equipes" value={k?.teams ?? "—"} />
        <KpiCard label="Tokens IA (30d)" value={(k?.aiTokens30d ?? 0).toLocaleString("pt-BR")} hint={`R$ ${((k?.aiCostCents30d ?? 0) / 100).toFixed(2)}`} />
        <KpiCard label="Plano" value={org.plan} hint="Plano ativo" />
      </section>

      {/* Atalhos */}
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-medium">Atalhos rápidos</h2>
          <span className="text-xs text-muted-foreground">Acesse os principais processos da empresa</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shortcuts.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="group flex items-start gap-3 rounded-xl border border-border bg-background p-4 transition hover:border-primary/40 hover:shadow-sm"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <s.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="font-medium leading-tight">{s.label}</div>
                <div className="text-xs text-muted-foreground">{s.hint}</div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </div>
      </section>

      {/* NR-1 card */}
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-medium">NR-1 — Gestão de riscos psicossociais</h2>
            {nr1.isLoading ? (
              <p className="mt-1 text-sm text-muted-foreground">Verificando acesso...</p>
            ) : nr1.data?.active ? (
              <p className="mt-1 text-sm text-muted-foreground">
                Módulo ativo. Acesse o diagnóstico, canal de denúncia anônima e plano de ação.
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Módulo não contratado. Solicite ao administrador a ativação do add-on.
              </p>
            )}
          </div>
          {nr1.data?.active && (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link to="/company/nr1">Abrir NR-1</Link>
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

function StatusCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  to,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: string | number;
  label: string;
  hint: string;
  tone: "ok" | "warn" | "muted";
  to?: string;
}) {
  const inner = (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${tone === "ok" ? "border-emerald-500/20 bg-emerald-500/5" : tone === "warn" ? "border-amber-500/20 bg-amber-500/5" : "border-border bg-card"}`}>
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone === "ok" ? "bg-emerald-500/15 text-emerald-600" : tone === "warn" ? "bg-amber-500/15 text-amber-600" : "bg-secondary text-muted-foreground"}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="mt-0.5 text-lg font-semibold">{value}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}