// Regras de negócio — reteste dos instrumentos do líder.
// Radar HSH (trimestral) é obrigatório para gerar/fechar metas.
// Demais instrumentos são aviso; Quociente Positivo é termômetro diário, sem bloqueio.
export type Instrument = "radar_hsh" | "disc" | "herrmann" | "autogestao" | "positividade";

export const RETEST_RULES: Record<
  Instrument,
  { label: string; maxAgeDays: number; blocking: boolean; route: string }
> = {
  radar_hsh: {
    label: "Radar Hard · Soft · Heart",
    maxAgeDays: 90,
    blocking: true,
    route: "/app/consciencia/assessment",
  },
  disc: {
    label: "DISC — Perfil Comportamental",
    maxAgeDays: 180,
    blocking: false,
    route: "/app/consciencia/disc",
  },
  herrmann: {
    label: "Dominância Cerebral (Herrmann)",
    maxAgeDays: 180,
    blocking: false,
    route: "/app/consciencia/assessment",
  },
  autogestao: {
    label: "Radar de Autogestão (IPM)",
    maxAgeDays: 180,
    blocking: false,
    route: "/app/consciencia/assessment",
  },
  positividade: {
    label: "Quociente Positivo",
    maxAgeDays: 1,
    blocking: false,
    route: "/app/consciencia/assessment",
  },
};

export type TakenAt = Partial<Record<Instrument, string>>;

export function parseTakenAt(value: unknown): TakenAt {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: TakenAt = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (key in RETEST_RULES && typeof raw === "string" && !Number.isNaN(Date.parse(raw))) {
      out[key as Instrument] = raw;
    }
  }
  return out;
}

export interface RetestStatus {
  instrument: Instrument;
  label: string;
  takenAt: string | null;
  dueAt: string | null;
  overdueDays: number;
  intervalDays: number;
  blocking: boolean;
  route: string;
  status: "current" | "warning" | "overdue" | "never";
}

export function evaluateRetests(
  takenAt: unknown,
  fallbackAt: Date | null,
  now: Date = new Date(),
  intervals: Partial<Record<Instrument, number>> = {},
): RetestStatus[] {
  const parsed = parseTakenAt(takenAt);
  return Object.entries(RETEST_RULES).map(([key, rule]) => {
    const instrument = key as Instrument;
    const maxAgeDays = intervals[instrument] ?? rule.maxAgeDays;
    const raw = parsed[instrument] ?? (instrument === "radar_hsh" && fallbackAt ? fallbackAt.toISOString() : null);
    const date = raw ? new Date(raw) : null;
    const ageDays = date ? Math.floor((now.getTime() - date.getTime()) / 86400000) : Infinity;
    const dueAt = date ? new Date(date.getTime() + maxAgeDays * 86400000).toISOString() : null;
    const status: RetestStatus["status"] =
      !date || Number.isNaN(date.getTime())
        ? "never"
        : ageDays > maxAgeDays
          ? "overdue"
          : ageDays > maxAgeDays * 0.75
            ? "warning"
            : "current";
    return {
      instrument,
      label: rule.label,
      intervalDays: maxAgeDays,
      takenAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      dueAt,
      overdueDays: Number.isFinite(ageDays) ? Math.max(0, ageDays - maxAgeDays) : 0,
      blocking: rule.blocking,
      route: rule.route,
      status,
    };
  });
}

export function canValidateGoals(statuses: RetestStatus[]): boolean {
  return !statuses.some((s) => s.blocking && (s.status === "overdue" || s.status === "never"));
}

export function retestMessage(statuses: RetestStatus[]): string | null {
  const blockers = statuses.filter((s) => s.blocking && (s.status === "overdue" || s.status === "never"));
  if (blockers.length === 0) return null;
  const names = blockers.map((s) => s.label).join(", ");
  const due = blockers
    .map((s) => s.dueAt)
    .filter(Boolean)
    .sort()[0];
  const when = due ? new Date(due).toLocaleDateString("pt-BR") : "o quanto antes";
  return `Refaça ${names} até ${when} para validar suas metas.`;
}

export function nextDueDate(statuses: RetestStatus[]): string | null {
  const dues = statuses.map((s) => s.dueAt).filter(Boolean).sort();
  return dues[0] ?? null;
}
