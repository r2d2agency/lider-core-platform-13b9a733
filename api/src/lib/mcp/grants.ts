import { createHash } from "node:crypto";
import type { Request } from "express";
import type { McpGrant } from "@prisma/client";
import { env } from "../../env.js";
import { prisma } from "../../prisma.js";
import { getActiveMembership, isOrgExec } from "../org-access.js";
import { hashToken, randomToken, seal, unseal } from "../secret-box.js";
import type { Scope } from "./tool.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ACCESS_MS = 60 * MINUTE;
const REFRESH_MS = 90 * DAY;
export const TOKEN_DAYS = 365;

export const SCOPE_PATH: Record<Scope, string> = { leader: "/mcp/lider", company: "/mcp/empresa" };

/** Endereço público da API. Fora da máquina local, sempre https. */
export function apiBase(req: Request) {
  if (env.PUBLIC_API_URL) return env.PUBLIC_API_URL.replace(/\/$/, "");
  const host = req.get("host") ?? "";
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
}
export const mcpUrl = (req: Request, scope: Scope) => apiBase(req) + SCOPE_PATH[scope];

/** Endereço do app, onde fica a tela de autorização. */
export function appBase(): string | null {
  const v = (env.PUBLIC_APP_URL || env.CORS_ORIGIN).trim().replace(/\/$/, "");
  return /^https?:\/\/[^\s,*]+$/.test(v) ? v : null;
}

export function scopeOfResource(req: Request, resource: string): Scope | null {
  const r = resource.replace(/\/$/, "");
  return (Object.keys(SCOPE_PATH) as Scope[]).find((s) => mcpUrl(req, s) === r) ?? null;
}

/** Conferido ao conceder e a cada chamada: perdeu o papel, perdeu o acesso. */
export async function canUse(userId: string, orgId: string, scope: Scope): Promise<boolean> {
  if (scope === "leader") {
    const m = await getActiveMembership(userId, orgId);
    return !!m && m.role !== "collaborator";
  }
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { kind: true } });
  return org?.kind === "corporate" && (await isOrgExec(userId, orgId));
}

// ---------------------------------------------------------------- clientes

/**
 * Só o Claude (e programas na própria máquina) recebe o código de autorização.
 * Outros endereços entram por MCP_REDIRECT_HOSTS, separados por vírgula.
 */
const REDIRECT_HOSTS = new Set(
  ["claude.ai", "claude.com", ...(process.env.MCP_REDIRECT_HOSTS ?? "").split(",")].map((h) => h.trim().toLowerCase()).filter(Boolean),
);
const isLoopback = (u: URL) => u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);

export function redirectAllowed(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.username || u.password || u.hash) return false;
  return isLoopback(u) || (u.protocol === "https:" && !u.port && REDIRECT_HOSTS.has(u.hostname));
}

type Client = { n: string; r: string[] };
/**
 * O cadastro do cliente vai cifrado no próprio client_id: não há tabela para
 * encher nem registro para limpar.
 */
export const makeClientId = (name: string, redirects: string[]) => seal({ n: name, r: redirects } satisfies Client);
export function readClient(clientId: string): Client | null {
  try {
    const c = unseal<Client>(clientId);
    return typeof c.n === "string" && Array.isArray(c.r) ? c : null;
  } catch {
    return null;
  }
}
/** Em endereço da própria máquina a porta muda a cada sessão (RFC 8252). */
export function redirectMatches(client: Client, uri: string): boolean {
  if (!redirectAllowed(uri)) return false;
  return client.r.some((reg) => {
    if (reg === uri) return true;
    const a = new URL(reg);
    const b = new URL(uri);
    return isLoopback(a) && isLoopback(b) && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  });
}

// ---------------------------------------------------------------- tokens

export async function createCode(d: {
  userId: string;
  orgId: string;
  scope: Scope;
  canWrite: boolean;
  clientId: string;
  clientName: string;
  redirectUri: string;
  challenge: string;
}) {
  const code = randomToken();
  await prisma.mcpGrant.deleteMany({ where: { accessHash: null, codeExpiresAt: { lt: new Date() } } });
  const grant = await prisma.mcpGrant.create({
    data: {
      organizationId: d.orgId,
      userId: d.userId,
      scope: d.scope,
      canWrite: d.canWrite,
      kind: "oauth",
      name: d.clientName,
      codeHash: hashToken(code),
      codeExpiresAt: new Date(Date.now() + 5 * MINUTE),
      codeChallenge: d.challenge,
      clientHash: hashToken(d.clientId),
      redirectUri: d.redirectUri,
    },
  });
  return { code, grant };
}

function newPair() {
  const access = randomToken("lcm_");
  const refresh = randomToken("lcr_");
  const now = Date.now();
  return {
    reply: { access_token: access, token_type: "Bearer", expires_in: ACCESS_MS / 1000, refresh_token: refresh },
    data: {
      accessHash: hashToken(access),
      accessExpiresAt: new Date(now + ACCESS_MS),
      refreshHash: hashToken(refresh),
      refreshExpiresAt: new Date(now + REFRESH_MS),
      refreshedAt: new Date(now),
    },
  };
}

export async function exchangeCode(d: { code: string; clientId: string; redirectUri: string; verifier: string; scope: Scope | null }) {
  const codeHash = hashToken(d.code);
  const g = await prisma.mcpGrant.findUnique({ where: { codeHash } });
  if (!g) return null;
  const good =
    !!g.codeExpiresAt &&
    g.codeExpiresAt > new Date() &&
    g.clientHash === hashToken(d.clientId) &&
    g.redirectUri === d.redirectUri &&
    (!d.scope || d.scope === g.scope) &&
    createHash("sha256").update(d.verifier).digest("base64url") === g.codeChallenge;
  if (!good) {
    // Código usado do jeito errado não vale mais.
    await prisma.mcpGrant.deleteMany({ where: { id: g.id, codeHash } });
    return null;
  }
  const pair = newPair();
  const done = await prisma.mcpGrant.updateMany({
    where: { id: g.id, codeHash, revokedAt: null },
    data: { ...pair.data, codeHash: null, codeExpiresAt: null, codeChallenge: null, redirectUri: null },
  });
  return done.count === 1 ? pair.reply : null;
}

export async function refreshGrant(d: { refresh: string; clientId: string; scope: Scope | null }) {
  const h = hashToken(d.refresh);
  const g = await prisma.mcpGrant.findFirst({ where: { OR: [{ refreshHash: h }, { prevRefreshHash: h }], revokedAt: null } });
  if (!g || g.clientHash !== hashToken(d.clientId) || (d.scope && d.scope !== g.scope)) return null;
  if (!g.refreshExpiresAt || g.refreshExpiresAt < new Date()) return null;
  // Token já trocado: vale por 1 min (resposta perdida). Depois disso é reuso, e o acesso cai.
  if (g.refreshHash !== h && (!g.refreshedAt || Date.now() - g.refreshedAt.getTime() > MINUTE)) {
    await prisma.mcpGrant.update({ where: { id: g.id }, data: { revokedAt: new Date() } });
    return null;
  }
  const pair = newPair();
  const done = await prisma.mcpGrant.updateMany({
    where: { id: g.id, refreshHash: g.refreshHash, revokedAt: null },
    data: { ...pair.data, prevRefreshHash: h },
  });
  return done.count === 1 ? pair.reply : null;
}

export async function createPersonalToken(d: { userId: string; orgId: string; scope: Scope; canWrite: boolean; name: string }) {
  const token = randomToken("lcm_");
  const grant = await prisma.mcpGrant.create({
    data: {
      organizationId: d.orgId,
      userId: d.userId,
      scope: d.scope,
      canWrite: d.canWrite,
      kind: "token",
      name: d.name,
      accessHash: hashToken(token),
      accessExpiresAt: new Date(Date.now() + TOKEN_DAYS * DAY),
    },
  });
  return { token, grant };
}

/** Acesso dono deste token, se ainda vale para este endereço. */
export async function grantOf(req: Request, scope: Scope): Promise<McpGrant | null> {
  const m = /^Bearer (lcm_[\w-]{20,100})$/.exec(req.get("authorization") ?? "");
  if (!m) return null;
  const g = await prisma.mcpGrant.findUnique({ where: { accessHash: hashToken(m[1]) } });
  if (!g || g.revokedAt || g.scope !== scope || !g.accessExpiresAt || g.accessExpiresAt < new Date()) return null;
  if (!g.lastUsedAt || Date.now() - g.lastUsedAt.getTime() > MINUTE) {
    await prisma.mcpGrant.updateMany({ where: { id: g.id }, data: { lastUsedAt: new Date() } });
  }
  return g;
}
