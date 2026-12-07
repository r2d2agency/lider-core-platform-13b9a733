/** Tipos e rótulos da Central de Resultados (empresa e líder). */

export type Farol = "done" | "green" | "yellow" | "red" | "no_data";
export type Cadence = "weekly" | "biweekly" | "monthly";
export type AssignmentStatus = "pending" | "accepted" | "questioned";

export const FAROL_META: Record<Farol, { label: string; color: string; cls: string; dot: string }> = {
  done: { label: "Concluída", color: "var(--chart-4)", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300", dot: "bg-sky-500" },
  green: { label: "No ritmo", color: "var(--chart-2)", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  yellow: { label: "Atenção", color: "var(--chart-1)", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  red: { label: "Fora do ritmo", color: "var(--chart-3)", cls: "bg-rose-500/10 text-rose-700 dark:text-rose-300", dot: "bg-rose-500" },
  no_data: { label: "Sem dados", color: "var(--chart-5)", cls: "bg-secondary text-muted-foreground", dot: "bg-muted-foreground/50" },
};
export const FAROL_ORDER: Farol[] = ["red", "yellow", "no_data", "green", "done"];

export const CADENCE_LABEL: Record<Cadence, string> = { weekly: "Semanal", biweekly: "Quinzenal", monthly: "Mensal" };
export const STATUS_META: Record<AssignmentStatus, { label: string; cls: string }> = {
  pending: { label: "Aguardando aceite", cls: "bg-secondary text-muted-foreground" },
  accepted: { label: "Aceita", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  questioned: { label: "Questionada", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
};
export const CONFIDENCE_LABEL = ["", "Não vai bater", "Difícil", "Talvez", "Provável", "Certeza"];

export type Evaluation = {
  progress: number;
  elapsed: number;
  farol: Farol;
  stale: boolean;
  daysSinceUpdate: number;
  forecast: number | null;
};

export type LastCheckin = {
  id: string;
  value: number;
  confidence: number;
  progressNote: string | null;
  blockers: string | null;
  needHelp: boolean;
  companyComment: string | null;
  createdAt: string;
};

export type AssignmentView = Evaluation & {
  id: string;
  corporateGoalId: string;
  leaderUserId: string;
  leaderName: string;
  avatarUrl: string | null;
  leaderActive: boolean;
  teamName: string | null;
  areaName: string | null;
  title: string | null;
  unit: string | null;
  baseline: number | null;
  target: number;
  current: number | null;
  weight: number;
  dueAt: string | null;
  cadence: Cadence;
  status: AssignmentStatus;
  leaderNote: string | null;
  lastCheckinAt: string | null;
  lastRemindedAt: string | null;
  createdAt: string;
  lastCheckin: LastCheckin | null;
  /** Desdobramento do líder com a equipe: só contagens (o detalhe é do líder). */
  team: { parts: number; actions: number; actionsDone: number } | null;
};

export type ResultsGoal = {
  id: string;
  title: string;
  targetValue: number | null;
  currentValue: number | null;
  dueAt: string | null;
  unit: string | null;
  indicatorName: string | null;
  progress: number | null;
  farolCounts: Record<Farol, number>;
  assignments: AssignmentView[];
};

export type RankingRow = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  teamName: string | null;
  assignments: number;
  avgProgress: number;
  onTrack: number;
  red: number;
  stale: number;
  avgConfidence: number | null;
  lastCheckinAt: string | null;
  score: number;
};

export type CycleResults = {
  cycle: { id: string; name: string; startAt: string; endAt: string; status: string; elapsed: number };
  briefing: { id: string; status: "draft" | "published" | "ratified"; context: string | null; priorities: string[] } | null;
  goals: ResultsGoal[];
  leaders: Array<{ userId: string; name: string; teamId: string | null; areaId: string | null; teamName: string | null; areaName: string | null }>;
  ranking: RankingRow[];
  summary: {
    assignments: number;
    leaders: number;
    byFarol: Record<Farol, number>;
    stale: number;
    pendingAccept: number;
    questioned: number;
    needHelp: number;
    avgProgress: number | null;
    checkins7d: number;
  };
};

export type CompanyResultsResponse = {
  cycles: Array<{ id: string; name: string; startAt: string; endAt: string; status: string; official?: boolean }>;
  cycleId?: string | null;
  result: CycleResults | null;
  weeks?: Array<{ week: string; checkins: number; avgConfidence: number | null; needHelp: number }>;
};

export type Checkin = LastCheckin & {
  authorUserId: string;
  authorName?: string;
  commentedBy: string | null;
  commentedAt: string | null;
  commentedByName?: string | null;
};

export type MyAssignment = Evaluation & {
  id: string;
  cycle: { id: string; name: string; startAt: string; endAt: string; status: string };
  corporateGoalTitle: string;
  context: string | null;
  priorities: string[];
  title: string | null;
  unit: string | null;
  baseline: number | null;
  target: number;
  current: number | null;
  weight: number;
  dueAt: string | null;
  cadence: Cadence;
  status: AssignmentStatus;
  leaderNote: string | null;
  lastCheckinAt: string | null;
  checkins: Checkin[];
  /** Meta do time que desdobra esta meta com os liderados. */
  team: {
    goalId: string;
    cycleId: string;
    parts: number;
    partsTarget: number | null;
    partsCurrent: number | null;
    actions: number;
    actionsDone: number;
  } | null;
};

export function fmtNum(v: number | null | undefined, unit?: string | null) {
  if (v == null) return "—";
  const n = Number.isInteger(v) ? v.toLocaleString("pt-BR") : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (!unit) return n;
  if (unit === "R$") return `R$ ${n}`;
  if (unit === "%") return `${n}%`;
  return `${n} ${unit}`;
}
export const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
export const fmtDay = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "—";
export function sinceLabel(days: number) {
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}
