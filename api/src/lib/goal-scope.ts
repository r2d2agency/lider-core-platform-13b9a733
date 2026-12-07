import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma.js";

/**
 * Metas do time (Resultado) são de cada líder.
 *
 * O ciclo é o período (trimestre, semestre) e é comum à empresa: é nele que a
 * empresa cobra as metas corporativas. As metas do time dentro do ciclo são
 * individuais: em empresa, um líder não vê nem altera as metas de outro.
 * Dono/RH e super admin veem tudo; no espaço pessoal não há restrição.
 *
 * Metas antigas sem autor ficam visíveis para o responsável (ownerUserId) e
 * para quem criou o ciclo.
 */
export type GoalAccess = { userId: string; unrestricted: boolean; execIds: string[] };

export async function goalAccess(userId: string, orgId: string): Promise<GoalAccess> {
  const [org, sup, execs] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId }, select: { kind: true } }),
    prisma.userRole.findFirst({ where: { userId, role: { in: ["super_admin", "neo_admin"] } }, select: { id: true } }),
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", role: { in: ["hr_admin", "franchise_owner"] } },
      select: { userId: true },
    }),
  ]);
  const execIds = execs.map((e) => e.userId);
  const unrestricted = org?.kind !== "corporate" || !!sup || execIds.includes(userId);
  return { userId, unrestricted, execIds };
}

/** Metas que a pessoa enxerga. */
export function visibleGoalsWhere(a: GoalAccess): Prisma.CycleGoalWhereInput {
  // Meta pontual marcada como privada: só o líder que criou enxerga.
  if (a.unrestricted) return { OR: [{ isPrivate: false }, { createdBy: a.userId }] };
  return {
    OR: [
      { createdBy: a.userId },
      { ownerUserId: a.userId },
      { createdBy: null, cycle: { createdBy: a.userId } },
    ],
  };
}

/** Ciclos (períodos) que a pessoa enxerga: os da empresa e os que ela criou. */
export function visibleCyclesWhere(a: GoalAccess): Prisma.CycleWhereInput {
  if (a.unrestricted) return {};
  return { OR: [{ createdBy: a.userId }, { createdBy: null }, { createdBy: { in: a.execIds } }] };
}

/** Alterar o ciclo (período): quem criou, ou dono/RH. */
export function canManageCycle(a: GoalAccess, cycle: { createdBy: string | null }) {
  return a.unrestricted || cycle.createdBy === a.userId;
}

/** Alterar a meta e o que está dentro dela (plano, desdobramento…). */
export function canEditGoal(
  a: GoalAccess,
  goal: { createdBy: string | null; ownerUserId: string | null },
  cycle: { createdBy: string | null },
) {
  if (a.unrestricted) return true;
  if (goal.createdBy === a.userId || goal.ownerUserId === a.userId) return true;
  return goal.createdBy === null && cycle.createdBy === a.userId;
}
