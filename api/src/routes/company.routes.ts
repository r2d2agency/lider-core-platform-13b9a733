import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma.js";
import { Prisma } from "@prisma/client";
import { requireAuth } from "../auth.js";
import { recordAudit } from "../lib/audit.js";
import { registerCompanyImport } from "./company-import.js";
import { registerSuccession } from "./company-succession.js";
import { registerCompanyDashboard } from "./company-dashboard.js";
import { registerResults } from "./results.routes.js";

export const companyRouter = Router();
companyRouter.use(requireAuth);

/** Apenas dono/admin da empresa podem gerir a estrutura corporativa. */
async function assertCompanyManageAccess(userId: string, orgId: string) {
  return assertCompanyAccess(userId, orgId, ["franchise_owner", "hr_admin"]);
}

async function assertCompanyAccess(userId: string, orgId: string, roles?: string[]) {
  const isSuper = await prisma.userRole.findFirst({
    where: { userId, role: { in: ["super_admin", "neo_admin"] } },
  });
  if (isSuper) return true;
  // Also allow franchise owners/admins of the parent franchise
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org) return false;
  if (org.franchiseId) {
    const fm = await prisma.franchiseMember.findUnique({
      where: { franchiseId_userId: { franchiseId: org.franchiseId, userId } },
    });
    if (fm && ["owner", "admin"].includes(fm.role)) return true;
  }
  const membership = await prisma.membership.findFirst({
    where: { userId, organizationId: orgId, status: "active" },
  });
  if (!membership) return false;
  if (roles && !roles.includes(membership.role)) return false;
  return true;
}

companyRouter.get("/mine", async (req, res) => {
  const memberships = await prisma.membership.findMany({
    where: { userId: req.userId!, status: "active" },
    include: {
      organization: { include: { franchise: true, _count: { select: { memberships: { where: { status: "active" } } } } } },
    },
  });
  res.json(memberships);
});

companyRouter.get("/:id", async (req, res) => {
  if (!(await assertCompanyAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const org = await prisma.organization.findUnique({
    where: { id: req.params.id },
    include: {
      franchise: true,
      memberships: { where: { status: "active" }, include: { user: { include: { profile: true } } } },
    },
  });
  if (!org) return res.status(404).json({ error: "Não encontrada" });
  res.json(org);
});

const memberSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).optional(),
  fullName: z.string().min(1).optional(),
  role: z.enum(["franchise_owner", "hr_admin", "leader", "collaborator"]).default("leader"),
});

companyRouter.post("/:id/members", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const parsed = memberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { email, password, fullName, role } = parsed.data;

  // Limites do plano ativo da empresa (vazio = ilimitado).
  const activeSub = await prisma.subscription.findFirst({
    where: { ownerType: "organization", ownerId: req.params.id, status: { in: ["trial", "active"] } },
    orderBy: { createdAt: "desc" },
    include: { plan: true },
  });
  const org = await prisma.organization.findUnique({ where: { id: req.params.id }, select: { status: true, plan: true } });
  const limits = (activeSub?.plan.limits ?? {}) as Record<string, unknown>;
  const count = await prisma.membership.count({
    where: { organizationId: req.params.id, status: "active", role },
  });
  const limitKey: Record<string, string> = {
    hr_admin: "max_hr_admins",
    leader: "max_leaders",
    collaborator: "max_collaborators",
  };
  const key = limitKey[role];
  if (key && limits[key] != null && limits[key] !== "") {
    const max = Number(limits[key]);
    if (Number.isFinite(max) && count >= max) {
      return res.status(402).json({ error: `Limite do plano atingido para ${role} (${max}).`, currentPlan: org?.plan });
    }
  }
  if (org?.status === "suspended" || org?.status === "canceled") {
    return res.status(402).json({ error: "Assinatura inativa. Ative o plano para criar acessos." });
  }

  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    if (!password || !fullName) {
      return res.status(400).json({ error: "password e fullName obrigatórios para novo usuário" });
    }
    user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 10),
        profile: { create: { fullName } },
      },
    });
  }

  const m = await prisma.membership.upsert({
    where: { userId_organizationId: { userId: user.id, organizationId: req.params.id } },
    update: { role, status: "active", archivedAt: null, transferredTo: null },
    create: { userId: user.id, organizationId: req.params.id, role, status: "active" },
  });
  res.status(201).json(m);
});

// Editar uma pessoa: nome, papel e onde ela fica (área, equipe, líder direto).
// O vínculo com o líder é o que faz a pessoa aparecer na equipe dele no app.
const memberPatchSchema = z.object({
  fullName: z.string().min(1).max(200).optional(),
  role: z.enum(["franchise_owner", "hr_admin", "leader", "collaborator"]).optional(),
  areaId: z.string().uuid().nullable().optional(),
  teamId: z.string().uuid().nullable().optional(),
  branchId: z.string().uuid().nullable().optional(),
  directLeaderId: z.string().uuid().nullable().optional(),
});
companyRouter.patch("/:id/members/:userId", async (req, res) => {
  const orgId = req.params.id;
  if (!(await assertCompanyManageAccess(req.userId!, orgId))) return res.status(403).json({ error: "Forbidden" });
  const p = memberPatchSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const data = p.data;
  const m = await prisma.membership.findFirst({ where: { organizationId: orgId, userId: req.params.userId, status: "active" } });
  if (!m) return res.status(404).json({ error: "Pessoa não encontrada" });

  if (data.directLeaderId) {
    if (data.directLeaderId === m.userId) return res.status(400).json({ error: "A pessoa não pode ser líder de si mesma." });
    const leader = await prisma.membership.findFirst({ where: { organizationId: orgId, userId: data.directLeaderId, status: "active" } });
    if (!leader) return res.status(400).json({ error: "Líder não encontrado nesta empresa." });
  }
  if (data.areaId && !(await prisma.area.findFirst({ where: { id: data.areaId, organizationId: orgId } }))) {
    return res.status(400).json({ error: "Área inválida." });
  }
  let teamAreaId: string | null = null;
  if (data.teamId) {
    const t = await prisma.team.findFirst({ where: { id: data.teamId, organizationId: orgId }, select: { areaId: true } });
    if (!t) return res.status(400).json({ error: "Equipe inválida." });
    teamAreaId = t.areaId;
  }
  if (data.role && data.role !== m.role) {
    const sub = await prisma.subscription.findFirst({
      where: { ownerType: "organization", ownerId: orgId, status: { in: ["trial", "active"] } },
      orderBy: { createdAt: "desc" },
      include: { plan: true },
    });
    const limits = (sub?.plan.limits ?? {}) as Record<string, unknown>;
    const key = ({ hr_admin: "max_hr_admins", leader: "max_leaders", collaborator: "max_collaborators" } as Record<string, string>)[data.role];
    if (key && limits[key] != null && limits[key] !== "") {
      const max = Number(limits[key]);
      const count = await prisma.membership.count({ where: { organizationId: orgId, status: "active", role: data.role } });
      if (Number.isFinite(max) && count >= max) return res.status(402).json({ error: `Limite do plano atingido para este papel (${max}).` });
    }
  }

  await prisma.$transaction(async (tx) => {
    if (data.fullName) {
      await tx.profile.upsert({
        where: { id: m.userId },
        update: { fullName: data.fullName },
        create: { id: m.userId, fullName: data.fullName },
      });
    }
    await tx.membership.update({
      where: { id: m.id },
      data: {
        ...(data.role ? { role: data.role } : {}),
        ...(data.teamId !== undefined ? { teamId: data.teamId } : {}),
        // Ao escolher uma equipe sem área explícita, a área acompanha a equipe.
        ...(data.areaId !== undefined ? { areaId: data.areaId } : data.teamId && teamAreaId ? { areaId: teamAreaId } : {}),
        ...(data.branchId !== undefined ? { branchId: data.branchId } : {}),
        ...(data.directLeaderId !== undefined ? { directLeaderId: data.directLeaderId } : {}),
      },
    });
  });
  res.json({ ok: true });
});

companyRouter.delete("/:id/members/:userId", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  // Arquivar em vez de apagar: o histórico do líder (LeaderProfile, PDIs,
  // 1:1s, CareerEvent) continua na empresa e aparece na trajetória dele.
  await prisma.membership
    .updateMany({
      where: { userId: req.params.userId, organizationId: req.params.id, status: "active" },
      data: { status: "archived", archivedAt: new Date() },
    })
    .catch(() => null);
  res.status(204).end();
});
// Visão inicial do admin corporativo: estrutura, papéis e líderes ativos.
companyRouter.get("/:id/admin/overview", async (req, res) => {
  const orgId = req.params.id;
  if (!(await assertCompanyAccess(req.userId!, orgId))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const [org, branches, areas, teams, roles, members, briefings] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, slug: true, plan: true, kind: true, legalName: true, tradeName: true, segment: true, notes: true },
    }),
    prisma.branch.findMany({ where: { organizationId: orgId }, select: { id: true, name: true, code: true, active: true }, orderBy: { name: "asc" } }),
    prisma.area.findMany({ where: { organizationId: orgId }, select: { id: true, name: true, branchId: true, mission: true, objective: true, active: true }, orderBy: { name: "asc" } }),
    prisma.team.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true, areaId: true, responsibleUserId: true, leaderMembershipId: true, mission: true, objectives: true, active: true },
      orderBy: { name: "asc" },
    }),
    prisma.orgRole.findMany({ where: { organizationId: orgId }, select: { id: true, title: true, isLeader: true, mission: true, pdiTemplate: true }, orderBy: { title: "asc" } }),
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active" },
      select: {
        id: true, role: true, userId: true, teamId: true, areaId: true, branchId: true, directLeaderId: true,
        user: { select: { id: true, email: true, profile: { select: { fullName: true, jobTitle: true } } } },
        roleAssignments: { select: { role: { select: { id: true, title: true } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.corporateGoalBriefing.findMany({
      where: { organizationId: orgId },
      select: { id: true, status: true, context: true, createdAt: true, _count: { select: { goals: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);
  res.json({ org, branches, areas, teams, roles, members, briefings });
});

const transferSchema = z.object({
  fromUserId: z.string().uuid(),
  toUserId: z.string().uuid(),
});

// Transfere a liderança de uma equipe para outro usuário da mesma organização.
// Arquiva a membership antiga (nunca delete) e reatribui todos os vínculos
// que apontam para a membership anterior. Metas/PDIs/histórico do líder
// anterior ficam na org como registro pessoal.
companyRouter.post("/:id/teams/:teamId/transfer-leader", async (req, res) => {
  const orgId = req.params.id;
  const teamId = req.params.teamId;
  if (!(await assertCompanyAccess(req.userId!, orgId, ["franchise_owner", "hr_admin"]))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { fromUserId, toUserId } = parsed.data;
  if (fromUserId === toUserId) return res.status(400).json({ error: "Origem e destino devem ser diferentes" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const team = await tx.team.findFirst({ where: { id: teamId, organizationId: orgId } });
      if (!team) throw new Error("TIME_NOT_FOUND");

      const fromMembership = await tx.membership.findFirst({
        where: { userId: fromUserId, organizationId: orgId, status: "active" },
      });
      const toMembership = await tx.membership.findFirst({
        where: { userId: toUserId, organizationId: orgId },
      });
      if (!fromMembership) throw new Error("FROM_NOT_FOUND");

      const toUser = await tx.user.findFirst({
        where: { id: toUserId, memberships: { some: { organizationId: orgId } } },
        select: { id: true },
      });
      if (!toUser) throw new Error("TO_NOT_IN_ORG");

      const successor = toMembership
        ? await tx.membership.update({
            where: { id: toMembership.id },
            data: { role: "leader", status: "active", archivedAt: null, transferredTo: null },
          })
        : await tx.membership.create({
            data: { userId: toUserId, organizationId: orgId, role: "leader", status: "active", teamId },
          });

      // Reatribui a equipe e todos os liderados que apontavam para o líder anterior.
      await tx.team.update({
        where: { id: team.id },
        data: { responsibleUserId: toUserId, leaderMembershipId: successor.id },
      });
      await tx.membership.updateMany({
        where: { organizationId: orgId, directLeaderId: fromUserId, status: "active" },
        data: { directLeaderId: toUserId },
      });

      // Cargos e ficha de equipe vinculados à membership antiga passam para o sucessor.
      const fromAssignments = await tx.roleAssignment.findMany({
        where: { membershipId: fromMembership.id },
        select: { roleId: true },
      });
      for (const assignment of fromAssignments) {
        await tx.roleAssignment.upsert({
          where: { roleId_membershipId: { roleId: assignment.roleId, membershipId: successor.id } },
          create: { roleId: assignment.roleId, membershipId: successor.id },
          update: {},
        });
      }
      await tx.roleAssignment.deleteMany({ where: { membershipId: fromMembership.id } });

      const fromProfile = await tx.teamMemberProfile.findUnique({
        where: { membershipId: fromMembership.id },
      });
      if (fromProfile) {
        const { id: _id, membershipId: _membershipId, ...profileData } = fromProfile;
        await tx.teamMemberProfile.upsert({
          where: { membershipId: successor.id },
          create: { ...profileData, membershipId: successor.id },
          update: {},
        });
      }

      // Carreira: registra a saída na membership antiga e a entrada do sucessor.
      await tx.careerEvent.create({
        data: {
          organizationId: orgId, membershipId: fromMembership.id, type: "exit",
          title: "Transferência de liderança", fromLabel: team.name,
          notes: `Liderança transferida para ${toUserId}`,
          occurredAt: new Date(), createdBy: req.userId!,
        },
      });
      await tx.careerEvent.create({
        data: {
          organizationId: orgId, membershipId: successor.id, type: "lateral_move",
          title: "Assumiu liderança", toLabel: team.name,
          occurredAt: new Date(), createdBy: req.userId!,
        },
      });

      await tx.membership.update({
        where: { id: fromMembership.id },
        data: { status: "archived", archivedAt: new Date(), transferredTo: toUserId },
      });

      // Licença: libera a vaga do anterior e garante que o sucessor não fique sem assign.
      const assignments = await tx.licenseAssignment.findMany({
        where: { userId: { in: [fromUserId, toUserId] }, license: { organizationId: orgId } },
      });
      const fromAssignment = assignments.find((a) => a.userId === fromUserId && !a.revokedAt);
      const toAssignment = assignments.find((a) => a.userId === toUserId && !a.revokedAt);
      if (fromAssignment && !toAssignment) {
        await tx.licenseAssignment.update({
          where: { id: fromAssignment.id }, data: { userId: toUserId },
        });
      } else if (fromAssignment) {
        await tx.licenseAssignment.update({
          where: { id: fromAssignment.id }, data: { revokedAt: new Date() },
        });
      }

      return { teamId: team.id, fromUserId, toUserId, successorMembershipId: successor.id };
    });

    await recordAudit({
      entity: "team_leader_transfer",
      entityId: teamId,
      action: "update",
      actorId: req.userId,
      diff: result,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message === "TIME_NOT_FOUND") return res.status(404).json({ error: "Equipe não encontrada" });
    if (message === "FROM_NOT_FOUND") return res.status(404).json({ error: "Líder de origem não encontrado" });
    if (message === "TO_NOT_IN_ORG") return res.status(400).json({ error: "Novo líder não pertence à organização" });
    console.error("[company] falha na transferência de líder", err);
    return res.status(400).json({ error: "Não foi possível transferir a liderança" });
  }
});

// KPIs consolidados da empresa
companyRouter.get("/:id/kpis", async (req, res) => {
  if (!(await assertCompanyAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const [members, leaders, branches, areas, teams, licenses, aiUsage] = await Promise.all([
    prisma.membership.count({ where: { organizationId: req.params.id, status: "active" } }),
    prisma.membership.count({ where: { organizationId: req.params.id, role: "leader", status: "active" } }),
    prisma.branch.count({ where: { organizationId: req.params.id } }),
    prisma.area.count({ where: { organizationId: req.params.id } }),
    prisma.team.count({ where: { organizationId: req.params.id } }),
    prisma.license.count({ where: { organizationId: req.params.id, status: "active" } }),
    prisma.aIUsage.aggregate({
      _sum: { promptTokens: true, completionTokens: true, costCents: true },
      where: {
        organizationId: req.params.id,
        createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
    }),
  ]);
  res.json({
    members,
    leaders,
    branches,
    areas,
    teams,
    activeLicenses: licenses,
    aiTokens30d: (aiUsage._sum.promptTokens ?? 0) + (aiUsage._sum.completionTokens ?? 0),
    aiCostCents30d: aiUsage._sum.costCents ?? 0,
  });
});

// ============================================================
// Perfil da empresa (dados cadastrais + cultura) — Portal da Empresa
// ============================================================
const PROFILE_SELECT = {
  id: true, name: true, slug: true, kind: true, plan: true, status: true,
  cnpj: true, legalName: true, tradeName: true, segment: true,
  address: true, city: true, state: true, zipCode: true,
  phone: true, whatsapp: true, email: true, website: true,
  logoUrl: true, primaryColor: true, employeeCount: true,
  mission: true, vision: true, purpose: true, cultureValues: true, cultureCode: true,
} as const;

const cultureValueSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(500).optional().nullable(),
});
const optText = z.string().optional().nullable();
const profileSchema = z.object({
  name: z.string().min(1).optional(),
  cnpj: optText,
  legalName: optText,
  tradeName: optText,
  segment: optText,
  address: optText,
  city: optText,
  state: optText,
  zipCode: optText,
  phone: optText,
  whatsapp: optText,
  email: optText,
  website: optText,
  logoUrl: optText,
  primaryColor: optText,
  employeeCount: z.number().int().nonnegative().optional().nullable(),
  mission: z.string().max(2000).optional().nullable(),
  vision: z.string().max(2000).optional().nullable(),
  purpose: z.string().max(2000).optional().nullable(),
  cultureValues: z.array(cultureValueSchema).max(20).optional(),
  cultureCode: z.string().max(10000).optional().nullable(),
});

function serializeProfile<T extends { cultureValues: unknown }>(org: T) {
  return { ...org, cultureValues: Array.isArray(org.cultureValues) ? org.cultureValues : [] };
}

companyRouter.get("/:id/profile", async (req, res) => {
  if (!(await assertCompanyAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const org = await prisma.organization.findUnique({ where: { id: req.params.id }, select: PROFILE_SELECT });
  if (!org) return res.status(404).json({ error: "Não encontrada" });
  res.json(serializeProfile(org));
});

companyRouter.patch("/:id/profile", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Apenas o dono/RH da empresa edita estes dados" });
  }
  const p = profileSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const org = await prisma.organization.update({
    where: { id: req.params.id },
    data: p.data,
    select: PROFILE_SELECT,
  });
  await recordAudit({
    entity: "organization_profile",
    entityId: req.params.id,
    action: "update",
    actorId: req.userId,
    diff: { fields: Object.keys(p.data) },
  });
  res.json(serializeProfile(org));
});

// ============================================================
// Uso do app — Portal da Empresa
// Quem acessou, há quanto tempo não acessa e o volume de rituais de
// liderança (apenas contagens — nunca o conteúdo de 1:1s/feedbacks/PDIs).
// ============================================================
companyRouter.get("/:id/usage", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const orgId = req.params.id;
  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  const since30 = new Date(now - 30 * DAY);

  const [members, oneOnOnes, feedbacks, pdis, licenses] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active" },
      select: {
        id: true,
        role: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, jobTitle: true, lastLoginAt: true, lastSeenAt: true } },
          },
        },
        branch: { select: { name: true } },
        area: { select: { id: true, name: true } },
        team: { select: { name: true } },
      },
    }),
    prisma.oneOnOne.groupBy({
      by: ["leaderId"],
      where: { organizationId: orgId, createdAt: { gte: since30 } },
      _count: { _all: true },
    }),
    prisma.feedbackRecord.groupBy({
      by: ["authorId"],
      where: { organizationId: orgId, createdAt: { gte: since30 } },
      _count: { _all: true },
    }),
    prisma.pdi.groupBy({
      by: ["authorId"],
      where: { organizationId: orgId, createdAt: { gte: since30 } },
      _count: { _all: true },
    }),
    prisma.license.count({ where: { organizationId: orgId, status: "active" } }),
  ]);

  const countBy = (rows: Array<{ _count: { _all: number } } & Record<string, unknown>>, key: string) =>
    new Map(rows.map((r) => [r[key] as string, r._count._all]));
  const oneOnOneBy = countBy(oneOnOnes, "leaderId");
  const feedbackBy = countBy(feedbacks, "authorId");
  const pdiBy = countBy(pdis, "authorId");

  const people = members.map((m) => {
    const seen = m.user.profile?.lastSeenAt ?? m.user.profile?.lastLoginAt ?? null;
    const daysInactive = seen ? Math.floor((now - seen.getTime()) / DAY) : null;
    return {
      membershipId: m.id,
      userId: m.user.id,
      email: m.user.email,
      fullName: m.user.profile?.fullName ?? null,
      jobTitle: m.user.profile?.jobTitle ?? null,
      role: m.role,
      branch: m.branch?.name ?? null,
      area: m.area?.name ?? null,
      areaId: m.area?.id ?? null,
      team: m.team?.name ?? null,
      memberSince: m.createdAt,
      lastLoginAt: m.user.profile?.lastLoginAt ?? null,
      lastSeenAt: seen,
      daysInactive,
      onlineNow: !!seen && now - seen.getTime() < 15 * 60 * 1000,
      activity30d: {
        oneOnOnes: oneOnOneBy.get(m.user.id) ?? 0,
        feedbacks: feedbackBy.get(m.user.id) ?? 0,
        pdis: pdiBy.get(m.user.id) ?? 0,
      },
    };
  });

  const within = (days: number) => people.filter((p) => p.daysInactive != null && p.lastSeenAt && now - p.lastSeenAt.getTime() < days * DAY).length;
  const leaders = people.filter((p) => p.role === "leader");
  const sum = (k: keyof (typeof people)[number]["activity30d"]) => leaders.reduce((acc, p) => acc + p.activity30d[k], 0);

  // Adoção por área: % de pessoas da área que usaram o app nos últimos 7 dias.
  const areaMap = new Map<string, { area: string; total: number; active7d: number }>();
  for (const p of people) {
    const key = p.area ?? "Sem área";
    const cur = areaMap.get(key) ?? { area: key, total: 0, active7d: 0 };
    cur.total += 1;
    if (p.lastSeenAt && now - p.lastSeenAt.getTime() < 7 * DAY) cur.active7d += 1;
    areaMap.set(key, cur);
  }

  res.json({
    generatedAt: new Date(now).toISOString(),
    summary: {
      total: people.length,
      leaders: leaders.length,
      onlineNow: people.filter((p) => p.onlineNow).length,
      activeToday: within(1),
      active7d: within(7),
      active30d: within(30),
      inactive7to30: people.filter((p) => p.daysInactive != null && p.daysInactive >= 7 && p.daysInactive < 30).length,
      inactive30plus: people.filter((p) => p.daysInactive != null && p.daysInactive >= 30).length,
      neverAccessed: people.filter((p) => p.lastSeenAt == null).length,
      leadersActive7d: leaders.filter((p) => p.lastSeenAt && now - p.lastSeenAt.getTime() < 7 * DAY).length,
      activeLicenses: licenses,
    },
    leadership30d: {
      oneOnOnes: sum("oneOnOnes"),
      feedbacks: sum("feedbacks"),
      pdis: sum("pdis"),
      leadersWithoutRituals: leaders.filter(
        (p) => p.activity30d.oneOnOnes + p.activity30d.feedbacks + p.activity30d.pdis === 0,
      ).length,
    },
    byArea: [...areaMap.values()].sort((a, b) => b.total - a.total),
    people: people.sort((a, b) => {
      // Quem está há mais tempo sem acessar aparece primeiro (nunca acessou no topo).
      const da = a.daysInactive ?? Number.MAX_SAFE_INTEGER;
      const db = b.daysInactive ?? Number.MAX_SAFE_INTEGER;
      return db - da;
    }),
  });
});

// Líderes da empresa (útil para o painel Company)
companyRouter.get("/:id/leaders", async (req, res) => {
  if (!(await assertCompanyAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const list = await prisma.membership.findMany({
    where: { organizationId: req.params.id, role: "leader", status: "active" },
    include: {
      user: { include: { profile: true } },
      branch: { select: { id: true, name: true } },
      area: { select: { id: true, name: true } },
      team: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(list);
});

// ============================================================
// Dashboard Empresa v2 — ROI + alertas agregados
// (Fase final — fecha spec §7 do documento funcional)
// ============================================================
companyRouter.get("/:id/roi", async (req, res) => {
  if (!(await assertCompanyAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const orgId = req.params.id;
  const now = new Date();
  const ymNow = now.getFullYear() * 12 + now.getMonth();

  // Custo: soma de invoices pagas nos últimos 12 meses das subscriptions
  // ligadas à organização (owner_type=organization) ou à franquia dela.
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  const subOwners: Array<{ ownerType: "organization" | "franchise"; ownerId: string }> = [
    { ownerType: "organization", ownerId: orgId },
  ];
  if (org?.franchiseId) {
    subOwners.push({ ownerType: "franchise", ownerId: org.franchiseId });
  }
  const subs = await prisma.subscription.findMany({
    where: { OR: subOwners.map((o) => ({ ownerType: o.ownerType, ownerId: o.ownerId })) },
    select: { id: true },
  });
  const twelveMonthsAgo = new Date(now);
  twelveMonthsAgo.setMonth(now.getMonth() - 12);
  const invoices = subs.length
    ? await prisma.invoice.findMany({
        where: {
          subscriptionId: { in: subs.map((s) => s.id) },
          status: "paid",
          paidAt: { gte: twelveMonthsAgo },
        },
        select: { amountCents: true, paidAt: true },
      })
    : [];
  const investCents12m = invoices.reduce((a, b) => a + (b.amountCents ?? 0), 0);

  // Ganho: delta médio de score H/S/H (últimos 3 meses vs 3 anteriores).
  const snaps = await prisma.leadershipScoreSnapshot.findMany({
    where: { organizationId: orgId },
    select: {
      userId: true,
      periodYear: true,
      periodMonth: true,
      score: true,
      hardScore: true,
      softScore: true,
      heartScore: true,
    },
  });
  const bucketRecent: number[] = [];
  const bucketPrev: number[] = [];
  const byDim = { hard: { r: [] as number[], p: [] as number[] }, soft: { r: [] as number[], p: [] as number[] }, heart: { r: [] as number[], p: [] as number[] } };
  for (const s of snaps) {
    const ym = s.periodYear * 12 + (s.periodMonth - 1);
    const diff = ymNow - ym;
    if (diff >= 0 && diff < 3) {
      bucketRecent.push(s.score);
      byDim.hard.r.push(s.hardScore);
      byDim.soft.r.push(s.softScore);
      byDim.heart.r.push(s.heartScore);
    } else if (diff >= 3 && diff < 6) {
      bucketPrev.push(s.score);
      byDim.hard.p.push(s.hardScore);
      byDim.soft.p.push(s.softScore);
      byDim.heart.p.push(s.heartScore);
    }
  }
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const deltaScore = Math.round((avg(bucketRecent) - avg(bucketPrev)) * 10) / 10;
  const deltaHard = Math.round((avg(byDim.hard.r) - avg(byDim.hard.p)) * 10) / 10;
  const deltaSoft = Math.round((avg(byDim.soft.r) - avg(byDim.soft.p)) * 10) / 10;
  const deltaHeart = Math.round((avg(byDim.heart.r) - avg(byDim.heart.p)) * 10) / 10;

  // ROI: pontos de score ganhos por R$ 1.000 investidos.
  const investBRL = investCents12m / 100;
  const roiPointsPerKBRL =
    investBRL > 0 ? Math.round(((deltaScore * bucketRecent.length) / (investBRL / 1000)) * 10) / 10 : null;

  // Alertas agregados de líderes em risco (só contagem + primeiros nomes p/ ação).
  const latestByUser = new Map<string, { score: number; ym: number }>();
  for (const s of snaps) {
    const ym = s.periodYear * 12 + (s.periodMonth - 1);
    const cur = latestByUser.get(s.userId);
    if (!cur || ym > cur.ym) latestByUser.set(s.userId, { score: s.score, ym });
  }
  const leadersAtRisk = Array.from(latestByUser.entries()).filter(([, v]) => v.score < 50).length;
  const leadersHealthy = Array.from(latestByUser.entries()).filter(([, v]) => v.score >= 70).length;

  res.json({
    period: { months: 12, from: twelveMonthsAgo.toISOString(), to: now.toISOString() },
    invest: { totalCents: investCents12m, currency: "BRL", invoices: invoices.length },
    delta: {
      overall: deltaScore,
      hard: deltaHard,
      soft: deltaSoft,
      heart: deltaHeart,
      sampleRecent: bucketRecent.length,
      samplePrev: bucketPrev.length,
    },
    roi: {
      pointsPerThousandBRL: roiPointsPerKBRL,
      leadersMeasured: latestByUser.size,
      leadersHealthy,
      leadersAtRisk,
    },
  });
});

// ============================================================
// ESTRUTURA CORPORATIVA — CRUD de filiais, áreas, equipes e cargos,
// além de vínculos de membros.
// ============================================================
const branchSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional().nullable(),
  active: z.boolean().default(true),
});
const areaSchema = z.object({
  name: z.string().min(1),
  branchId: z.string().uuid().optional().nullable(),
  mission: z.string().optional().nullable(),
  objective: z.string().optional().nullable(),
  active: z.boolean().default(true),
});
const teamSchema = z.object({
  name: z.string().min(1),
  areaId: z.string().uuid({ message: "Área é obrigatória" }),
  mission: z.string().optional().nullable(),
  objectives: z.string().optional().nullable(),
  responsibleUserId: z.string().uuid().optional().nullable(),
  active: z.boolean().default(true),
});
const roleSchema = z.object({
  title: z.string().min(1),
  mission: z.string().optional().nullable(),
  isLeader: z.boolean().default(false),
});

companyRouter.post("/:id/branches", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = branchSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const b = await prisma.branch.create({ data: { ...p.data, organizationId: req.params.id } });
  res.status(201).json(b);
});
companyRouter.patch("/:id/branches/:branchId", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = branchSchema.partial().safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const b = await prisma.branch.updateMany({ where: { id: req.params.branchId, organizationId: req.params.id }, data: p.data });
  res.json({ ok: b.count > 0 });
});

companyRouter.post("/:id/areas", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = areaSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const a = await prisma.area.create({ data: { ...p.data, organizationId: req.params.id } });
  res.status(201).json(a);
});
companyRouter.patch("/:id/areas/:areaId", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = areaSchema.partial().safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const a = await prisma.area.updateMany({ where: { id: req.params.areaId, organizationId: req.params.id }, data: p.data });
  res.json({ ok: a.count > 0 });
});

companyRouter.post("/:id/teams", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = teamSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const team = await prisma.team.create({
    data: {
      organizationId: req.params.id,
      name: p.data.name,
      areaId: p.data.areaId,
      ...(p.data.mission ? { mission: p.data.mission } : {}),
      ...(p.data.objectives ? { objectives: p.data.objectives } : {}),
      ...(p.data.responsibleUserId ? { responsibleUserId: p.data.responsibleUserId } : {}),
      active: p.data.active,
    },
  });
  res.status(201).json(team);
});
companyRouter.patch("/:id/teams/:teamId", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = teamSchema.partial().safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const data: Record<string, unknown> = {};
  if (p.data.name !== undefined) data.name = p.data.name;
  if (p.data.active !== undefined) data.active = p.data.active;
  if (p.data.mission !== undefined) data.mission = p.data.mission;
  if (p.data.objectives !== undefined) data.objectives = p.data.objectives;
  if (p.data.responsibleUserId !== undefined) data.responsibleUserId = p.data.responsibleUserId;
  if (p.data.areaId) data.areaId = p.data.areaId;
  const t = await prisma.team.updateMany({ where: { id: req.params.teamId, organizationId: req.params.id }, data });
  res.json({ ok: t.count > 0 });
});

companyRouter.post("/:id/roles", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = roleSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const role = await prisma.orgRole.create({ data: { ...p.data, organizationId: req.params.id, createdBy: req.userId! } });
  res.status(201).json(role);
});

// Modelo de PDI do cargo: o assistente de PDI oferece "Aplicar modelo do cargo".
const pdiTemplateSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(200),
        focusArea: z.string().max(200).optional().nullable(),
        action: z.string().max(1000).optional().nullable(),
        expectedEvidence: z.string().max(1000).optional().nullable(),
        dueInDays: z.number().int().min(7).max(365).optional().nullable(),
      }),
    )
    .max(8),
});
companyRouter.put("/:id/roles/:roleId/pdi-template", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = pdiTemplateSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const r = await prisma.orgRole.updateMany({
    where: { id: req.params.roleId, organizationId: req.params.id },
    data: { pdiTemplate: p.data.items.length ? p.data.items : Prisma.DbNull, updatedBy: req.userId! },
  });
  if (!r.count) return res.status(404).json({ error: "Cargo não encontrado" });
  res.json({ ok: true });
});

const assignSchema = z.object({
  userId: z.string().uuid(),
  teamId: z.string().uuid().optional().nullable(),
  areaId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  directLeaderId: z.string().uuid().optional().nullable(),
  roleIds: z.array(z.string().uuid()).default([]),
});
companyRouter.post("/:id/members/:userId/assignment", async (req, res) => {
  if (!(await assertCompanyManageAccess(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
  const p = assignSchema.safeParse({ ...req.body, userId: req.params.userId });
  if (!p.success) return res.status(400).json({ error: p.error.flatten() });
  const m = await prisma.membership.findFirst({ where: { organizationId: req.params.id, userId: req.params.userId, status: "active" } });
  if (!m) return res.status(404).json({ error: "Membro não encontrado" });
  await prisma.$transaction([
    prisma.membership.update({
      where: { id: m.id },
      data: { teamId: p.data.teamId ?? null, areaId: p.data.areaId ?? null, branchId: p.data.branchId ?? null, directLeaderId: p.data.directLeaderId ?? null },
    }),
    prisma.roleAssignment.deleteMany({ where: { membershipId: m.id } }),
    ...p.data.roleIds.map((roleId) => prisma.roleAssignment.create({ data: { membershipId: m.id, roleId } })),
  ]);
  // Líder vinculado a uma equipe sem responsável passa a liderá-la: é isso
  // que define quem aparece na equipe dele no app.
  if (m.role === "leader" && p.data.teamId) {
    await prisma.team.updateMany({
      where: { id: p.data.teamId, organizationId: req.params.id, responsibleUserId: null },
      data: { responsibleUserId: m.userId, leaderMembershipId: m.id },
    });
  }
  res.json({ ok: true });
});

// Auditoria de foro íntimo — endpoint declarativo que documenta e testa
// quais tabelas a Empresa PODE ver (agregados) e quais NÃO PODE (conteúdo bruto).
companyRouter.get("/:id/privacy-audit", async (req, res) => {
  if (!(await assertCompanyAccess(req.userId!, req.params.id))) {
    return res.status(403).json({ error: "Forbidden" });
  }
  // Whitelist do que a Empresa vê. Se algum dia adicionarmos um endpoint
  // /companies/:id que retorne conteúdo bruto de feedback/1:1/assessment,
  // este audit precisa ser atualizado explicitamente.
  const rules = [
    { area: "Feedbacks", scope: "aggregate", exposed: ["contagem", "cadência", "data"], protected: ["texto", "autor", "destinatário"] },
    { area: "1:1s", scope: "aggregate", exposed: ["contagem", "cadência"], protected: ["notas", "briefing", "acordos"] },
    { area: "Assessment C (DISC/MBTI/sabotadores/H·S·H)", scope: "self-only", exposed: ["% aplicado", "% com perfil"], protected: ["respostas", "perfil individual", "gaps"] },
    { area: "Pulsos climáticos", scope: "aggregate", exposed: ["média", "distribuição"], protected: ["resposta individual", "identidade"] },
    { area: "Score H/S/H", scope: "aggregate + por líder", exposed: ["score final", "diagnóstico curto"], protected: ["evidências brutas", "logs de rituais"] },
    { area: "Kudos", scope: "public", exposed: ["mural"], protected: [] },
  ];
  res.json({
    contract: "foro-intimo-v1",
    updatedAt: new Date().toISOString(),
    rules,
    note: "Empresa nunca acessa conteúdo bruto de feedbacks, 1:1s ou assessments. Apenas sinais agregados e score.",
  });
});

// Importação de estrutura e pessoas por planilha (Portal da Empresa).
registerCompanyImport(companyRouter, assertCompanyManageAccess);

// Sucessão de liderança: desligar líder, cadeira vaga e passagem de bastão.
registerSuccession(companyRouter, assertCompanyManageAccess, assertCompanyManageAccess);
registerCompanyDashboard(companyRouter, assertCompanyManageAccess);
registerResults(companyRouter, assertCompanyManageAccess);
