import { prisma } from "../prisma.js";
import { syncFromDelegation } from "./goal-delegation.js";
import { notifyInApp } from "./notifications.js";
import { STATUS_LABEL, type TaskStatus } from "./integrations/types.js";

/** O responsável precisa ser uma pessoa ativa da mesma organização. */
export async function isActiveMember(orgId: string, userId: string) {
  return !!(await prisma.membership.findFirst({
    where: { organizationId: orgId, userId, status: "active" },
    select: { id: true },
  }));
}

/**
 * Muda o andamento de uma delegação a partir de fora do app (ferramenta
 * conectada ou API aberta), com o mesmo efeito de mudar na tela: histórico,
 * data de conclusão, meta ligada e aviso para quem delegou.
 */
export async function applyDelegationStatus(delegationId: string, status: TaskStatus, source: string) {
  const d = await prisma.delegation.findUnique({ where: { id: delegationId } });
  if (!d || d.status === status) return d;
  const history = Array.isArray(d.history) ? (d.history as unknown[]) : [];
  history.push({ at: new Date().toISOString(), by: null, source, changes: { status } });
  const updated = await prisma.delegation.update({
    where: { id: d.id },
    data: { status, doneAt: status === "done" ? new Date() : null, updatedBy: null, history: history as never },
  });
  await prisma.auditLog
    .create({
      data: {
        actorUserId: null,
        action: "delegation.update",
        targetType: "delegation",
        targetId: d.id,
        metadata: { status, source } as never,
      },
    })
    .catch(() => null);
  await syncFromDelegation(d.id, status).catch(() => null);
  if (d.delegatorId && (status === "done" || status === "blocked")) {
    void notifyInApp({
      userId: d.delegatorId,
      organizationId: d.organizationId,
      title: `Delegação ${STATUS_LABEL[status].toLowerCase()}`,
      body: `${d.title} — atualizada por ${source}`,
      linkUrl: "/app/organization/delegations",
    }).catch(() => null);
  }
  return updated;
}
