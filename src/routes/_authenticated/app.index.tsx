// Home do líder — "Briefing do dia" (Sistema Operacional do Líder).
// Este é o seu sistema de liderança. Aqui você acompanha o que precisa
// da sua atenção e transforma desenvolvimento em rotina.
import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import type * as React from "react";
import { api } from "@/lib/api";
import { InfoHint } from "@/components/ui/info-hint";
import { SCORE_HELP } from "@/lib/score-help";
import {
  Bell,
  Brain,
  Calendar as CalendarIcon,
  Compass,
  MessageSquare,
  Sparkles,
  NotebookPen,
  Target,
  Users as UsersIcon,
  ArrowRight,
} from "lucide-react";
import { useFeatures, type FeaturesResponse } from "@/lib/features";
import { useCurrentOrg } from "@/lib/use-current-org";

export const Route = createFileRoute("/_authenticated/app/")({
  ssr: false,
  component: HomeBriefing,
});

type Briefing = {
  generatedAt: string;
  greeting: string;
  profile: {
    fullName: string | null;
    onboardingCompletedAt: string | null;
    didNeoMentorship: boolean;
  };
  dna: null | {
    scores: Record<string, number> | null;
    strengths: string[];
    improvements: string[];
    updatedAt: string;
  };
  initialJourney: null | { id: string; slug: string; name: string; description: string | null };
  notifications: Array<{
    id: string;
    title: string;
    body: string | null;
    linkUrl: string | null;
    createdAt: string;
  }>;
};

type AttentionItem = {
  id: string;
  title: string;
  reason: string;
  severity: "high" | "medium" | "low";
  kind: string;
  link: string | null;
  linkSearch?: Record<string, string>;
  actions?: AttentionItemAction[];
};
type AttentionItemAction =
  | { label: string; kind: "pdi_to_one_on_one"; membershipId: string; goalId: string }
  | { label: string; kind: "schedule_one_on_one"; subjectUserId?: string }
  | { label: string; kind: "delegation_done"; delegationId: string }
  | { label: string; kind: "feedback_done"; feedbackId: string };
type Attention = {
  generatedAt: string;
  items: AttentionItem[];
  total: number;
  coreScore: number | null;
};

function HomeBriefing() {
  const { orgId } = useCurrentOrg();
  const featuresQ = useFeatures();
  const modules = collectModules(featuresQ.data);
  // Enquanto as features carregam, não bloqueamos nada (evita "Em breve" falso).
  const hasC = !featuresQ.data || modules.has("consciencia");
  const q = useQuery({
    queryKey: ["me", "home", "briefing"],
    queryFn: () => api<Briefing>("/me/home/briefing"),
    refetchInterval: 60_000,
  });
  const data = q.data;

  const attentionQ = useQuery({
    queryKey: ["me", "home", "attention", orgId],
    queryFn: () => api<Attention>(`/me/home/attention?orgId=${encodeURIComponent(orgId!)}`),
    enabled: !!orgId,
    refetchInterval: 120_000,
  });
  const pdiPending = (attentionQ.data?.items ?? []).some((i) => i.id === "pdi-none");
  // Quantos testes o líder já fez (o Quociente Positivo é diário e não entra na conta).
  const meQ = useQuery({
    queryKey: ["consciencia", "me", orgId],
    queryFn: () =>
      api<{ retests?: Array<{ instrument: string; status: string }> }>(`/organization/${orgId}/consciencia/me`),
    enabled: !!orgId,
    staleTime: 60_000,
  });
  const tests = (meQ.data?.retests ?? []).filter((r) => r.instrument !== "positividade");
  const testsDone = tests.filter((r) => r.status !== "never").length;
  const briefingText = !meQ.data
    ? "A jornada toda começa pela consciência."
    : testsDone === 0
      ? "A jornada toda começa pela consciência. Faça seus assessments e receba seu diagnóstico de liderança — esta é a porta de entrada da metodologia."
      : testsDone < tests.length
        ? `Você já fez ${testsDone} de ${tests.length} testes. Termine os que faltam para fechar seu diagnóstico de liderança.`
        : "Seu diagnóstico está pronto. Agora é levar para a prática: rituais com o time, metas em dia e a evolução de cada liderado.";
  const orgDash = useQuery({
    queryKey: ["org-dashboard", orgId],
    queryFn: () =>
      api<{ ritualsCount: number; upcomingOccurrences: Array<{ id: string }> }>(`/organization/${orgId}/dashboard`),
    enabled: !!orgId,
    staleTime: 60_000,
  });
  const ritualsDesc = !orgDash.data
    ? "Rituais, agenda e delegações"
    : orgDash.data.ritualsCount === 0
      ? "Nenhum ritual com o time ainda — comece pelos 1:1"
      : `${orgDash.data.ritualsCount} ritua${orgDash.data.ritualsCount === 1 ? "l ativo" : "is ativos"} · ${
          orgDash.data.upcomingOccurrences.length
        } encontro${orgDash.data.upcomingOccurrences.length === 1 ? "" : "s"} nos próximos 7 dias`;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header>
        <div className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: 'var(--pilar-c)' }}>
          Briefing do dia
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold leading-[1.05] tracking-tight md:text-5xl">
          {data?.greeting ?? "Sala de liderança"}
        </h1>
        <p className="mt-3 max-w-xl text-sm text-muted-foreground">
          {briefingText}
        </p>
      </header>

      <AttentionCard />

      <ReassessmentDueCard />

      {data?.initialJourney && (
        <Link
          to="/app/journey"
          className="group flex items-center justify-between gap-4 rounded-2xl border border-accent/40 bg-accent/5 p-5 shadow-sm transition hover:bg-accent/10"
        >
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-widest text-accent">
                Jornada Inicial
              </div>
              <div className="mt-1 font-medium">{data.initialJourney.name}</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Comece por aqui para gerar seu CORE DNA e desbloquear o app.
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-accent transition group-hover:translate-x-1" />
        </Link>
      )}

      <section className="grid gap-3 md:grid-cols-2">
        {/* Módulo C (ativo hoje) */}
        <Tile icon={Brain} label="1. Consciência" desc={!data?.profile?.onboardingCompletedAt ? "Perfil incompleto — clique para finalizar" : "Diagnóstico C.O.R.E. e CORE DNA"} to="/app/consciencia" enabled={hasC} pilar="c" />
        <Tile icon={Compass} label="2. Organização" desc={ritualsDesc} to="/app/organization" enabled={hasC} pilar="o" />
        <Tile icon={Target} label="3. Resultados" desc="Indicadores e metas do time" to="/app/indicators" enabled={hasC} pilar="r" />
        <EvolucaoTile hasC={hasC} pdiPending={pdiPending} />

        
        <div className="md:col-span-2 my-4">
          <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3 px-1 opacity-60" style={{ color: 'var(--pilar-c)' }}>
            Principais da ferramenta
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Tile icon={MessageSquare} label="Feedbacks e 1:1s" desc="Gerir conversas e pulsos de clima" to="/app/pulses" enabled={hasC} />
            <Tile icon={CalendarIcon} label="Agenda do líder" desc="Seu calendário de gestão" to="/app/consciencia/agenda" enabled />
            <Tile icon={NotebookPen} label="Notas & Reuniões" desc="Anotações rápidas e por voz" to="/app/notes" enabled />
            <Tile icon={Sparkles} label="Copiloto IA" desc="Coach e recomendações" to="/app/ai" enabled />
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-accent" />
            <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Últimos avisos
            </h2>
          </div>
          <Link to="/app/notifications" className="text-xs font-medium text-accent hover:underline">
            Ver tudo
          </Link>
        </div>
        <ul className="space-y-2">
          {(data?.notifications ?? []).slice(0, 4).map((n) => (
            <li key={n.id}>
              {/* linkUrl vem do servidor (rotas do app); <a> evita amarrar a tipagem das rotas. */}
              <a
                href={n.linkUrl ?? "/app/notifications"}
                className="block rounded-xl border border-border bg-card p-3 text-sm shadow-sm transition hover:border-accent/50 hover:bg-secondary/40"
              >
                <div className="font-medium">{n.title}</div>
                {n.body && <div className="mt-0.5 text-xs text-muted-foreground">{n.body}</div>}
              </a>
            </li>
          ))}
          {!q.isLoading && (data?.notifications ?? []).length === 0 && (
            <li className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">
              Nada novo por aqui. Tudo tranquilo.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}

function collectModules(features: FeaturesResponse | undefined): Set<string> {
  return collectModulesImpl(features);
}

type DueRetest = {
  instrument: string;
  label: string;
  status: "current" | "warning" | "overdue" | "never";
  dueAt: string | null;
};

/** Avaliações que a empresa pede para refazer e que vencem logo ou venceram. */
function ReassessmentDueCard() {
  const { orgId } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["growth", "due", orgId],
    queryFn: () => api<{ retests: DueRetest[] }>(`/organization/${orgId}/growth/due`),
    enabled: !!orgId,
    staleTime: 10 * 60_000,
  });
  const now = Date.now();
  const due = (q.data?.retests ?? []).filter(
    (r) => r.dueAt && (r.status === "overdue" || new Date(r.dueAt).getTime() - now <= 14 * 86400000),
  );
  if (due.length === 0) return null;
  const late = due.filter((r) => r.status === "overdue");
  return (
    <Link
      to="/app/growth"
      className="group flex items-center justify-between gap-4 rounded-2xl border p-5 shadow-sm transition hover:bg-muted/40"
      style={{ borderColor: "var(--pilar-e)" }}
    >
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "var(--pilar-e)" }}>
          Reavaliação
        </div>
        <div className="mt-1 font-medium">
          {late.length > 0
            ? `${plural(late.length, "avaliação", "avaliações")} com prazo vencido`
            : `${plural(due.length, "avaliação vence", "avaliações vencem")} em breve`}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {due
            .map((r) => {
              const days = Math.ceil((new Date(r.dueAt!).getTime() - now) / 86400000);
              return days < 0 ? `${r.label} (venceu)` : `${r.label} (vence em ${days} dia${days === 1 ? "" : "s"})`;
            })
            .join(" · ")}
        </p>
      </div>
      <span className="shrink-0 text-sm font-medium" style={{ color: "var(--pilar-e)" }}>
        Ver →
      </span>
    </Link>
  );
}

function AttentionCard() {
  const { orgId } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["me", "home", "attention", orgId],
    queryFn: () => api<Attention>(`/me/home/attention?orgId=${encodeURIComponent(orgId!)}`),
    enabled: !!orgId,
    refetchInterval: 120_000,
  });
  const items = q.data?.items ?? [];
  const today = new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(new Date());
  const dayLabel = today.charAt(0).toUpperCase() + today.slice(1);

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-sm md:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Hoje · {dayLabel}
        </div>
        {items.length > 0 && (
          <span className="rounded-full bg-accent/10 px-3 py-1 text-[11px] font-semibold text-accent">
            {items.length} {items.length === 1 ? "ação" : "ações"}
          </span>
        )}
      </div>

      <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight md:text-3xl">
        Quem precisa da sua atenção
      </h2>

      <ul className="mt-4 space-y-3">
        {q.isLoading &&
          [0, 1, 2].map((i) => (
            <li key={i} className="h-[62px] animate-pulse rounded-2xl border border-border bg-muted/40" />
          ))}

        {!q.isLoading && items.length === 0 && (
          <li className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">
            Nada urgente agora. Seus liderados estão em dia com 1:1s, feedbacks e delegações.
          </li>
        )}

        {items.map((it) => {
          const dot =
            it.severity === "high"
              ? "bg-destructive"
              : it.severity === "medium"
                ? "bg-accent"
                : "bg-muted-foreground/40";
          const body = (
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-background px-4 py-3 shadow-sm transition group-hover:border-accent/50 group-hover:bg-secondary/30">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{it.title}</div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">{it.reason}</div>
              </div>
              <span className={"h-2.5 w-2.5 shrink-0 rounded-full " + dot} aria-hidden />
            </div>
          );
          return (
            <li key={it.id} className="group">
              {it.link ? (
                <Link to={it.link} search={(it.linkSearch ?? {}) as never}>
                  {body}
                </Link>
              ) : (
                body
              )}
              {it.actions && it.actions.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-3 px-4 text-xs">
                  {it.link && (
                    <Link to={it.link} search={(it.linkSearch ?? {}) as never} className="font-medium text-primary hover:underline">
                      Atualizar
                    </Link>
                  )}
                  {it.actions.map((a) => (
                    <AttentionAction key={a.label} orgId={orgId!} action={a} />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-5 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            CORE Score do líder <InfoHint text={SCORE_HELP.coreLeader} />
          </span>
          <span className="font-display text-2xl font-semibold">
            {q.data?.coreScore ?? "—"}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {(q.data?.coreScore ?? 0) === 0
            ? "Mede a prática dos últimos 30 dias, não os testes. Sobe quando você realiza rituais, delega com prazo e lança indicadores."
            : "Prática dos últimos 30 dias: rituais realizados (35%), delegações no prazo (35%) e indicadores na meta (30%)."}{" "}
          <Link to="/app/evolution" className="text-accent hover:underline">
            Ver detalhes
          </Link>
        </p>
      </div>
    </section>
  );
}

/** Botão de um card do Hoje que resolve a pendência ali mesmo. */
function AttentionAction({ orgId, action }: { orgId: string; action: AttentionItemAction }) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["me", "home", "attention", orgId] });
  const run = useMutation({
    mutationFn: async () => {
      if (action.kind === "pdi_to_one_on_one") {
        const r = await api<{ scheduledAt: string }>(`/organization/${orgId}/team/${action.membershipId}/pdi/to-next-one-on-one`, {
          method: "POST",
          body: { goalId: action.goalId },
        });
        return `Incluído na pauta do 1:1 de ${new Date(r.scheduledAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}.`;
      }
      if (action.kind === "delegation_done") {
        await api(`/organization/${orgId}/delegations/${action.delegationId}`, { method: "PATCH", body: { status: "done" } });
        return "Delegação concluída.";
      }
      if (action.kind === "feedback_done") {
        await api(`/organization/${orgId}/feedbacks/${action.feedbackId}`, { method: "PATCH", body: { status: "concluido" } });
        return "Acompanhamento registrado.";
      }
      return "";
    },
    onSuccess: (msg) => {
      toast.success(msg);
      void done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (action.kind === "schedule_one_on_one") return <ScheduleOneOnOne orgId={orgId} action={action} onDone={done} />;
  return (
    <button onClick={() => run.mutate()} disabled={run.isPending} className="font-medium text-primary hover:underline disabled:opacity-50">
      {action.label}
    </button>
  );
}

function collectModulesImpl(features: FeaturesResponse | undefined): Set<string> {
  const roles = features?.roles ?? [];
  const isAdmin = roles.includes("super_admin") || roles.includes("neo_admin");
  if (isAdmin || !features) return new Set(["consciencia", "organizacao", "resultado", "evolucao"]);
  const set = new Set<string>();
  for (const [k, actions] of Object.entries(features.features ?? {})) {
    if (Object.values(actions ?? {}).some(Boolean)) set.add(k.split(".")[0]);
  }
  return set;
}

function Tile({
  icon: Icon,
  label,
  desc,
  to,
  enabled,
  pilar,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  desc: string;
  to: string;
  enabled: boolean;
  pilar?: "c" | "o" | "r" | "e";
}) {
  const pilarColor = 
    pilar === "c" ? "var(--pilar-c)" :
    pilar === "o" ? "var(--pilar-o)" :
    pilar === "r" ? "var(--pilar-r)" :
    pilar === "e" ? "var(--pilar-e)" :
    "var(--accent)";

  const inner = (
    <div
      className={
        "flex items-start gap-3 rounded-2xl border p-4 shadow-sm transition " +
        (enabled
          ? "border-border bg-card hover:bg-secondary/40"
          : "border-dashed border-border bg-muted/40 text-muted-foreground")
      }
      style={{
        borderColor: enabled && pilar ? `color-mix(in oklab, ${pilarColor} 30%, var(--border))` : undefined
      }}
    >
      <div
        className={
          "grid h-11 w-11 shrink-0 place-items-center rounded-xl " +
          (enabled ? "" : "bg-muted text-muted-foreground")
        }
        style={{
          backgroundColor: enabled ? `color-mix(in oklab, ${pilarColor} 12%, transparent)` : undefined,
          color: enabled ? pilarColor : undefined
        }}
      >
        <Icon className="h-5 w-5" />
      </div>

      <div className="flex-1">
        <div className="flex items-center gap-2">
          <div className="text-sm font-semibold">{label}</div>
          {!enabled && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-widest">
              Em breve
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
      </div>
    </div>
  );
  return enabled ? <Link to={to}>{inner}</Link> : <div aria-disabled>{inner}</div>;
}

function EvolucaoTile({ hasC, pdiPending }: { hasC: boolean; pdiPending: boolean }) {
  const { orgId } = useCurrentOrg();
  const list = useQuery({
    queryKey: ["pdi-snapshots-briefing", orgId],
    enabled: hasC && !!orgId,
    queryFn: () => api<any[]>(`/organization/${orgId}/jornada/hsh-history`),
  });

  const current = list.data?.[0]?.radarSnapshot;
  const previous = list.data?.[1]?.radarSnapshot;

  const getDelta = () => {
    if (!current || !previous) return null;
    const c = (current.hard || 0) + (current.soft || 0) + (current.heart || 0);
    const p = (previous.hard || 0) + (previous.soft || 0) + (previous.heart || 0);
    if (p === 0) return null;
    const diff = c - p;
    return {
      value: Math.abs(diff),
      isUp: diff > 0,
      isDown: diff < 0,
    };
  };

  const delta = getDelta();
  const desc = pdiPending
    ? "PDI não iniciado — comece seu crescimento"
    : delta
      ? `Evolução de ${delta.value} pontos no Radar HSH ${delta.isUp ? "↑" : "↓"}`
      : "Ciclo em evolução — acompanhe o PDI";

  return (
    <Tile
      icon={Sparkles}
      label="4. Evolução"
      desc={desc}
      to="/app/pdis"
      enabled={hasC}
      pilar="e"
    />
  );
}

function defaultSlot() {
  const d = new Date(Date.now() + 86_400_000);
  d.setHours(10, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T10:00`;
}

/** Marca um 1:1 sem sair do Hoje: escolhe o liderado (se preciso), data e hora. */
function ScheduleOneOnOne({
  orgId,
  action,
  onDone,
}: {
  orgId: string;
  action: { label: string; subjectUserId?: string };
  onDone: () => unknown;
}) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState(defaultSlot);
  const [who, setWho] = useState(action.subjectUserId ?? "");
  const team = useQuery({
    queryKey: ["team", orgId, "for-1on1"],
    enabled: open && !action.subjectUserId,
    queryFn: () => api<Array<{ userId: string; fullName: string; email: string }>>(`/organization/${orgId}/team`),
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/one-on-ones`, {
        method: "POST",
        body: { subjectUserId: who, scheduledAt: new Date(when).toISOString() },
      }),
    onSuccess: () => {
      toast.success(`1:1 marcado para ${new Date(when).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.`);
      setOpen(false);
      void onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="font-medium text-primary hover:underline">{action.label}</button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-4">
        <div className="text-sm font-semibold">Marcar 1:1</div>
        {!action.subjectUserId && (
          <select
            value={who}
            onChange={(e) => setWho(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">{team.isLoading ? "Carregando…" : "Escolha o liderado"}</option>
            {(team.data ?? []).map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName || m.email}
              </option>
            ))}
          </select>
        )}
        <input
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
        />
        <button
          onClick={() => save.mutate()}
          disabled={!who || !when || save.isPending}
          className="h-9 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {save.isPending ? "Marcando…" : "Marcar"}
        </button>
      </PopoverContent>
    </Popover>
  );
}
