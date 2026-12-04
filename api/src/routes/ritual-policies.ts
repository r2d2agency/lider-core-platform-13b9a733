import type { Router, Response } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";

/**
 * Ritmos da empresa.
 *
 * O dono/RH define quais rituais os líderes precisam ter e com que
 * frequência (para todos ou para uma área). A empresa acompanha quem cumpre:
 * encontros previstos, realizados e perdidos. Só números: ata, notas,
 * pendências e decisões continuam só do líder.
 *
 * Um ritual do líder conta para a exigência quando é do mesmo tipo e é dele
 * (ownerId, ou criado por ele sem dono). 1:1 também conta os 1:1s do módulo
 * próprio; feedback conta os feedbacks registrados.
 */

const RITUAL_TYPES = [
  "daily",
  "weekly",
  "one_on_one",
  "feedback",
  "action_plan",
  "indicators",
  "strategic",
  "day_one",
  "checkpoint",
  "retro",
  "custom",
] as const;
type RitualTypeName = (typeof RITUAL_TYPES)[number];

const CADENCES = ["diária", "semanal", "quinzenal", "mensal", "trimestral"] as const;
type Cadence = (typeof CADENCES)[number];

/** dias do período e quantos encontros por período */
const PERIOD: Record<Cadence, { days: number; per: number }> = {
  diária: { days: 7, per: 5 },
  semanal: { days: 7, per: 1 },
  quinzenal: { days: 14, per: 1 },
  mensal: { days: 30, per: 1 },
  trimestral: { days: 91, per: 1 },
};

const DAY = 86400000;

async function who(userId: string, orgId: string) {
  const [sup, m] = await Promise.all([
    prisma.userRole.findFirst({ where: { userId, role: { in: ["super_admin", "neo_admin"] } }, select: { id: true } }),
    prisma.membership.findFirst({
      where: { userId, organizationId: orgId, status: "active" },
      select: { role: true, areaId: true },
    }),
  ]);
  const exec = !!sup || (!!m && ["hr_admin", "franchise_owner"].includes(m.role));
  return { member: !!sup || !!m, exec, areaId: m?.areaId ?? null };
}

function deny(res: Response, msg = "Só o dono ou o RH definem os ritmos da empresa.") {
  res.status(403).json({ error: msg });
}

function badReq(res: Response, err: unknown) {
  res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
}

const policySchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(RITUAL_TYPES),
  cadence: z.enum(CADENCES),
  perMember: z.boolean().optional(),
  areaId: z.string().uuid().nullable().optional(),
  durationMin: z.number().int().min(5).max(600).optional(),
  objective: z.string().max(2000).nullable().optional(),
  active: z.boolean().optional(),
});

type Policy = {
  id: string;
  name: string;
  type: string;
  cadence: string;
  perMember: boolean;
  areaId: string | null;
  durationMin: number;
  objective: string | null;
  active: boolean;
  createdAt: Date;
};

type ItemStatus = "ok" | "partial" | "low" | "missing" | "no_team" | "starting";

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
  status: ItemStatus;
};

/**
 * Quantos encontros já eram esperados. Conta só o tempo desde que o ritual
 * passou a valer (pedido da empresa ou ritual criado, o que vier depois):
 * ritual criado hoje ainda não deve nada.
 */
function expectedFor(p: Policy, windowDays: number, teamSize: number, elapsedDays: number) {
  const period = PERIOD[p.cadence as Cadence] ?? PERIOD.semanal;
  const days = Math.max(windowDays, period.days);
  const base =
    elapsedDays >= days
      ? Math.max(1, Math.round((days / period.days) * period.per))
      : Math.floor((elapsedDays / period.days) * period.per);
  return p.perMember ? base * teamSize : base;
}

function statusOf(pct: number | null, hasRitual: boolean, expected: number, noTeam: boolean, native: boolean): ItemStatus {
  if (noTeam) return "no_team";
  if (expected === 0) return hasRitual || native ? "starting" : "missing";
  if (!hasRitual) return "missing";
  if (pct == null) return "low";
  if (pct >= 80) return "ok";
  if (pct >= 50) return "partial";
  return "low";
}

/** Tamanho da equipe direta de cada líder (mesma regra de "Minha equipe"). */
async function teamSizes(orgId: string, leaderIds: string[]) {
  const [direct, teams, leaderMemberships] = await Promise.all([
    prisma.membership.groupBy({
      by: ["directLeaderId"],
      where: { organizationId: orgId, status: "active", directLeaderId: { in: leaderIds } },
      _count: { _all: true },
    }),
    prisma.team.findMany({
      where: { organizationId: orgId },
      select: { id: true, responsibleUserId: true, leaderMembershipId: true },
    }),
    prisma.membership.findMany({
      where: { organizationId: orgId, userId: { in: leaderIds } },
      select: { id: true, userId: true },
    }),
  ]);
  const out = new Map<string, number>(leaderIds.map((id) => [id, 0]));
  for (const d of direct) if (d.directLeaderId) out.set(d.directLeaderId, (out.get(d.directLeaderId) ?? 0) + d._count._all);
  const membershipToUser = new Map(leaderMemberships.map((m) => [m.id, m.userId]));
  const teamLeader = new Map<string, string>();
  for (const t of teams) {
    const leader = t.responsibleUserId ?? (t.leaderMembershipId ? membershipToUser.get(t.leaderMembershipId) : undefined);
    if (leader && out.has(leader)) teamLeader.set(t.id, leader);
  }
  if (teamLeader.size) {
    const loose = await prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", directLeaderId: null, teamId: { in: [...teamLeader.keys()] } },
      select: { teamId: true, userId: true },
    });
    for (const l of loose) {
      const leader = l.teamId ? teamLeader.get(l.teamId) : undefined;
      // O próprio líder costuma estar na equipe que lidera: não conta como liderado.
      if (leader && l.userId !== leader) out.set(leader, (out.get(leader) ?? 0) + 1);
    }
  }
  return out;
}

type Leader = { userId: string; name: string; areaId: string | null; area: string | null };

async function leadersOf(orgId: string, onlyUserId?: string): Promise<Leader[]> {
  const rows = await prisma.membership.findMany({
    where: {
      organizationId: orgId,
      status: "active",
      ...(onlyUserId ? { userId: onlyUserId } : { role: "leader" }),
    },
    select: {
      userId: true,
      areaId: true,
      area: { select: { name: true } },
      user: { select: { email: true, profile: { select: { fullName: true } } } },
    },
  });
  return rows
    .map((r) => ({ userId: r.userId, areaId: r.areaId, area: r.area?.name ?? null, name: r.user.profile?.fullName ?? r.user.email }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Cumprimento de cada líder em cada ritual exigido, na janela de dias. */
async function computeCompliance(orgId: string, leaders: Leader[], policies: Policy[], windowDays: number) {
  const ids = leaders.map((l) => l.userId);
  const now = new Date();
  const longest = Math.max(windowDays, ...policies.map((p) => PERIOD[p.cadence as Cadence]?.days ?? 7));
  const since = new Date(now.getTime() - longest * DAY);
  const types = [...new Set(policies.map((p) => p.type))] as RitualTypeName[];

  const [rituals, oneOnOnes, feedbacks, sizes] = await Promise.all([
    types.length
      ? prisma.ritual.findMany({
          where: {
            organizationId: orgId,
            status: "active",
            type: { in: types },
            OR: [{ ownerId: { in: ids } }, { ownerId: null, createdBy: { in: ids } }],
          },
          select: {
            id: true,
            type: true,
            ownerId: true,
            createdBy: true,
            createdAt: true,
            occurrences: {
              where: { scheduledAt: { gte: since, lte: now } },
              select: { scheduledAt: true, status: true },
            },
          },
        })
      : Promise.resolve([]),
    types.includes("one_on_one")
      ? prisma.oneOnOne.findMany({
          where: { organizationId: orgId, leaderId: { in: ids }, scheduledAt: { gte: since, lte: now } },
          select: { leaderId: true, scheduledAt: true, status: true },
        })
      : Promise.resolve([]),
    types.includes("feedback")
      ? prisma.feedbackRecord.findMany({
          where: { organizationId: orgId, authorId: { in: ids }, createdAt: { gte: since, lte: now } },
          select: { authorId: true, createdAt: true },
        })
      : Promise.resolve([]),
    teamSizes(orgId, ids),
  ]);

  return leaders.map((l) => {
    const teamSize = sizes.get(l.userId) ?? 0;
    const mine = rituals.filter((r) => (r.ownerId ?? r.createdBy) === l.userId);
    const items: ComplianceItem[] = policies
      .filter((p) => p.active && (!p.areaId || p.areaId === l.areaId))
      .map((p) => {
        const period = PERIOD[p.cadence as Cadence] ?? PERIOD.semanal;
        const from = new Date(now.getTime() - Math.max(windowDays, period.days) * DAY);
        const own = mine.filter((r) => r.type === p.type);
        const occ = own.flatMap((r) => r.occurrences).filter((o) => o.scheduledAt >= from);
        let done = occ.filter((o) => o.status === "done").length;
        const missed = occ.filter((o) => o.status === "missed" || o.status === "canceled").length;
        let native = 0;
        if (p.type === "one_on_one") {
          native = oneOnOnes.filter((o) => o.leaderId === l.userId && o.status === "done" && o.scheduledAt >= from).length;
        } else if (p.type === "feedback") {
          native = feedbacks.filter((f) => f.authorId === l.userId && f.createdAt >= from).length;
        }
        done += native;
        const hasRitual = own.length > 0 || native > 0;
        const isNative = p.type === "one_on_one" || p.type === "feedback";
        const starts = [from.getTime(), new Date(p.createdAt).getTime()];
        if (!isNative && own.length) starts.push(Math.min(...own.map((r) => r.createdAt.getTime())));
        const elapsedDays = (now.getTime() - Math.max(...starts)) / DAY;
        const expected = expectedFor(p, windowDays, teamSize, elapsedDays);
        const pct = expected > 0 ? Math.min(100, Math.round((done / expected) * 100)) : null;
        return {
          policyId: p.id,
          name: p.name,
          type: p.type,
          cadence: p.cadence,
          perMember: p.perMember,
          durationMin: p.durationMin,
          objective: p.objective,
          hasRitual,
          expected,
          done,
          missed,
          pct,
          status: statusOf(pct, hasRitual, expected, p.perMember && teamSize === 0, isNative),
        };
      });
    const counted = items.filter((i) => i.status !== "no_team" && i.status !== "starting");
    const pct = counted.length ? Math.round(counted.reduce((a, i) => a + (i.pct ?? 0), 0) / counted.length) : null;
    return { ...l, teamSize, pct, missing: items.filter((i) => i.status === "missing").length, items };
  });
}

export function registerRitualPolicyRoutes(router: Router) {
  router.get("/:orgId/ritual-policies", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res, "Sem acesso.");
      const [policies, areas] = await Promise.all([
        prisma.ritualPolicy.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: "asc" } }),
        prisma.area.findMany({ where: { organizationId: orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      ]);
      res.json({ policies, areas, canManage: w.exec });
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/:orgId/ritual-policies", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res);
      const data = policySchema.parse(req.body);
      if (data.areaId) {
        const a = await prisma.area.findFirst({ where: { id: data.areaId, organizationId: orgId }, select: { id: true } });
        if (!a) return res.status(400).json({ error: "Área não encontrada." });
      }
      const p = await prisma.ritualPolicy.create({
        data: {
          organizationId: orgId,
          name: data.name,
          type: data.type,
          cadence: data.cadence,
          perMember: data.type === "one_on_one" ? !!data.perMember : false,
          areaId: data.areaId ?? null,
          durationMin: data.durationMin ?? 30,
          objective: data.objective ?? null,
          active: data.active ?? true,
          createdBy: req.userId!,
        },
      });
      res.status(201).json(p);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.patch("/:orgId/ritual-policies/:id", async (req, res) => {
    try {
      const { orgId, id } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res);
      const existing = await prisma.ritualPolicy.findFirst({ where: { id, organizationId: orgId } });
      if (!existing) return res.status(404).json({ error: "Ritual não encontrado." });
      const data = policySchema.partial().parse(req.body);
      if (data.areaId) {
        const a = await prisma.area.findFirst({ where: { id: data.areaId, organizationId: orgId }, select: { id: true } });
        if (!a) return res.status(400).json({ error: "Área não encontrada." });
      }
      const type = data.type ?? existing.type;
      const p = await prisma.ritualPolicy.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.type !== undefined ? { type: data.type } : {}),
          ...(data.cadence !== undefined ? { cadence: data.cadence } : {}),
          ...(data.perMember !== undefined || data.type !== undefined
            ? { perMember: type === "one_on_one" ? !!(data.perMember ?? existing.perMember) : false }
            : {}),
          ...(data.areaId !== undefined ? { areaId: data.areaId ?? null } : {}),
          ...(data.durationMin !== undefined ? { durationMin: data.durationMin } : {}),
          ...(data.objective !== undefined ? { objective: data.objective ?? null } : {}),
          ...(data.active !== undefined ? { active: data.active } : {}),
        },
      });
      res.json(p);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.delete("/:orgId/ritual-policies/:id", async (req, res) => {
    try {
      const { orgId, id } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res);
      const existing = await prisma.ritualPolicy.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
      if (!existing) return res.status(404).json({ error: "Ritual não encontrado." });
      await prisma.ritualPolicy.delete({ where: { id } });
      res.status(204).end();
    } catch (err) {
      badReq(res, err);
    }
  });

  // Empresa: quem cumpre os rituais exigidos
  router.get("/:orgId/ritual-policies/compliance", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.exec) return deny(res, "Só o dono ou o RH veem o cumprimento dos rituais.");
      const weeks = [4, 8, 12].includes(Number(req.query.weeks)) ? Number(req.query.weeks) : 4;
      const windowDays = weeks * 7;
      const [policies, leaders] = await Promise.all([
        prisma.ritualPolicy.findMany({ where: { organizationId: orgId, active: true }, orderBy: { createdAt: "asc" } }),
        leadersOf(orgId),
      ]);
      const rows = await computeCompliance(orgId, leaders, policies, windowDays);

      // encontros realizados e perdidos por semana (todos os rituais dos líderes)
      const now = new Date();
      const start = new Date(now.getTime() - 12 * 7 * DAY);
      const occ = await prisma.ritualOccurrence.findMany({
        where: {
          scheduledAt: { gte: start, lte: now },
          ritual: {
            organizationId: orgId,
            OR: [{ ownerId: { in: leaders.map((l) => l.userId) } }, { ownerId: null, createdBy: { in: leaders.map((l) => l.userId) } }],
          },
        },
        select: { scheduledAt: true, status: true },
      });
      const weekly = Array.from({ length: 12 }, (_, i) => {
        const from = new Date(start.getTime() + i * 7 * DAY);
        const to = new Date(from.getTime() + 7 * DAY);
        const inWeek = occ.filter((o) => o.scheduledAt >= from && o.scheduledAt < to);
        return {
          week: from.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
          done: inWeek.filter((o) => o.status === "done").length,
          missed: inWeek.filter((o) => o.status === "missed" || o.status === "canceled").length,
        };
      });

      const byPolicy = policies.map((p) => {
        const items = rows.flatMap((r) => r.items.filter((i) => i.policyId === p.id));
        const counted = items.filter((i) => i.status !== "no_team" && i.status !== "starting");
        return {
          policyId: p.id,
          name: p.name,
          type: p.type,
          cadence: p.cadence,
          perMember: p.perMember,
          areaId: p.areaId,
          leaders: items.length,
          pct: counted.length ? Math.round(counted.reduce((a, i) => a + (i.pct ?? 0), 0) / counted.length) : null,
          missing: items.filter((i) => i.status === "missing").length,
          done: items.reduce((a, i) => a + i.done, 0),
          expected: items.reduce((a, i) => a + i.expected, 0),
        };
      });

      const areaMap = new Map<string, typeof rows>();
      for (const r of rows) areaMap.set(r.area ?? "Sem área", [...(areaMap.get(r.area ?? "Sem área") ?? []), r]);
      const byArea = [...areaMap.entries()]
        .map(([area, rs]) => {
          const withPct = rs.filter((r) => r.pct != null);
          return {
            area,
            leaders: rs.length,
            pct: withPct.length ? Math.round(withPct.reduce((a, r) => a + (r.pct ?? 0), 0) / withPct.length) : null,
            missing: rs.reduce((a, r) => a + r.missing, 0),
          };
        })
        .sort((a, b) => a.area.localeCompare(b.area, "pt-BR"));

      const withPct = rows.filter((r) => r.pct != null);
      res.json({
        weeks,
        summary: {
          policies: policies.length,
          leaders: rows.length,
          pct: withPct.length ? Math.round(withPct.reduce((a, r) => a + (r.pct ?? 0), 0) / withPct.length) : null,
          onTrack: rows.filter((r) => r.pct != null && r.pct >= 80).length,
          behind: rows.filter((r) => r.pct != null && r.pct < 80).length,
          missingRituals: rows.reduce((a, r) => a + r.missing, 0),
          done: rows.reduce((a, r) => a + r.items.reduce((x, i) => x + i.done, 0), 0),
          missed: rows.reduce((a, r) => a + r.items.reduce((x, i) => x + i.missed, 0), 0),
        },
        weekly,
        byPolicy,
        byArea,
        leaders: rows,
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  // Líder: rituais que a empresa pede de mim
  router.get("/:orgId/ritual-policies/mine", async (req, res) => {
    try {
      const { orgId } = req.params;
      const w = await who(req.userId!, orgId);
      if (!w.member) return deny(res, "Sem acesso.");
      const [policies, me] = await Promise.all([
        prisma.ritualPolicy.findMany({ where: { organizationId: orgId, active: true }, orderBy: { createdAt: "asc" } }),
        leadersOf(orgId, req.userId!),
      ]);
      if (!me.length || !policies.length) return res.json({ items: [], pct: null });
      const [row] = await computeCompliance(orgId, me, policies, 28);
      res.json({ items: row.items, pct: row.pct, teamSize: row.teamSize });
    } catch (err) {
      badReq(res, err);
    }
  });
}
