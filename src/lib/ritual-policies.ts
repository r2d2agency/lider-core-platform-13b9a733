/** Rituais exigidos pela empresa: rótulos compartilhados entre portal e app. */

export const RITUAL_TYPE_LABEL: Record<string, string> = {
  daily: "Diária",
  weekly: "Semanal",
  one_on_one: "1:1",
  feedback: "Feedback",
  action_plan: "Plano de ação",
  indicators: "Indicadores",
  strategic: "Estratégico",
  day_one: "Primeiro dia",
  checkpoint: "Ponto de controle",
  retro: "Retrospectiva",
  custom: "Personalizado",
};

export const CADENCES = ["diária", "semanal", "quinzenal", "mensal", "trimestral"] as const;

export function cadenceText(cadence: string, perMember?: boolean) {
  const base: Record<string, string> = {
    diária: "todo dia útil",
    semanal: "toda semana",
    quinzenal: "a cada 15 dias",
    mensal: "todo mês",
    trimestral: "a cada 3 meses",
  };
  return `${base[cadence] ?? cadence}${perMember ? " com cada liderado" : ""}`;
}

export type ComplianceItem = {
  policyId: string;
  name: string;
  type: string;
  cadence: string;
  perMember: boolean;
  durationMin: number;
  objective: string | null;
  hasRitual: boolean;
  expected: number;
  done: number;
  missed: number;
  pct: number | null;
  status: "ok" | "partial" | "low" | "missing" | "no_team" | "starting";
};

export const RITUAL_STATUS: Record<ComplianceItem["status"], { label: string; cls: string }> = {
  ok: { label: "Em dia", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  partial: { label: "Abaixo do ritmo", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  low: { label: "Muito abaixo", cls: "bg-red-500/10 text-red-600 dark:text-red-400" },
  missing: { label: "Não criado", cls: "bg-red-500/10 text-red-600 dark:text-red-400" },
  no_team: { label: "Sem equipe", cls: "bg-muted text-muted-foreground" },
  starting: { label: "Começando", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
};
