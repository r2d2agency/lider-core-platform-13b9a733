import { createHash } from "node:crypto";
import { Prisma, type Delegation, type IntegrationConnection, type IntegrationTaskLink } from "@prisma/client";
import { prisma } from "../../prisma.js";
import { applyDelegationStatus } from "../delegation-core.js";
import { notifyInApp } from "../notifications.js";
import { unseal } from "../secret-box.js";
import { providerOf } from "./registry.js";
import {
  IntegrationError,
  TASK_STATUSES,
  type ConnectionConfig,
  type Credentials,
  type Ctx,
  type OutTask,
  type TaskProvider,
  type TaskStatus,
} from "./types.js";

/**
 * Sincronizador. Em vez de avisar o conector em cada ponto do código que grava
 * uma delegação (tela, metas, sucessão…), compara o estado atual com o último
 * enviado. Assim nada escapa, e uma queda da API ou da ferramenta se resolve
 * sozinha na volta seguinte.
 *
 * O LíderCORE manda no título, prazo e responsável; de lá volta só o andamento.
 */
const TICK_MS = 20_000;
const BATCH = 50;
const LOCK_MS = 5 * 60_000;
const BUDGET_MS = 4 * 60_000;
const MAX_ATTEMPTS = 10;
/** Com aviso automático a consulta é só garantia; sem ele, é o único caminho. */
const PULL_WITH_HOOK_MS = 60 * 60_000;
const PULL_WITHOUT_HOOK_MS = 15 * 60_000;

/** Delegações que a conexão enxerga: todas da empresa ou só as delegadas pelo dono. */
export function scopeWhere(c: Pick<IntegrationConnection, "organizationId" | "ownerUserId">): Prisma.DelegationWhereInput {
  return { organizationId: c.organizationId, ...(c.ownerUserId ? { delegatorId: c.ownerUserId } : {}) };
}

const inScope = (c: IntegrationConnection, d: Delegation) =>
  d.organizationId === c.organizationId && (!c.ownerUserId || d.delegatorId === c.ownerUserId);

export async function toOutTasks(delegations: Delegation[]): Promise<OutTask[]> {
  const ids = [...new Set(delegations.flatMap((d) => [d.assigneeId, d.delegatorId]).filter((x): x is string => !!x))];
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, email: true, profile: { select: { fullName: true } } },
  });
  const byId = new Map(users.map((u) => [u.id, { id: u.id, name: u.profile?.fullName || u.email, email: u.email }]));
  return delegations.map((d) => {
    const delegator = d.delegatorId ? byId.get(d.delegatorId) : undefined;
    return {
      id: d.id,
      title: d.title,
      description: d.description,
      doneCriteria: d.doneCriteria,
      status: d.status as TaskStatus,
      priority: d.priority,
      dueAt: d.dueAt?.toISOString() ?? null,
      assignee: (d.assigneeId && byId.get(d.assigneeId)) || null,
      delegator: delegator ? { id: delegator.id, name: delegator.name } : null,
    };
  });
}

const hashOf = (t: OutTask) => createHash("sha256").update(JSON.stringify(t)).digest("hex");
const messageOf = (e: unknown) => (e instanceof IntegrationError ? e.message : "Erro inesperado ao sincronizar.");

export function contextOf(c: IntegrationConnection): Ctx {
  let credentials: Credentials;
  try {
    credentials = unseal<Credentials>(c.credentials);
  } catch {
    throw new IntegrationError("A credencial salva não pôde ser lida. Informe de novo para reconectar.", "auth");
  }
  return { credentials, config: (c.config ?? {}) as ConnectionConfig };
}

// ---------- Envio ----------

/** Cria o vínculo das delegações novas, que entram na fila. */
async function enqueueNew(c: IntegrationConnection) {
  const found = await prisma.$queryRaw<Array<{ id: string; title: string }>>`
    SELECT d.id::text AS id, d.title
    FROM delegations d
    WHERE d.organization_id = ${c.organizationId}::uuid
      ${c.ownerUserId ? Prisma.sql`AND d.delegator_id = ${c.ownerUserId}::uuid` : Prisma.empty}
      AND d.status IN ('open', 'in_progress', 'blocked')
      ${c.includeExisting ? Prisma.empty : Prisma.sql`AND d.created_at >= (SELECT activated_at FROM integration_connections WHERE id = ${c.id}::uuid)`}
      AND NOT EXISTS (
        SELECT 1 FROM integration_task_links l WHERE l.connection_id = ${c.id}::uuid AND l.delegation_id = d.id
      )
    ORDER BY d.created_at
    LIMIT ${BATCH}`;
  if (!found.length) return;
  await prisma.integrationTaskLink.createMany({
    data: found.map((d) => ({ connectionId: c.id, delegationId: d.id, title: d.title })),
    skipDuplicates: true,
  });
}

/** Vínculos com algo a fazer: nunca tratados, delegação mudou ou foi excluída. */
async function dueLinks(c: IntegrationConnection) {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT l.id::text AS id
    FROM integration_task_links l
    LEFT JOIN delegations d ON d.id = l.delegation_id
    WHERE l.connection_id = ${c.id}::uuid
      AND l.state NOT IN ('detached', 'closed')
      AND (l.next_attempt_at IS NULL OR l.next_attempt_at <= ${new Date().toISOString()}::text::timestamp)
      AND (d.id IS NULL OR l.seen_at IS NULL OR l.seen_at <> d.updated_at)
    ORDER BY l.next_attempt_at NULLS FIRST, l.created_at
    LIMIT ${BATCH}`;
  return prisma.integrationTaskLink.findMany({ where: { id: { in: rows.map((r) => r.id) } }, orderBy: { createdAt: "asc" } });
}

const saveLink = (id: string, data: Prisma.IntegrationTaskLinkUpdateInput) =>
  // updateMany: a conexão (e o vínculo) pode ter sido removida no meio do envio.
  prisma.integrationTaskLink.updateMany({ where: { id }, data });

async function pushLink(c: IntegrationConnection, p: TaskProvider, ctx: Ctx, link: IntegrationTaskLink) {
  const d = await prisma.delegation.findUnique({ where: { id: link.delegationId } });

  if (!d) {
    if (link.externalId) await p.remove(ctx, link.externalId, link.delegationId);
    await saveLink(link.id, { state: "closed", lastError: null });
    return;
  }
  // Passou para outro líder: esta conexão não fala mais desta delegação.
  if (!inScope(c, d)) {
    await saveLink(link.id, { state: "detached", lastError: "A delegação passou para outro líder." });
    return;
  }

  const [task] = await toOutTasks([d]);
  const hash = hashOf(task);
  const clean = { title: d.title, seenAt: d.updatedAt, attempts: 0, nextAttemptAt: null, lastError: null };

  if (!link.externalId) {
    // Encerrada antes de ser enviada: nada a criar lá.
    if (task.status === "done" || task.status === "canceled") {
      await saveLink(link.id, { ...clean, state: "closed" });
      return;
    }
    const created = await p.create(ctx, task);
    await saveLink(link.id, {
      ...clean,
      state: "synced",
      externalId: created.externalId,
      externalUrl: created.url,
      externalStatus: ctx.config.statusMap?.[task.status] ?? ctx.config.statusMap?.open ?? null,
      pushedHash: hash,
      pushedStatus: task.status,
    });
    return;
  }

  if (hash === link.pushedHash) {
    await saveLink(link.id, { ...clean, state: "synced" });
    return;
  }
  const statusChanged = task.status !== link.pushedStatus;
  await p.update(ctx, link.externalId, task, statusChanged);
  await saveLink(link.id, {
    ...clean,
    state: "synced",
    pushedHash: hash,
    pushedStatus: task.status,
    ...(statusChanged && ctx.config.statusMap?.[task.status] ? { externalStatus: ctx.config.statusMap[task.status] } : {}),
  });
}

/** Registra a falha do vínculo. Devolve false quando a conexão toda precisa parar. */
async function failLink(link: IntegrationTaskLink, e: unknown) {
  const kind = e instanceof IntegrationError ? e.kind : "retry";
  if (kind === "auth") return false;
  if (kind === "gone") {
    await saveLink(link.id, { state: "detached", lastError: "A tarefa não existe mais na ferramenta." });
    return true;
  }
  const attempts = link.attempts + 1;
  if (kind === "invalid" || attempts >= MAX_ATTEMPTS) {
    // Para de insistir até a delegação mudar ou alguém pedir para tentar de novo.
    const d = await prisma.delegation.findUnique({ where: { id: link.delegationId }, select: { updatedAt: true } });
    await saveLink(link.id, {
      state: d ? "error" : "closed",
      attempts: 0,
      nextAttemptAt: null,
      seenAt: d?.updatedAt ?? null,
      lastError: messageOf(e),
    });
    return true;
  }
  const wait = (e instanceof IntegrationError && e.retryAfterSec) || Math.min(30 * 2 ** (attempts - 1), 6 * 3600);
  await saveLink(link.id, {
    state: "error",
    attempts,
    nextAttemptAt: new Date(Date.now() + wait * 1000),
    lastError: messageOf(e),
  });
  // Limite de chamadas vale para a conexão inteira: segue na próxima volta.
  if (e instanceof IntegrationError && e.retryAfterSec) throw e;
  return true;
}

// ---------- Retorno do andamento ----------

async function pull(c: IntegrationConnection, p: TaskProvider, ctx: Ctx, only?: string[]) {
  if (!p.fetchStatuses) return;
  const links = await prisma.integrationTaskLink.findMany({
    where: {
      connectionId: c.id,
      state: { in: ["synced", "error"] },
      externalId: only ? { in: only } : { not: null },
    },
  });
  const delegations = await prisma.delegation.findMany({
    where: {
      id: { in: links.map((l) => l.delegationId) },
      AND: [scopeWhere(c)],
      status: { not: "canceled" },
      // Concluídas há muito tempo não precisam ser vigiadas na consulta geral.
      ...(only ? {} : { OR: [{ doneAt: null }, { doneAt: { gte: new Date(Date.now() - 14 * 86400_000) } }] }),
    },
  });
  const byId = new Map(delegations.map((d) => [d.id, d]));
  const watched = links.filter((l) => byId.has(l.delegationId));
  if (!watched.length) return;

  const current = await p.fetchStatuses(ctx, watched.map((l) => l.externalId!));
  for (const link of watched) {
    const ext = current.get(link.externalId!);
    if (ext === undefined || ext === link.externalStatus) continue;
    const d = byId.get(link.delegationId)!;
    // Há mudança daqui esperando envio: ela vence.
    if (link.seenAt?.getTime() !== d.updatedAt.getTime()) continue;
    const matches = TASK_STATUSES.filter((s) => ext !== null && ctx.config.statusMap?.[s] === ext);
    if (!matches.length || matches.includes(d.status as TaskStatus)) {
      await saveLink(link.id, { externalStatus: ext });
      continue;
    }
    const updated = await applyDelegationStatus(d.id, matches[0], c.name);
    if (!updated) continue;
    const [task] = await toOutTasks([updated]);
    await saveLink(link.id, {
      externalStatus: ext,
      pushedHash: hashOf(task),
      pushedStatus: task.status,
      seenAt: updated.updatedAt,
    });
  }
}

// ---------- Conexão ----------

async function stop(c: IntegrationConnection, status: "error" | "paused", reason: string) {
  const { count } = await prisma.integrationConnection.updateMany({
    where: { id: c.id, status: "active" },
    data: { status, lastError: reason },
  });
  const who = c.ownerUserId ?? c.createdBy;
  if (!count || !who) return;
  await notifyInApp({
    userId: who,
    organizationId: c.organizationId,
    title: `A conexão “${c.name}” parou`,
    body: reason,
    linkUrl: c.ownerUserId ? "/app/connections" : "/company/connections",
  }).catch(() => null);
}

/** Sincroniza uma conexão. `changed` = só estas tarefas mudaram lá. */
export async function syncConnection(id: string, changed?: string[]) {
  const now = new Date();
  const claimed = await prisma.integrationConnection.updateMany({
    where: { id, status: "active", OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
  });
  if (!claimed.count) return false;
  const c = await prisma.integrationConnection.findUniqueOrThrow({ where: { id } });
  const done: Prisma.IntegrationConnectionUpdateInput = { lockedUntil: null };
  try {
    const org = await prisma.organization.findUnique({ where: { id: c.organizationId }, select: { status: true } });
    if (!org || org.status === "suspended" || org.status === "canceled") return true;
    if (c.ownerUserId) {
      const m = await prisma.membership.findFirst({
        where: { userId: c.ownerUserId, organizationId: c.organizationId, status: "active", role: { not: "collaborator" } },
        select: { id: true },
      });
      if (!m) {
        await stop(c, "paused", "Quem criou esta conexão não lidera mais nesta empresa.");
        return true;
      }
    }
    const p = providerOf(c.provider);
    if (!p) return true;
    const ctx = contextOf(c);

    await enqueueNew(c);
    for (const link of await dueLinks(c)) {
      if (Date.now() - now.getTime() > BUDGET_MS) break;
      try {
        await pushLink(c, p, ctx, link);
      } catch (e) {
        if (!(e instanceof IntegrationError)) console.error("[conectores] envio", c.id, e);
        if (!(await failLink(link, e))) throw e;
      }
    }

    const every = c.externalHookId ? PULL_WITH_HOOK_MS : PULL_WITHOUT_HOOK_MS;
    if (changed?.length) await pull(c, p, ctx, changed);
    else if (p.fetchStatuses && (!c.lastPullAt || now.getTime() - c.lastPullAt.getTime() >= every)) {
      // Marca antes: se a ferramenta falhar, não insiste a cada volta.
      await prisma.integrationConnection.updateMany({ where: { id }, data: { lastPullAt: now } });
      await pull(c, p, ctx);
    }
    done.lastSyncAt = new Date();
    done.lastError = null;
  } catch (e) {
    if (e instanceof IntegrationError && e.kind === "auth") await stop(c, "error", e.message);
    else {
      if (!(e instanceof IntegrationError)) console.error("[conectores]", c.id, e);
      done.lastError = messageOf(e);
    }
  } finally {
    await prisma.integrationConnection.updateMany({ where: { id }, data: done as never }).catch(() => null);
  }
  return true;
}

// ---------- Fila em memória dos avisos recebidos ----------

const pending = new Map<string, Set<string>>();

/** Pede uma sincronização logo. Avisos em rajada viram uma chamada só. */
export function requestSync(connectionId: string, externalId?: string, delayMs = 1500) {
  const scheduled = pending.has(connectionId);
  const ids = pending.get(connectionId) ?? new Set<string>();
  if (externalId) ids.add(externalId);
  pending.set(connectionId, ids);
  if (scheduled) return;
  setTimeout(() => {
    pending.delete(connectionId);
    syncConnection(connectionId, [...ids])
      .then((ran) => {
        // Estava ocupada: tenta de novo em seguida para não perder o aviso.
        if (!ran && ids.size) return retryBusy(connectionId, ids);
      })
      .catch((e) => console.error("[conectores]", e));
  }, delayMs).unref();
}

async function retryBusy(connectionId: string, ids: Set<string>) {
  const c = await prisma.integrationConnection.findUnique({ where: { id: connectionId }, select: { status: true } });
  if (c?.status === "active") for (const x of ids) requestSync(connectionId, x, 10_000);
}

let running = false;
export async function tick() {
  if (running) return;
  running = true;
  try {
    const list = await prisma.integrationConnection.findMany({ where: { status: "active" }, select: { id: true } });
    // Uma ferramenta lenta não segura as outras.
    const queue = list.map((c) => c.id);
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (let id = queue.shift(); id; id = queue.shift()) await syncConnection(id);
      }),
    );
  } catch (e) {
    console.error("[conectores] volta falhou", e);
  } finally {
    running = false;
  }
}

export function startIntegrationWorker() {
  if (process.env.INTEGRATIONS_WORKER === "off") return;
  setInterval(() => void tick(), TICK_MS).unref();
}
