import { prisma } from "../prisma.js";

/**
 * Equipe direta do líder numa empresa (definida no Portal da Empresa):
 * - quem tem ele como líder direto;
 * - quem está numa equipe que ele lidera e não tem outro líder direto.
 * Quem tem outro líder direto aparece só para esse outro líder.
 */
export async function directTeam(userId: string, orgId: string): Promise<Set<string>> {
  const me = await prisma.membership.findFirst({
    where: { userId, organizationId: orgId, status: "active" },
    select: { id: true },
  });
  const teams = await prisma.team.findMany({
    where: {
      organizationId: orgId,
      OR: [{ responsibleUserId: userId }, ...(me ? [{ leaderMembershipId: me.id }] : [])],
    },
    select: { id: true },
  });
  const members = await prisma.membership.findMany({
    where: {
      organizationId: orgId,
      status: "active",
      userId: { not: userId },
      OR: [
        { directLeaderId: userId },
        ...(teams.length ? [{ teamId: { in: teams.map((t) => t.id) }, directLeaderId: null }] : []),
      ],
    },
    select: { id: true },
  });
  return new Set(members.map((m) => m.id));
}
