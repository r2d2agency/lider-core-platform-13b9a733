// Sucessão de liderança — "passagem de bastão".
//
// A cadeira (equipe, metas, rituais) é da empresa; a pessoa (assessment, PDI
// dela, notas privadas) é do líder.
//  1. Desligar líder: as equipes dele ficam VAGAS, com um snapshot dos fatos
//     operacionais. O líder é arquivado (histórico preservado).
//  2. Definir novo líder: o sucessor (conta própria, faz o wizard dele) herda a
//     equipe, os liderados diretos, as metas do ciclo e as delegações abertas,
//     e recebe o snapshot.
// O snapshot NÃO leva notas privadas, conteúdo de 1:1/feedback nem as
// avaliações do líder anterior sobre as pessoas (desempenho/potencial,
// pontos fortes): o novo líder forma a própria leitura.
import type { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma.js";
import { recordAudit } from "../lib/audit.js";

type Check = (userId: string, orgId: string) => Promise<boolean>;

export type TeamSnapshot = {
  takenAt: string;
  team: { id: string; name: string; area: string | null; branch: string | null; mission: string | null; objectives: string | null };
  previousLeader: { userId: string; name: string; email: string; leaderSince: string | null } | null;
  members: Array<{
    userId: string;
    name: string;
    email: string;
    jobTitle: string | null;
    roleTitle: string | null;
    expectedDeliverables: string[];
    keyIndicators: string[];
    autonomyLevel: string | null;
    memberSince: string;
    activePdis: string[];
    lastOneOnOneAt: string | null;
    openDelegations: number;
  }>;
  goals: Array<{ cycle: string; title: string; status: string; targetValue: number | null; currentValue: number | null; dueAt: string | null }>;
  openDelegations: Array<{ title: string; assignee: string | null; dueAt: string | null; status: string }>;
};

const nameOf = (u: { email: string; profile: { fullName: string | null } | null }) => u.profile?.fullName ?? u.email;

/** Pessoas da cadeira: quem está na equipe e quem tem o líder como líder direto. */
async function seatMembers(orgId: string, teamId: string, leaderUserId: string | null) {
  return prisma.membership.findMany({
    where: {
      organizationId: orgId,
      status: "active",
      ...(leaderUserId ? { userId: { not: leaderUserId } } : {}),
      OR: [{ teamId }, ...(leaderUserId ? [{ directLeaderId: leaderUserId }] : [])],
    },
    include: { user: { select: { id: true, email: true, profile: { select: { fullName: true, jobTitle: true } } } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function buildTeamSnapshot(orgId: string, teamId: string, leaderUserId: string | null): Promise<TeamSnapshot> {
  const team = await prisma.team.findFirstOrThrow({
    where: { id: teamId, organizationId: orgId },
    include: { area: { select: { name: true, branchId: true } } },
  });
  const branch = team.area?.branchId
    ? await prisma.branch.findUnique({ where: { id: team.area.branchId }, select: { name: true } })
    : null;
  const members = await seatMembers(orgId, teamId, leaderUserId);
  const memberIds = members.map((m) => m.userId);
  const membershipIds = members.map((m) => m.id);

  const [leader, leaderMembership, profiles, pdis, oneOnOnes, delegations, goals] = await Promise.all([
    leaderUserId
      ? prisma.user.findUnique({ where: { id: leaderUserId }, select: { id: true, email: true, profile: { select: { fullName: true } } } })
      : null,
    leaderUserId
      ? prisma.membership.findFirst({ where: { organizationId: orgId, userId: leaderUserId }, select: { createdAt: true } })
      : null,
    prisma.teamMemberProfile.findMany({
      where: { membershipId: { in: membershipIds } },
      select: { membershipId: true, roleTitle: true, expectedDeliverables: true, keyIndicators: true, autonomyLevel: true },
    }),
    prisma.pdi.findMany({
      where: { organizationId: orgId, subjectUserId: { in: memberIds }, status: "ativo" },
      select: { subjectUserId: true, title: true },
    }),
    prisma.oneOnOne.groupBy({
      by: ["subjectUserId"],
      where: { organizationId: orgId, subjectUserId: { in: memberIds }, status: "done" },
      _max: { scheduledAt: true },
    }),
    prisma.delegation.findMany({
      where: {
        organizationId: orgId,
        status: { in: ["open", "in_progress", "blocked"] },
        OR: [{ teamId }, ...(leaderUserId ? [{ delegatorId: leaderUserId }] : []), { assigneeId: { in: memberIds } }],
      },
      select: { title: true, assigneeId: true, dueAt: true, status: true },
      orderBy: { dueAt: "asc" },
      take: 50,
    }),
    leaderUserId || team.areaId
      ? prisma.cycleGoal.findMany({
          where: {
            cycle: { organizationId: orgId, status: { in: ["planning", "active"] } },
            OR: [...(leaderUserId ? [{ ownerUserId: leaderUserId }] : []), { areaId: team.areaId }],
          },
          select: { title: true, status: true, targetValue: true, currentValue: true, dueAt: true, cycle: { select: { name: true } } },
          take: 50,
        })
      : [],
  ]);

  const profileBy = new Map(profiles.map((p) => [p.membershipId, p]));
  const lastOneOnOne = new Map(oneOnOnes.map((o) => [o.subjectUserId, o._max.scheduledAt]));
  const nameById = new Map(members.map((m) => [m.userId, nameOf(m.user)]));

  return {
    takenAt: new Date().toISOString(),
    team: {
      id: team.id,
      name: team.name,
      area: team.area?.name ?? null,
      branch: branch?.name ?? null,
      mission: team.mission ?? null,
      objectives: team.objectives ?? null,
    },
    previousLeader: leader
      ? { userId: leader.id, name: nameOf(leader), email: leader.email, leaderSince: leaderMembership?.createdAt.toISOString() ?? null }
      : null,
    members: members.map((m) => {
      const p = profileBy.get(m.id);
      return {
        userId: m.userId,
        name: nameOf(m.user),
        email: m.user.email,
        jobTitle: m.user.profile?.jobTitle ?? null,
        roleTitle: p?.roleTitle ?? null,
        expectedDeliverables: p?.expectedDeliverables ?? [],
        keyIndicators: p?.keyIndicators ?? [],
        autonomyLevel: p?.autonomyLevel ?? null,
        memberSince: m.createdAt.toISOString(),
        activePdis: pdis.filter((x) => x.subjectUserId === m.userId).map((x) => x.title),
        lastOneOnOneAt: lastOneOnOne.get(m.userId)?.toISOString() ?? null,
        openDelegations: delegations.filter((d) => d.assigneeId === m.userId).length,
      };
    }),
    goals: goals.map((g) => ({
      cycle: g.cycle.name,
      title: g.title,
      status: g.status,
      targetValue: g.targetValue,
      currentValue: g.currentValue,
      dueAt: g.dueAt?.toISOString() ?? null,
    })),
    openDelegations: delegations.map((d) => ({
      title: d.title,
      assignee: d.assigneeId ? (nameById.get(d.assigneeId) ?? null) : null,
      dueAt: d.dueAt?.toISOString() ?? null,
      status: d.status,
    })),
  };
}

const successorSchema = z
  .object({
    userId: z.string().uuid().optional(),
    email: z.string().trim().email("E-mail inválido").optional(),
    fullName: z.string().trim().optional(),
    password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres").optional(),
    /** Na troca direta: quem a tela acredita ser o líder atual (proteção contra trocar a pessoa errada). */
    expectedCurrentUserId: z.string().uuid().optional(),
  })
  .refine((d) => !!d.userId || !!d.email, { message: "Escolha uma pessoa ou informe o e-mail do novo líder" });

export function registerSuccession(router: Router, canManage: Check, canView: Check) {
  // ---------- Cadeiras vagas e histórico de passagens ----------
  router.get("/:id/handovers", async (req, res) => {
    if (!(await canView(req.userId!, req.params.id))) return res.status(403).json({ error: "Forbidden" });
    const list = await prisma.teamHandover.findMany({
      where: { organizationId: req.params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const userIds = [...new Set(list.flatMap((h) => [h.fromUserId, h.toUserId]).filter((x): x is string => !!x))];
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, profile: { select: { fullName: true } } },
    });
    const userName = new Map(users.map((u) => [u.id, nameOf(u)]));
    const teams = await prisma.team.findMany({
      where: { id: { in: list.map((h) => h.teamId) } },
      select: { id: true, name: true, area: { select: { name: true } } },
    });
    const teamBy = new Map(teams.map((t) => [t.id, t]));
    res.json(
      list.map((h) => ({
        id: h.id,
        status: h.status,
        reason: h.reason,
        createdAt: h.createdAt,
        completedAt: h.completedAt,
        team: { id: h.teamId, name: teamBy.get(h.teamId)?.name ?? "Equipe removida", area: teamBy.get(h.teamId)?.area?.name ?? null },
        from: h.fromUserId ? { userId: h.fromUserId, name: userName.get(h.fromUserId) ?? "—" } : null,
        to: h.toUserId ? { userId: h.toUserId, name: userName.get(h.toUserId) ?? "—" } : null,
        membersCount: Array.isArray((h.snapshot as TeamSnapshot | null)?.members) ? (h.snapshot as TeamSnapshot).members.length : 0,
        snapshot: h.snapshot,
      })),
    );
  });

  // ---------- Desligar líder: equipes ficam vagas ----------
  router.post("/:id/leaders/:userId/offboard", async (req, res) => {
    const orgId = req.params.id;
    const leaderId = req.params.userId;
    if (!(await canManage(req.userId!, orgId))) return res.status(403).json({ error: "Apenas o dono/RH desliga líderes" });
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) || null : null;

    const membership = await prisma.membership.findFirst({ where: { organizationId: orgId, userId: leaderId, status: "active" } });
    if (!membership) return res.status(404).json({ error: "Líder não encontrado nesta empresa" });
    if (membership.role === "franchise_owner") return res.status(400).json({ error: "O dono da empresa não pode ser desligado por aqui." });

    const teams = await prisma.team.findMany({
      where: { organizationId: orgId, OR: [{ responsibleUserId: leaderId }, { leaderMembershipId: membership.id }] },
      select: { id: true, name: true },
    });
    // Snapshot antes de mexer em qualquer coisa.
    const snapshots = await Promise.all(teams.map((t) => buildTeamSnapshot(orgId, t.id, leaderId)));

    await prisma.$transaction(async (tx) => {
      for (const [i, t] of teams.entries()) {
        await tx.teamHandover.create({
          data: {
            organizationId: orgId,
            teamId: t.id,
            fromUserId: leaderId,
            status: "vacant",
            reason,
            snapshot: snapshots[i] as unknown as object,
            createdBy: req.userId!,
          },
        });
        await tx.team.update({ where: { id: t.id }, data: { responsibleUserId: null, leaderMembershipId: null } });
      }
      // Liderados diretos continuam apontando para o líder anterior até o
      // sucessor assumir — é assim que a sucessão sabe quem herdar.
      await tx.careerEvent.create({
        data: {
          organizationId: orgId,
          membershipId: membership.id,
          type: "exit",
          title: "Desligamento da liderança",
          fromLabel: teams.map((t) => t.name).join(", ") || null,
          notes: reason,
          occurredAt: new Date(),
          createdBy: req.userId!,
        },
      });
      await tx.membership.update({ where: { id: membership.id }, data: { status: "archived", archivedAt: new Date() } });
      await tx.licenseAssignment.updateMany({
        where: { userId: leaderId, revokedAt: null, license: { organizationId: orgId } },
        data: { revokedAt: new Date() },
      });
    });

    await recordAudit({ entity: "leader_offboard", entityId: membership.id, action: "update", actorId: req.userId, diff: { leaderId, teams: teams.map((t) => t.id), reason } });
    res.json({ ok: true, vacantTeams: teams.map((t) => ({ id: t.id, name: t.name })) });
  });

  // ---------- Definir novo líder de uma equipe ----------
  router.post("/:id/teams/:teamId/successor", async (req, res) => {
    const orgId = req.params.id;
    const teamId = req.params.teamId;
    if (!(await canManage(req.userId!, orgId))) return res.status(403).json({ error: "Apenas o dono/RH define o líder" });
    const parsed = successorSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" });

    const team = await prisma.team.findFirst({ where: { id: teamId, organizationId: orgId } });
    if (!team) return res.status(404).json({ error: "Equipe não encontrada" });
    const expected = parsed.data.expectedCurrentUserId;
    if (expected && team.responsibleUserId !== expected) {
      return res.status(409).json({
        error: "Esta pessoa não é a responsável pela equipe. Ajuste o responsável em Estrutura antes de trocar o líder.",
      });
    }

    // Quem é o novo líder: pessoa existente ou conta nova (e-mail = login).
    let toUserId = parsed.data.userId ?? null;
    let createdUser = false;
    if (!toUserId) {
      const email = parsed.data.email!.toLowerCase();
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) toUserId = existing.id;
      else {
        if (!parsed.data.fullName || !parsed.data.password) {
          return res.status(400).json({ error: "Novo líder sem conta: informe nome e senha (o e-mail será o login)." });
        }
        const u = await prisma.user.create({
          data: { email, passwordHash: await bcrypt.hash(parsed.data.password, 10), profile: { create: { fullName: parsed.data.fullName } } },
        });
        toUserId = u.id;
        createdUser = true;
      }
    }
    const newLeaderId = toUserId!;

    // Se a equipe ainda tem líder, faz a troca direta: gera o snapshot agora.
    const open = await prisma.teamHandover.findFirst({
      where: { organizationId: orgId, teamId, status: "vacant" },
      orderBy: { createdAt: "desc" },
    });
    const previousId = team.responsibleUserId ?? open?.fromUserId ?? null;
    if (previousId === newLeaderId) return res.status(400).json({ error: "Esta pessoa já é a líder da equipe." });
    const snapshot = open ? null : await buildTeamSnapshot(orgId, teamId, previousId);

    const result = await prisma.$transaction(async (tx) => {
      const prevMembership = await tx.membership.findFirst({ where: { organizationId: orgId, userId: newLeaderId } });
      const successor = prevMembership
        ? await tx.membership.update({
            where: { id: prevMembership.id },
            data: {
              role: prevMembership.role === "franchise_owner" || prevMembership.role === "hr_admin" ? prevMembership.role : "leader",
              status: "active",
              archivedAt: null,
              transferredTo: null,
              teamId,
              areaId: team.areaId,
            },
          })
        : await tx.membership.create({
            data: { userId: newLeaderId, organizationId: orgId, role: "leader", status: "active", teamId, areaId: team.areaId },
          });
      await tx.userRole.upsert({
        where: { userId_role: { userId: newLeaderId, role: "leader" } },
        create: { userId: newLeaderId, role: "leader" },
        update: {},
      });

      await tx.team.update({ where: { id: teamId }, data: { responsibleUserId: newLeaderId, leaderMembershipId: successor.id } });

      if (previousId) {
        // Liderados diretos, metas do ciclo e delegações abertas passam para o sucessor.
        await tx.membership.updateMany({
          where: { organizationId: orgId, directLeaderId: previousId, status: "active", userId: { not: newLeaderId } },
          data: { directLeaderId: newLeaderId },
        });
        await tx.cycleGoal.updateMany({
          where: { ownerUserId: previousId, cycle: { organizationId: orgId, status: { in: ["planning", "active"] } } },
          data: { ownerUserId: newLeaderId },
        });
        await tx.delegation.updateMany({
          where: { organizationId: orgId, delegatorId: previousId, status: { in: ["open", "in_progress", "blocked"] } },
          data: { delegatorId: newLeaderId },
        });
        // Troca direta (sem desligamento antes): o líder anterior deixa a cadeira.
        if (!open) {
          const prev = await tx.membership.findFirst({ where: { organizationId: orgId, userId: previousId, status: "active" } });
          const stillLeads = await tx.team.count({ where: { organizationId: orgId, responsibleUserId: previousId } });
          if (prev && prev.role === "leader" && stillLeads === 0) {
            await tx.careerEvent.create({
              data: { organizationId: orgId, membershipId: prev.id, type: "exit", title: "Deixou a liderança", fromLabel: team.name, occurredAt: new Date(), createdBy: req.userId! },
            });
            await tx.membership.update({ where: { id: prev.id }, data: { status: "archived", archivedAt: new Date(), transferredTo: newLeaderId } });
          }
        }
      }

      await tx.careerEvent.create({
        data: { organizationId: orgId, membershipId: successor.id, type: previousId ? "lateral_move" : "hire", title: "Assumiu a liderança", toLabel: team.name, occurredAt: new Date(), createdBy: req.userId! },
      });

      const handover = open
        ? await tx.teamHandover.update({ where: { id: open.id }, data: { status: "completed", toUserId: newLeaderId, completedAt: new Date() } })
        : await tx.teamHandover.create({
            data: {
              organizationId: orgId,
              teamId,
              fromUserId: previousId,
              toUserId: newLeaderId,
              status: "completed",
              snapshot: snapshot as unknown as object,
              createdBy: req.userId!,
              completedAt: new Date(),
            },
          });
      return { handoverId: handover.id, successorMembershipId: successor.id };
    });

    await recordAudit({ entity: "team_succession", entityId: teamId, action: "update", actorId: req.userId, diff: { from: previousId, to: newLeaderId, ...result } });
    res.json({ ok: true, createdUser, toUserId: newLeaderId, ...result });
  });
}
