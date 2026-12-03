import type { Router } from "express";
import { prisma } from "../prisma.js";

const DAY = 86_400_000;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Segunda-feira 00:00 da semana da data. */
function weekStart(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return x;
}

/**
 * Séries do painel do Portal da Empresa. Só contagens — nunca conteúdo de
 * 1:1, feedback ou PDI (privacidade do líder e da equipe).
 */
export function registerCompanyDashboard(
  router: Router,
  canManage: (userId: string, orgId: string) => Promise<boolean>,
) {
  router.get("/:id/dashboard", async (req, res) => {
    if (!(await canManage(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
    const orgId = req.params.id;
    const now = new Date();
    const since12w = weekStart(new Date(now.getTime() - 11 * 7 * DAY));
    const since12m = new Date(now.getFullYear(), now.getMonth() - 11, 1);

    const [oneOnOnes, feedbacks, pdis, memberships, cycles, nr1Active, nr1Open] = await Promise.all([
      prisma.oneOnOne.findMany({
        where: { organizationId: orgId, scheduledAt: { gte: since12w, lte: new Date(now.getTime() + 30 * DAY) } },
        select: { scheduledAt: true, status: true },
      }),
      prisma.feedbackRecord.findMany({ where: { organizationId: orgId, createdAt: { gte: since12w } }, select: { createdAt: true } }),
      prisma.pdi.findMany({ where: { organizationId: orgId, createdAt: { gte: since12w } }, select: { createdAt: true } }),
      prisma.membership.findMany({
        where: { organizationId: orgId },
        select: { role: true, status: true, createdAt: true, archivedAt: true },
      }),
      prisma.cycle.findMany({
        where: { organizationId: orgId, status: { in: ["active", "planning"] } },
        orderBy: { startAt: "desc" },
        take: 1,
        select: {
          id: true,
          name: true,
          startAt: true,
          endAt: true,
          status: true,
          goals: { select: { title: true, status: true, targetValue: true, currentValue: true, dueAt: true } },
        },
      }),
      prisma.nR1Activation.findUnique({ where: { organizationId: orgId }, select: { active: true } }),
      prisma.nR1Complaint.count({
        where: { organizationId: orgId, status: { in: ["open", "in_review", "received", "triage", "investigating", "waiting_info"] } },
      }),
    ]);

    // Rituais por semana (12 semanas)
    const weeks = new Map<string, { week: string; oneOnOnes: number; feedbacks: number; pdis: number }>();
    for (let i = 0; i < 12; i++) {
      const w = new Date(since12w.getTime() + i * 7 * DAY);
      const k = w.toISOString().slice(0, 10);
      weeks.set(k, { week: k, oneOnOnes: 0, feedbacks: 0, pdis: 0 });
    }
    const bump = (d: Date, key: "oneOnOnes" | "feedbacks" | "pdis") => {
      const w = weeks.get(weekStart(d).toISOString().slice(0, 10));
      if (w) w[key]++;
    };
    for (const o of oneOnOnes) if (o.status === "done" && o.scheduledAt <= now) bump(o.scheduledAt, "oneOnOnes");
    for (const f of feedbacks) bump(f.createdAt, "feedbacks");
    for (const p of pdis) bump(p.createdAt, "pdis");

    // 1:1 — taxa de realização (últimos 30 dias) e agenda dos próximos 30
    const last30 = oneOnOnes.filter((o) => o.scheduledAt >= new Date(now.getTime() - 30 * DAY) && o.scheduledAt <= now);
    const done30 = last30.filter((o) => o.status === "done").length;
    const canceled30 = last30.filter((o) => o.status === "canceled").length;
    const upcoming = oneOnOnes.filter((o) => o.scheduledAt > now && o.status === "scheduled").length;

    // Pessoas por mês (entradas e saídas)
    const months = new Map<string, { month: string; joined: number; left: number; total: number }>();
    for (let i = 0; i < 12; i++) {
      const d = new Date(since12m.getFullYear(), since12m.getMonth() + i, 1);
      months.set(monthKey(d), { month: monthKey(d), joined: 0, left: 0, total: 0 });
    }
    for (const m of memberships) {
      const j = months.get(monthKey(m.createdAt));
      if (j) j.joined++;
      if (m.status !== "active" && m.archivedAt) {
        const l = months.get(monthKey(m.archivedAt));
        if (l) l.left++;
      }
    }
    // Total acumulado de ativos ao fim de cada mês (aproximação por entrada/saída).
    let running = memberships.filter((m) => m.createdAt < since12m && (m.status === "active" || (m.archivedAt != null && m.archivedAt >= since12m))).length;
    for (const v of months.values()) {
      running += v.joined - v.left;
      v.total = Math.max(0, running);
    }

    const active = memberships.filter((m) => m.status === "active");
    const byRole: Record<string, number> = {};
    for (const m of active) byRole[m.role] = (byRole[m.role] ?? 0) + 1;

    const cycle = cycles[0] ?? null;
    const goalsByStatus: Record<string, number> = { on_track: 0, at_risk: 0, off_track: 0, done: 0, dropped: 0 };
    let progressSum = 0;
    let progressN = 0;
    for (const g of cycle?.goals ?? []) {
      goalsByStatus[g.status] = (goalsByStatus[g.status] ?? 0) + 1;
      if (g.targetValue && g.targetValue > 0) {
        progressSum += Math.min(1, Math.max(0, (g.currentValue ?? 0) / g.targetValue));
        progressN++;
      }
    }
    const cycleElapsed = cycle
      ? Math.min(1, Math.max(0, (now.getTime() - cycle.startAt.getTime()) / Math.max(1, cycle.endAt.getTime() - cycle.startAt.getTime())))
      : null;

    res.json({
      rituals: Array.from(weeks.values()),
      oneOnOnes30d: { planned: last30.length, done: done30, canceled: canceled30, upcoming },
      people: Array.from(months.values()),
      byRole,
      turnover12m: Array.from(months.values()).reduce((a, m) => a + m.left, 0),
      cycle: cycle
        ? {
            name: cycle.name,
            startAt: cycle.startAt,
            endAt: cycle.endAt,
            status: cycle.status,
            elapsed: cycleElapsed,
            goals: cycle.goals.length,
            goalsByStatus,
            avgProgress: progressN ? progressSum / progressN : null,
            topGoals: cycle.goals.slice(0, 6).map((g) => ({
              title: g.title,
              status: g.status,
              progress: g.targetValue ? Math.min(1, Math.max(0, (g.currentValue ?? 0) / g.targetValue)) : null,
            })),
          }
        : null,
      nr1: { active: !!nr1Active?.active, openCases: nr1Active?.active ? nr1Open : 0 },
    });
  });
}
