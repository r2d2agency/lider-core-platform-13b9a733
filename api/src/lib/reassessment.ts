import { plural } from "./plural.js";
import { prisma } from "../prisma.js";
import { RETEST_RULES, evaluateRetests, parseTakenAt, type Instrument, type RetestStatus } from "./retest.js";
import { notifyInApp } from "./notifications.js";

/**
 * Reavaliação periódica do líder.
 *
 * A empresa define de quanto em quanto tempo cada avaliação precisa ser
 * refeita (para todos os líderes ou para um líder). Sem política, valem os
 * prazos padrão de RETEST_RULES. Cada vez que o líder faz uma avaliação, o
 * resultado resumido entra no histórico, para mostrar a evolução.
 */
export const CONFIGURABLE: Instrument[] = ["radar_hsh", "disc", "herrmann", "autogestao"];

export const INSTRUMENT_LABEL: Record<Instrument, string> = {
  radar_hsh: "Radar Hard · Soft · Heart",
  disc: "DISC",
  herrmann: "Dominância cerebral",
  autogestao: "Sabotadores (autogestão)",
  positividade: "Quociente positivo",
};

export function defaultDays(instrument: Instrument) {
  return RETEST_RULES[instrument].maxAgeDays;
}

/** Intervalos que valem para a pessoa: exceção dela, senão a regra da empresa. */
export async function policyDays(orgId: string, userId: string): Promise<Partial<Record<Instrument, number>>> {
  const rows = await prisma.reassessmentPolicy.findMany({
    where: { organizationId: orgId, OR: [{ userId: null }, { userId }] },
  });
  const out: Partial<Record<Instrument, number>> = {};
  for (const r of rows.filter((x) => x.userId === null)) out[r.instrument as Instrument] = r.intervalDays;
  for (const r of rows.filter((x) => x.userId === userId)) out[r.instrument as Instrument] = r.intervalDays;
  return out;
}

/** Política de toda a empresa de uma vez (para listas). */
export async function orgPolicies(orgId: string) {
  const rows = await prisma.reassessmentPolicy.findMany({ where: { organizationId: orgId } });
  const base: Partial<Record<Instrument, number>> = {};
  const byUser = new Map<string, Partial<Record<Instrument, number>>>();
  for (const r of rows) {
    if (!r.userId) base[r.instrument as Instrument] = r.intervalDays;
    else {
      const m = byUser.get(r.userId) ?? {};
      m[r.instrument as Instrument] = r.intervalDays;
      byUser.set(r.userId, m);
    }
  }
  return {
    rows,
    base,
    forUser: (userId: string): Partial<Record<Instrument, number>> => ({ ...base, ...(byUser.get(userId) ?? {}) }),
  };
}

export const SUMMARY_SELECT = {
  assessmentTakenAt: true,
  assessmentAt: true,
  hardSelfScore: true,
  softSelfScore: true,
  heartSelfScore: true,
  discPrimary: true,
  discProfile: true,
  cerebralPrimary: true,
  cerebralProfile: true,
  sabotageScores: true,
  sabotages: true,
  qpScore: true,
} as const;

/**
 * Datas por instrumento só valem quando há resultado salvo daquele
 * instrumento. Evita "Em dia" para teste que nunca foi feito.
 */
export function effectiveTakenAt(p: (ProfileForSummary & { assessmentTakenAt: unknown }) | null | undefined) {
  if (!p) return {};
  const taken = parseTakenAt(p.assessmentTakenAt);
  for (const key of Object.keys(taken) as Instrument[]) {
    if (!summarize(key, p)) delete taken[key];
  }
  return taken;
}

export async function retestsFor(orgId: string, userId: string, _profile?: unknown) {
  const p = await prisma.leaderProfile.findUnique({
    where: { organizationId_userId: { organizationId: orgId, userId } },
    select: SUMMARY_SELECT,
  });
  const intervals = await policyDays(orgId, userId);
  const hasRadar = !!p && summarize("radar_hsh", p) !== null;
  return evaluateRetests(effectiveTakenAt(p), hasRadar ? p?.assessmentAt ?? null : null, new Date(), intervals);
}

type ProfileForSummary = {
  hardSelfScore: number | null;
  softSelfScore: number | null;
  heartSelfScore: number | null;
  discPrimary: string | null;
  discProfile: unknown;
  cerebralPrimary: string | null;
  cerebralProfile: unknown;
  sabotageScores: unknown;
  sabotages: string[];
  qpScore: number | null;
};

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function numbers(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(obj(v))) if (typeof x === "number" && Number.isFinite(x)) out[k] = Math.round(x);
  return out;
}

/** Resultado resumido de cada instrumento. Nunca guarda as respostas. */
export function summarize(instrument: Instrument, p: ProfileForSummary): Record<string, unknown> | null {
  switch (instrument) {
    case "radar_hsh":
      if (p.hardSelfScore == null && p.softSelfScore == null && p.heartSelfScore == null) return null;
      return { hard: p.hardSelfScore ?? 0, soft: p.softSelfScore ?? 0, heart: p.heartSelfScore ?? 0 };
    case "disc": {
      const d = obj(p.discProfile);
      const primary = (d.primary as string | undefined) ?? p.discPrimary;
      if (!primary) return null;
      return {
        primary,
        secondary: (d.secondary as string | undefined) ?? null,
        profile: typeof d.profile === "string" ? d.profile : null,
        scores: numbers(d.scores ?? d.percentages ?? d.totals),
      };
    }
    case "herrmann": {
      const scores = numbers(p.cerebralProfile);
      if (!p.cerebralPrimary && Object.keys(scores).length === 0) return null;
      return { primary: p.cerebralPrimary, scores };
    }
    case "autogestao": {
      const scores = numbers(p.sabotageScores);
      if (Object.keys(scores).length === 0 && p.sabotages.length === 0) return null;
      const values = Object.values(scores);
      return {
        scores,
        top: p.sabotages.slice(0, 3),
        average: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null,
      };
    }
    case "positividade":
      return p.qpScore == null ? null : { score: p.qpScore };
  }
}

/**
 * Grava no histórico as avaliações cuja data mudou. Idempotente: se já existe
 * registro com a mesma data, não repete.
 */
export async function recordAssessmentHistory(orgId: string, userId: string) {
  const p = await prisma.leaderProfile.findUnique({
    where: { organizationId_userId: { organizationId: orgId, userId } },
    select: {
      assessmentTakenAt: true,
      hardSelfScore: true,
      softSelfScore: true,
      heartSelfScore: true,
      discPrimary: true,
      discProfile: true,
      cerebralPrimary: true,
      cerebralProfile: true,
      sabotageScores: true,
      sabotages: true,
      qpScore: true,
    },
  });
  if (!p) return;
  const taken = parseTakenAt(p.assessmentTakenAt);
  for (const [key, iso] of Object.entries(taken)) {
    const instrument = key as Instrument;
    if (!iso) continue;
    const takenAt = new Date(iso);
    const exists = await prisma.leaderAssessmentRecord.findFirst({
      where: { organizationId: orgId, userId, instrument, takenAt },
      select: { id: true },
    });
    if (exists) continue;
    const summary = summarize(instrument, { ...p, cerebralPrimary: p.cerebralPrimary ?? null });
    if (!summary) continue;
    await prisma.leaderAssessmentRecord.create({
      data: { organizationId: orgId, userId, instrument, takenAt, summary: summary as never },
    });
  }
}

const GROWTH_LINK = "/app/growth";

/**
 * Avisa o líder (caixa de entrada do app) quando uma avaliação vence em até
 * 7 dias ou já venceu. Um aviso por prazo.
 */
export async function notifyDue(orgId: string, userId: string, statuses: RetestStatus[]) {
  const now = Date.now();
  for (const s of statuses) {
    if (!CONFIGURABLE.includes(s.instrument)) continue;
    if (s.status === "never" || !s.dueAt) continue;
    const due = new Date(s.dueAt).getTime();
    if (due - now > 7 * 86400000) continue;
    const overdue = due < now;
    const title = overdue
      ? `Refaça ${INSTRUMENT_LABEL[s.instrument]}: o prazo venceu`
      : `${INSTRUMENT_LABEL[s.instrument]} vence em ${plural(Math.max(0, Math.ceil((due - now) / 86400000)), "dia", "dias")}`;
    const already = await prisma.notificationLog.findFirst({
      where: {
        userId,
        organizationId: orgId,
        channel: "in_app",
        linkUrl: GROWTH_LINK,
        title: { startsWith: overdue ? `Refaça ${INSTRUMENT_LABEL[s.instrument]}` : INSTRUMENT_LABEL[s.instrument] },
        createdAt: { gte: new Date((s.takenAt ? new Date(s.takenAt).getTime() : now) + 1) },
      },
      select: { id: true },
    });
    if (already) continue;
    await notifyInApp({
      userId,
      organizationId: orgId,
      title,
      body: `A empresa pede que você refaça esta avaliação a cada ${s.intervalDays} dias. Assim dá para ver a sua evolução.`,
      linkUrl: GROWTH_LINK,
    }).catch((e) => console.error("[reassessment] aviso falhou", e));
  }
}
