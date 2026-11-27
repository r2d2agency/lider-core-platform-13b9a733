import { prisma } from "../prisma.js";

export async function isSuperUser(userId: string) {
  const role = await prisma.userRole.findFirst({
    where: { userId, role: { in: ["super_admin", "neo_admin"] } },
    select: { id: true },
  });
  return !!role;
}

/** Papéis com visão administrativa da organização. */
export const EXEC_ROLES = ["hr_admin", "franchise_owner"] as const;

export type OrgMembershipInfo = {
  id: string;
  role: string;
  status: string;
  organizationId: string;
};

export async function getActiveMembership(
  userId: string,
  orgId: string,
): Promise<OrgMembershipInfo | null> {
  return prisma.membership.findFirst({
    where: { userId, organizationId: orgId, status: "active" },
    select: { id: true, role: true, status: true, organizationId: true },
  });
}

export async function assertOrgAccess(userId: string, orgId: string) {
  if (await isSuperUser(userId)) return true;
  return !!(await getActiveMembership(userId, orgId));
}

/**
 * Nunca cai para a primeira membership: com dois ambientes (pessoal e
 * corporativo) isso causaria vazamento de contexto. Sem orgId explícito,
 * prefere a organização pessoal ativa do líder solo.
 */
export async function resolveOrgContext(userId: string, requestedOrgId?: string | null) {
  if (requestedOrgId) {
    const allowed = await assertOrgAccess(userId, requestedOrgId);
    return allowed ? requestedOrgId : null;
  }

  const membership = await prisma.membership.findFirst({
    where: { userId, status: "active" },
    orderBy: [{ organization: { kind: "asc" } }, { createdAt: "asc" }],
    select: { organizationId: true },
  });
  return membership?.organizationId ?? null;
}

export async function isOrgExec(userId: string, orgId: string) {
  if (await isSuperUser(userId)) return true;
  const membership = await getActiveMembership(userId, orgId);
  return !!membership && (EXEC_ROLES as readonly string[]).includes(membership.role);
}
