import { prisma } from "../prisma.js";
import { notifyInApp } from "./notifications.js";

/**
 * Meta vira ação.
 *
 * Cada ação do plano da meta com responsável, e cada parte da meta entregue a
 * um liderado (desdobramento), vira uma Delegação. Assim ela aparece em
 * Delegações, no Hoje e nos lembretes, e o andamento anda junto nos dois
 * sentidos: concluir a delegação conclui a ação, e vice-versa.
 */

const DELEGATIONS_LINK = "/app/organization/delegations";

type ActionStatus = "pending" | "in_progress" | "done";
type DelegStatus = "open" | "in_progress" | "blocked" | "done" | "canceled";

function fromAction(s: ActionStatus, current?: DelegStatus | null): DelegStatus {
  if (s === "done") return "done";
  if (s === "in_progress") return current === "blocked" ? "blocked" : "in_progress";
  return current === "blocked" ? "blocked" : "open";
}

function fromBreakdown(s: string, current?: DelegStatus | null): DelegStatus {
  if (s === "done") return "done";
  if (s === "dropped") return "canceled";
  if (current && current !== "done" && current !== "canceled") return current;
  return "open";
}

function fmt(v: number | null | undefined, unit?: string | null) {
  if (v == null) return null;
  const n = v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (!unit) return n;
  return unit === "R$" ? `R$ ${n}` : `${n} ${unit}`;
}

async function goalOf(goalId: string) {
  return prisma.cycleGoal.findUnique({
    where: { id: goalId },
    select: { id: true, title: true, unit: true, createdBy: true, areaId: true, cycle: { select: { organizationId: true, createdBy: true } } },
  });
}

async function upsertDelegation(opts: {
  existingId: string | null;
  orgId: string;
  actorId: string;
  delegatorId: string;
  assigneeId: string | null;
  areaId: string | null;
  title: string;
  description: string;
  contextMd: string;
  dueAt: Date | null;
  status: (current: DelegStatus | null) => DelegStatus;
}): Promise<string | null> {
  const existing = opts.existingId
    ? await prisma.delegation.findFirst({ where: { id: opts.existingId, organizationId: opts.orgId } })
    : null;

  // Sem responsável: a delegação que existia deixa de valer.
  if (!opts.assigneeId) {
    if (existing && existing.status !== "done") {
      await prisma.delegation.update({ where: { id: existing.id }, data: { status: "canceled", updatedBy: opts.actorId } });
    }
    return existing?.id ?? null;
  }

  const status = opts.status((existing?.status as DelegStatus | undefined) ?? null);
  if (existing) {
    const changedAssignee = existing.assigneeId !== opts.assigneeId;
    await prisma.delegation.update({
      where: { id: existing.id },
      data: {
        title: opts.title,
        description: opts.description,
        contextMd: opts.contextMd,
        assigneeId: opts.assigneeId,
        dueAt: opts.dueAt,
        status,
        doneAt: status === "done" ? existing.doneAt ?? new Date() : null,
        updatedBy: opts.actorId,
      },
    });
    if (changedAssignee && opts.assigneeId !== opts.actorId) {
      void notifyInApp({
        userId: opts.assigneeId,
        organizationId: opts.orgId,
        title: "Delegação atribuída a você",
        body: opts.title,
        linkUrl: DELEGATIONS_LINK,
      }).catch(() => null);
    }
    return existing.id;
  }

  const d = await prisma.delegation.create({
    data: {
      organizationId: opts.orgId,
      areaId: opts.areaId,
      title: opts.title,
      description: opts.description,
      contextMd: opts.contextMd,
      assigneeId: opts.assigneeId,
      delegatorId: opts.delegatorId,
      dueAt: opts.dueAt,
      status,
      doneAt: status === "done" ? new Date() : null,
      tags: ["meta"],
      createdBy: opts.actorId,
      updatedBy: opts.actorId,
      history: [{ at: new Date().toISOString(), by: opts.actorId, action: "create", source: "meta" }] as never,
    },
  });
  if (opts.assigneeId !== opts.actorId) {
    void notifyInApp({
      userId: opts.assigneeId,
      organizationId: opts.orgId,
      title: "Nova delegação para você",
      body: opts.title + (opts.dueAt ? ` — prazo ${opts.dueAt.toLocaleDateString("pt-BR")}` : ""),
      linkUrl: DELEGATIONS_LINK,
    }).catch(() => null);
  }
  return d.id;
}

/** Cria ou atualiza a delegação de uma ação do plano da meta. */
export async function syncActionDelegation(itemId: string, actorId: string) {
  const item = await prisma.cycleGoalActionItem.findUnique({ where: { id: itemId } });
  if (!item) return;
  const goal = await goalOf(item.goalId);
  if (!goal) return;
  if (!item.ownerUserId && !item.delegationId) return;
  const id = await upsertDelegation({
    existingId: item.delegationId,
    orgId: goal.cycle.organizationId,
    actorId,
    delegatorId: goal.createdBy ?? goal.cycle.createdBy ?? actorId,
    assigneeId: item.ownerUserId,
    areaId: goal.areaId,
    title: item.title,
    description: item.description ?? `Ação do plano da meta “${goal.title}”.`,
    contextMd: `**Meta do time:** ${goal.title}\n\nEsta delegação faz parte do plano de ação da meta. Concluir aqui conclui a ação na meta.`,
    dueAt: item.dueAt,
    status: (cur) => fromAction(item.status as ActionStatus, cur),
  });
  if (id && id !== item.delegationId) {
    await prisma.cycleGoalActionItem.update({ where: { id: item.id }, data: { delegationId: id } });
  }
}

/** Cria ou atualiza a delegação da parte da meta de um liderado. */
export async function syncBreakdownDelegation(breakdownId: string, actorId: string) {
  const b = await prisma.cycleGoalBreakdown.findUnique({ where: { id: breakdownId } });
  if (!b) return;
  const goal = await goalOf(b.goalId);
  if (!goal) return;
  if (!b.memberUserId && !b.delegationId) return;
  const target = fmt(b.targetValue, goal.unit);
  const id = await upsertDelegation({
    existingId: b.delegationId,
    orgId: goal.cycle.organizationId,
    actorId,
    delegatorId: goal.createdBy ?? goal.cycle.createdBy ?? actorId,
    assigneeId: b.memberUserId,
    areaId: goal.areaId,
    title: `Sua parte da meta: ${b.title}`,
    description: `Parte da meta “${goal.title}”${target ? ` — alvo ${target}` : ""}.`,
    contextMd: `**Meta do time:** ${goal.title}\n\n**Sua parte:** ${b.title}${target ? `\n\n**Alvo:** ${target}` : ""}\n\nAtualize o andamento com seu líder no 1:1.`,
    dueAt: b.dueAt,
    status: (cur) => fromBreakdown(b.status, cur),
  });
  if (id && id !== b.delegationId) {
    await prisma.cycleGoalBreakdown.update({ where: { id: b.id }, data: { delegationId: id } });
  }
}

/** Remove as delegações ligadas (ação/parte apagada ou meta apagada). */
export async function dropLinkedDelegations(delegationIds: Array<string | null | undefined>) {
  const ids = delegationIds.filter((x): x is string => !!x);
  if (ids.length === 0) return;
  await prisma.delegation.deleteMany({ where: { id: { in: ids }, status: { not: "done" } } }).catch(() => null);
}

/**
 * Caminho de volta: a delegação mudou de andamento, então a ação ou a parte
 * da meta ligada acompanha.
 */
export async function syncFromDelegation(delegationId: string, status: DelegStatus) {
  const actionStatus: ActionStatus | null =
    status === "done" ? "done" : status === "in_progress" || status === "blocked" ? "in_progress" : status === "open" ? "pending" : null;
  if (actionStatus) {
    await prisma.cycleGoalActionItem.updateMany({ where: { delegationId }, data: { status: actionStatus } });
  }
  if (status === "done") {
    await prisma.cycleGoalBreakdown.updateMany({ where: { delegationId }, data: { status: "done" } });
  } else if (status === "canceled") {
    await prisma.cycleGoalBreakdown.updateMany({ where: { delegationId, status: { not: "done" } }, data: { status: "dropped" } });
  } else {
    await prisma.cycleGoalBreakdown.updateMany({ where: { delegationId, status: { in: ["done", "dropped"] } }, data: { status: "on_track" } });
  }
}
