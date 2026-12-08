import { prisma } from "../prisma.js";

/**
 * 1:1 é o ritual "1:1 com cada liderado". A fonte é a tabela de 1:1s (a mesma
 * do perfil do liderado e da agenda), então Hoje, Painel e "Próximos rituais"
 * contam os 1:1 marcados como encontros do ritual.
 */
export async function upcomingOneOnOnes(orgId: string, leaderId: string, from: Date, to: Date, take = 6) {
  const ones = await prisma.oneOnOne.findMany({
    where: { organizationId: orgId, leaderId, status: { in: ["scheduled", "in_progress"] }, scheduledAt: { gte: from, lte: to } },
    orderBy: { scheduledAt: "asc" },
    take,
    select: { id: true, scheduledAt: true, subjectUserId: true },
  });
  if (!ones.length) return [];
  const people = await prisma.user.findMany({
    where: { id: { in: Array.from(new Set(ones.map((o) => o.subjectUserId))) } },
    select: { id: true, email: true, profile: { select: { fullName: true } } },
  });
  const nameOf = new Map(people.map((p) => [p.id, p.profile?.fullName ?? p.email]));
  return ones.map((o) => ({
    id: `one:${o.id}`,
    scheduledAt: o.scheduledAt,
    status: "scheduled" as const,
    ritual: { name: `1:1 com ${nameOf.get(o.subjectUserId) ?? "liderado"}`, type: "one_on_one" },
  }));
}

/** O líder pratica 1:1 (houve ou há 1:1 marcado em ±30 dias). */
export async function hasOneOnOneRhythm(orgId: string, leaderId: string) {
  const now = Date.now();
  const n = await prisma.oneOnOne.count({
    where: {
      organizationId: orgId,
      leaderId,
      status: { not: "canceled" },
      scheduledAt: { gte: new Date(now - 30 * 86_400_000), lte: new Date(now + 30 * 86_400_000) },
    },
  });
  return n > 0;
}
