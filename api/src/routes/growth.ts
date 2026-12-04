import type { Router, Response } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import type { Instrument } from "../lib/retest.js";
import {
  CONFIGURABLE,
  INSTRUMENT_LABEL,
  defaultDays,
  notifyDue,
  orgPolicies,
  recordAssessmentHistory,
  retestsFor,
  SUMMARY_SELECT,
  effectiveTakenAt,
  summarize,
} from "../lib/reassessment.js";
import { evaluateRetests } from "../lib/retest.js";

/**
 * Evolução do líder e reavaliação periódica.
 *
 * - O líder vê a própria evolução completa (C.O.R.E., pessoal, resultados,
 *   plano de carreira) e os prazos para refazer as avaliações.
 * - A empresa (dono/RH) define os prazos e vê quem está em dia. Da evolução
 *   do líder a empresa vê só números e tendências: nunca perfil DISC,
 *   sabotadores ou respostas.
 */

type Who = { userId: string; member: boolean; exec: boolean };

async function who(userId: string, orgId: string): Promise<Who> {
  const [sup, m] = await Promise.all([
    prisma.userRole.findFirst({ where: { userId, role: { in: ["super_admin", "neo_admin"] } }, select: { id: true } }),
    prisma.membership.findFirst({ where: { userId, organizationId: orgId, status: "active" }, select: { role: true } }),
  ]);
  const exec = !!sup || (!!m && ["hr_admin", "franchise_owner"].includes(m.role));
  return { userId, member: !!sup || !!m, exec };
}

function deny(res: Response, msg = "Sem acesso.") {
  res.status(403).json({ error: msg });
}

function badReq(res: Response, err: unknown) {
  res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
}

const LEADER_ROLES = ["leader", "hr_admin", "franchise_owner"] as const;

async function leadersOf(orgId: string) {
  const rows = await prisma.membership.findMany({
    where: { organizationId: orgId, status: "active", role: { in: [...LEADER_ROLES] } },
    select: {
      userId: true,
      role: true,
      area: { select: { name: true } },
      user: { select: { email: true, profile: { select: { fullName: true } } } },
    },
  });
  return rows
    .map((r) => ({
      userId: r.userId,
      role: r.role,
      area: r.area?.name ?? null,
      name: r.user.profile?.fullName ?? r.user.email,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Monta a evolução. intimate=false tira perfil e sabotadores (visão da empresa). */
async function buildGrowth(orgId: string, userId: string, intimate: boolean) {
  await recordAssessmentHistory(orgId, userId).catch((e) => console.error("[growth] histórico", e));
  const membership = await prisma.membership.findFirst({
    where: { organizationId: orgId, userId },
    select: { id: true },
  });
  const [retests, records, scores, goals, career, events, pdis] = await Promise.all([
    retestsFor(orgId, userId),
    prisma.leaderAssessmentRecord.findMany({
      where: { organizationId: orgId, userId },
      orderBy: { takenAt: "asc" },
    }),
    prisma.leadershipScoreSnapshot.findMany({
      where: { organizationId: orgId, userId },
      orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
      take: 12,
    }),
    prisma.cycleGoal.findMany({
      where: { cycle: { organizationId: orgId }, OR: [{ ownerUserId: userId }, { createdBy: userId }] },
      select: {
        status: true,
        targetValue: true,
        currentValue: true,
        cycle: { select: { id: true, name: true, startAt: true, endAt: true, status: true } },
      },
    }),
    prisma.careerPlanItem.findMany({
      where: { organizationId: orgId, userId },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
    membership
      ? prisma.careerEvent.findMany({ where: { membershipId: membership.id }, orderBy: { occurredAt: "desc" } })
      : Promise.resolve([]),
    intimate
      ? prisma.pdi.findMany({
          where: { organizationId: orgId, subjectUserId: userId },
          select: { id: true, title: true, status: true },
          orderBy: { createdAt: "desc" },
          take: 10,
        })
      : Promise.resolve([]),
  ]);

  // C.O.R.E.: Radar Hard · Soft · Heart a cada vez que foi feito
  const core = records
    .filter((r) => r.instrument === "radar_hsh")
    .map((r) => ({ takenAt: r.takenAt.toISOString(), ...(r.summary as Record<string, number>) }));

  // Pessoal: DISC, dominância cerebral e sabotadores ao longo do tempo
  const personal = intimate
    ? (["disc", "herrmann", "autogestao"] as Instrument[]).map((instrument) => ({
        instrument,
        label: INSTRUMENT_LABEL[instrument],
        history: records
          .filter((r) => r.instrument === instrument)
          .map((r) => ({ takenAt: r.takenAt.toISOString(), summary: r.summary })),
      }))
    : (["disc", "herrmann", "autogestao"] as Instrument[]).map((instrument) => {
        const list = records.filter((r) => r.instrument === instrument);
        return {
          instrument,
          label: INSTRUMENT_LABEL[instrument],
          // a empresa só vê quando foi feito
          history: list.map((r) => ({ takenAt: r.takenAt.toISOString(), summary: null })),
        };
      });

  // Resultados: score mensal de liderança e metas por ciclo
  const scoreTrend = scores
    .slice()
    .reverse()
    .map((s) => ({
      period: `${String(s.periodMonth).padStart(2, "0")}/${s.periodYear}`,
      score: s.score,
      hard: s.hardScore,
      soft: s.softScore,
      heart: s.heartScore,
      rituals: Math.round(s.ritualsScore),
      delegations: Math.round(s.delegScore),
      indicators: Math.round(s.indicatorsScore),
    }));

  const byCycle = new Map<
    string,
    { cycleId: string; name: string; startAt: string; endAt: string; status: string; total: number; done: number; atRisk: number; progress: number[] }
  >();
  for (const g of goals) {
    const c = g.cycle;
    const row =
      byCycle.get(c.id) ??
      { cycleId: c.id, name: c.name, startAt: c.startAt.toISOString(), endAt: c.endAt.toISOString(), status: c.status, total: 0, done: 0, atRisk: 0, progress: [] };
    if (g.status === "dropped") {
      byCycle.set(c.id, row);
      continue;
    }
    row.total += 1;
    if (g.status === "done") row.done += 1;
    if (g.status === "at_risk" || g.status === "off_track") row.atRisk += 1;
    if (g.status === "done") row.progress.push(100);
    else if (g.targetValue && g.currentValue != null) {
      row.progress.push(Math.max(0, Math.min(100, Math.round((g.currentValue / g.targetValue) * 100))));
    }
    byCycle.set(c.id, row);
  }
  const cycles = [...byCycle.values()]
    .filter((c) => c.total > 0)
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map(({ progress, ...c }) => ({
      ...c,
      progress: progress.length ? Math.round(progress.reduce((a, b) => a + b, 0) / progress.length) : null,
    }));

  return {
    retests: retests
      .filter((r) => CONFIGURABLE.includes(r.instrument))
      .map((r) => ({ ...r, label: INSTRUMENT_LABEL[r.instrument] })),
    core,
    personal,
    results: { scoreTrend, cycles },
    career: {
      items: career.map((c) => ({
        id: c.id,
        title: c.title,
        description: intimate ? c.description : null,
        targetRole: c.targetRole,
        dueAt: c.dueAt?.toISOString() ?? null,
        status: c.status,
        pdiId: c.pdiId,
      })),
      events: events.map((e) => ({
        id: e.id,
        type: e.type,
        title: e.title,
        fromLabel: e.fromLabel,
        toLabel: e.toLabel,
        occurredAt: e.occurredAt.toISOString(),
      })),
      pdis,
    },
  };
}

const careerSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(4000).optional().nullable(),
  targetRole: z.string().max(160).optional().nullable(),
  dueAt: z.string().optional().nullable(),
  status: z.enum(["planned", "in_progress", "done", "dropped"]).optional(),
  pdiId: z.string().uuid().optional().nullable(),
});

function toDate(v: string | null | undefined) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error("Data inválida.");
  return d;
}

const policySchema = z.object({
  userId: z.string().uuid().nullable(),
  intervals: z.record(z.number().int().min(7).max(1095).nullable()),
});

export function registerGrowthRoutes(router: Router) {
  // ---------------- Líder: minha evolução ----------------
  router.get("/:orgId/growth/me", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res);
      const data = await buildGrowth(orgId, w.userId, true);
      await notifyDue(orgId, w.userId, data.retests).catch((e) => console.error("[growth] aviso", e));
      res.json(data);
    } catch (err) {
      badReq(res, err);
    }
  });

  // Prazos para o card do Hoje (leve)
  router.get("/:orgId/growth/due", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res);
      const retests = (await retestsFor(orgId, w.userId))
        .filter((r) => CONFIGURABLE.includes(r.instrument))
        .map((r) => ({ ...r, label: INSTRUMENT_LABEL[r.instrument] }));
      await notifyDue(orgId, w.userId, retests).catch((e) => console.error("[growth] aviso", e));
      res.json({ retests });
    } catch (err) {
      badReq(res, err);
    }
  });

  // ---------------- Plano de carreira ----------------
  router.post("/:orgId/growth/career-plan", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res);
      const data = careerSchema.parse(req.body);
      // a empresa pode incluir um objetivo no plano de um líder
      const target = typeof req.body?.userId === "string" && w.exec ? req.body.userId : w.userId;
      if (target !== w.userId) {
        const m = await prisma.membership.findFirst({ where: { organizationId: orgId, userId: target }, select: { id: true } });
        if (!m) return res.status(404).json({ error: "Líder não encontrado." });
      }
      if (data.pdiId) {
        const pdi = await prisma.pdi.findFirst({ where: { id: data.pdiId, organizationId: orgId, subjectUserId: target } });
        if (!pdi) return res.status(400).json({ error: "PDI não encontrado." });
      }
      const item = await prisma.careerPlanItem.create({
        data: {
          organizationId: orgId,
          userId: target,
          title: data.title,
          description: data.description ?? null,
          targetRole: data.targetRole ?? null,
          dueAt: toDate(data.dueAt) ?? null,
          status: data.status ?? "planned",
          pdiId: data.pdiId ?? null,
          createdBy: w.userId,
        },
      });
      res.status(201).json(item);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.patch("/:orgId/growth/career-plan/:id", async (req, res) => {
    try {
      const { orgId, id } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res);
      const item = await prisma.careerPlanItem.findFirst({ where: { id, organizationId: orgId } });
      if (!item) return res.status(404).json({ error: "Objetivo não encontrado." });
      if (item.userId !== w.userId && !w.exec) return deny(res);
      const data = careerSchema.partial().parse(req.body);
      if (data.pdiId) {
        const pdi = await prisma.pdi.findFirst({ where: { id: data.pdiId, organizationId: orgId, subjectUserId: item.userId } });
        if (!pdi) return res.status(400).json({ error: "PDI não encontrado." });
      }
      const updated = await prisma.careerPlanItem.update({
        where: { id },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.description !== undefined ? { description: data.description ?? null } : {}),
          ...(data.targetRole !== undefined ? { targetRole: data.targetRole ?? null } : {}),
          ...(data.dueAt !== undefined ? { dueAt: toDate(data.dueAt) ?? null } : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.pdiId !== undefined ? { pdiId: data.pdiId ?? null } : {}),
        },
      });
      res.json(updated);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.delete("/:orgId/growth/career-plan/:id", async (req, res) => {
    try {
      const { orgId, id } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res);
      const item = await prisma.careerPlanItem.findFirst({ where: { id, organizationId: orgId } });
      if (!item) return res.status(404).json({ error: "Objetivo não encontrado." });
      if (item.userId !== w.userId && !w.exec) return deny(res);
      await prisma.careerPlanItem.delete({ where: { id } });
      res.status(204).end();
    } catch (err) {
      badReq(res, err);
    }
  });

  // ---------------- Empresa: política de reavaliação ----------------
  router.get("/:orgId/reassessment/policies", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res, "Só o dono ou o RH definem os prazos.");
      const [policies, leaders] = await Promise.all([orgPolicies(orgId), leadersOf(orgId)]);
      const names = new Map(leaders.map((l) => [l.userId, l.name]));
      res.json({
        instruments: CONFIGURABLE.map((instrument) => ({
          instrument,
          label: INSTRUMENT_LABEL[instrument],
          defaultDays: defaultDays(instrument),
          orgDays: policies.base[instrument] ?? null,
        })),
        overrides: policies.rows
          .filter((r) => r.userId && names.has(r.userId))
          .map((r) => ({ userId: r.userId!, name: names.get(r.userId!)!, instrument: r.instrument, days: r.intervalDays })),
        leaders,
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  router.put("/:orgId/reassessment/policies", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res, "Só o dono ou o RH definem os prazos.");
      const data = policySchema.parse(req.body);
      if (data.userId) {
        const m = await prisma.membership.findFirst({ where: { organizationId: orgId, userId: data.userId }, select: { id: true } });
        if (!m) return res.status(404).json({ error: "Líder não encontrado." });
      }
      for (const [key, days] of Object.entries(data.intervals)) {
        if (!CONFIGURABLE.includes(key as Instrument)) continue;
        const existing = await prisma.reassessmentPolicy.findMany({
          where: { organizationId: orgId, userId: data.userId, instrument: key },
          select: { id: true },
        });
        if (days == null) {
          if (existing.length) await prisma.reassessmentPolicy.deleteMany({ where: { id: { in: existing.map((e) => e.id) } } });
          continue;
        }
        if (existing.length) {
          await prisma.reassessmentPolicy.update({ where: { id: existing[0].id }, data: { intervalDays: days, updatedBy: w.userId } });
          if (existing.length > 1) {
            await prisma.reassessmentPolicy.deleteMany({ where: { id: { in: existing.slice(1).map((e) => e.id) } } });
          }
        } else {
          await prisma.reassessmentPolicy.create({
            data: { organizationId: orgId, userId: data.userId, instrument: key, intervalDays: days, updatedBy: w.userId },
          });
        }
      }
      res.json({ ok: true });
    } catch (err) {
      badReq(res, err);
    }
  });

  // Quem está em dia, perto de vencer ou atrasado
  router.get("/:orgId/reassessment/compliance", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res, "Só o dono ou o RH veem esta lista.");
      const [leaders, policies] = await Promise.all([leadersOf(orgId), orgPolicies(orgId)]);
      const profiles = await prisma.leaderProfile.findMany({
        where: { organizationId: orgId, userId: { in: leaders.map((l) => l.userId) } },
        select: { userId: true, ...SUMMARY_SELECT },
      });
      const byUser = new Map(profiles.map((p) => [p.userId, p]));
      const now = new Date();
      const rows = leaders.map((l) => {
        const p = byUser.get(l.userId);
        const hasRadar = !!p && summarize("radar_hsh", p) !== null;
        const statuses = evaluateRetests(effectiveTakenAt(p), hasRadar ? p?.assessmentAt ?? null : null, now, policies.forUser(l.userId))
          .filter((s) => CONFIGURABLE.includes(s.instrument))
          .map((s) => ({
            instrument: s.instrument,
            label: INSTRUMENT_LABEL[s.instrument],
            status: s.status,
            takenAt: s.takenAt,
            dueAt: s.dueAt,
            intervalDays: s.intervalDays,
          }));
        const overdue = statuses.filter((s) => s.status === "overdue" || s.status === "never").length;
        const warning = statuses.filter((s) => s.status === "warning").length;
        return { ...l, statuses, overdue, warning };
      });
      res.json({
        summary: {
          total: rows.length,
          upToDate: rows.filter((r) => r.overdue === 0 && r.warning === 0).length,
          dueSoon: rows.filter((r) => r.overdue === 0 && r.warning > 0).length,
          late: rows.filter((r) => r.overdue > 0).length,
        },
        leaders: rows,
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  // Painel da empresa: como os líderes estão evoluindo (só números)
  router.get("/:orgId/growth/dashboard", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res, "Só o dono ou o RH veem o painel de evolução.");
      res.json(await buildDashboard(orgId));
    } catch (err) {
      badReq(res, err);
    }
  });

  // Evolução de um líder vista pela empresa (só números e tendências)
  router.get("/:orgId/growth/leaders/:userId", async (req, res) => {
    try {
      const { orgId, userId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res, "Só o dono ou o RH veem a evolução dos líderes.");
      const m = await prisma.membership.findFirst({ where: { organizationId: orgId, userId }, select: { id: true } });
      if (!m) return res.status(404).json({ error: "Líder não encontrado." });
      res.json(await buildGrowth(orgId, userId, false));
    } catch (err) {
      badReq(res, err);
    }
  });
}

// ------------------------------------------------------------
// Painel de evolução da empresa
// ------------------------------------------------------------
type Trend = "up" | "down" | "flat" | "none";
const STEP = 3; // pontos para contar como evolução ou queda

function trendOf(delta: number | null): Trend {
  if (delta == null) return "none";
  if (delta >= STEP) return "up";
  if (delta <= -STEP) return "down";
  return "flat";
}

function hshAvg(summary: unknown): number | null {
  const o = summary && typeof summary === "object" ? (summary as Record<string, unknown>) : {};
  const vals = ["hard", "soft", "heart"].map((k) => o[k]).filter((v): v is number => typeof v === "number");
  return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const monthLabel = (k: string) => `${k.slice(5)}/${k.slice(2, 4)}`;

async function buildDashboard(orgId: string) {
  const leaders = await leadersOf(orgId);
  const ids = leaders.map((l) => l.userId);
  // garante que o histórico já tenha o resultado atual de cada líder
  await Promise.all(ids.map((id) => recordAssessmentHistory(orgId, id).catch(() => undefined)));

  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 12, 1);
  const [records, snaps] = await Promise.all([
    prisma.leaderAssessmentRecord.findMany({
      where: { organizationId: orgId, userId: { in: ids }, instrument: "radar_hsh" },
      orderBy: { takenAt: "asc" },
      select: { userId: true, takenAt: true, summary: true },
    }),
    prisma.leadershipScoreSnapshot.findMany({
      where: { organizationId: orgId, userId: { in: ids } },
      orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }],
      select: { userId: true, periodYear: true, periodMonth: true, score: true, ritualsScore: true, delegScore: true, indicatorsScore: true },
    }),
  ]);

  // ---- por líder
  const rows = leaders.map((l) => {
    const radar = records.filter((r) => r.userId === l.userId).map((r) => ({ at: r.takenAt, v: hshAvg(r.summary) })).filter((r) => r.v != null) as Array<{ at: Date; v: number }>;
    const sc = snaps.filter((s) => s.userId === l.userId);
    const radarLast = radar.at(-1)?.v ?? null;
    const radarPrev = radar.at(-2)?.v ?? null;
    const radarFirst = radar[0]?.v ?? null;
    const scoreLast = sc.at(-1)?.score ?? null;
    const scorePrev = sc.at(-2)?.score ?? null;
    const radarDelta = radarLast != null && radarPrev != null ? radarLast - radarPrev : null;
    const scoreDelta = scoreLast != null && scorePrev != null ? scoreLast - scorePrev : null;
    // tendência geral: soma o que mudou no radar e no score
    const parts = [radarDelta, scoreDelta].filter((x): x is number => x != null);
    const combined = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null;
    return {
      userId: l.userId,
      name: l.name,
      area: l.area,
      radar: radarLast,
      radarDelta,
      radarSinceFirst: radarLast != null && radarFirst != null && radar.length > 1 ? radarLast - radarFirst : null,
      radarCount: radar.length,
      lastRadarAt: radar.at(-1)?.at.toISOString() ?? null,
      score: scoreLast,
      scoreDelta,
      trend: trendOf(combined),
      change: combined,
      spark: sc.slice(-6).map((s) => s.score),
    };
  });

  // ---- tendência da empresa, mês a mês
  const months = new Map<string, { score: number[]; rituals: number[]; deleg: number[]; ind: number[]; radar: number[] }>();
  const bucket = (k: string) => {
    let b = months.get(k);
    if (!b) months.set(k, (b = { score: [], rituals: [], deleg: [], ind: [], radar: [] }));
    return b;
  };
  for (const s of snaps) {
    const k = `${s.periodYear}-${String(s.periodMonth).padStart(2, "0")}`;
    const b = bucket(k);
    b.score.push(s.score);
    b.rituals.push(s.ritualsScore);
    b.deleg.push(s.delegScore);
    b.ind.push(s.indicatorsScore);
  }
  for (const r of records) {
    const v = hshAvg(r.summary);
    if (v != null) bucket(monthKey(r.takenAt)).radar.push(v);
  }
  const sinceKey = monthKey(since);
  const trend = [...months.entries()]
    .filter(([k]) => k >= sinceKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, b]) => ({
      month: monthLabel(k),
      score: avg(b.score),
      rituals: avg(b.rituals),
      delegations: avg(b.deleg),
      indicators: avg(b.ind),
      radar: avg(b.radar),
    }));

  // ---- por área
  const areas = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = r.area ?? "Sem área";
    areas.set(k, [...(areas.get(k) ?? []), r]);
  }
  const byArea = [...areas.entries()]
    .map(([area, rs]) => ({
      area,
      leaders: rs.length,
      score: avg(rs.map((r) => r.score).filter((x): x is number => x != null)),
      radar: avg(rs.map((r) => r.radar).filter((x): x is number => x != null)),
      change: avg(rs.map((r) => r.change).filter((x): x is number => x != null)),
      up: rs.filter((r) => r.trend === "up").length,
      down: rs.filter((r) => r.trend === "down").length,
      flat: rs.filter((r) => r.trend === "flat").length,
      none: rs.filter((r) => r.trend === "none").length,
    }))
    .sort((a, b) => a.area.localeCompare(b.area, "pt-BR"));

  return {
    summary: {
      leaders: rows.length,
      up: rows.filter((r) => r.trend === "up").length,
      down: rows.filter((r) => r.trend === "down").length,
      flat: rows.filter((r) => r.trend === "flat").length,
      none: rows.filter((r) => r.trend === "none").length,
      score: avg(rows.map((r) => r.score).filter((x): x is number => x != null)),
      radar: avg(rows.map((r) => r.radar).filter((x): x is number => x != null)),
      threshold: STEP,
    },
    trend,
    byArea,
    leaders: rows,
  };
}
