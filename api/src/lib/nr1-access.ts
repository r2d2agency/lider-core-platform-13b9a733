import { prisma } from "../prisma.js";
import { isSuperUser, getActiveMembership, EXEC_ROLES } from "./org-access.js";
import { resolveUserFeatures } from "../routes/feature-templates.routes.js";

/**
 * Add-on NR-1 é por workspace: líder solo e corporação ativam
 * independentemente. Sem ativação ativa, nenhuma rota NR-1 (inclusive
 * pública) deve funcionar.
 */
export async function isNr1Active(orgId: string): Promise<boolean> {
  const activation = await prisma.nR1Activation.findUnique({
    where: { organizationId: orgId },
    select: { active: true },
  });
  return !!activation?.active;
}

export async function canUseNr1(userId: string, orgId: string): Promise<boolean> {
  if (!(await isNr1Active(orgId))) return false;
  if (await isSuperUser(userId)) return true;
  const membership = await getActiveMembership(userId, orgId);
  if (!membership) return false;
  const { features } = await resolveUserFeatures(userId);
  return Object.keys(features).some(
    (key) => key.startsWith("nr1.") && Object.values(features[key] ?? {}).some(Boolean),
  );
}

export async function hasNr1Feature(
  userId: string,
  orgId: string,
  key: string,
  action: "view" | "edit" | "export" = "view",
): Promise<boolean> {
  if (!(await canUseNr1(userId, orgId))) return false;
  if (await isSuperUser(userId)) return true;
  const { features } = await resolveUserFeatures(userId);
  return !!features[key]?.[action];
}

/** Membros do grupo de triagem + RH/dono/super podem gerenciar denúncias. */
export async function canManageComplaints(userId: string, orgId: string): Promise<boolean> {
  if (!(await canUseNr1(userId, orgId))) return false;
  if (await isSuperUser(userId)) return true;
  const membership = await getActiveMembership(userId, orgId);
  if (!membership) return false;
  if ((EXEC_ROLES as readonly string[]).includes(membership.role)) return true;
  const triageMember = await prisma.nR1TriageMember.findFirst({
    where: { userId, group: { organizationId: orgId } },
    select: { id: true },
  });
  return !!triageMember;
}

export async function canManageChannel(userId: string, orgId: string): Promise<boolean> {
  if (!(await canUseNr1(userId, orgId))) return false;
  if (await isSuperUser(userId)) return true;
  const membership = await getActiveMembership(userId, orgId);
  return !!membership && (EXEC_ROLES as readonly string[]).includes(membership.role);
}
