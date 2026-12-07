import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Brain, Compass, Gauge, Loader2, Lock, Printer, ShieldAlert, Sparkles, Target, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCurrentOrg } from "@/lib/use-current-org";
import { Button } from "@/components/ui/button";
import { CerebralResult, DiscResult, RadarResult, RisksResult, SabotagesResult } from "@/components/consciencia/ResultBlocks";
import {
  CEREBRAL_INSIGHTS,
  DISC_INSIGHTS,
  RADAR_INSIGHTS,
  RISK_INSIGHTS,
  radarBand,
  type CerebralMode,
  type DiscFactor,
  type RadarDim,
} from "@/lib/consciencia-insights";
import { sabotagemPattern } from "@/lib/sabotadores";

export const Route = createFileRoute("/_authenticated/app/consciencia/relatorio")({
  component: ConsciousnessReport,
  head: () => ({ meta: [{ title: "Meu relatório de Consciência · Líder C.O.R.E." }] }),
});

type Profile = {
  declaredRole: string | null;
  notMine: string | null;
  discPrimary: DiscFactor | null;
  discSecondary?: DiscFactor | null;
  discProfile?: { ranking?: Array<{ factor: DiscFactor; percent: number }> } | null;
  mbtiType: string | null;
  cerebralPrimary?: CerebralMode | null;
  cerebralProfile?: Partial<Record<CerebralMode, number>> | null;
  sabotages: string[];
  sabotageScores?: Record<string, number> | null;
  riskFlags: string[];
  hardSelfScore: number | null;
  softSelfScore: number | null;
  heartSelfScore: number | null;
  assessmentTakenAt?: Record<string, string> | null;
  updatedAt?: string;
};

function ConsciousnessReport() {
  const { orgId } = useCurrentOrg();
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["consciencia", "me", orgId],
    queryFn: () => api<{ profile: Profile | null }>(`/organization/${orgId}/consciencia/me`),
    enabled: !!orgId,
  });
  if (!orgId) return null;
  if (q.isLoading)
    return (
      <div className="grid place-items-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );

  const p = q.data?.profile ?? null;
  const hasDisc = !!p?.discPrimary;
  const hasCerebral = !!p?.cerebralPrimary;
  const hasSab = (p?.sabotages?.length ?? 0) > 0;
  const hasRadar = p?.hardSelfScore != null || p?.softSelfScore != null || p?.heartSelfScore != null;
  const hasRisks = (p?.riskFlags?.length ?? 0) > 0;
  const done = [!!p?.declaredRole, hasDisc, hasSab, hasCerebral, hasRadar].filter(Boolean).length;

  // Elo mais fraco do radar
  const radarVals: Record<RadarDim, number | null> = { hard: p?.hardSelfScore ?? null, soft: p?.softSelfScore ?? null, heart: p?.heartSelfScore ?? null };
  const weakest = (Object.keys(radarVals) as RadarDim[]).filter((k) => radarVals[k] != null).sort((a, b) => (radarVals[a] ?? 0) - (radarVals[b] ?? 0))[0];

  const summary: string[] = [];
  if (p?.declaredRole) summary.push(`Sua liderança existe para: “${p.declaredRole}”.`);
  if (p?.discPrimary) {
    const d = DISC_INSIGHTS[p.discPrimary];
    summary.push(
      `No DISC você é ${p.discPrimary}${p.discSecondary ?? ""}: ${d.name.toLowerCase()}${p.discSecondary ? ` com ${DISC_INSIGHTS[p.discSecondary].name.toLowerCase()}` : ""} — ${d.short.toLowerCase()}.`,
    );
  }
  if (p?.cerebralPrimary) {
    const c = CEREBRAL_INSIGHTS[p.cerebralPrimary];
    summary.push(`Seu modo cerebral predominante é ${c.name} (${c.tagline.toLowerCase()}).`);
  }
  if (hasSab) summary.push(`Os sabotadores que mais aparecem sob pressão são ${p!.sabotages.slice(0, 3).join(", ")}.`);
  if (weakest) {
    const b = radarBand(radarVals[weakest]);
    summary.push(`No radar de autogestão, ${RADAR_INSIGHTS[weakest].name.toLowerCase()} é seu ponto de alavanca (${radarVals[weakest]}% · ${b?.label.toLowerCase()}).`);
  }
  if (hasRisks)
    summary.push(`Você reconheceu ${plural(p!.riskFlags.length, "risco", "riscos")} de liderança: ${p!.riskFlags.map((r) => RISK_INSIGHTS[r]?.label ?? r).join(", ").toLowerCase()}.`);

  const focus: Array<{ from: string; text: string }> = [];
  if (weakest) focus.push({ from: `Radar · ${RADAR_INSIGHTS[weakest].name}`, text: RADAR_INSIGHTS[weakest].practices[0] });
  if (p?.discPrimary) focus.push({ from: `DISC · ${DISC_INSIGHTS[p.discPrimary].name}`, text: DISC_INSIGHTS[p.discPrimary].growth[0] });
  const topSab = hasSab ? sabotagemPattern(p!.sabotages[0]) : null;
  if (topSab) focus.push({ from: `Sabotador · ${topSab.id}`, text: topSab.question });
  else if (p?.cerebralPrimary) focus.push({ from: `Cérebro · ${CEREBRAL_INSIGHTS[p.cerebralPrimary].name}`, text: CEREBRAL_INSIGHTS[p.cerebralPrimary].develop[0] });

  return (
    <div className="mx-auto max-w-5xl space-y-8 pb-16">
      <style>{"@media print { aside, header.sticky, nav, .no-print { display: none !important } body { background: white } }"}</style>

      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link to="/app/consciencia" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Meu perfil
        </Link>
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer className="mr-1.5 h-4 w-4" /> Imprimir ou salvar em PDF
        </Button>
      </div>

      <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-sm md:p-8">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-primary/15 blur-3xl" />
        <div className="relative">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Módulo C · Consciência</div>
          <h1 className="mt-2 font-display text-3xl md:text-4xl">Meu relatório de Consciência</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {user?.fullName ?? "Líder"} · {done} de 5 avaliações feitas
            {p?.updatedAt ? ` · atualizado em ${new Date(p.updatedAt).toLocaleDateString("pt-BR")}` : ""}
          </p>
          {summary.length > 0 ? (
            <div className="mt-5 rounded-2xl border border-border bg-background/60 p-5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                <Sparkles className="h-3.5 w-3.5 text-primary" /> Quem você é como líder
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{summary.join(" ")}</p>
            </div>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">Você ainda não fez as avaliações. Comece pelo seu perfil.</p>
          )}
          {focus.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                <Target className="h-3.5 w-3.5 text-primary" /> Seus focos para os próximos 30 dias
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {focus.map((f, i) => (
                  <div key={i} className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                    <div className="text-[11px] font-medium text-primary">{f.from}</div>
                    <p className="mt-1 text-sm">{f.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Lock className="h-3 w-3" /> Só você vê este relatório. A empresa não tem acesso às suas respostas.
          </p>
        </div>
      </section>

      <Section icon={Compass} title="Papel declarado" done={!!p?.declaredRole} step="papel">
        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="font-display text-xl">“{p?.declaredRole}”</p>
          {p?.notMine && (
            <p className="mt-3 text-sm text-muted-foreground">
              <b className="text-foreground">O que não é meu papel:</b> {p.notMine}
            </p>
          )}
        </div>
      </Section>

      <Section icon={Users} title="Perfil comportamental (DISC)" done={hasDisc} to="/app/consciencia/disc">
        {hasDisc && <DiscResult primary={p!.discPrimary!} secondary={p!.discSecondary ?? null} ranking={p!.discProfile?.ranking ?? null} />}
      </Section>

      <Section icon={Brain} title="Predominância cerebral" done={hasCerebral} step="cerebral">
        {hasCerebral && <CerebralResult primary={p!.cerebralPrimary!} profile={p!.cerebralProfile ?? null} />}
      </Section>

      <Section icon={ShieldAlert} title="Sabotadores de performance" done={hasSab} step="sabotages">
        {hasSab && <SabotagesResult top={p!.sabotages} scores={p!.sabotageScores ?? null} />}
      </Section>

      <Section icon={Gauge} title="Radar de Autogestão (IPM)" done={hasRadar} step="hsh">
        {hasRadar && <RadarResult hard={p!.hardSelfScore} soft={p!.softSelfScore} heart={p!.heartSelfScore} />}
      </Section>

      <Section icon={ShieldAlert} title="Riscos sob pressão" done={hasRisks} to="/app/consciencia/assessment" emptyText="Você não marcou riscos. Eles aparecem na etapa “Análise de riscos” da avaliação completa.">
        {hasRisks && <RisksResult flags={p!.riskFlags} />}
      </Section>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  done,
  step,
  to,
  emptyText,
  children,
}: {
  icon: typeof Target;
  title: string;
  done: boolean;
  step?: "papel" | "behavioral" | "sabotages" | "cerebral" | "hsh";
  to?: string;
  emptyText?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 break-inside-avoid-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-2xl">
          <Icon className="h-5 w-5 text-primary" /> {title}
        </h2>
        {done && step && (
          <Link to="/app/consciencia/assessment" search={{ step, showResults: false, reset: true }} className="no-print text-xs text-muted-foreground hover:text-foreground">
            Refazer
          </Link>
        )}
      </div>
      {done ? (
        children
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">{emptyText ?? "Você ainda não fez esta avaliação."}</p>
          {step ? (
            <Button asChild size="sm" className="no-print">
              <Link to="/app/consciencia/assessment" search={{ step, showResults: false, reset: false }}>
                Fazer agora
              </Link>
            </Button>
          ) : to ? (
            <Button asChild size="sm" className="no-print">
              <Link to={to}>Fazer agora</Link>
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
