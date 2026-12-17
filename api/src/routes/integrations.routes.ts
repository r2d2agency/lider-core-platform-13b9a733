import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { IntegrationConnection, Prisma } from "@prisma/client";
import { prisma } from "../prisma.js";
import { env } from "../env.js";
import { requireAuth } from "../auth.js";
import { getActiveMembership, isOrgExec } from "../lib/org-access.js";
import { applyDelegationStatus } from "../lib/delegation-core.js";
import { hashToken, randomToken, seal, unseal } from "../lib/secret-box.js";
import { PROVIDERS, providerOf } from "../lib/integrations/registry.js";
import { contextOf, requestSync, scopeWhere, toOutTasks } from "../lib/integrations/sync.js";
import {
  IntegrationError,
  TASK_STATUSES,
  type ConnectionConfig,
  type Credentials,
  type TaskProvider,
} from "../lib/integrations/types.js";

/**
 * Conexões com ferramentas de tarefas.
 * - Da empresa (ownerUserId vazio): criada por dono/RH, leva todas as delegações.
 * - Do líder: criada por ele, leva só o que ele delegou. Dono/RH vê que existe
 *   e pode pausar ou remover, porque os dados são da empresa.
 */
export const integrationsRouter = Router();
integrationsRouter.use(requireAuth);

type Access = { exec: boolean; leader: boolean };
async function accessOf(userId: string, orgId: string): Promise<Access> {
  const [exec, m] = await Promise.all([isOrgExec(userId, orgId), getActiveMembership(userId, orgId)]);
  return { exec, leader: !!m && m.role !== "collaborator" };
}

function fail(res: Response, e: unknown) {
  if (e instanceof IntegrationError) return res.status(e.kind === "retry" ? 502 : 400).json({ error: e.message });
  if (e instanceof z.ZodError) return res.status(400).json({ error: "Confira os campos preenchidos." });
  console.error("[conectores]", e);
  return res.status(500).json({ error: "Não foi possível concluir. Tente de novo." });
}

type Handler = (req: Request, res: Response) => Promise<unknown>;
const handle = (fn: Handler) => (req: Request, res: Response) => fn(req, res).catch((e) => fail(res, e));

const audit = (userId: string, action: string, id: string, metadata?: Record<string, unknown>) =>
  prisma.auditLog
    .create({
      data: {
        actorUserId: userId,
        action: `integration.${action}`,
        targetType: "integration_connection",
        targetId: id,
        metadata: metadata as never,
      },
    })
    .catch(() => null);

/** Nunca devolve credencial, token nem o segredo do aviso. */
function view(c: IntegrationConnection, extra: Record<string, unknown> = {}) {
  return {
    id: c.id,
    provider: c.provider,
    name: c.name,
    status: c.status,
    scope: c.ownerUserId ? "leader" : "company",
    ownerUserId: c.ownerUserId,
    config: c.config,
    includeExisting: c.includeExisting,
    instant: !!c.externalHookId,
    hasApiToken: !!c.apiTokenHash,
    activatedAt: c.activatedAt,
    lastSyncAt: c.lastSyncAt,
    lastError: c.lastError,
    ...extra,
  };
}

const providerView = (p: TaskProvider) => ({
  key: p.key,
  label: p.label,
  description: p.description,
  fields: p.fields,
  hasBoard: p.hasBoard,
  statusBack: p.statusBack,
});

/** "edit" = configurar (só quem é dono da conexão). "stop" = pausar/remover (dono/RH também). */
async function findConnection(req: Request, res: Response, need: "edit" | "stop") {
  const id = z.string().uuid().safeParse(req.params.id);
  const c = id.success
    ? await prisma.integrationConnection.findFirst({ where: { id: id.data, organizationId: req.params.orgId } })
    : null;
  const a = await accessOf(req.userId!, req.params.orgId);
  const mine = !!c?.ownerUserId && c.ownerUserId === req.userId && a.leader;
  const ok = c && (c.ownerUserId ? mine || (need === "stop" && a.exec) : a.exec);
  if (!c || !ok) {
    res.status(404).json({ error: "Conexão não encontrada." });
    return null;
  }
  return c;
}

function readCredentials(p: TaskProvider, input: Record<string, string>, current: Credentials = {}): Credentials {
  const out: Credentials = { ...current };
  for (const f of p.fields) {
    const v = input[f.key]?.trim();
    if (v) out[f.key] = v;
    if (!out[f.key]) throw new IntegrationError(`Preencha o campo “${f.label}”.`, "invalid");
    // Vai em cabeçalho HTTP: quebra de linha ou caractere de controle não entra.
    if (!/^[\x21-\x7e]{1,2000}$/.test(out[f.key])) throw new IntegrationError(`O campo “${f.label}” tem caracteres inválidos.`, "invalid");
  }
  return out;
}

const credentialsSchema = z.record(z.string().max(2000));
const idText = z.string().min(1).max(200);
const statusMapSchema = z
  .object(Object.fromEntries(TASK_STATUSES.map((s) => [s, idText.optional()])) as Record<(typeof TASK_STATUSES)[number], z.ZodOptional<typeof idText>>)
  .strict();
const configSchema = z
  .object({
    boardId: idText.optional(),
    boardName: z.string().max(300).optional(),
    statusMap: statusMapSchema.optional(),
    people: z.record(idText).optional(),
    columns: z.object({ status: idText.optional(), date: idText.optional(), people: idText.optional() }).strict().optional(),
    cardId: idText.optional(),
  })
  .strict();

async function unsubscribe(c: IntegrationConnection) {
  const p = providerOf(c.provider);
  if (!c.externalHookId || !p?.unsubscribe) return;
  try {
    await p.unsubscribe(contextOf(c), c.externalHookId);
  } catch {
    // A ferramenta pode já ter removido o aviso; não impede pausar nem excluir.
  }
}

// ---------- Leitura ----------

integrationsRouter.get(
  "/:orgId/integrations",
  handle(async (req, res) => {
    const a = await accessOf(req.userId!, req.params.orgId);
    if (!a.exec && !a.leader) return res.status(403).json({ error: "Só líderes e a gestão da empresa usam conexões." });
    const company = req.query.scope === "company";
    if (company && !a.exec) return res.status(403).json({ error: "Só a gestão da empresa vê estas conexões." });
    const rows = await prisma.integrationConnection.findMany({
      where: { organizationId: req.params.orgId, ...(company ? {} : { ownerUserId: req.userId! }) },
      orderBy: { createdAt: "asc" },
    });
    const ownerIds = rows.map((r) => r.ownerUserId).filter((x): x is string => !!x);
    const [owners, counts] = await Promise.all([
      prisma.profile.findMany({ where: { id: { in: ownerIds } }, select: { id: true, fullName: true } }),
      prisma.integrationTaskLink.groupBy({
        by: ["connectionId", "state"],
        where: { connectionId: { in: rows.map((r) => r.id) } },
        _count: true,
      }),
    ]);
    const names = new Map(owners.map((o) => [o.id, o.fullName]));
    res.json({
      canCreate: company ? a.exec : a.leader,
      providers: PROVIDERS.map(providerView),
      connections: rows.map((c) => {
        const n = (s: string) => counts.find((x) => x.connectionId === c.id && x.state === s)?._count ?? 0;
        return view(c, {
          ownerName: c.ownerUserId ? (names.get(c.ownerUserId) ?? "Líder") : null,
          canEdit: c.ownerUserId ? c.ownerUserId === req.userId : a.exec,
          counts: { synced: n("synced"), pending: n("pending"), error: n("error") },
        });
      }),
    });
  }),
);

integrationsRouter.get(
  "/:orgId/integrations/:id/boards",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    const p = providerOf(c.provider);
    res.json(p?.listBoards ? await p.listBoards(contextOf(c).credentials) : []);
  }),
);

/** Status e pessoas do quadro, mais as pessoas daqui para ligar uma à outra. */
integrationsRouter.get(
  "/:orgId/integrations/:id/boards/:boardId",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    const p = providerOf(c.provider);
    if (!p?.boardDetail) return res.status(404).json({ error: "Esta ferramenta não tem quadros." });
    const [detail, members] = await Promise.all([
      p.boardDetail(contextOf(c).credentials, req.params.boardId),
      prisma.membership.findMany({
        where: {
          organizationId: req.params.orgId,
          status: "active",
          ...(c.ownerUserId ? { OR: [{ directLeaderId: c.ownerUserId }, { userId: c.ownerUserId }] } : {}),
        },
        select: { user: { select: { id: true, email: true, profile: { select: { fullName: true } } } } },
      }),
    ]);
    res.json({
      ...detail,
      members: members
        .map((m) => ({ id: m.user.id, name: m.user.profile?.fullName || m.user.email, email: m.user.email }))
        .sort((x, y) => x.name.localeCompare(y.name, "pt-BR")),
    });
  }),
);

integrationsRouter.get(
  "/:orgId/integrations/:id/activity",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    const links = await prisma.integrationTaskLink.findMany({
      where: { connectionId: c.id },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, delegationId: true, title: true, state: true, externalUrl: true, lastError: true, updatedAt: true },
    });
    res.json(links);
  }),
);

// ---------- Escrita ----------

integrationsRouter.post(
  "/:orgId/integrations",
  handle(async (req, res) => {
    const orgId = req.params.orgId;
    const body = z
      .object({
        provider: z.string(),
        scope: z.enum(["company", "leader"]),
        name: z.string().trim().max(80).optional(),
        credentials: credentialsSchema,
      })
      .parse(req.body);
    const a = await accessOf(req.userId!, orgId);
    if (body.scope === "company" ? !a.exec : !a.leader) return res.status(403).json({ error: "Você não pode criar esta conexão." });
    const p = providerOf(body.provider);
    if (!p) return res.status(400).json({ error: "Ferramenta desconhecida." });
    const total = await prisma.integrationConnection.count({
      where: { organizationId: orgId, ownerUserId: body.scope === "leader" ? req.userId! : null },
    });
    if (total >= 10) return res.status(400).json({ error: "Limite de 10 conexões atingido. Remova uma para criar outra." });

    const credentials = readCredentials(p, body.credentials);
    const isApi = p.statusBack === "api";
    if (isApi) credentials.signingSecret = randomToken("whsec_");
    const apiToken = isApi ? randomToken("lc_") : null;
    const { account } = await p.test(credentials);
    const c = await prisma.integrationConnection.create({
      data: {
        organizationId: orgId,
        ownerUserId: body.scope === "leader" ? req.userId! : null,
        provider: p.key,
        name: body.name || `${p.label} · ${account}`.slice(0, 80),
        credentials: seal(credentials),
        hookSecret: randomToken(),
        apiTokenHash: apiToken ? hashToken(apiToken) : null,
        createdBy: req.userId!,
      },
    });
    await audit(req.userId!, "create", c.id, { provider: p.key, scope: body.scope });
    // Os segredos da API aberta aparecem só aqui.
    res.status(201).json({
      connection: view(c, { canEdit: true }),
      secrets: apiToken ? { apiToken, signingSecret: credentials.signingSecret } : null,
    });
  }),
);

integrationsRouter.patch(
  "/:orgId/integrations/:id",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    const p = providerOf(c.provider)!;
    const body = z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        includeExisting: z.boolean().optional(),
        config: configSchema.optional(),
        credentials: credentialsSchema.optional(),
      })
      .parse(req.body);
    const data: Prisma.IntegrationConnectionUpdateInput = { name: body.name, includeExisting: body.includeExisting };
    let hookGone = false;

    if (body.credentials) {
      let current: Credentials = {};
      try {
        current = unseal<Credentials>(c.credentials);
      } catch {
        // Chave de cifra trocada: vale só o que foi informado agora.
      }
      // Endereço novo exige o segredo de novo, para não mandar o antigo a outro lugar.
      if (p.fields.some((f) => !f.secret && body.credentials![f.key]?.trim() && body.credentials![f.key].trim() !== current[f.key])) {
        for (const f of p.fields) if (f.secret) delete current[f.key];
      }
      const next = readCredentials(p, body.credentials, current);
      if (p.statusBack === "api" && !next.signingSecret) next.signingSecret = randomToken("whsec_");
      await p.test(next);
      data.credentials = seal(next);
      data.lastError = null;
      if (c.status === "error") data.status = "active";
    }

    if (body.config) {
      const before = (c.config ?? {}) as ConnectionConfig;
      const problem = p.checkConfig(body.config);
      if (c.status === "active" && problem) return res.status(400).json({ error: problem });
      data.config = body.config as Prisma.InputJsonValue;
      const moved = !!before.boardId && before.boardId !== body.config.boardId;
      if (moved || before.columns?.status !== body.config.columns?.status) {
        await unsubscribe(c);
        hookGone = true;
        data.externalHookId = null;
      }
      // Quadro novo: o que já foi enviado fica no antigo, sem sincronizar.
      if (moved) {
        await prisma.integrationTaskLink.updateMany({
          where: { connectionId: c.id, state: { not: "closed" } },
          data: { state: "detached", lastError: "Enviada para o quadro anterior." },
        });
      }
    }

    let saved = await prisma.integrationConnection.update({ where: { id: c.id }, data });
    if (hookGone && saved.status === "active") saved = await subscribe(req, saved, p);
    await audit(req.userId!, "update", c.id, { fields: Object.keys(body) });
    if (saved.status === "active") requestSync(c.id);
    res.json(view(saved, { canEdit: true }));
  }),
);

/** Pede à ferramenta para avisar mudanças. Sem isso, a consulta periódica cobre. */
async function subscribe(req: Request, c: IntegrationConnection, p: TaskProvider) {
  if (!p.subscribe || c.externalHookId) return c;
  const base = (env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
  // Atrás do proxy o Express enxerga http; a ferramenta só aceita https público.
  const url = `${env.PUBLIC_API_URL ? base : base.replace(/^http:/, "https:")}/api/public/integrations/hook/${c.hookSecret}`;
  try {
    const hookId = await p.subscribe(contextOf(c), url);
    return await prisma.integrationConnection.update({ where: { id: c.id }, data: { externalHookId: hookId } });
  } catch (e) {
    console.warn("[conectores] sem aviso automático", c.id, e instanceof Error ? e.message : e);
    return c;
  }
}

integrationsRouter.post(
  "/:orgId/integrations/:id/activate",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    const p = providerOf(c.provider)!;
    const problem = p.checkConfig((c.config ?? {}) as ConnectionConfig);
    if (problem) return res.status(400).json({ error: problem });
    await p.test(contextOf(c).credentials);
    let saved = await prisma.integrationConnection.update({
      where: { id: c.id },
      data: { status: "active", lastError: null, activatedAt: c.activatedAt ?? new Date() },
    });
    saved = await subscribe(req, saved, p);
    await audit(req.userId!, "activate", c.id);
    requestSync(c.id, undefined, 200);
    res.json(view(saved, { canEdit: true }));
  }),
);

integrationsRouter.post(
  "/:orgId/integrations/:id/pause",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "stop");
    if (!c) return;
    await unsubscribe(c);
    const saved = await prisma.integrationConnection.update({
      where: { id: c.id },
      data: { status: "paused", externalHookId: null, lastError: null },
    });
    await audit(req.userId!, "pause", c.id);
    res.json(view(saved));
  }),
);

/** Tenta de novo o que falhou e confere o andamento agora. */
integrationsRouter.post(
  "/:orgId/integrations/:id/sync",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    if (c.status !== "active") return res.status(400).json({ error: "Ligue a conexão antes de sincronizar." });
    await prisma.$transaction([
      prisma.integrationTaskLink.updateMany({
        where: { connectionId: c.id, state: "error" },
        data: { state: "pending", seenAt: null, attempts: 0, nextAttemptAt: null },
      }),
      prisma.integrationConnection.update({ where: { id: c.id }, data: { lastPullAt: null } }),
    ]);
    requestSync(c.id, undefined, 200);
    res.json({ ok: true });
  }),
);

integrationsRouter.post(
  "/:orgId/integrations/:id/token",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "edit");
    if (!c) return;
    if (providerOf(c.provider)?.statusBack !== "api") return res.status(400).json({ error: "Esta conexão não usa token." });
    const apiToken = randomToken("lc_");
    await prisma.integrationConnection.update({ where: { id: c.id }, data: { apiTokenHash: hashToken(apiToken) } });
    await audit(req.userId!, "token", c.id);
    res.json({ apiToken });
  }),
);

integrationsRouter.delete(
  "/:orgId/integrations/:id",
  handle(async (req, res) => {
    const c = await findConnection(req, res, "stop");
    if (!c) return;
    await unsubscribe(c);
    await prisma.integrationConnection.deleteMany({ where: { id: c.id } });
    await audit(req.userId!, "delete", c.id, { provider: c.provider });
    res.status(204).end();
  }),
);

// ============================================================
// Público: aviso das ferramentas e API aberta
// ============================================================
export const publicIntegrationsRouter = Router();

// O Trello confere o endereço com HEAD antes de aceitar (o Express responde pelo GET).
publicIntegrationsRouter.get("/integrations/hook/:secret", (_req, res) => {
  res.status(200).send("ok");
});

/**
 * O aviso só diz "algo mudou na tarefa X". O andamento é sempre lido de novo na
 * ferramenta, então um aviso falso não altera nada.
 */
publicIntegrationsRouter.post(
  "/integrations/hook/:secret",
  handle(async (req, res) => {
    const challenge = (req.body as { challenge?: unknown } | undefined)?.challenge;
    if (typeof challenge === "string") return res.json({ challenge: challenge.slice(0, 500) });
    const c = await prisma.integrationConnection.findUnique({ where: { hookSecret: req.params.secret } });
    // 410 faz o Trello desistir do endereço.
    if (!c) return res.status(410).json({ error: "Conexão removida" });
    res.json({ ok: true });
    const externalId = c.status === "active" ? providerOf(c.provider)?.changedId?.(req.body) : null;
    if (!externalId) return;
    const known = await prisma.integrationTaskLink.findFirst({ where: { connectionId: c.id, externalId }, select: { id: true } });
    if (known) requestSync(c.id, externalId);
  }),
);

type ApiRequest = Request & { taskConnection?: IntegrationConnection };

async function requireApiToken(req: ApiRequest, res: Response, next: NextFunction) {
  const token = /^Bearer (lc_[\w-]+)$/.exec(req.headers.authorization ?? "")?.[1];
  const c = token ? await prisma.integrationConnection.findUnique({ where: { apiTokenHash: hashToken(token) } }) : null;
  if (!c) return res.status(401).json({ error: "Token inválido." });
  if (c.status !== "active") return res.status(403).json({ error: "Esta conexão está desligada no LíderCORE." });
  if (c.ownerUserId) {
    const m = await getActiveMembership(c.ownerUserId, c.organizationId);
    if (!m || m.role === "collaborator") return res.status(403).json({ error: "O dono desta conexão não lidera mais nesta empresa." });
  }
  req.taskConnection = c;
  next();
}

publicIntegrationsRouter.use("/v1", (req, res, next) => {
  requireApiToken(req, res, next).catch((e) => fail(res, e));
});

publicIntegrationsRouter.get(
  "/v1/tasks",
  handle(async (req: ApiRequest, res) => {
    const q = z
      .object({
        status: z.enum(TASK_STATUSES).optional(),
        updatedSince: z.string().datetime({ offset: true }).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(100),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(req.query);
    const rows = await prisma.delegation.findMany({
      where: {
        ...scopeWhere(req.taskConnection!),
        ...(q.status ? { status: q.status } : {}),
        ...(q.updatedSince ? { updatedAt: { gte: new Date(q.updatedSince) } } : {}),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: q.limit,
      skip: q.offset,
    });
    res.json({ tasks: await toOutTasks(rows) });
  }),
);

async function findTask(req: ApiRequest) {
  const id = z.string().uuid().safeParse(req.params.id);
  return id.success ? prisma.delegation.findFirst({ where: { id: id.data, ...scopeWhere(req.taskConnection!) } }) : null;
}

publicIntegrationsRouter.get(
  "/v1/tasks/:id",
  handle(async (req: ApiRequest, res) => {
    const d = await findTask(req);
    if (!d) return res.status(404).json({ error: "Tarefa não encontrada." });
    res.json((await toOutTasks([d]))[0]);
  }),
);

publicIntegrationsRouter.patch(
  "/v1/tasks/:id",
  handle(async (req: ApiRequest, res) => {
    const body = z
      .object({ status: z.enum(TASK_STATUSES).optional(), comment: z.string().trim().min(1).max(5000).optional() })
      .strict()
      .refine((b) => b.status || b.comment)
      .parse(req.body);
    let d = await findTask(req);
    if (!d) return res.status(404).json({ error: "Tarefa não encontrada." });
    const c = req.taskConnection!;
    if (body.comment) {
      await prisma.delegationComment.create({ data: { delegationId: d.id, body: `${c.name}: ${body.comment}` } });
    }
    if (body.status) d = (await applyDelegationStatus(d.id, body.status, c.name)) ?? d;
    res.json((await toOutTasks([d]))[0]);
  }),
);
