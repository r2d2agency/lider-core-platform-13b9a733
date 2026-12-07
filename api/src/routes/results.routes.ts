import { Router, type Router as RouterT } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { requireAuth } from "../auth.js";
import { notifyInApp } from "../lib/notifications.js";
import { completeChat } from "../lib/ai-gateway.js";

/**
 * Central de Resultados.
 *
 * A empresa desdobra cada meta corporativa do ciclo em alvos por líder
 * (GoalAssignment); o líder aceita ou questiona e faz check-ins periódicos
 * (GoalCheckin). O farol é calculado aqui comparando progresso × prazo.
 *
 * Privacidade: a IA da empresa só lê números e o que o líder escreveu nos
 * check-ins (feitos para a empresa ler) — nunca conteúdo de 1:1, feedback ou PDI.
 */

const DAY = 86_400_000;
const CADENCE_DAYS: Record<string, number> = { weekly: 7, biweekly: 14, monthly: 30 };
const COMPANY_LINK = "/company/results";
const LEADER_LINK = "/app/goals/results";

export type Farol = "done" | "green" | "yellow" | "red" | "no_data";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type AssignmentRow = {
  id: string;
  createdAt: Date;
  baseline: number | null;
  target: number;
  current: number | null;
  dueAt: Date | null;
  cadence: string;
  lastCheckinAt: Date | null;
};

/** Progresso, prazo, farol, atraso de atualização e previsão de fechamento. */
export function evaluate(
  a: AssignmentRow,
  cycle: { startAt: Date; endAt: Date },
  lastConfidence: number | null,
  hasCheckins: boolean,
  now = new Date(),
) {
  const start = cycle.startAt.getTime();
  const end = (a.dueAt ?? cycle.endAt).getTime();
  const elapsed = clamp((now.getTime() - start) / Math.max(DAY, end - start), 0, 1);
  const base = a.baseline ?? 0;
  const cur = a.current ?? base;
  const denom = a.target - base;
  const progress = denom === 0 ? (cur === a.target ? 1 : 0) : clamp((cur - base) / denom, 0, 1.5);

  let farol: Farol;
  if (progress >= 1) farol = "done";
  else if (a.current == null && !hasCheckins) farol = "no_data";
  else if (elapsed < 0.1) farol = "green";
  else {
    const ratio = progress / elapsed;
    farol = ratio >= 0.9 ? "green" : ratio >= 0.7 ? "yellow" : "red";
  }
  if (farol === "green" && lastConfidence != null && lastConfidence <= 2) farol = "yellow";
  if (farol === "yellow" && lastConfidence === 1) farol = "red";

  const cadenceDays = CADENCE_DAYS[a.cadence] ?? 7;
  const ref = a.lastCheckinAt ?? a.createdAt;
  const daysSince = Math.floor((now.getTime() - ref.getTime()) / DAY);
  const stale = farol !== "done" && end > now.getTime() - 7 * DAY && daysSince > cadenceDays * 1.5;
  const forecast = elapsed >= 0.1 && farol !== "no_data" ? clamp(progress / elapsed, 0, 2) : null;

  return { progress, elapsed, farol, stale, daysSinceUpdate: daysSince, forecast };
}

async function names(userIds: string[]) {
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(userIds)] } },
    select: { id: true, email: true, profile: { select: { fullName: true, avatarUrl: true } } },
  });
  return new Map(users.map((u) => [u.id, { name: u.profile?.fullName ?? u.email, avatarUrl: u.profile?.avatarUrl ?? null }]));
}

/**
 * Ciclo que a Central abre por padrão: entre os ativos, o oficializado
 * (briefing ratificado), depois o que tem mais metas desdobradas, depois o
 * mais recente. Assim um ciclo de teste antigo não toma o lugar do oficial.
 */
async function defaultCycleId(orgId: string) {
  const active = await prisma.cycle.findMany({
    where: { organizationId: orgId, status: "active" },
    select: {
      id: true,
      startAt: true,
      createdAt: true,
      corporateBriefings: { where: { status: "ratified" }, select: { id: true }, take: 1 },
    },
  });
  if (active.length) {
    const counts = await prisma.goalAssignment.groupBy({
      by: ["cycleId"],
      where: { organizationId: orgId, archivedAt: null, cycleId: { in: active.map((c) => c.id) } },
      _count: { _all: true },
    });
    const assigned = new Map(counts.map((c) => [c.cycleId, c._count._all]));
    active.sort(
      (a, b) =>
        Number(b.corporateBriefings.length > 0) - Number(a.corporateBriefings.length > 0) ||
        (assigned.get(b.id) ?? 0) - (assigned.get(a.id) ?? 0) ||
        b.startAt.getTime() - a.startAt.getTime() ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    );
    return active[0].id;
  }
  const latest = await prisma.cycle.findFirst({ where: { organizationId: orgId }, orderBy: { endAt: "desc" }, select: { id: true } });
  return latest?.id ?? null;
}

async function execUserIds(orgId: string) {
  const ms = await prisma.membership.findMany({
    where: { organizationId: orgId, status: "active", role: { in: ["franchise_owner", "hr_admin"] } },
    select: { userId: true },
  });
  return ms.map((m) => m.userId);
}

async function notifyMany(userIds: string[], orgId: string, title: string, body: string, linkUrl: string) {
  await Promise.all(
    [...new Set(userIds)].map((userId) => notifyInApp({ userId, organizationId: orgId, title, body, linkUrl }).catch(() => null)),
  );
}

/** Avisos que pedem aceite da meta. */
const ACCEPT_TITLES = ["Nova meta da empresa para você", "Meta ajustada pela empresa", "A empresa aguarda seu aceite da meta"];

/**
 * Depois que o líder responde (ou faz check-in), os avisos pedindo aceite
 * daquela meta saem da caixa. Se não sobrou nenhuma meta pendente, saem todos.
 */
async function clearAcceptNotices(userId: string, orgId: string, goalTitle: string) {
  const pending = await prisma.goalAssignment.count({
    where: { organizationId: orgId, leaderUserId: userId, archivedAt: null, status: "pending" },
  });
  await prisma.notificationLog
    .updateMany({
      where: {
        userId,
        channel: "in_app",
        readAt: null,
        organizationId: orgId,
        title: { in: ACCEPT_TITLES },
        ...(pending ? { body: { contains: goalTitle } } : {}),
      },
      data: { readAt: new Date() },
    })
    .catch(() => null);
}

const fmt = (v: number | null | undefined, unit?: string | null) =>
  v == null ? "—" : `${Number.isInteger(v) ? v : v.toFixed(2)}${unit ? ` ${unit}` : ""}`;
const pctTxt = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const FAROL_TXT: Record<Farol, string> = { done: "concluída", green: "verde", yellow: "amarelo", red: "vermelho", no_data: "sem dados" };

// =====================================================================
// Carga completa de um ciclo (usada pelo painel e pela IA)
// =====================================================================

/**
 * Desdobramento da meta recebida com a equipe: a meta do time (CycleGoal)
 * ligada a cada meta recebida, com a soma das partes dos liderados e o
 * andamento das ações. A empresa recebe só as contagens; o detalhe fica com o líder.
 */
async function teamUnfoldFor(assignments: Array<{ id: string; leaderUserId: string }>) {
  const map = new Map<
    string,
    { goalId: string; cycleId: string; parts: number; partsTarget: number | null; partsCurrent: number | null; actions: number; actionsDone: number }
  >();
  if (assignments.length === 0) return map;
  const goals = await prisma.cycleGoal.findMany({
    where: { goalAssignmentId: { in: assignments.map((a) => a.id) } },
    select: {
      id: true,
      cycleId: true,
      goalAssignmentId: true,
      createdBy: true,
      breakdowns: { where: { status: { not: "dropped" } }, select: { targetValue: true, currentValue: true } },
      actionItems: { select: { status: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const leaderOf = new Map(assignments.map((a) => [a.id, a.leaderUserId]));
  for (const g of goals) {
    const aid = g.goalAssignmentId!;
    if (map.has(aid) || leaderOf.get(aid) !== g.createdBy) continue;
    const withTarget = g.breakdowns.filter((b) => b.targetValue != null);
    const withCurrent = g.breakdowns.filter((b) => b.currentValue != null);
    map.set(aid, {
      goalId: g.id,
      cycleId: g.cycleId,
      parts: g.breakdowns.length,
      partsTarget: withTarget.length ? withTarget.reduce((s, b) => s + (b.targetValue ?? 0), 0) : null,
      partsCurrent: withCurrent.length ? withCurrent.reduce((s, b) => s + (b.currentValue ?? 0), 0) : null,
      actions: g.actionItems.length,
      actionsDone: g.actionItems.filter((x) => x.status === "done").length,
    });
  }
  return map;
}

async function loadCycleResults(orgId: string, cycleId: string) {
  const now = new Date();
  const [cycle, briefing, assignments, leaders] = await Promise.all([
    prisma.cycle.findFirst({ where: { id: cycleId, organizationId: orgId } }),
    prisma.corporateGoalBriefing.findUnique({
      where: { organizationId_cycleId: { organizationId: orgId, cycleId } },
      include: { goals: { orderBy: { orderIndex: "asc" }, include: { indicator: { select: { name: true, unit: true } } } } },
    }),
    prisma.goalAssignment.findMany({
      where: { organizationId: orgId, cycleId, archivedAt: null },
      include: { checkins: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", role: "leader" },
      select: {
        userId: true,
        teamId: true,
        areaId: true,
        team: { select: { name: true } },
        area: { select: { name: true } },
        user: { select: { email: true, profile: { select: { fullName: true, avatarUrl: true } } } },
      },
    }),
  ]);
  if (!cycle) return null;

  const people = await names(assignments.map((a) => a.leaderUserId));
  const leaderInfo = new Map(leaders.map((l) => [l.userId, l]));
  const counts7d = await prisma.goalCheckin.count({
    where: { organizationId: orgId, assignment: { cycleId }, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } },
  });
  const unfold = await teamUnfoldFor(assignments);

  const views = assignments.map((a) => {
    const last = a.checkins[0] ?? null;
    const ev = evaluate(a, cycle, last?.confidence ?? null, !!last, now);
    const li = leaderInfo.get(a.leaderUserId);
    return {
      id: a.id,
      corporateGoalId: a.corporateGoalId,
      leaderUserId: a.leaderUserId,
      leaderName: people.get(a.leaderUserId)?.name ?? "—",
      avatarUrl: people.get(a.leaderUserId)?.avatarUrl ?? null,
      leaderActive: !!li,
      teamName: li?.team?.name ?? null,
      areaName: li?.area?.name ?? null,
      title: a.title,
      unit: a.unit,
      baseline: a.baseline,
      target: a.target,
      current: a.current,
      weight: a.weight,
      dueAt: a.dueAt,
      cadence: a.cadence,
      status: a.status,
      leaderNote: a.leaderNote,
      lastCheckinAt: a.lastCheckinAt,
      lastRemindedAt: a.lastRemindedAt,
      createdAt: a.createdAt,
      // Só contagens: o detalhe do desdobramento é do líder.
      team: (() => {
        const u = unfold.get(a.id);
        return u ? { parts: u.parts, actions: u.actions, actionsDone: u.actionsDone } : null;
      })(),
      ...ev,
      lastCheckin: last
        ? {
            id: last.id,
            value: last.value,
            confidence: last.confidence,
            progressNote: last.progressNote,
            blockers: last.blockers,
            needHelp: last.needHelp,
            companyComment: last.companyComment,
            createdAt: last.createdAt,
          }
        : null,
    };
  });

  const goals = (briefing?.goals ?? []).map((g) => {
    const as = views.filter((v) => v.corporateGoalId === g.id);
    const w = as.reduce((s, a) => s + a.weight, 0);
    const progress = w ? as.reduce((s, a) => s + Math.min(1, a.progress) * a.weight, 0) / w : null;
    const farolCounts = { done: 0, green: 0, yellow: 0, red: 0, no_data: 0 } as Record<Farol, number>;
    for (const a of as) farolCounts[a.farol]++;
    return {
      id: g.id,
      title: g.title,
      targetValue: g.targetValue,
      currentValue: g.currentValue,
      dueAt: g.dueAt,
      unit: g.indicator?.unit ?? null,
      indicatorName: g.indicator?.name ?? null,
      progress,
      farolCounts,
      assignments: as,
    };
  });

  // Ranking por líder
  const byLeader = new Map<string, typeof views>();
  for (const v of views) byLeader.set(v.leaderUserId, [...(byLeader.get(v.leaderUserId) ?? []), v]);
  const ranking = [...byLeader.entries()]
    .map(([userId, as]) => {
      const w = as.reduce((s, a) => s + a.weight, 0) || 1;
      const avgProgress = as.reduce((s, a) => s + Math.min(1, a.progress) * a.weight, 0) / w;
      const onTrack = as.filter((a) => a.farol === "green" || a.farol === "done").length;
      const stale = as.filter((a) => a.stale).length;
      const lastCheckinAt = as.reduce<Date | null>((acc, a) => (a.lastCheckinAt && (!acc || a.lastCheckinAt > acc) ? a.lastCheckinAt : acc), null);
      const confs = as.map((a) => a.lastCheckin?.confidence).filter((c): c is number => c != null);
      // Nota de entrega: progresso no ritmo (60), metas no verde (25), disciplina de atualização (15)
      const elapsed = as[0]?.elapsed ?? 0;
      const pace = elapsed >= 0.1 ? clamp(avgProgress / elapsed, 0, 1.2) / 1.2 : 1;
      const score = Math.round(pace * 60 + (onTrack / as.length) * 25 + (1 - stale / as.length) * 15);
      return {
        userId,
        name: as[0].leaderName,
        avatarUrl: as[0].avatarUrl,
        teamName: as[0].teamName,
        assignments: as.length,
        avgProgress,
        onTrack,
        red: as.filter((a) => a.farol === "red").length,
        stale,
        avgConfidence: confs.length ? confs.reduce((s, c) => s + c, 0) / confs.length : null,
        lastCheckinAt,
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  const byFarol = { done: 0, green: 0, yellow: 0, red: 0, no_data: 0 } as Record<Farol, number>;
  for (const v of views) byFarol[v.farol]++;
  const totalW = views.reduce((s, a) => s + a.weight, 0);
  const elapsed = clamp((now.getTime() - cycle.startAt.getTime()) / Math.max(DAY, cycle.endAt.getTime() - cycle.startAt.getTime()), 0, 1);

  return {
    cycle: { id: cycle.id, name: cycle.name, startAt: cycle.startAt, endAt: cycle.endAt, status: cycle.status, elapsed },
    briefing: briefing ? { id: briefing.id, status: briefing.status, context: briefing.context, priorities: briefing.priorities } : null,
    goals,
    leaders: leaders.map((l) => ({
      userId: l.userId,
      name: l.user.profile?.fullName ?? l.user.email,
      teamId: l.teamId,
      areaId: l.areaId,
      teamName: l.team?.name ?? null,
      areaName: l.area?.name ?? null,
    })),
    ranking,
    summary: {
      assignments: views.length,
      leaders: byLeader.size,
      byFarol,
      stale: views.filter((v) => v.stale).length,
      pendingAccept: views.filter((v) => v.status === "pending").length,
      questioned: views.filter((v) => v.status === "questioned").length,
      needHelp: views.filter((v) => v.lastCheckin?.needHelp && v.farol !== "done").length,
      avgProgress: totalW ? views.reduce((s, a) => s + Math.min(1, a.progress) * a.weight, 0) / totalW : null,
      checkins7d: counts7d,
    },
  };
}

type CycleResults = NonNullable<Awaited<ReturnType<typeof loadCycleResults>>>;

function contextForAI(orgName: string, r: CycleResults) {
  const lines: string[] = [];
  lines.push(`Empresa: ${orgName}`);
  lines.push(
    `Ciclo: ${r.cycle.name} (${r.cycle.startAt.toISOString().slice(0, 10)} a ${r.cycle.endAt.toISOString().slice(0, 10)}) · prazo decorrido ${pctTxt(r.cycle.elapsed)}`,
  );
  if (r.briefing?.context) lines.push(`Contexto da empresa: ${r.briefing.context.slice(0, 600)}`);
  if (r.briefing?.priorities?.length) lines.push(`Prioridades: ${r.briefing.priorities.join("; ")}`);
  const s = r.summary;
  lines.push(
    `Resumo: ${s.assignments} metas desdobradas para ${s.leaders} líderes · verde ${s.byFarol.green} · amarelo ${s.byFarol.yellow} · vermelho ${s.byFarol.red} · concluídas ${s.byFarol.done} · sem dados ${s.byFarol.no_data} · sem atualização ${s.stale} · aguardando aceite ${s.pendingAccept} · questionadas ${s.questioned} · pedindo ajuda ${s.needHelp} · progresso médio ${pctTxt(s.avgProgress)} · check-ins na última semana ${s.checkins7d}`,
  );
  for (const g of r.goals) {
    lines.push("");
    lines.push(`META DA EMPRESA: ${g.title} · alvo ${fmt(g.targetValue, g.unit)} · progresso ponderado ${pctTxt(g.progress)}`);
    if (!g.assignments.length) lines.push("  (ainda não desdobrada para nenhum líder)");
    for (const a of g.assignments) {
      const lc = a.lastCheckin;
      lines.push(
        `  - ${a.leaderName}${a.teamName ? ` (${a.teamName})` : ""}: base ${fmt(a.baseline, a.unit)} → alvo ${fmt(a.target, a.unit)} · atual ${fmt(a.current, a.unit)} · progresso ${pctTxt(a.progress)} · farol ${FAROL_TXT[a.farol as Farol]} · previsão de fechamento ${pctTxt(a.forecast)} do alvo · aceite ${a.status} · ${a.stale ? `SEM ATUALIZAÇÃO há ${a.daysSinceUpdate} dias` : `atualizado há ${a.daysSinceUpdate} dias`}${lc ? ` · confiança ${lc.confidence}/5${lc.needHelp ? " · PEDIU AJUDA" : ""}` : ""}`,
      );
      if (a.leaderNote && a.status === "questioned") lines.push(`    Questionamento do líder: ${a.leaderNote.slice(0, 300)}`);
      if (lc?.progressNote) lines.push(`    Último check-in: ${lc.progressNote.slice(0, 300)}`);
      if (lc?.blockers) lines.push(`    Bloqueios: ${lc.blockers.slice(0, 300)}`);
    }
  }
  if (r.ranking.length) {
    lines.push("");
    lines.push("RANKING DE ENTREGA (nota 0-100):");
    for (const l of r.ranking) {
      lines.push(
        `  - ${l.name}: nota ${l.score} · ${l.assignments} metas · progresso médio ${pctTxt(l.avgProgress)} · ${l.red} no vermelho · ${l.stale} sem atualização${l.avgConfidence != null ? ` · confiança média ${l.avgConfidence.toFixed(1)}/5` : ""}`,
      );
    }
  }
  return lines.join("\n");
}

const COMPANY_SYSTEM = `Você é um consultor sênior de gestão de resultados que apoia o dono e o RH de uma empresa brasileira a acompanhar se os líderes estão entregando as metas.
Use SOMENTE os dados fornecidos (números das metas e textos dos check-ins dos líderes). Não invente números, nomes ou fatos. Se faltar dado, diga o que falta registrar.
Português do Brasil, tom direto, objetivo e respeitoso com os líderes — foco em apoiar, não em culpar.`;

const leaderSystem = `Você é o coach de resultados do app Líder C.O.R.E. Ajuda um líder brasileiro a bater uma meta que recebeu da empresa.
Use apenas os dados fornecidos. Seja prático: ações concretas, com responsável e prazo, que caibam na rotina de um líder. Português do Brasil, tom direto e encorajador, sem clichês.`;

// =====================================================================
// Empresa (dono/RH) — /companies/:id/results
// =====================================================================

const assignmentInput = z.object({
  leaderUserId: z.string().uuid(),
  title: z.string().trim().max(200).nullable().optional(),
  unit: z.string().trim().max(20).nullable().optional(),
  baseline: z.number().finite().nullable().optional(),
  target: z.number().finite(),
  current: z.number().finite().nullable().optional(),
  weight: z.number().positive().max(100).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  cadence: z.enum(["weekly", "biweekly", "monthly"]).optional(),
});

export function registerResults(router: RouterT, canManage: (userId: string, orgId: string) => Promise<boolean>) {
  const guard = async (req: { userId?: string; params: { id: string } }) => canManage(req.userId!, req.params.id);

  router.get("/:id/results", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const orgId = req.params.id;
    const requested = typeof req.query.cycleId === "string" ? req.query.cycleId : null;
    const cycleId = requested ?? (await defaultCycleId(orgId));
    const cycles = (
      await prisma.cycle.findMany({
        where: { organizationId: orgId },
        orderBy: [{ startAt: "desc" }],
        select: {
          id: true,
          name: true,
          startAt: true,
          endAt: true,
          status: true,
          corporateBriefings: { where: { status: "ratified" }, select: { id: true }, take: 1 },
        },
      })
    ).map(({ corporateBriefings, ...c }) => ({ ...c, official: corporateBriefings.length > 0 }));
    if (!cycleId) return res.json({ cycles, result: null });
    const result = await loadCycleResults(orgId, cycleId);
    // Evolução semanal (8 semanas): check-ins e confiança média
    const since = new Date(Date.now() - 8 * 7 * DAY);
    const checkins = await prisma.goalCheckin.findMany({
      where: { organizationId: orgId, assignment: { cycleId }, createdAt: { gte: since } },
      select: { createdAt: true, confidence: true, needHelp: true },
    });
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const startW = new Date(since.getTime() + i * 7 * DAY);
      const endW = new Date(startW.getTime() + 7 * DAY);
      const ws = checkins.filter((c) => c.createdAt >= startW && c.createdAt < endW);
      return {
        week: startW.toISOString().slice(0, 10),
        checkins: ws.length,
        avgConfidence: ws.length ? ws.reduce((s, c) => s + c.confidence, 0) / ws.length : null,
        needHelp: ws.filter((c) => c.needHelp).length,
      };
    });
    res.json({ cycles, cycleId, result, weeks });
  });

  router.get("/:id/results/assignments/:aid", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const a = await prisma.goalAssignment.findFirst({
      where: { id: req.params.aid, organizationId: req.params.id },
      include: { checkins: { orderBy: { createdAt: "desc" } }, corporateGoal: { select: { title: true } } },
    });
    if (!a) return res.status(404).json({ error: "Not found" });
    const people = await names([a.leaderUserId, ...a.checkins.map((c) => c.authorUserId)]);
    res.json({
      ...a,
      leaderName: people.get(a.leaderUserId)?.name ?? "—",
      checkins: a.checkins.map((c) => ({ ...c, authorName: people.get(c.authorUserId)?.name ?? "—" })),
    });
  });

  router.post("/:id/results/goals/:goalId/assignments", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const orgId = req.params.id;
    const parsed = z.object({ rows: z.array(assignmentInput).min(1).max(100) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.flatten() });
    const goal = await prisma.corporateGoal.findFirst({
      where: { id: req.params.goalId, briefing: { organizationId: orgId } },
      include: { briefing: { select: { cycleId: true } }, indicator: { select: { unit: true } } },
    });
    if (!goal) return res.status(404).json({ error: "Meta não encontrada" });
    const leaders = await prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", userId: { in: parsed.data.rows.map((r) => r.leaderUserId) } },
      select: { userId: true, teamId: true, areaId: true },
    });
    const lm = new Map(leaders.map((l) => [l.userId, l]));
    const existing = await prisma.goalAssignment.findMany({
      where: { corporateGoalId: goal.id, archivedAt: null },
      select: { leaderUserId: true },
    });
    const taken = new Set(existing.map((e) => e.leaderUserId));
    const created = [];
    for (const r of parsed.data.rows) {
      const m = lm.get(r.leaderUserId);
      if (!m || taken.has(r.leaderUserId)) continue;
      taken.add(r.leaderUserId);
      created.push(
        await prisma.goalAssignment.create({
          data: {
            organizationId: orgId,
            cycleId: goal.briefing.cycleId,
            corporateGoalId: goal.id,
            leaderUserId: r.leaderUserId,
            teamId: m.teamId,
            areaId: m.areaId,
            title: r.title || null,
            unit: r.unit ?? goal.indicator?.unit ?? null,
            baseline: r.baseline ?? null,
            target: r.target,
            current: r.current ?? r.baseline ?? null,
            weight: r.weight ?? 1,
            dueAt: r.dueAt ? new Date(r.dueAt) : goal.dueAt,
            cadence: r.cadence ?? "weekly",
            createdBy: req.userId!,
          },
        }),
      );
    }
    await notifyMany(
      created.map((c) => c.leaderUserId),
      orgId,
      "Nova meta da empresa para você",
      `“${goal.title}” foi desdobrada para a sua equipe. Abra para aceitar e fazer o primeiro check-in.`,
      LEADER_LINK,
    );
    res.status(201).json({ created: created.length, skipped: parsed.data.rows.length - created.length });
  });

  router.patch("/:id/results/assignments/:aid", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const parsed = assignmentInput.omit({ leaderUserId: true }).partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Dados inválidos" });
    const a = await prisma.goalAssignment.findFirst({
      where: { id: req.params.aid, organizationId: req.params.id, archivedAt: null },
      include: { corporateGoal: { select: { title: true } } },
    });
    if (!a) return res.status(404).json({ error: "Not found" });
    const d = parsed.data;
    const targetChanged = (d.target != null && d.target !== a.target) || (d.dueAt !== undefined && (d.dueAt ? new Date(d.dueAt).getTime() : null) !== (a.dueAt?.getTime() ?? null));
    const updated = await prisma.goalAssignment.update({
      where: { id: a.id },
      data: {
        title: d.title === undefined ? undefined : d.title || null,
        unit: d.unit === undefined ? undefined : d.unit || null,
        baseline: d.baseline,
        target: d.target,
        current: d.current,
        weight: d.weight,
        cadence: d.cadence,
        dueAt: d.dueAt === undefined ? undefined : d.dueAt ? new Date(d.dueAt) : null,
        // Alvo mudou: o líder precisa aceitar de novo.
        ...(targetChanged ? { status: "pending", respondedAt: null } : {}),
      },
    });
    if (targetChanged)
      await notifyMany([a.leaderUserId], a.organizationId, "Meta ajustada pela empresa", `O alvo de “${a.corporateGoal.title}” mudou. Confira e aceite o novo número.`, LEADER_LINK);
    res.json(updated);
  });

  router.post("/:id/results/assignments/:aid/archive", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const r = await prisma.goalAssignment.updateMany({
      where: { id: req.params.aid, organizationId: req.params.id, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (!r.count) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  });

  router.post("/:id/results/assignments/:aid/remind", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const a = await prisma.goalAssignment.findFirst({
      where: { id: req.params.aid, organizationId: req.params.id, archivedAt: null },
      include: { corporateGoal: { select: { title: true } } },
    });
    if (!a) return res.status(404).json({ error: "Not found" });
    const msg = z.object({ message: z.string().trim().max(500).optional() }).safeParse(req.body ?? {});
    await notifyMany(
      [a.leaderUserId],
      a.organizationId,
      a.status === "pending" ? "A empresa aguarda seu aceite da meta" : "Hora do check-in da meta",
      msg.success && msg.data.message ? msg.data.message : `Atualize “${a.corporateGoal.title}”: valor atual, confiança e o que está travando.`,
      LEADER_LINK,
    );
    await prisma.goalAssignment.update({ where: { id: a.id }, data: { lastRemindedAt: new Date() } });
    res.json({ ok: true });
  });

  router.post("/:id/results/checkins/:cid/comment", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const parsed = z.object({ comment: z.string().trim().min(1).max(2000) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Escreva um comentário" });
    const c = await prisma.goalCheckin.findFirst({
      where: { id: req.params.cid, organizationId: req.params.id },
      include: { assignment: { select: { leaderUserId: true, corporateGoal: { select: { title: true } } } } },
    });
    if (!c) return res.status(404).json({ error: "Not found" });
    const updated = await prisma.goalCheckin.update({
      where: { id: c.id },
      data: { companyComment: parsed.data.comment, commentedBy: req.userId!, commentedAt: new Date() },
    });
    await notifyMany([c.assignment.leaderUserId], req.params.id, "A empresa comentou seu check-in", `Em “${c.assignment.corporateGoal.title}”: ${parsed.data.comment.slice(0, 140)}`, LEADER_LINK);
    res.json(updated);
  });

  router.get("/:id/results/insights", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const cycleId = typeof req.query.cycleId === "string" ? req.query.cycleId : undefined;
    const last = await prisma.resultsInsight.findFirst({
      where: { organizationId: req.params.id, scope: "company", ...(cycleId ? { cycleId } : {}) },
      orderBy: { createdAt: "desc" },
    });
    res.json(last);
  });

  router.post("/:id/results/insights", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const orgId = req.params.id;
    const cycleId = (typeof req.body?.cycleId === "string" ? req.body.cycleId : null) ?? (await defaultCycleId(orgId));
    if (!cycleId) return res.status(400).json({ error: "Crie um ciclo e as metas antes de gerar insights." });
    const [org, r] = await Promise.all([prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }), loadCycleResults(orgId, cycleId)]);
    if (!r) return res.status(404).json({ error: "Ciclo não encontrado" });
    if (!r.summary.assignments) return res.status(400).json({ error: "Desdobre as metas para os líderes antes de pedir insights." });
    try {
      const markdown = await completeChat({
        temperature: 0.4,
        messages: [
          {
            role: "system",
            content: `${COMPANY_SYSTEM}
Devolva markdown com exatamente estas seções:
## Resumo executivo
(3 a 4 frases: como o ciclo está, no ritmo ou não, e o principal ponto de atenção)
## Metas em risco
(lista: meta, líder, por que está em risco segundo os dados, e a previsão de fechamento)
## Líderes que precisam de apoio
(lista: nome, o sinal que justifica — vermelho, sem atualização, confiança baixa, pediu ajuda — e o tipo de apoio sugerido)
## O que está indo bem
(reconheça quem está no ritmo, de forma objetiva)
## Ações recomendadas para esta semana
(3 a 5 ações numeradas para o dono/RH, cada uma com o primeiro passo concreto)
## Previsão do ciclo
(no ritmo atual, quais metas da empresa devem fechar e quais não)`,
          },
          { role: "user", content: contextForAI(org?.name ?? "—", r) },
        ],
      });
      const saved = await prisma.resultsInsight.create({
        data: { organizationId: orgId, cycleId, scope: "company", markdown, createdBy: req.userId! },
      });
      res.json(saved);
    } catch (err) {
      console.error("[results/insights]", err);
      res.status(400).json({ error: (err as Error).message || "Falha ao gerar insights" });
    }
  });

  router.post("/:id/results/ask", async (req, res) => {
    if (!(await guard(req))) return res.status(403).json({ error: "Forbidden" });
    const orgId = req.params.id;
    const parsed = z.object({ question: z.string().trim().min(3).max(1000), cycleId: z.string().uuid().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Escreva a pergunta" });
    const cycleId = parsed.data.cycleId ?? (await defaultCycleId(orgId));
    if (!cycleId) return res.status(400).json({ error: "Nenhum ciclo encontrado" });
    const [org, r] = await Promise.all([prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }), loadCycleResults(orgId, cycleId)]);
    if (!r) return res.status(404).json({ error: "Ciclo não encontrado" });
    try {
      const answer = await completeChat({
        temperature: 0.3,
        messages: [
          { role: "system", content: `${COMPANY_SYSTEM}\nResponda à pergunta em markdown curto (até ~250 palavras), citando os números que sustentam a resposta.` },
          { role: "user", content: `DADOS DO CICLO:\n${contextForAI(org?.name ?? "—", r)}\n\nPERGUNTA: ${parsed.data.question}` },
        ],
      });
      res.json({ answer });
    } catch (err) {
      console.error("[results/ask]", err);
      res.status(400).json({ error: (err as Error).message || "Falha ao consultar a IA" });
    }
  });
}

// =====================================================================
// Líder — /organization/:orgId/my-results
// =====================================================================

export const myResultsRouter = Router();
myResultsRouter.use(requireAuth);

async function myAssignment(userId: string, orgId: string, aid: string) {
  return prisma.goalAssignment.findFirst({
    where: { id: aid, organizationId: orgId, leaderUserId: userId, archivedAt: null },
    include: {
      corporateGoal: { select: { title: true, targetValue: true, briefing: { select: { context: true, priorities: true, constraints: true } } } },
      checkins: { orderBy: { createdAt: "desc" }, take: 12 },
    },
  });
}

myResultsRouter.get("/:orgId/my-results", async (req, res) => {
  const orgId = req.params.orgId;
  const userId = req.userId!;
  const member = await prisma.membership.findFirst({ where: { userId, organizationId: orgId, status: "active" }, select: { id: true } });
  if (!member) return res.status(403).json({ error: "Forbidden" });
  const assignments = await prisma.goalAssignment.findMany({
    where: { organizationId: orgId, leaderUserId: userId, archivedAt: null },
    include: {
      corporateGoal: { select: { title: true, briefing: { select: { context: true, priorities: true, status: true } } } },
      checkins: { orderBy: { createdAt: "desc" }, take: 12 },
    },
    orderBy: { createdAt: "asc" },
  });
  const cycleIds = [...new Set(assignments.map((a) => a.cycleId))];
  const cycles = await prisma.cycle.findMany({ where: { id: { in: cycleIds } } });
  const cm = new Map(cycles.map((c) => [c.id, c]));
  const commenters = await names(assignments.flatMap((a) => a.checkins.map((c) => c.commentedBy).filter((x): x is string => !!x)));
  const unfold = await teamUnfoldFor(assignments);
  const now = new Date();
  const items = assignments
    .filter((a) => cm.has(a.cycleId))
    .map((a) => {
      const cycle = cm.get(a.cycleId)!;
      const ev = evaluate(a, cycle, a.checkins[0]?.confidence ?? null, a.checkins.length > 0, now);
      return {
        id: a.id,
        cycle: { id: cycle.id, name: cycle.name, startAt: cycle.startAt, endAt: cycle.endAt, status: cycle.status },
        corporateGoalTitle: a.corporateGoal.title,
        context: a.corporateGoal.briefing.context,
        priorities: a.corporateGoal.briefing.priorities,
        title: a.title,
        unit: a.unit,
        baseline: a.baseline,
        target: a.target,
        current: a.current,
        weight: a.weight,
        dueAt: a.dueAt,
        cadence: a.cadence,
        status: a.status,
        leaderNote: a.leaderNote,
        lastCheckinAt: a.lastCheckinAt,
        team: unfold.get(a.id) ?? null,
        ...ev,
        checkins: a.checkins.map((c) => ({ ...c, commentedByName: c.commentedBy ? commenters.get(c.commentedBy)?.name ?? null : null })),
      };
    });
  // Ciclos encerrados vão para o fim
  items.sort((x, y) => Number(x.cycle.status === "closed") - Number(y.cycle.status === "closed"));
  res.json(items);
});

// Desdobrar com a equipe: cria (ou reabre) a meta do time ligada à meta
// recebida, já com alvo, prazo e unidade. O líder divide entre os liderados
// e monta o plano de ação em Metas do time.
myResultsRouter.post("/:orgId/my-results/:aid/unfold", async (req, res) => {
  const a = await myAssignment(req.userId!, req.params.orgId, req.params.aid);
  if (!a) return res.status(404).json({ error: "Not found" });
  const existing = await prisma.cycleGoal.findFirst({
    where: { goalAssignmentId: a.id, createdBy: req.userId! },
    select: { id: true, cycleId: true },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return res.json({ goalId: existing.id, cycleId: existing.cycleId, created: false });
  const cycle = await prisma.cycle.findFirst({ where: { id: a.cycleId, organizationId: req.params.orgId } });
  if (!cycle) return res.status(404).json({ error: "Ciclo não encontrado" });
  const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + (a.unit ? ` ${a.unit}` : "");
  const g = await prisma.cycleGoal.create({
    data: {
      cycleId: cycle.id,
      createdBy: req.userId!,
      ownerUserId: req.userId!,
      goalAssignmentId: a.id,
      title: a.title || a.corporateGoal.title,
      specific: `Desdobramento da meta da empresa “${a.corporateGoal.title}”.`,
      measurable: `Chegar a ${fmt(a.target)}${a.baseline != null ? ` (partindo de ${fmt(a.baseline)})` : ""}.`,
      timeBound: a.dueAt ? `Até ${a.dueAt.toLocaleDateString("pt-BR")}.` : `Até o fim do ciclo ${cycle.name}.`,
      targetValue: a.target,
      currentValue: a.current ?? a.baseline ?? null,
      unit: a.unit ?? null,
      dueAt: a.dueAt ?? cycle.endAt,
      status: "on_track",
    },
  });
  res.status(201).json({ goalId: g.id, cycleId: g.cycleId, created: true });
});

myResultsRouter.post("/:orgId/my-results/:aid/respond", async (req, res) => {
  const parsed = z
    .object({ status: z.enum(["accepted", "questioned"]), note: z.string().trim().max(2000).optional() })
    .refine((v) => v.status === "accepted" || (v.note && v.note.length >= 5), { message: "Explique o que você questiona" })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" });
  const a = await myAssignment(req.userId!, req.params.orgId, req.params.aid);
  if (!a) return res.status(404).json({ error: "Not found" });
  await prisma.goalAssignment.update({
    where: { id: a.id },
    data: { status: parsed.data.status, leaderNote: parsed.data.note || null, respondedAt: new Date() },
  });
  await clearAcceptNotices(req.userId!, req.params.orgId, a.corporateGoal.title);
  if (parsed.data.status === "questioned") {
    const n = await names([req.userId!]);
    await notifyMany(
      await execUserIds(req.params.orgId),
      req.params.orgId,
      "Um líder questionou a meta",
      `${n.get(req.userId!)?.name ?? "Líder"} questionou “${a.corporateGoal.title}”: ${(parsed.data.note ?? "").slice(0, 140)}`,
      `${COMPANY_LINK}?aba=desdobramento`,
    );
  }
  res.json({ ok: true });
});

myResultsRouter.post("/:orgId/my-results/:aid/checkins", async (req, res) => {
  const parsed = z
    .object({
      value: z.number().finite(),
      confidence: z.number().int().min(1).max(5),
      progressNote: z.string().trim().max(3000).optional(),
      blockers: z.string().trim().max(3000).optional(),
      needHelp: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Informe o valor atual e a confiança" });
  const orgId = req.params.orgId;
  const a = await myAssignment(req.userId!, orgId, req.params.aid);
  if (!a) return res.status(404).json({ error: "Not found" });
  const d = parsed.data;
  const now = new Date();
  const [checkin] = await prisma.$transaction([
    prisma.goalCheckin.create({
      data: {
        assignmentId: a.id,
        organizationId: orgId,
        authorUserId: req.userId!,
        value: d.value,
        confidence: d.confidence,
        progressNote: d.progressNote || null,
        blockers: d.blockers || null,
        needHelp: !!d.needHelp,
      },
    }),
    prisma.goalAssignment.update({
      where: { id: a.id },
      // Fazer check-in vale como aceite tácito de uma meta ainda pendente.
      data: { current: d.value, lastCheckinAt: now, ...(a.status === "pending" ? { status: "accepted", respondedAt: now } : {}) },
    }),
  ]);
  if (a.status === "pending") await clearAcceptNotices(req.userId!, orgId, a.corporateGoal.title);
  const cycle = await prisma.cycle.findUnique({ where: { id: a.cycleId } });
  if (cycle) {
    const ev = evaluate({ ...a, current: d.value, lastCheckinAt: now }, cycle, d.confidence, true, now);
    if (ev.farol === "red" || d.needHelp) {
      const n = await names([req.userId!]);
      await notifyMany(
        await execUserIds(orgId),
        orgId,
        d.needHelp ? "Líder pediu ajuda numa meta" : "Meta entrou no vermelho",
        `${n.get(req.userId!)?.name ?? "Líder"} · “${a.corporateGoal.title}”: ${Math.round(Math.min(1, ev.progress) * 100)}% do alvo com ${Math.round(ev.elapsed * 100)}% do prazo.${d.blockers ? ` Bloqueio: ${d.blockers.slice(0, 100)}` : ""}`,
        COMPANY_LINK,
      );
    }
  }
  res.status(201).json(checkin);
});

myResultsRouter.post("/:orgId/my-results/:aid/coach", async (req, res) => {
  const orgId = req.params.orgId;
  const a = await myAssignment(req.userId!, orgId, req.params.aid);
  if (!a) return res.status(404).json({ error: "Not found" });
  const cycle = await prisma.cycle.findUnique({ where: { id: a.cycleId } });
  if (!cycle) return res.status(404).json({ error: "Ciclo não encontrado" });
  const question = typeof req.body?.question === "string" ? req.body.question.trim().slice(0, 1000) : "";
  const ev = evaluate(a, cycle, a.checkins[0]?.confidence ?? null, a.checkins.length > 0);
  const history = a.checkins
    .slice(0, 8)
    .map(
      (c) =>
        `- ${c.createdAt.toISOString().slice(0, 10)}: valor ${fmt(c.value, a.unit)} · confiança ${c.confidence}/5${c.needHelp ? " · pediu ajuda" : ""}${c.progressNote ? ` · feito: ${c.progressNote.slice(0, 200)}` : ""}${c.blockers ? ` · bloqueio: ${c.blockers.slice(0, 200)}` : ""}${c.companyComment ? ` · comentário da empresa: ${c.companyComment.slice(0, 200)}` : ""}`,
    )
    .join("\n");
  const brief = a.corporateGoal.briefing;
  const context = `Meta da empresa: ${a.corporateGoal.title}
Minha parte: ${a.title || a.corporateGoal.title} · base ${fmt(a.baseline, a.unit)} → alvo ${fmt(a.target, a.unit)} · atual ${fmt(a.current, a.unit)}
Progresso ${pctTxt(ev.progress)} · prazo decorrido ${pctTxt(ev.elapsed)} · farol ${FAROL_TXT[ev.farol]} · previsão de fechamento ${pctTxt(ev.forecast)} do alvo
Prazo: ${(a.dueAt ?? cycle.endAt).toISOString().slice(0, 10)} · cadência de check-in: ${a.cadence}
${brief.context ? `Contexto da empresa: ${brief.context.slice(0, 500)}\n` : ""}${brief.priorities.length ? `Prioridades da empresa: ${brief.priorities.join("; ")}\n` : ""}${brief.constraints.length ? `Restrições: ${brief.constraints.join("; ")}\n` : ""}
Histórico de check-ins:
${history || "(nenhum check-in ainda)"}`;
  try {
    const markdown = await completeChat({
      temperature: 0.5,
      messages: [
        {
          role: "system",
          content: `${leaderSystem}
${
  question
    ? "Responda à pergunta do líder em markdown curto, usando os dados."
    : `Devolva markdown com as seções:
## Leitura rápida
(2 frases: estou no ritmo? quanto preciso entregar por semana daqui para frente para bater o alvo — faça a conta)
## Plano de ação para as próximas 2 semanas
(3 a 5 ações numeradas, cada uma com o primeiro passo concreto e prazo)
## Riscos e como destravar
(os bloqueios citados e uma saída para cada; se não houver, os riscos prováveis)
## Rascunho do próximo check-in
(um parágrafo curto, em primeira pessoa, pronto para o líder adaptar)`
}`,
        },
        { role: "user", content: question ? `${context}\n\nPERGUNTA: ${question}` : context },
      ],
    });
    res.json({ markdown });
  } catch (err) {
    console.error("[my-results/coach]", err);
    res.status(400).json({ error: (err as Error).message || "Falha ao consultar a IA" });
  }
});
