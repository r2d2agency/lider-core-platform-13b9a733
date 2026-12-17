import express, { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { requireAuth } from "../auth.js";
import { isOrgExec } from "../lib/org-access.js";
import { namesOf, type Scope } from "../lib/mcp/tool.js";
import { handleMcp } from "../lib/mcp/protocol.js";
import {
  SCOPE_PATH,
  apiBase,
  appBase,
  canUse,
  createCode,
  createPersonalToken,
  exchangeCode,
  grantOf,
  makeClientId,
  mcpUrl,
  readClient,
  redirectAllowed,
  redirectMatches,
  refreshGrant,
  scopeOfResource,
} from "../lib/mcp/grants.js";

/**
 * MCP do Claude (docs/mcp-claude.md).
 * - /mcp/lider e /mcp/empresa: o servidor MCP.
 * - /.well-known e /oauth: a autorização com o login do LíderCORE.
 * - /organization/:orgId/mcp: a tela que lista, cria e encerra acessos.
 */
export const mcpPublicRouter = Router();
export const mcpAccessRouter = Router();

type Handler = (req: Request, res: Response) => Promise<unknown>;
const safe = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);
const audit = (userId: string, action: string, id: string, metadata: Record<string, unknown>) =>
  prisma.auditLog
    .create({ data: { actorUserId: userId, action: `mcp.${action}`, targetType: "mcp_grant", targetId: id, metadata: metadata as never } })
    .catch(() => null);

const SCOPES = Object.keys(SCOPE_PATH) as Scope[];
const metadataPath = (scope: Scope) => `/.well-known/oauth-protected-resource${SCOPE_PATH[scope]}`;

// ------------------------------------------------------------ descoberta

for (const scope of SCOPES) {
  mcpPublicRouter.get(metadataPath(scope), (req, res) => {
    res.json({
      resource: mcpUrl(req, scope),
      resource_name: scope === "leader" ? "Líder C.O.R.E. (líder)" : "Líder C.O.R.E. (empresa)",
      authorization_servers: [apiBase(req)],
      bearer_methods_supported: ["header"],
    });
  });
}
mcpPublicRouter.get("/.well-known/oauth-authorization-server", (req, res) => {
  const base = apiBase(req);
  res.json({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
  });
});

// ------------------------------------------------------------ autorização

const registerSchema = z.object({
  client_name: z.string().trim().max(80).optional(),
  redirect_uris: z.array(z.string().max(500)).min(1).max(5),
});
mcpPublicRouter.post("/oauth/register", (req, res) => {
  const p = registerSchema.safeParse(req.body);
  if (!p.success || !p.data.redirect_uris.every(redirectAllowed)) {
    return res.status(400).json({ error: "invalid_redirect_uri", error_description: "Endereço de retorno não permitido." });
  }
  const name = p.data.client_name || "Claude";
  return res.status(201).json({
    client_id: makeClientId(name, p.data.redirect_uris),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: p.data.redirect_uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
});

const authorizeSchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1).max(4000),
  redirect_uri: z.string().min(1).max(500),
  code_challenge: z.string().regex(/^[\w-]{43}$/),
  code_challenge_method: z.literal("S256"),
  resource: z.string().max(500),
  state: z.string().max(2000).optional(),
});

/** Confere o pedido do Claude. Sem cliente e retorno válidos, não redireciona para lugar nenhum. */
function readRequest(req: Request, raw: unknown) {
  const p = authorizeSchema.safeParse(raw);
  if (!p.success) return null;
  const client = readClient(p.data.client_id);
  const scope = scopeOfResource(req, p.data.resource);
  if (!client || !scope || !redirectMatches(client, p.data.redirect_uri)) return null;
  return { ...p.data, client, scope };
}

mcpPublicRouter.get("/oauth/authorize", (req, res) => {
  const app = appBase();
  if (!app) {
    return res.status(500).type("text/plain").send("Falta configurar PUBLIC_APP_URL no servidor do LíderCORE. Avise quem cuida do sistema.");
  }
  // A tela mostra o pedido; quem valida é /oauth/consent.
  return res.redirect(302, `${app}/conectar-claude${req.originalUrl.slice(req.path.length)}`);
});

const INVALID = "Este pedido de conexão não é válido. Volte ao Claude e tente conectar de novo.";

/** O que a tela mostra: quem pede, para qual visão e em quais empresas a pessoa pode liberar. */
mcpPublicRouter.post(
  "/oauth/consent",
  requireAuth,
  safe(async (req, res) => {
    const r = readRequest(req, req.body);
    if (!r) return res.status(400).json({ error: INVALID });
    const orgs = await prisma.membership.findMany({
      where: { userId: req.userId!, status: "active" },
      select: { organization: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
    const options = [];
    for (const { organization } of orgs) if (await canUse(req.userId!, organization.id, r.scope)) options.push(organization);
    const host = new URL(r.redirect_uri).hostname;
    return res.json({ clientName: r.client.n, returnsTo: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) ? "este computador" : host, scope: r.scope, options });
  }),
);

mcpPublicRouter.post(
  "/oauth/decision",
  requireAuth,
  safe(async (req, res) => {
    const r = readRequest(req, req.body?.request);
    const d = z
      .object({ approve: z.boolean(), orgId: z.string().uuid().optional(), canWrite: z.boolean().default(false) })
      .safeParse(req.body);
    if (!r || !d.success) return res.status(400).json({ error: INVALID });
    const back = new URL(r.redirect_uri);
    if (r.state !== undefined) back.searchParams.set("state", r.state);
    back.searchParams.set("iss", apiBase(req));
    if (!d.data.approve) {
      back.searchParams.set("error", "access_denied");
      return res.json({ redirectTo: back.toString() });
    }
    const { orgId, canWrite } = d.data;
    if (!orgId || !(await canUse(req.userId!, orgId, r.scope))) return res.status(403).json({ error: "Você não pode liberar este acesso." });
    const { code, grant } = await createCode({
      userId: req.userId!,
      orgId,
      scope: r.scope,
      canWrite,
      clientId: r.client_id,
      clientName: r.client.n,
      redirectUri: r.redirect_uri,
      challenge: r.code_challenge,
    });
    await audit(req.userId!, "grant", grant.id, { organizationId: orgId, scope: r.scope, canWrite, client: r.client.n });
    back.searchParams.set("code", code);
    return res.json({ redirectTo: back.toString() });
  }),
);

mcpPublicRouter.post(
  "/oauth/token",
  express.urlencoded({ extended: false, limit: "20kb" }),
  safe(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const b = (req.body ?? {}) as Record<string, unknown>;
    const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
    const scope = s("resource") ? scopeOfResource(req, s("resource")) : null;
    if (s("resource") && !scope) return res.status(400).json({ error: "invalid_target" });
    if (!readClient(s("client_id"))) return res.status(401).json({ error: "invalid_client" });
    let pair = null;
    if (s("grant_type") === "authorization_code") {
      pair = await exchangeCode({ code: s("code"), clientId: s("client_id"), redirectUri: s("redirect_uri"), verifier: s("code_verifier"), scope });
    } else if (s("grant_type") === "refresh_token") {
      pair = await refreshGrant({ refresh: s("refresh_token"), clientId: s("client_id"), scope });
    } else {
      return res.status(400).json({ error: "unsupported_grant_type" });
    }
    return pair ? res.json(pair) : res.status(400).json({ error: "invalid_grant" });
  }),
);

// ------------------------------------------------------------ servidor MCP

/** Navegador de outro site não fala com o MCP; programas não mandam Origin. */
function originAllowed(req: Request) {
  const o = req.get("origin");
  if (!o) return true;
  try {
    const host = new URL(o).hostname;
    return ["claude.ai", "claude.com", "localhost", "127.0.0.1"].includes(host);
  } catch {
    return false;
  }
}

for (const scope of SCOPES) {
  mcpPublicRouter.post(
    SCOPE_PATH[scope],
    safe(async (req, res) => {
      if (!originAllowed(req)) return res.status(403).json({ error: "Forbidden" });
      res.setHeader("Cache-Control", "no-store");
      const g = await grantOf(req, scope);
      if (!g) {
        res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${apiBase(req)}${metadataPath(scope)}"`);
        return res.status(401).json({ error: "Acesso inválido ou vencido. Conecte de novo." });
      }
      if (!(await canUse(g.userId, g.organizationId, scope))) {
        return res.status(403).json({ error: "Esta pessoa não tem mais este acesso no LíderCORE." });
      }
      return handleMcp(req, res, g);
    }),
  );
  mcpPublicRouter.all(SCOPE_PATH[scope], (_req, res) => {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Use POST." });
  });
}

// ------------------------------------------------------------ tela de acessos

mcpAccessRouter.use(requireAuth);
const scopeSchema = z.enum(["leader", "company"]);

mcpAccessRouter.get(
  "/:orgId/mcp",
  safe(async (req, res) => {
    const scope = scopeSchema.safeParse(req.query.scope);
    const { orgId } = req.params;
    if (!scope.success || !z.string().uuid().safeParse(orgId).success) return res.status(400).json({ error: "Pedido inválido." });
    const userId = req.userId!;
    const company = scope.data === "company";
    const allowed = await canUse(userId, orgId, scope.data);
    // Dono/RH acompanha e encerra também os acessos dos líderes: os dados são da empresa.
    if (!allowed) return res.status(403).json({ error: "Você não tem este acesso." });
    const now = new Date();
    const rows = await prisma.mcpGrant.findMany({
      where: {
        organizationId: orgId,
        ...(company ? {} : { userId, scope: "leader" }),
        revokedAt: null,
        accessHash: { not: null },
        OR: [{ refreshExpiresAt: { gt: now } }, { refreshExpiresAt: null, accessExpiresAt: { gt: now } }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const names = await namesOf(rows.map((g) => g.userId));
    return res.json({
      url: mcpUrl(req, scope.data),
      loginReady: !!appBase(),
      grants: rows.map((g) => ({
        id: g.id,
        name: g.name,
        kind: g.kind,
        scope: g.scope,
        canWrite: g.canWrite,
        mine: g.userId === userId,
        ownerName: names.get(g.userId) ?? null,
        createdAt: g.createdAt,
        lastUsedAt: g.lastUsedAt,
        expiresAt: g.kind === "token" ? g.accessExpiresAt : null,
      })),
    });
  }),
);

mcpAccessRouter.post(
  "/:orgId/mcp/tokens",
  safe(async (req, res) => {
    const p = z.object({ scope: scopeSchema, name: z.string().trim().min(1).max(60), canWrite: z.boolean() }).strict().safeParse(req.body);
    const { orgId } = req.params;
    if (!p.success || !z.string().uuid().safeParse(orgId).success) return res.status(400).json({ error: "Dê um nome para o acesso." });
    if (!(await canUse(req.userId!, orgId, p.data.scope))) return res.status(403).json({ error: "Você não tem este acesso." });
    const { token, grant } = await createPersonalToken({ userId: req.userId!, orgId, ...p.data });
    await audit(req.userId!, "token", grant.id, { organizationId: orgId, scope: p.data.scope, canWrite: p.data.canWrite });
    return res.status(201).json({ token });
  }),
);

mcpAccessRouter.delete(
  "/:orgId/mcp/:id",
  safe(async (req, res) => {
    const ids = z.object({ orgId: z.string().uuid(), id: z.string().uuid() }).safeParse(req.params);
    const g = ids.success ? await prisma.mcpGrant.findFirst({ where: { id: ids.data.id, organizationId: ids.data.orgId, revokedAt: null } }) : null;
    if (!g || (g.userId !== req.userId && !(await isOrgExec(req.userId!, g.organizationId)))) {
      return res.status(404).json({ error: "Acesso não encontrado." });
    }
    await prisma.mcpGrant.update({ where: { id: g.id }, data: { revokedAt: new Date() } });
    await audit(req.userId!, "revoke", g.id, { organizationId: g.organizationId, owner: g.userId });
    return res.status(204).end();
  }),
);
