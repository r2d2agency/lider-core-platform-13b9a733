import { prisma } from "../prisma.js";
import { EXEC_ROLES, getActiveMembership, isSuperUser } from "./org-access.js";

/**
 * Comitê NR-1.
 *
 * - coordinator: vê e distribui todos os casos (exceto os em que está impedido)
 *   e encerra. Dono e RH são coordenadores natos.
 * - investigator: apura só os casos atribuídos a ele.
 * - observer: vê diagnóstico, plano de ação e números — nunca o conteúdo das
 *   denúncias.
 */
export const COMMITTEE_ROLES = ["coordinator", "investigator", "observer"] as const;
export type CommitteeRole = (typeof COMMITTEE_ROLES)[number];

/** Papéis da empresa que podem compor o comitê (colaborador ainda não tem app). */
export const COMMITTEE_ELIGIBLE_ORG_ROLES = ["franchise_owner", "hr_admin", "leader"] as const;

export type CommitteeAccess = {
  role: CommitteeRole;
  /** Dono/RH ou admin da plataforma: configura comitê e canal. */
  exec: boolean;
  /** Admin da plataforma (suporte). */
  platform: boolean;
};

export async function committeeAccess(userId: string, orgId: string): Promise<CommitteeAccess | null> {
  if (await isSuperUser(userId)) return { role: "coordinator", exec: true, platform: true };
  const membership = await getActiveMembership(userId, orgId);
  if (!membership) return null;
  if ((EXEC_ROLES as readonly string[]).includes(membership.role))
    return { role: "coordinator", exec: true, platform: false };
  const member = await prisma.nR1TriageMember.findFirst({
    where: { userId, group: { organizationId: orgId } },
    select: { role: true },
  });
  if (!member) return null;
  const role = (COMMITTEE_ROLES as readonly string[]).includes(member.role)
    ? (member.role as CommitteeRole)
    : "coordinator";
  return { role, exec: false, platform: false };
}

export async function isCommitteeMember(userId: string, orgId: string) {
  return !!(await committeeAccess(userId, orgId));
}

/** Pode ver o conteúdo deste caso? */
export function canSeeCase(
  access: CommitteeAccess,
  userId: string,
  c: { assigneeUserId: string | null; impededUserIds: string[] },
) {
  if (c.impededUserIds.includes(userId)) return false;
  if (access.role === "coordinator") return true;
  if (access.role === "investigator") return c.assigneeUserId === userId;
  return false;
}

/** Destinatários de avisos sobre denúncias: coordenadores (dono, RH e comitê). */
export async function caseCoordinators(orgId: string) {
  const [execs, members] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", role: { in: [...EXEC_ROLES] } },
      select: { userId: true },
    }),
    prisma.nR1TriageMember.findMany({
      where: { group: { organizationId: orgId }, role: "coordinator" },
      select: { userId: true },
    }),
  ]);
  const execIds = new Set(execs.map((e) => e.userId));
  const out = new Map<string, { userId: string; exec: boolean }>();
  for (const e of execs) out.set(e.userId, { userId: e.userId, exec: true });
  for (const m of members) if (!out.has(m.userId)) out.set(m.userId, { userId: m.userId, exec: execIds.has(m.userId) });
  return Array.from(out.values());
}

/** Link certo para cada pessoa: portal para dono/RH, app para os demais. */
export function caseLink(exec: boolean, caseId?: string) {
  const qs = `?aba=denuncias${caseId ? `&caso=${caseId}` : ""}`;
  return exec ? `/company/nr1${qs}` : `/app/comite-nr1${qs}`;
}

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/**
 * Detecta membros do comitê possivelmente citados como envolvidos. Basta
 * nome e sobrenome do membro aparecerem no nome informado (ou o nome
 * informado inteiro, com 2+ palavras, estar no nome do membro). Na dúvida,
 * impede — o coordenador pode liberar depois.
 */
export function matchCommitteeNames(
  accusedNames: string[],
  members: Array<{ userId: string; name: string }>,
) {
  const hits = new Set<string>();
  for (const raw of accusedNames) {
    const a = normalize(raw);
    if (a.length === 0) continue;
    for (const m of members) {
      const n = normalize(m.name);
      if (n.length === 0) continue;
      const first = n[0];
      const last = n[n.length - 1];
      const memberInAccused = a.includes(first) && (n.length === 1 || a.includes(last));
      const accusedInMember = a.length >= 2 && a.every((t) => n.includes(t));
      if (memberInAccused || accusedInMember) hits.add(m.userId);
    }
  }
  return Array.from(hits);
}
