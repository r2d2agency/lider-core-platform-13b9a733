import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { NineBoxCard } from "@/components/ninebox/NineBoxPanel";
import { MemberGoalWork } from "@/components/goals/MemberGoalWork";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Award,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  ClipboardPlus,
  FileBarChart,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Users2,
  Workflow,
} from "lucide-react";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { Button } from "@/components/ui/button";
import { KudosWall } from "@/components/kudos/KudosWall";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/app/team/$membershipId")({
  component: MemberDetail,
});

type Autonomy = "n1_direciono" | "n2_acompanho" | "n3_valido" | "n4_delego" | "n5_autonomo";
const AUTONOMY_LABEL: Record<Autonomy, string> = {
  n1_direciono: "N1 — Direciono",
  n2_acompanho: "N2 — Acompanho",
  n3_valido: "N3 — Valido",
  n4_delego: "N4 — Delego",
  n5_autonomo: "N5 — Autônomo",
};

type MemberDetailData = {
  membershipId: string;
  userId: string;
  memberSince?: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  role: string;
  areaName: string | null;
  teamName: string | null;
  profile: {
    roleTitle: string | null;
    expectedDeliverables: string[];
    keyIndicators: string[];
    autonomyLevel: Autonomy;
    strengths: string[];
    developPoints: string[];
    notes: string | null;
    careerNotes?: string | null;
    readyForOtherAreas?: boolean;
  } | null;
  feedbacks: {
    id: string;
    createdAt: string;
    type: string;
    status: string;
    dueAt: string | null;
    followUpAt: string | null;
    authorName: string;
    /** false: feito por outro líder; o conteúdo não vem. */
    mine: boolean;
    fact: string | null;
    expectation: string | null;
    agreement: string | null;
  }[];
  delegations: {
    id: string;
    title?: string | null;
    status: string;
    dueAt: string | null;
    createdAt: string;
  }[];
  pdis: {
    id: string;
    title: string;
    focus: string | null;
    summary: string | null;
    status: "ativo" | "concluido" | "pausado" | "cancelado";
    startAt: string;
    reviewAt: string | null;
    createdAt: string;
    updatedAt: string;
    authorName: string;
    mine: boolean;
    goals: Array<{
      id: string;
      status: "a_fazer" | "em_andamento" | "concluido" | "atrasado";
      dueAt: string | null;
      title: string | null;
      action: string | null;
      evidence: string | null;
    }>;
  }[];
  assessments: Array<{
    id: string;
    discPrimary: string | null;
    cerebralPrimary: string | null;
    aiReading: string | null;
    updatedAt: string;
  }>;
  pulseSends: Array<{
    id: string;
    answeredAt: string | null;
    template: { title: string; kind: string };
    answer: { aiSummary: string | null } | null;
  }>;
  oneOnOnes: Array<{
    id: string;
    scheduledAt: string;
    status: string;
    summary: string | null;
    mood: number | null;
  }>;
  career: { events: CareerEvent[] } | null;
};

type CareerEventType =
  "promotion" | "lateral_move" | "area_change" | "hire" | "recognition" | "exit";
type CareerEvent = {
  id: string;
  type: CareerEventType;
  title: string;
  fromLabel: string | null;
  toLabel: string | null;
  notes: string | null;
  occurredAt: string;
};

type GoalWork = {
  parts: Array<{ id: string; title: string; targetValue: number | null; currentValue: number | null; dueAt: string | null; status: string; goal: { id: string; title: string } }>;
  actions: Array<{ id: string; title: string; dueAt: string | null; status: string; goal: { id: string; title: string } }>;
};

const FEEDBACK_TYPE_LABEL: Record<string, string> = {
  positivo: "Positivo",
  corretivo: "Corretivo",
  alinhamento: "Alinhamento",
  cobranca: "Cobrança",
  conflito: "Conflito",
  desligamento: "Desligamento",
  reconhecimento: "Reconhecimento",
  estruturado: "Estruturado",
  informal: "Informal",
};
const FEEDBACK_STATUS_LABEL: Record<string, string> = {
  registrado: "Registrado",
  em_acompanhamento: "Em acompanhamento",
  concluido: "Concluído",
  reaberto: "Reaberto",
};
const PDI_STATUS: Record<string, { label: string; cls: string }> = {
  ativo: { label: "Ativo", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  concluido: { label: "Concluído", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  pausado: { label: "Pausado", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  cancelado: { label: "Cancelado", cls: "bg-secondary text-muted-foreground" },
};
const PDI_GOAL_STATUS: Record<string, { label: string; cls: string }> = {
  a_fazer: { label: "A fazer", cls: "bg-secondary text-foreground" },
  em_andamento: { label: "Em andamento", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  concluido: { label: "Concluído", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  atrasado: { label: "Atrasado", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};
const ONE_STATUS: Record<string, string> = {
  scheduled: "Agendada",
  in_progress: "Em andamento",
  done: "Realizada",
  canceled: "Cancelada",
};
const DELEG_STATUS: Record<string, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  blocked: "Bloqueada",
  done: "Concluída",
  canceled: "Cancelada",
};

const DAY = 24 * 60 * 60 * 1000;
function daysSince(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso).getTime();
  if (isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d) / DAY));
}
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}
function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
function agoLabel(days: number | null) {
  if (days === null) return "nunca";
  if (days === 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}
const isLate = (dueAt: string | null, done: boolean) => !done && !!dueAt && new Date(dueAt).getTime() < Date.now();
const pdiGoalDone = (s: string) => s === "concluido";

type Attention = {
  key: string;
  tone: "danger" | "warn" | "info";
  text: string;
  cta: { label: string; to: string; search?: Record<string, string> };
};

function MemberDetail() {
  const { membershipId } = Route.useParams();
  const { orgId } = useCurrentOrg();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<
    "visao" | "timeline" | "metas" | "feedbacks" | "assessments" | "onezone" | "rituais" | "carreira"
  >("visao");

  const q = useQuery<MemberDetailData>({
    queryKey: ["team", "member", orgId, membershipId],
    enabled: !!orgId,
    queryFn: () => api<MemberDetailData>(`/organization/${orgId}/team/${membershipId}`),
  });
  const m = q.data;
  const work = useQuery({
    queryKey: ["member-goal-work", orgId, m?.userId],
    enabled: !!orgId && !!m?.userId,
    queryFn: () => api<GoalWork>(`/organization/${orgId}/members/${m!.userId}/goal-work`),
  });

  const facts = useMemo(() => {
    if (!m) return null;
    const now = Date.now();
    const openDelegs = m.delegations.filter((d) => !["done", "canceled"].includes(d.status));
    const overdueDelegs = openDelegs.filter((d) => isLate(d.dueAt, false));
    const lastFeedback = m.feedbacks[0] ?? null;
    const feedbackDays = daysSince(lastFeedback?.createdAt);
    const pastOnes = m.oneOnOnes
      .filter((o) => o.status !== "canceled" && (o.status === "done" || new Date(o.scheduledAt).getTime() < now))
      .sort((a, b) => +new Date(b.scheduledAt) - +new Date(a.scheduledAt));
    const lastOne = pastOnes[0] ?? null;
    const nextOne =
      m.oneOnOnes
        .filter((o) => o.status === "scheduled" && new Date(o.scheduledAt).getTime() >= now)
        .sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt))[0] ?? null;
    const activePdi = m.pdis.find((p) => p.status === "ativo") ?? null;
    const pdiDone = activePdi ? activePdi.goals.filter((g) => pdiGoalDone(g.status)).length : 0;
    const pdiPct = activePdi && activePdi.goals.length ? pdiDone / activePdi.goals.length : null;
    const pdiLate = activePdi
      ? activePdi.goals.filter((g) => g.status === "atrasado" || isLate(g.dueAt, pdiGoalDone(g.status)))
      : [];
    const feedbacks90 = m.feedbacks.filter((f) => (daysSince(f.createdAt) ?? 999) <= 90).length;
    return {
      openDelegs,
      overdueDelegs,
      lastFeedback,
      feedbackDays,
      lastOne,
      lastOneDays: daysSince(lastOne?.scheduledAt),
      nextOne,
      activePdi,
      pdiDone,
      pdiPct,
      pdiLate,
      feedbacks90,
    };
  }, [m]);

  if (q.isLoading || !m || !facts || !orgId) {
    return (
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </div>
      </div>
    );
  }

  const first = m.fullName.split(" ")[0];
  const para = { para: m.userId };

  // O que conversar agora: só fatos, do mais urgente ao menos.
  const attention: Attention[] = [];
  for (const d of facts.overdueDelegs.slice(0, 3))
    attention.push({
      key: "d" + d.id,
      tone: "danger",
      text: `Delegação atrasada: “${d.title ?? "Delegação"}” (prazo ${d.dueAt ? fmtDate(d.dueAt) : "—"})`,
      cta: { label: "Ver delegações", to: "/app/organization/delegations" },
    });
  for (const p of (work.data?.parts ?? []).filter((x) => isLate(x.dueAt, x.status === "done")).slice(0, 2))
    attention.push({
      key: "p" + p.id,
      tone: "danger",
      text: `Parte da meta “${p.goal.title}” passou do prazo (${p.currentValue ?? 0} de ${p.targetValue ?? "—"})`,
      cta: { label: "Abrir meta", to: "/app/organization/cycles", search: { goal: p.goal.id } },
    });
  for (const a of (work.data?.actions ?? []).filter((x) => isLate(x.dueAt, x.status === "done")).slice(0, 2))
    attention.push({
      key: "a" + a.id,
      tone: "warn",
      text: `Ação do plano atrasada: “${a.title}” (${a.goal.title})`,
      cta: { label: "Abrir meta", to: "/app/organization/cycles", search: { goal: a.goal.id } },
    });
  if (facts.pdiLate.length > 0)
    attention.push({
      key: "pdi-late",
      tone: "warn",
      text: `${facts.pdiLate.length} meta(s) do PDI atrasada(s)`,
      cta: { label: "Abrir PDI", to: "/app/pdis", search: { subjectUserId: m.userId } },
    });
  if (!facts.activePdi)
    attention.push({
      key: "no-pdi",
      tone: "info",
      text: `${first} não tem PDI ativo`,
      cta: { label: "Criar PDI", to: "/app/pdis", search: { subjectUserId: m.userId } },
    });
  if (facts.feedbackDays === null || facts.feedbackDays > 30)
    attention.push({
      key: "fb",
      tone: facts.feedbackDays === null ? "info" : "warn",
      text:
        facts.feedbackDays === null
          ? `Nenhum feedback registrado para ${first}`
          : `Último feedback ${agoLabel(facts.feedbackDays)}`,
      cta: { label: "Dar feedback", to: "/app/feedbacks", search: para },
    });
  if (!facts.nextOne && (facts.lastOneDays === null || facts.lastOneDays > 21))
    attention.push({
      key: "one",
      tone: facts.lastOneDays === null ? "info" : "warn",
      text: facts.lastOneDays === null ? "Nenhum 1:1 ainda" : `Último 1:1 ${agoLabel(facts.lastOneDays)} e nenhum agendado`,
      cta: { label: "Agendar 1:1", to: "/app/one-on-ones", search: para },
    });

  const timeline = buildTimeline(m);
  const tabs = [
    { key: "visao", label: "Visão geral", icon: Info },
    { key: "metas", label: "Metas e PDI", icon: Target },
    { key: "feedbacks", label: `Feedbacks (${m.feedbacks.length})`, icon: MessageSquare },
    { key: "onezone", label: `1:1s (${m.oneOnOnes.length})`, icon: Users2 },
    { key: "timeline", label: "Histórico", icon: ClipboardList },
    { key: "assessments", label: "Perfil e pulsos", icon: FileBarChart },
    { key: "rituais", label: "Rituais", icon: Workflow },
    ...(m.career ? [{ key: "carreira" as const, label: "Carreira", icon: Lock }] : []),
  ] as const;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate({ to: "/app/team" })}
          aria-label="Voltar"
          className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-secondary"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Button variant="outline" className="rounded-full" onClick={() => setEditing(true)}>
          <Pencil className="mr-2 h-3.5 w-3.5" /> Editar perfil
        </Button>
      </div>

      {/* Identidade + o essencial */}
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm md:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={m.fullName} url={m.avatarUrl} size={80} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl leading-none text-foreground">{m.fullName}</h1>
            <div className="mt-1 text-sm text-muted-foreground">
              {m.profile?.roleTitle ?? (
                <button onClick={() => setEditing(true)} className="underline-offset-2 hover:underline">
                  Sem cargo definido · definir
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
              {m.areaName && <Chip icon={ClipboardList}>{m.areaName}</Chip>}
              {m.teamName && <Chip icon={Users2}>{m.teamName}</Chip>}
              <Chip icon={Award}>{AUTONOMY_LABEL[m.profile?.autonomyLevel ?? "n2_acompanho"]}</Chip>
              {m.memberSince && (
                <Chip icon={Calendar}>
                  Na equipe desde {new Date(m.memberSince).toLocaleDateString("pt-BR", { month: "short", year: "numeric" })}
                </Chip>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Fact
            label="Último 1:1"
            value={facts.lastOne ? agoLabel(facts.lastOneDays) : "Nenhum"}
            hint={facts.nextOne ? `Próximo: ${fmtDateTime(facts.nextOne.scheduledAt)}` : "Nenhum agendado"}
            tone={facts.nextOne ? "ok" : facts.lastOneDays === null || facts.lastOneDays > 21 ? "warn" : "neutral"}
            onClick={() => setTab("onezone")}
          />
          <Fact
            label="Último feedback"
            value={facts.lastFeedback ? agoLabel(facts.feedbackDays) : "Nenhum"}
            hint={
              facts.lastFeedback
                ? `${FEEDBACK_TYPE_LABEL[facts.lastFeedback.type] ?? facts.lastFeedback.type} · ${facts.feedbacks90} nos últimos 90 dias`
                : "Registre o primeiro"
            }
            tone={facts.feedbackDays === null || facts.feedbackDays > 30 ? "warn" : "ok"}
            onClick={() => setTab("feedbacks")}
          />
          <Fact
            label="PDI"
            value={
              facts.activePdi
                ? facts.pdiPct != null
                  ? `${Math.round(facts.pdiPct * 100)}% concluído`
                  : "Ativo, sem metas"
                : "Sem PDI ativo"
            }
            hint={
              facts.activePdi
                ? `${facts.pdiDone} de ${facts.activePdi.goals.length} metas${facts.pdiLate.length ? ` · ${facts.pdiLate.length} atrasada(s)` : ""}`
                : "Crie em Desenvolvimento › PDIs"
            }
            tone={!facts.activePdi ? "warn" : facts.pdiLate.length ? "danger" : "ok"}
            onClick={() => setTab("metas")}
          />
          <Fact
            label="Delegações"
            value={`${facts.openDelegs.length} em aberto`}
            hint={facts.overdueDelegs.length ? `${facts.overdueDelegs.length} atrasada(s)` : "Nenhuma atrasada"}
            tone={facts.overdueDelegs.length ? "danger" : "neutral"}
            onClick={() => setTab("timeline")}
          />
        </div>
      </section>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
        {tabs.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-colors " +
                (active ? "bg-foreground text-background" : "border border-border bg-card text-foreground hover:bg-secondary")
              }
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          );
        })}
      </div>

      {tab === "visao" && (
        <>
          <Section title={`O que conversar com ${first} agora`}>
            <div className="space-y-2 p-4 pt-0">
              {attention.length === 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Nada pendente. Bom momento para um reconhecimento.
                  <Link to="/app/feedbacks" search={para} className="ml-auto text-xs font-medium text-primary hover:underline">
                    Reconhecer →
                  </Link>
                </div>
              ) : (
                attention.map((a) => (
                  <div
                    key={a.key}
                    className={
                      "flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm " +
                      (a.tone === "danger"
                        ? "border-rose-500/30 bg-rose-500/5"
                        : a.tone === "warn"
                          ? "border-amber-500/30 bg-amber-500/5"
                          : "border-border bg-secondary/30")
                    }
                  >
                    <span
                      className={
                        "h-2 w-2 shrink-0 rounded-full " +
                        (a.tone === "danger" ? "bg-rose-500" : a.tone === "warn" ? "bg-amber-500" : "bg-muted-foreground")
                      }
                    />
                    <span className="min-w-0 flex-1">{a.text}</span>
                    <Link to={a.cta.to} search={a.cta.search ?? {}} className="text-xs font-medium text-primary hover:underline">
                      {a.cta.label} →
                    </Link>
                  </div>
                ))
              )}
            </div>
          </Section>

          <Section title="Parte nas metas do time e ações" action={{ label: "Ver metas e PDI", onClick: () => setTab("metas") }}>
            <div className="p-4 pt-0">
              <MemberGoalWork orgId={orgId} userId={m.userId} compact />
            </div>
          </Section>

          {(m.profile?.expectedDeliverables?.length ?? 0) + (m.profile?.strengths?.length ?? 0) + (m.profile?.developPoints?.length ?? 0) > 0 ? (
            <Section title="O que se espera e onde desenvolver" action={{ label: "Editar", onClick: () => setEditing(true) }}>
              <div className="grid gap-4 p-4 pt-0 sm:grid-cols-3">
                <TagList title="Entregas esperadas" items={m.profile?.expectedDeliverables ?? []} cls="bg-secondary text-foreground" />
                <TagList title="Pontos fortes" items={m.profile?.strengths ?? []} cls="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" />
                <TagList title="A desenvolver" items={m.profile?.developPoints ?? []} cls="bg-amber-500/10 text-amber-700 dark:text-amber-300" />
              </div>
            </Section>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-card p-4 text-sm text-muted-foreground">
              Defina o cargo, as entregas esperadas, os pontos fortes e o que {first} precisa desenvolver.
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                Completar perfil
              </Button>
            </div>
          )}

          <NineBoxCard orgId={orgId} membershipId={membershipId} name={m.fullName} />

          <Section title="Últimas atividades" action={{ label: "Ver histórico", onClick: () => setTab("timeline") }}>
            <div className="divide-y divide-border">
              {timeline.length === 0 && <div className="p-4 text-sm text-muted-foreground">Nenhuma atividade registrada ainda.</div>}
              {timeline.slice(0, 5).map((t, i) => (
                <TimelineRow key={i} item={t} />
              ))}
            </div>
          </Section>

          <div>
            <div className="mb-3 text-[13px] font-semibold text-foreground">Ações rápidas com {first}</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <QuickAction icon={MessageSquarePlus} label="Dar feedback" to="/app/feedbacks" search={para} />
              <QuickAction icon={CalendarPlus} label="Agendar 1:1" to="/app/one-on-ones" search={para} />
              <QuickAction icon={ClipboardPlus} label="Criar delegação" to="/app/organization/delegations" search={para} />
              <QuickAction icon={Pencil} label={facts.activePdi ? "Abrir PDI" : "Criar PDI"} to="/app/pdis" search={{ subjectUserId: m.userId }} />
              <QuickAction
                icon={Sparkles}
                label="Preparar conversa"
                to="/app/ai"
                search={{
                  q: `Me ajude a preparar a próxima conversa com ${first}. Pendências: ${attention.map((a) => a.text).join("; ") || "nenhuma"}.`,
                }}
                tint="violet"
              />
            </div>
          </div>
        </>
      )}

      {tab === "timeline" && (
        <Section title="Histórico">
          <div className="divide-y divide-border">
            {timeline.length === 0 && <div className="p-4 text-sm text-muted-foreground">Sem eventos.</div>}
            {timeline.map((t, i) => (
              <TimelineRow key={i} item={t} />
            ))}
          </div>
        </Section>
      )}

      {tab === "metas" && (
        <>
          <Section title="Parte nas metas do time e ações">
            <div className="p-4 pt-0">
              <MemberGoalWork orgId={orgId} userId={m.userId} />
            </div>
          </Section>
          <PdiSection member={m} />
        </>
      )}

      {tab === "feedbacks" && (
        <Section title="Feedbacks" action={{ label: "Dar feedback", onClick: () => navigate({ to: "/app/feedbacks", search: para }) }}>
          <div className="divide-y divide-border">
            {m.feedbacks.length === 0 && (
              <div className="p-4 text-sm text-muted-foreground">
                Nenhum feedback ligado a {first}. Ao registrar, escolha {first} em “Para quem”.
              </div>
            )}
            {m.feedbacks.map((f) => (
              <div key={f.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {FEEDBACK_TYPE_LABEL[f.type] ?? f.type}
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-normal">
                      {FEEDBACK_STATUS_LABEL[f.status] ?? f.status}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {fmtDate(f.createdAt)} · por {f.authorName}
                  </div>
                </div>
                {f.mine ? (
                  <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {f.fact && (
                      <p>
                        <b className="text-foreground">Fato:</b> {f.fact}
                      </p>
                    )}
                    {f.expectation && (
                      <p>
                        <b className="text-foreground">Esperado:</b> {f.expectation}
                      </p>
                    )}
                    {f.agreement && (
                      <p>
                        <b className="text-foreground">Combinado:</b> {f.agreement}
                      </p>
                    )}
                    {f.followUpAt && <p>Retomar em {fmtDate(f.followUpAt)}</p>}
                  </div>
                ) : (
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Lock className="h-3 w-3" /> O conteúdo fica com quem deu o feedback.
                  </p>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {tab === "assessments" && (
        <>
          <Section title="Perfil comportamental">
            <div className="divide-y divide-border">
              {m.assessments.length === 0 && (
                <div className="p-4 text-sm text-muted-foreground">Nenhuma leitura de perfil registrada ainda.</div>
              )}
              {m.assessments.map((a) => (
                <div key={a.id} className="p-4 text-sm">
                  <div className="flex items-center gap-2">
                    {a.discPrimary && (
                      <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        DISC {a.discPrimary}
                      </span>
                    )}
                    {a.cerebralPrimary && (
                      <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                        {a.cerebralPrimary}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">Atualizado em {fmtDate(a.updatedAt)}</span>
                  </div>
                  {a.aiReading && <p className="mt-2 text-xs text-muted-foreground">{a.aiReading}</p>}
                </div>
              ))}
            </div>
          </Section>
          <Section title="Pulsos respondidos">
            <div className="divide-y divide-border">
              {m.pulseSends.length === 0 && <div className="p-4 text-sm text-muted-foreground">Nenhum pulso respondido ainda.</div>}
              {m.pulseSends.map((p) => (
                <div key={p.id} className="flex items-start justify-between gap-4 p-4">
                  <div>
                    <div className="text-sm font-medium">{p.template.title}</div>
                    {p.answer?.aiSummary && <div className="text-xs text-muted-foreground">{p.answer.aiSummary}</div>}
                  </div>
                  <div className="text-xs text-muted-foreground">{p.answeredAt ? fmtDate(p.answeredAt) : "—"}</div>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}

      {tab === "onezone" && (
        <Section title="1:1s" action={{ label: "Agendar 1:1", onClick: () => navigate({ to: "/app/one-on-ones", search: para }) }}>
          <div className="divide-y divide-border">
            {m.oneOnOnes.length === 0 && <div className="p-4 text-sm text-muted-foreground">Nenhum 1:1 com {first} ainda.</div>}
            {m.oneOnOnes.map((o) => (
              <div key={o.id} className="flex items-start justify-between gap-4 p-4">
                <div>
                  <div className="text-sm font-medium">{fmtDateTime(o.scheduledAt)}</div>
                  {o.summary && <div className="text-xs text-muted-foreground">{o.summary}</div>}
                  {o.mood != null && <div className="text-[11px] text-muted-foreground">Humor: {o.mood}/5</div>}
                </div>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{ONE_STATUS[o.status] ?? o.status}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {tab === "rituais" && (
        <Section title="Rituais">
          <div className="p-4 text-sm text-muted-foreground">
            Rituais organizacionais em{" "}
            <Link to="/app/organization/rituals" className="underline">
              Organização · Rituais
            </Link>
            .
          </div>
        </Section>
      )}

      {tab === "carreira" && m.career && <CareerTab orgId={orgId} member={m} onChanged={() => q.refetch()} />}

      <div className="mt-4">
        <KudosWall orgId={orgId} subjectUserId={m.userId} compact />
      </div>

      <Dialog open={editing} onOpenChange={setEditing}>
        {editing && <ProfileDialog orgId={orgId} member={m} onDone={() => setEditing(false)} />}
      </Dialog>
    </div>
  );
}

/** PDI completo: de onde vem, foco, metas com ação, prazo e andamento. */
function PdiSection({ member: m }: { member: MemberDetailData }) {
  const first = m.fullName.split(" ")[0];
  const pdis = [...m.pdis].sort(
    (a, b) => Number(b.status === "ativo") - Number(a.status === "ativo") || +new Date(b.updatedAt) - +new Date(a.updatedAt),
  );
  return (
    <Section title="PDI · Plano de desenvolvimento">
      <div className="space-y-3 p-4 pt-0">
        <p className="text-xs text-muted-foreground">
          O PDI é criado pelo líder em <b className="text-foreground">Desenvolvimento › PDIs</b> e fica ligado a {first}. Cada meta tem
          uma ação concreta, um prazo e um andamento.
        </p>
        {pdis.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            {first} ainda não tem PDI.
            <Button asChild size="sm">
              <Link to="/app/pdis" search={{ subjectUserId: m.userId, status: undefined }}>
                Criar PDI
              </Link>
            </Button>
          </div>
        )}
        {pdis.map((p) => {
          const done = p.goals.filter((g) => pdiGoalDone(g.status)).length;
          const pct = p.goals.length ? done / p.goals.length : 0;
          const st = PDI_STATUS[p.status] ?? { label: p.status, cls: "bg-secondary" };
          const reviewLate = p.status === "ativo" && isLate(p.reviewAt, false);
          return (
            <div key={p.id} className="rounded-2xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{p.title}</span>
                    <span className={"rounded-full px-2 py-0.5 text-[11px] font-medium " + st.cls}>{st.label}</span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Criado por {p.authorName} em {new Date(p.createdAt).toLocaleDateString("pt-BR")}
                    {p.reviewAt && (
                      <span className={reviewLate ? "font-medium text-rose-600" : ""}>
                        {" "}
                        · revisão {reviewLate ? "vencida em" : "em"} {new Date(p.reviewAt).toLocaleDateString("pt-BR")}
                      </span>
                    )}{" "}
                    · atualizado {agoLabel(daysSince(p.updatedAt))}
                  </div>
                  {p.focus && (
                    <div className="mt-1 text-sm">
                      <b>Foco:</b> {p.focus}
                    </div>
                  )}
                </div>
                {p.mine && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/app/pdis" search={{ subjectUserId: m.userId, status: undefined }}>
                      Abrir PDI
                    </Link>
                  </Button>
                )}
              </div>

              <div className="mt-3">
                <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                  <span>
                    {done} de {p.goals.length} metas concluídas
                  </span>
                  <span>{Math.round(pct * 100)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct * 100}%` }} />
                </div>
              </div>

              {p.mine ? (
                p.goals.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {p.goals.map((g) => {
                      const late = g.status === "atrasado" || isLate(g.dueAt, pdiGoalDone(g.status));
                      const gs = late ? PDI_GOAL_STATUS.atrasado : PDI_GOAL_STATUS[g.status];
                      return (
                        <li key={g.id} className="rounded-xl border border-border/70 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <span className="text-sm font-medium">{g.title}</span>
                            <span className={"rounded-full px-2 py-0.5 text-[11px] font-medium " + gs.cls}>{gs.label}</span>
                          </div>
                          {g.action && <p className="mt-1 text-xs text-muted-foreground">Ação: {g.action}</p>}
                          <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                            {g.dueAt && <span>Prazo {new Date(g.dueAt).toLocaleDateString("pt-BR")}</span>}
                            {g.evidence && <span>Evidência: {g.evidence}</span>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">Este PDI ainda não tem metas. Abra o PDI para adicionar.</p>
                )
              ) : (
                <p className="mt-3 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Lock className="h-3 w-3" /> O conteúdo do PDI fica com quem conduz. Aqui você vê só o andamento.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function Fact({
  label,
  value,
  hint,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  tone: "ok" | "warn" | "danger" | "neutral";
  onClick: () => void;
}) {
  const dot =
    tone === "ok" ? "bg-emerald-500" : tone === "warn" ? "bg-amber-500" : tone === "danger" ? "bg-rose-500" : "bg-muted-foreground/40";
  return (
    <button onClick={onClick} className="rounded-2xl border border-border bg-background p-3 text-left transition hover:border-primary/40">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={"h-1.5 w-1.5 rounded-full " + dot} /> {label}
      </div>
      <div className="mt-1 text-sm font-semibold text-foreground">{value}</div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>
    </button>
  );
}

function TagList({ title, items, cls }: { title: string; items: string[]; cls: string }) {
  return (
    <div>
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {items.length === 0 ? (
          <span className="text-xs text-muted-foreground">Nada registrado.</span>
        ) : (
          items.map((s) => (
            <span key={s} className={"rounded-full px-2.5 py-1 text-xs " + cls}>
              {s}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

/* -------------------- pieces -------------------- */

function Avatar({ name, url, size = 44 }: { name: string; url: string | null; size?: number }) {
  const style = { width: size, height: size };
  if (url) return <img src={url} alt={name} className="rounded-full object-cover" style={style} />;
  return (
    <div
      className="grid place-items-center rounded-full bg-secondary font-semibold text-foreground"
      style={{ ...style, fontSize: size / 3 }}
    >
      {initials(name) || "·"}
    </div>
  );
}

function AlertDot() {
  return <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />;
}

function Chip({ icon: Icon, children }: { icon: typeof Info; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      <span>{children}</span>
    </span>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: { label: string; onClick: () => void };
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card">
      <header className="flex items-center justify-between px-4 pt-4">
        <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
        {action && (
          <button
            onClick={action.onClick}
            className="text-xs font-medium text-accent hover:underline"
          >
            {action.label}
          </button>
        )}
      </header>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/* Histórico */

type TL = {
  date: string;
  title: string;
  detail: string;
  status: { label: string; className: string };
  tone: "danger" | "warn" | "ok" | "info";
  icon: typeof CheckCircle2;
};

const TONE_CLS = {
  danger: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  warn: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  ok: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  info: "bg-secondary text-foreground",
} as const;

/** Fatos registrados, do mais recente ao mais antigo. */
function buildTimeline(m: MemberDetailData): TL[] {
  const items: TL[] = [];
  for (const d of m.delegations.slice(0, 15)) {
    const late = isLate(d.dueAt, ["done", "canceled"].includes(d.status));
    const tone: TL["tone"] = late ? "danger" : d.status === "done" ? "ok" : "info";
    items.push({
      date: d.createdAt,
      title: d.title ?? "Delegação",
      detail: `Delegação${d.dueAt ? ` · prazo ${fmtDate(d.dueAt)}` : ""}`,
      status: { label: late ? "Atrasada" : DELEG_STATUS[d.status] ?? d.status, className: TONE_CLS[tone] },
      tone,
      icon: ClipboardList,
    });
  }
  for (const f of m.feedbacks.slice(0, 10)) {
    items.push({
      date: f.createdAt,
      title: `Feedback · ${FEEDBACK_TYPE_LABEL[f.type] ?? f.type}`,
      detail: f.mine ? f.fact ?? "" : `por ${f.authorName}`,
      status: { label: FEEDBACK_STATUS_LABEL[f.status] ?? f.status, className: TONE_CLS.ok },
      tone: "ok",
      icon: MessageSquare,
    });
  }
  for (const o of m.oneOnOnes.slice(0, 10)) {
    const future = new Date(o.scheduledAt).getTime() > Date.now();
    items.push({
      date: o.scheduledAt,
      title: future ? "1:1 agendado" : "1:1",
      detail: o.summary ?? "",
      status: { label: ONE_STATUS[o.status] ?? o.status, className: TONE_CLS[future ? "info" : "ok"] },
      tone: future ? "info" : "ok",
      icon: Users2,
    });
  }
  for (const p of m.pdis) {
    items.push({
      date: p.createdAt,
      title: `PDI criado: ${p.title}`,
      detail: `por ${p.authorName}`,
      status: { label: PDI_STATUS[p.status]?.label ?? p.status, className: TONE_CLS.info },
      tone: "info",
      icon: Target,
    });
  }
  return items.sort((a, b) => +new Date(b.date) - +new Date(a.date));
}

function TimelineRow({ item }: { item: TL }) {
  const Icon = item.icon;
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className={"grid h-8 w-8 shrink-0 place-items-center rounded-full " + TONE_CLS[item.tone]}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="w-14 shrink-0 text-xs text-muted-foreground">{fmtDate(item.date)}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">{item.title}</div>
        {item.detail && <div className="truncate text-xs text-muted-foreground">{item.detail}</div>}
      </div>
      <span className={"hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold sm:inline-flex " + item.status.className}>
        {item.status.label}
      </span>
    </div>
  );
}

function QuickAction({
  icon: Icon,
  label,
  to,
  search,
  tint = "accent",
}: {
  icon: typeof MessageSquare;
  label: string;
  to: string;
  search?: Record<string, any>;
  tint?: "accent" | "violet";
}) {
  const cls =
    tint === "violet"
      ? "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300"
      : "bg-accent/10 text-accent";
  return (
    <Link
      to={to}
      search={search || {}}
      className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-3 text-center hover:bg-secondary"
    >
      <span className={"grid h-10 w-10 place-items-center rounded-xl " + cls}>
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <span className="text-[11px] font-medium text-foreground">{label}</span>
    </Link>
  );
}

/* -------------------- Carreira (RH / responsável apenas) -------------------- */

const CAREER_EVENT_META: Record<CareerEventType, string> = {
  promotion: "Promoção",
  lateral_move: "Movimentação lateral",
  area_change: "Mudança de área",
  hire: "Contratação",
  recognition: "Reconhecimento",
  exit: "Desligamento",
};

function CareerTab({
  orgId,
  member,
  onChanged,
}: {
  orgId: string;
  member: MemberDetailData;
  onChanged: () => void;
}) {
  const [careerNotes, setCareerNotes] = useState(member.profile?.careerNotes ?? "");
  const [readyForOtherAreas, setReadyForOtherAreas] = useState(
    member.profile?.readyForOtherAreas ?? false,
  );
  const [addingEvent, setAddingEvent] = useState(false);

  const saveNotes = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/team/${member.membershipId}/career-notes`, {
        method: "PUT",
        body: { careerNotes: careerNotes || null, readyForOtherAreas },
      }),
    onSuccess: () => {
      toast.success("Informações de carreira salvas.");
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delEvent = useMutation({
    mutationFn: (id: string) =>
      api(`/organization/${orgId}/team/${member.membershipId}/career-events/${id}`, {
        method: "DELETE",
      }),
    onSuccess: onChanged,
  });

  const events = member.career?.events ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-xl border border-amber-200/60 bg-amber-500/5 p-3 text-xs text-amber-800 dark:border-amber-500/25 dark:text-amber-300">
        <Lock className="h-3.5 w-3.5 shrink-0" /> Visível apenas para RH / responsável da
        organização.
      </div>

      <Section title="Informações para decisões de carreira">
        <div className="space-y-3 p-4">
          <div>
            <Label>Notas para decisões de carreira e indicação para outras áreas</Label>
            <Textarea
              rows={4}
              value={careerNotes}
              onChange={(e) => setCareerNotes(e.target.value)}
              placeholder="Observações confidenciais para RH e liderança sênior..."
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={readyForOtherAreas}
              onChange={(e) => setReadyForOtherAreas(e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Pronto(a) para indicação a outras áreas
          </label>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => saveNotes.mutate()} disabled={saveNotes.isPending}>
              {saveNotes.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
            </Button>
          </div>
        </div>
      </Section>

      <Section
        title="Histórico de promoção e movimentação"
        action={{
          label: addingEvent ? "Cancelar" : "+ Registrar evento",
          onClick: () => setAddingEvent((v) => !v),
        }}
      >
        <div className="p-4">
          {addingEvent && (
            <CareerEventForm
              orgId={orgId}
              membershipId={member.membershipId}
              onDone={() => {
                setAddingEvent(false);
                onChanged();
              }}
            />
          )}
          {events.length === 0 ? (
            <div className="text-sm text-muted-foreground">Nenhum evento registrado ainda.</div>
          ) : (
            <ul className="space-y-2">
              {events.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
                >
                  <div>
                    <div className="text-sm font-medium">
                      {CAREER_EVENT_META[ev.type]} · {ev.title}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {ev.fromLabel && `${ev.fromLabel} → `}
                      {ev.toLabel}
                      {(ev.fromLabel || ev.toLabel) && " · "}
                      {new Date(ev.occurredAt).toLocaleDateString("pt-BR")}
                    </div>
                    {ev.notes && <p className="mt-1 text-xs text-muted-foreground">{ev.notes}</p>}
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => delEvent.mutate(ev.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>
    </div>
  );
}

function CareerEventForm({
  orgId,
  membershipId,
  onDone,
}: {
  orgId: string;
  membershipId: string;
  onDone: () => void;
}) {
  const [type, setType] = useState<CareerEventType>("promotion");
  const [title, setTitle] = useState("");
  const [fromLabel, setFromLabel] = useState("");
  const [toLabel, setToLabel] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/team/${membershipId}/career-events`, {
        method: "POST",
        body: {
          type,
          title,
          fromLabel: fromLabel || null,
          toLabel: toLabel || null,
          notes: notes || null,
          occurredAt: new Date(occurredAt).toISOString(),
        },
      }),
    onSuccess: () => {
      toast.success("Evento registrado.");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mb-4 space-y-2.5 rounded-xl border border-border/70 bg-secondary/20 p-3">
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <Label className="text-[11px]">Tipo</Label>
          <Select value={type} onValueChange={(v) => setType(v as CareerEventType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(CAREER_EVENT_META).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-[11px]">Data</Label>
          <Input type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
        </div>
      </div>
      <div>
        <Label className="text-[11px]">Título</Label>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex: Promoção a Coordenador"
        />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <Label className="text-[11px]">De</Label>
          <Input
            value={fromLabel}
            onChange={(e) => setFromLabel(e.target.value)}
            placeholder="Cargo/área anterior"
          />
        </div>
        <div>
          <Label className="text-[11px]">Para</Label>
          <Input
            value={toLabel}
            onChange={(e) => setToLabel(e.target.value)}
            placeholder="Cargo/área novo"
          />
        </div>
      </div>
      <div>
        <Label className="text-[11px]">Notas</Label>
        <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button size="sm" disabled={!title || create.isPending} onClick={() => create.mutate()}>
          {create.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              <Plus className="mr-1 h-3.5 w-3.5" />
              Registrar
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

/* -------------------- Edit dialog (reuse pattern) -------------------- */

function ProfileDialog({
  orgId,
  member,
  onDone,
}: {
  orgId: string;
  member: MemberDetailData;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [roleTitle, setRoleTitle] = useState(member.profile?.roleTitle ?? "");
  const [deliverables, setDeliverables] = useState(
    (member.profile?.expectedDeliverables ?? []).join("\n"),
  );
  const [indicators, setIndicators] = useState((member.profile?.keyIndicators ?? []).join("\n"));
  const [autonomy, setAutonomy] = useState<Autonomy>(
    member.profile?.autonomyLevel ?? "n2_acompanho",
  );
  const [strengths, setStrengths] = useState((member.profile?.strengths ?? []).join(", "));
  const [developPoints, setDevelopPoints] = useState(
    (member.profile?.developPoints ?? []).join(", "),
  );
  const [notes, setNotes] = useState(member.profile?.notes ?? "");

  const save = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/team/${member.membershipId}/profile`, {
        method: "PUT",
        body: {
          roleTitle: roleTitle || null,
          expectedDeliverables: deliverables
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          keyIndicators: indicators
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          autonomyLevel: autonomy,
          strengths: strengths
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          developPoints: developPoints
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          notes: notes || null,
        },
      }),
    onSuccess: () => {
      toast.success("Perfil atualizado");
      qc.invalidateQueries({ queryKey: ["team", "member", orgId, member.membershipId] });
      qc.invalidateQueries({ queryKey: ["team", orgId] });
      onDone();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao salvar"),
  });

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Perfil — {member.fullName}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 py-2">
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <Label>Cargo/Papel</Label>
            <Input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} />
          </div>
          <div>
            <Label>Nível de autonomia</Label>
            <Select value={autonomy} onValueChange={(v) => setAutonomy(v as Autonomy)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(AUTONOMY_LABEL) as Autonomy[]).map((a) => (
                  <SelectItem key={a} value={a}>
                    {AUTONOMY_LABEL[a]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <Label>Entregas esperadas (uma por linha)</Label>
          <Textarea
            value={deliverables}
            onChange={(e) => setDeliverables(e.target.value)}
            className="min-h-[80px]"
          />
        </div>
        <div>
          <Label>Indicadores centrais (um por linha)</Label>
          <Textarea
            value={indicators}
            onChange={(e) => setIndicators(e.target.value)}
            className="min-h-[80px]"
          />
        </div>
        <div>
          <Label>Forças (separadas por vírgula)</Label>
          <Input value={strengths} onChange={(e) => setStrengths(e.target.value)} />
        </div>
        <div>
          <Label>Pontos a desenvolver (separados por vírgula)</Label>
          <Input value={developPoints} onChange={(e) => setDevelopPoints(e.target.value)} />
        </div>
        <div>
          <Label>Notas</Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-[80px]"
          />
        </div>
      </div>
      <DialogFooter>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
          Salvar
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
