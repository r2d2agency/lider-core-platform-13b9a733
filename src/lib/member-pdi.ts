import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { plural } from "@/lib/plural";

export type PdiGoalStatus = "a_fazer" | "em_andamento" | "concluido" | "atrasado" | "bloqueado" | "cancelado";
export type PdiOrigin = "nine_box" | "perfil" | "feedback" | "manual" | "modelo_cargo" | "ia";
export type Cadence = "quinzenal" | "mensal" | "trimestral";

export type MemberPdiGoal = {
  id: string;
  title: string | null;
  focusArea: string | null;
  action: string | null;
  expectedEvidence: string | null;
  evidence: string | null;
  result: string | null;
  dueAt: string | null;
  status: PdiGoalStatus;
  progress: number;
  origin: PdiOrigin | string;
  originRefId: string | null;
  quadrant: string | null;
  teamGoalId: string | null;
  teamGoalTitle: string | null;
  lastUpdateAt: string;
  createdAt: string;
  late: boolean;
  stalled: boolean;
  evidences: Array<{ id: string; description: string; fileUrl: string | null; createdAt: string }>;
};

export type PdiSummary = {
  status: string;
  total: number;
  open: number;
  done: number;
  late: number;
  stalled: number;
  pct: number;
  reviewAt: string | null;
  reviewOverdueDays: number;
  completedAt: string | null;
};

export type MemberPdi = {
  canEdit: boolean;
  canSee: boolean;
  maxGoalsHint: number;
  member: { userId: string; firstName: string; roleTitle: string | null; developPoints: string[]; profileComplete: boolean };
  summary: PdiSummary | null;
  nextOneOnOne: { id: string; scheduledAt: string } | null;
  lastNineBox: { id: string; quadrant: string | null; createdAt: string } | null;
  lastCompleted: { id: string; title: string | null; completedAt: string } | null;
  history: Array<{ id: string; title: string | null; status: string; createdAt: string; completedAt: string | null }>;
  current: {
    id: string;
    title: string | null;
    focus: string | null;
    summary: string | null;
    status: "ativo" | "rascunho";
    reviewCadence: Cadence;
    reviewAt: string | null;
    activatedAt: string | null;
    createdAt: string;
    authorName: string | null;
    goals: MemberPdiGoal[];
    reviews: Array<{ id: string; notes: string | null; reviewedAt: string; oneOnOneId: string | null }>;
    events: Array<{ id: string; kind: string; text: string; createdAt: string }>;
  } | null;
};

export type PdiSuggestions = {
  quadrant: string | null;
  assessmentId: string | null;
  nineBoxGoals: Array<{ id: string; title: string; action: string | null; dueAt: string | null; quadrant: string | null }>;
  profile: Array<{ title: string; focusArea: string }>;
  feedback: Array<{ refId: string; title: string; action: string; createdAt: string }>;
  roles: Array<{ id: string; title: string; items: Array<{ title: string; focusArea?: string; action?: string; expectedEvidence?: string; dueInDays?: number }> }>;
};

export type GoalDraft = {
  key: string;
  /** Meta que já existe no rascunho (ex.: da 9-Box). */
  existingId?: string;
  title: string;
  focusArea: string;
  action: string;
  dueAt: string; // yyyy-mm-dd
  expectedEvidence: string;
  teamGoalId: string | null;
  origin: PdiOrigin;
  originRefId?: string | null;
  quadrant?: string | null;
};

export const ORIGIN_LABEL: Record<string, string> = {
  nine_box: "9-Box",
  perfil: "Perfil",
  feedback: "Feedback",
  manual: "Manual",
  modelo_cargo: "Modelo do cargo",
  ia: "Sugestão da IA",
};

export const GOAL_STATUS: Record<string, { label: string; cls: string }> = {
  a_fazer: { label: "Não iniciada", cls: "bg-secondary text-foreground" },
  em_andamento: { label: "Em andamento", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  concluido: { label: "Concluída", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  bloqueado: { label: "Bloqueada", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  cancelado: { label: "Cancelada", cls: "bg-secondary text-muted-foreground line-through" },
  atrasado: { label: "Atrasada", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};

export const CADENCE_LABEL: Record<Cadence, string> = { quinzenal: "Quinzenal", mensal: "Mensal", trimestral: "Trimestral" };

export const ddmm = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "—";

export function addDaysISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function nextReviewISO(cadence: Cadence, from = new Date()) {
  const d = new Date(from);
  if (cadence === "quinzenal") d.setDate(d.getDate() + 14);
  else if (cadence === "trimestral") d.setMonth(d.getMonth() + 3);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/** Texto do cartão PDI no topo da ficha (tabela de estados da especificação). */
export function pdiCardState(d: MemberPdi | undefined): {
  value: string;
  hint: string;
  tone: "ok" | "warn" | "danger" | "neutral";
} {
  if (!d) return { value: "…", hint: "", tone: "neutral" };
  const s = d.summary;
  const cur = d.current;
  if (!cur || !s) {
    if (d.lastCompleted) return { value: "Sem PDI ativo", hint: `Último PDI concluído em ${ddmm(d.lastCompleted.completedAt)}`, tone: "warn" };
    return { value: "Sem PDI", hint: d.member.profileComplete ? "Criar agora" : "Comece completando o perfil", tone: "warn" };
  }
  if (cur.status === "rascunho") return { value: "PDI em rascunho", hint: `${plural(s.total, "ação", "ações")} · revisar e ativar`, tone: "warn" };
  if (s.reviewOverdueDays > 0) return { value: `${s.pct}% concluído`, hint: `Revisão vencida há ${plural(s.reviewOverdueDays, "dia", "dias")}`, tone: "danger" };
  if (s.late > 0) return { value: `${s.pct}% concluído`, hint: plural(s.late, "meta atrasada", "metas atrasadas"), tone: "warn" };
  return { value: `${s.pct}% concluído`, hint: `${plural(s.open, "meta em aberto", "metas em aberto")} · revisar em ${ddmm(s.reviewAt)}`, tone: "ok" };
}

export const memberPdiKey = (orgId: string, membershipId: string) => ["member-pdi", orgId, membershipId];

export function useMemberPdi(orgId: string | null | undefined, membershipId: string) {
  return useQuery({
    queryKey: memberPdiKey(orgId ?? "", membershipId),
    enabled: !!orgId && !!membershipId,
    queryFn: () => api<MemberPdi>(`/organization/${orgId}/team/${membershipId}/pdi`),
  });
}

export function useMemberPdiMutations(orgId: string, membershipId: string) {
  const qc = useQueryClient();
  const base = `/organization/${orgId}/team/${membershipId}/pdi`;
  // Espera o PDI recarregar antes de a mutação terminar: a meta nova aparece
  // assim que o formulário fecha, sem precisar recarregar a página.
  const refresh = () =>
    Promise.all([
      qc.refetchQueries({ queryKey: memberPdiKey(orgId, membershipId), type: "all" }),
      qc.invalidateQueries({ queryKey: ["ninebox", orgId, membershipId] }),
      qc.invalidateQueries({ queryKey: ["team", "member", orgId, membershipId] }),
    ]);
  return {
    refresh,
    save: useMutation({
      mutationFn: (body: unknown) => api<{ id: string; status: string; reviewAt: string | null }>(base, { method: "POST", body }),
      onSuccess: refresh,
    }),
    activate: useMutation({
      mutationFn: ({ pdiId, ...body }: { pdiId: string; reviewCadence?: Cadence; reviewAt?: string | null }) =>
        api<{ reviewAt: string | null }>(`${base}/${pdiId}/activate`, { method: "POST", body }),
      onSuccess: refresh,
    }),
    close: useMutation({
      mutationFn: ({ pdiId, action, summary }: { pdiId: string; action: "complete" | "archive"; summary?: string }) =>
        api(`${base}/${pdiId}/${action}`, { method: "POST", body: { summary } }),
      onSuccess: refresh,
    }),
    patchPdi: useMutation({
      mutationFn: ({ pdiId, ...body }: { pdiId: string } & Record<string, unknown>) => api(`${base}/${pdiId}`, { method: "PATCH", body }),
      onSuccess: refresh,
    }),
    addGoal: useMutation({
      mutationFn: ({ pdiId, ...body }: { pdiId: string } & Record<string, unknown>) =>
        api(`${base}/${pdiId}/goals`, { method: "POST", body }),
      onSuccess: refresh,
    }),
    patchGoal: useMutation({
      mutationFn: ({ goalId, ...body }: { goalId: string } & Record<string, unknown>) =>
        api(`${base}/goals/${goalId}`, { method: "PATCH", body }),
      onSuccess: refresh,
    }),
    deleteGoal: useMutation({
      mutationFn: (goalId: string) => api(`${base}/goals/${goalId}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
    evidence: useMutation({
      mutationFn: ({ goalId, description }: { goalId: string; description: string }) =>
        api(`${base}/goals/${goalId}/evidence`, { method: "POST", body: { description } }),
      onSuccess: refresh,
    }),
    review: useMutation({
      mutationFn: ({ pdiId, ...body }: { pdiId: string; notes?: string; oneOnOneId?: string }) =>
        api<{ nextReviewAt: string }>(`${base}/${pdiId}/reviews`, { method: "POST", body }),
      onSuccess: refresh,
    }),
  };
}
