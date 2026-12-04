import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma.js";

/**
 * Rituais (e seus encontros, atas e decisões) são de cada líder.
 *
 * Em empresa, o líder vê os rituais dele (dono, ou criou sem dono), os
 * rituais em que participa e os rituais da empresa toda (escopo "org")
 * criados pelo dono/RH. Só altera os dele. Dono/RH e super admin veem tudo;
 * no espaço pessoal não há restrição.
 */
export type RitualAccess = {
  userId: string;
  unrestricted: boolean;
  membershipId: string | null;
  execIds: string[];
};

export async function ritualAccess(userId: string, orgId: string): Promise<RitualAccess> {
  const [org, sup, me, execs] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId }, select: { kind: true } }),
    prisma.userRole.findFirst({ where: { userId, role: { in: ["super_admin", "neo_admin"] } }, select: { id: true } }),
    prisma.membership.findFirst({ where: { userId, organizationId: orgId }, select: { id: true } }),
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", role: { in: ["hr_admin", "franchise_owner"] } },
      select: { userId: true },
    }),
  ]);
  const execIds = execs.map((e) => e.userId);
  const unrestricted = org?.kind !== "corporate" || !!sup || execIds.includes(userId);
  return { userId, unrestricted, membershipId: me?.id ?? null, execIds };
}

/** Rituais que a pessoa enxerga. */
export function visibleRitualsWhere(a: RitualAccess): Prisma.RitualWhereInput {
  if (a.unrestricted) return {};
  return {
    OR: [
      { ownerId: a.userId },
      { ownerId: null, createdBy: a.userId },
      ...(a.membershipId ? [{ participants: { some: { membershipId: a.membershipId } } }] : []),
      ...(a.execIds.length ? [{ scope: "org" as const, createdBy: { in: a.execIds } }] : []),
    ],
  };
}

/** Rituais que a pessoa conduz (base dos números de adesão dela). */
export function ownRitualsWhere(a: RitualAccess): Prisma.RitualWhereInput {
  if (a.unrestricted) return {};
  return { OR: [{ ownerId: a.userId }, { ownerId: null, createdBy: a.userId }] };
}

/** Alterar o ritual, seus encontros e atas: quem conduz, ou dono/RH. */
export function canEditRitual(a: RitualAccess, r: { ownerId: string | null; createdBy: string | null }) {
  if (a.unrestricted) return true;
  return r.ownerId === a.userId || (r.ownerId === null && r.createdBy === a.userId);
}

/** Decisões que a pessoa enxerga. */
export function visibleDecisionsWhere(a: RitualAccess): Prisma.DecisionWhereInput {
  if (a.unrestricted) return {};
  return {
    OR: [
      { createdBy: a.userId },
      { ownerId: a.userId },
      { ritualOccurrence: { ritual: visibleRitualsWhere(a) } },
    ],
  };
}

/** Alterar a decisão: quem criou, o responsável, quem conduz o ritual, ou dono/RH. */
export function canEditDecision(
  a: RitualAccess,
  d: { createdBy: string | null; ownerId: string | null },
  ritual: { ownerId: string | null; createdBy: string | null } | null,
) {
  if (a.unrestricted) return true;
  if (d.createdBy === a.userId || d.ownerId === a.userId) return true;
  return !!ritual && canEditRitual(a, ritual);
}

/**
 * Delegações seguem a mesma regra: em empresa, o líder vê as que ele
 * delegou ou criou e as atribuídas a ele. Dono/RH e super admin veem tudo.
 */
export function visibleDelegationsWhere(a: RitualAccess): Prisma.DelegationWhereInput {
  if (a.unrestricted) return {};
  return { OR: [{ delegatorId: a.userId }, { createdBy: a.userId }, { assigneeId: a.userId }] };
}

/** Delegações que a pessoa delegou (base dos números dela como líder). */
export function ownDelegationsWhere(a: RitualAccess): Prisma.DelegationWhereInput {
  if (a.unrestricted) return {};
  return { OR: [{ delegatorId: a.userId }, { createdBy: a.userId }] };
}

/** Quem delegou/criou altera tudo; o responsável só atualiza o andamento. */
export function delegationRole(
  a: RitualAccess,
  d: { delegatorId: string | null; createdBy: string | null; assigneeId: string | null },
): "owner" | "assignee" | null {
  if (a.unrestricted || d.delegatorId === a.userId || d.createdBy === a.userId) return "owner";
  if (d.assigneeId === a.userId) return "assignee";
  return null;
}
