import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, getToken } from "./api";

export type CaseStatus = "received" | "triage" | "investigating" | "waiting_info" | "concluded" | "archived";
export type CommitteeRole = "coordinator" | "investigator" | "observer";
export type Severity = "low" | "medium" | "high" | "critical";
export type Outcome = "substantiated" | "partially_substantiated" | "unsubstantiated" | "insufficient_evidence";

export const STATUS_META: Record<CaseStatus, { label: string; cls: string; dot: string; hint: string }> = {
  received: {
    label: "Recebida",
    cls: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    dot: "bg-rose-500",
    hint: "Aguardando o comitê confirmar o recebimento.",
  },
  triage: {
    label: "Em triagem",
    cls: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
    dot: "bg-orange-500",
    hint: "O comitê está avaliando gravidade e quem vai apurar.",
  },
  investigating: {
    label: "Em apuração",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    dot: "bg-amber-500",
    hint: "Fatos sendo apurados: conversas, evidências, testemunhas.",
  },
  waiting_info: {
    label: "Aguardando informações",
    cls: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
    dot: "bg-sky-500",
    hint: "O comitê fez uma pergunta ao denunciante pelo canal.",
  },
  concluded: {
    label: "Concluída",
    cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    dot: "bg-emerald-500",
    hint: "Apuração encerrada com parecer.",
  },
  archived: {
    label: "Arquivada",
    cls: "bg-zinc-200 text-zinc-700 dark:bg-zinc-500/20 dark:text-zinc-300",
    dot: "bg-zinc-400",
    hint: "Encerrada sem apuração (duplicada, fora do escopo…).",
  },
};
export const CASE_FLOW: CaseStatus[] = ["received", "triage", "investigating", "waiting_info", "concluded"];
export const OPEN_STATUSES: CaseStatus[] = ["received", "triage", "investigating", "waiting_info"];

export const SEVERITY_META: Record<Severity, { label: string; cls: string }> = {
  low: { label: "Baixa", cls: "bg-secondary text-muted-foreground" },
  medium: { label: "Média", cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  high: { label: "Alta", cls: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300" },
  critical: { label: "Crítica", cls: "bg-rose-600 text-white" },
};
export const OUTCOME_LABEL: Record<Outcome, string> = {
  substantiated: "Procedente",
  partially_substantiated: "Parcialmente procedente",
  unsubstantiated: "Improcedente",
  insufficient_evidence: "Sem elementos suficientes",
};
export const ROLE_META: Record<CommitteeRole, { label: string; hint: string }> = {
  coordinator: { label: "Coordenador", hint: "Vê todos os casos (exceto onde estiver impedido), distribui e encerra." },
  investigator: { label: "Apurador", hint: "Apura só os casos atribuídos a ele." },
  observer: { label: "Observador", hint: "Vê diagnóstico, plano de ação e números — nunca o conteúdo das denúncias." },
};
export const LOCATION_LABEL: Record<string, string> = {
  presencial: "No local de trabalho",
  remoto: "Remoto / online",
  evento: "Evento ou confraternização",
  viagem: "Viagem a trabalho",
  outro: "Outro lugar",
};
export const AFFECTED_LABEL: Record<string, string> = {
  self: "A própria pessoa que denuncia",
  other: "Outra pessoa",
  group: "Um grupo / equipe",
};
export const RELATION_OPTIONS = [
  "Líder direto",
  "Gestor de outra área",
  "Colega de equipe",
  "Colega de outra área",
  "Subordinado",
  "Cliente ou fornecedor",
  "Não sei",
];

export type CaseSummary = {
  id: string;
  protocol: string | null;
  category: string | null;
  status: CaseStatus;
  severity: Severity | null;
  urgent: boolean;
  identified: boolean;
  createdAt: string;
  updatedAt: string;
  receivedAt: string | null;
  concludedAt: string | null;
  ackDueAt: string | null;
  dueAt: string | null;
  ackOverdue: boolean;
  overdue: boolean;
  assigneeUserId: string | null;
  assigneeName: string | null;
  branch: string | null;
  area: string | null;
  excerpt: string;
  lastReporterActivityAt: string | null;
  lastReporterMessageAt?: string | null;
  outcome: Outcome | null;
};

export type HistoryItem = {
  at: string;
  by: string | null;
  byName: string | null;
  kind: string;
  public?: boolean;
  label: string;
  reason?: string | null;
};

export type CaseDetail = CaseSummary & {
  message: string;
  occurredAt: string | null;
  occurredPeriod: string | null;
  ongoing: boolean | null;
  branchId: string | null;
  areaId: string | null;
  locationType: string | null;
  locationDetail: string | null;
  accused: Array<{ name: string; role?: string | null; relation?: string | null; userId?: string | null }>;
  affected: string | null;
  affectedDetail: string | null;
  hasWitnesses: boolean | null;
  witnesses: string | null;
  reportedBefore: boolean | null;
  reportedBeforeDetail: string | null;
  reporterName: string | null;
  reporterContact: string | null;
  conclusion: string | null;
  impeded: Array<{ userId: string; name: string }>;
  attachments: Array<{ id: string; name: string; mime: string; size: number; by: "reporter" | "committee"; at: string; byName: string | null }>;
  history: HistoryItem[];
  messages: Array<{ id: string; author: "reporter" | "committee"; internal: boolean; body: string; createdAt: string; byName: string | null }>;
  myRole: CommitteeRole;
};

export type CaseStats = {
  total: number;
  open: number;
  overdue: number;
  ackOverdue: number;
  urgentOpen: number;
  last30: number;
  avgDaysToAck: number | null;
  avgDaysToConclude: number | null;
  byStatus: Record<CaseStatus, number>;
  byCategory: Array<{ label: string; value: number }>;
  byArea: Array<{ label: string; value: number }>;
  byOutcome: Array<{ label: string; value: number }>;
  monthly: Array<{ month: string; received: number; concluded: number }>;
};

export type CommitteePerson = {
  userId: string;
  name: string;
  email: string | null;
  jobTitle?: string | null;
  orgRole: string | null;
  area?: string | null;
  role?: CommitteeRole;
  inactive?: boolean;
};
export type Committee = {
  name: string;
  ackDays: number;
  concludeDays: number;
  native: CommitteePerson[];
  members: Array<CommitteePerson & { role: CommitteeRole }>;
  candidates: CommitteePerson[];
  me: { role: CommitteeRole; exec: boolean; platform: boolean };
};

export type CommitteeMe = { active: boolean; role: CommitteeRole | null; exec: boolean; owner: boolean };

export const ORG_ROLE_LABEL: Record<string, string> = {
  franchise_owner: "Dono",
  hr_admin: "RH",
  leader: "Líder",
  collaborator: "Colaborador",
};

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
export const fmtDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
export function daysFromNow(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}
export function ageLabel(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "hoje" : d === 1 ? "há 1 dia" : `há ${d} dias`;
}

// ------------------------------------------------------------------
// Hooks
// ------------------------------------------------------------------
export function useCommitteeMe(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["nr1", "committee-me", orgId],
    queryFn: () => api<CommitteeMe>(`/organization/${orgId}/nr1-committee/me`),
    enabled: !!orgId,
    staleTime: 60_000,
    retry: false,
  });
}

export function useCommittee(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["nr1", "committee", orgId],
    queryFn: () => api<Committee>(`/organization/${orgId}/nr1-committee`),
    enabled: !!orgId,
    retry: false,
  });
}

export function useSaveCommittee(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; ackDays?: number; concludeDays?: number; members?: Array<{ userId: string; role: CommitteeRole }> }) =>
      api(`/organization/${orgId}/nr1-committee`, { method: "PUT", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nr1", "committee", orgId] });
      toast.success("Comitê atualizado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useCases(orgId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["nr1", "cases", orgId],
    queryFn: () => api<CaseSummary[]>(`/organization/${orgId}/nr1-cases`),
    enabled: !!orgId && enabled,
    retry: false,
    refetchInterval: 60_000,
  });
}

export function useCaseStats(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["nr1", "case-stats", orgId],
    queryFn: () => api<CaseStats>(`/organization/${orgId}/nr1-cases/stats`),
    enabled: !!orgId,
    retry: false,
  });
}

export function useCase(orgId: string | null | undefined, id: string | null | undefined) {
  return useQuery({
    queryKey: ["nr1", "case", orgId, id],
    queryFn: () => api<CaseDetail>(`/organization/${orgId}/nr1-cases/${id}`),
    enabled: !!orgId && !!id,
    retry: false,
  });
}

export function useCaseMutation<T>(orgId: string, id: string, fn: (body: T) => Promise<unknown>, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nr1", "case", orgId, id] });
      qc.invalidateQueries({ queryKey: ["nr1", "cases", orgId] });
      qc.invalidateQueries({ queryKey: ["nr1", "case-stats", orgId] });
      if (success) toast.success(success);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

/** Baixa um anexo protegido (precisa do token, por isso não é um link direto). */
export async function downloadCaseAttachment(orgId: string, caseId: string, fileId: string, name: string) {
  const res = await fetch(`${API_URL}/organization/${orgId}/nr1-cases/${caseId}/attachments/${fileId}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ""}` },
  });
  if (!res.ok) {
    toast.error("Não foi possível baixar o anexo.");
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export async function uploadCaseAttachment(orgId: string, caseId: string, file: File) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_URL}/organization/${orgId}/nr1-cases/${caseId}/attachments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${getToken() ?? ""}` },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "Falha ao enviar o anexo.");
}

export function publicChannelUrl(token: string) {
  if (typeof window === "undefined") return `/nr1-denuncia/${token}`;
  return `${window.location.origin}/nr1-denuncia/${token}`;
}
export function trackUrl() {
  if (typeof window === "undefined") return "/nr1-acompanhar";
  return `${window.location.origin}/nr1-acompanhar`;
}
export function qrImg(url: string, size = 220) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(url)}`;
}
