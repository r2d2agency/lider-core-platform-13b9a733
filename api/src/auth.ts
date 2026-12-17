import type { Request, Response, NextFunction } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "./env.js";
import { prisma } from "./prisma.js";

/**
 * `sv` é o número da sessão (User.sessionVersion); tokens de antes dele valem 0.
 * `internal` marca a chamada da própria API às suas rotas (MCP), que já conferiu
 * o acesso da pessoa e dura 1 minuto.
 */
export type JwtPayload = { sub: string; email: string; sv?: number; internal?: true };

export function signToken(payload: JwtPayload): string {
  const options: SignOptions = { expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"] };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function signInternalToken(userId: string): string {
  return jwt.sign({ sub: userId, email: "", internal: true } satisfies JwtPayload, env.JWT_SECRET, { expiresIn: "1m" });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      userEmail?: string;
    }
  }
}

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

/**
 * Registra o último acesso do usuário sem bloquear a requisição. Grava no
 * máximo uma vez a cada 5 min por usuário (o filtro fica no próprio UPDATE).
 */
function touchLastSeen(userId: string) {
  const now = new Date();
  prisma.profile
    .updateMany({
      where: {
        id: userId,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(now.getTime() - LAST_SEEN_THROTTLE_MS) } }],
      },
      data: { lastSeenAt: now },
    })
    .catch(() => null);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing authorization header" });
  }
  let payload: JwtPayload;
  try {
    payload = verifyToken(header.slice(7));
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, sessionVersion: true },
    });
    if (!user) return res.status(401).json({ error: "Invalid token" });
    if (!payload.internal && (payload.sv ?? 0) !== user.sessionVersion) {
      return res.status(401).json({ error: "Sua sessão foi encerrada. Entre de novo." });
    }
    req.userId = user.id;
    req.userEmail = user.email;
  } catch (err) {
    // Banco fora do ar não é sessão inválida: com 401 o app sairia da conta.
    console.error("[auth] falha ao conferir a sessão", err);
    return res.status(503).json({ error: "Serviço indisponível no momento. Tente de novo em instantes." });
  }
  touchLastSeen(req.userId!);
  next();
}

export function requireRoles(...roles: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.userId) return res.status(401).json({ error: "Unauthorized" });
    const has = await prisma.userRole.findFirst({
      where: { userId: req.userId, role: { in: roles as never } },
    });
    if (!has) return res.status(403).json({ error: "Forbidden" });
    next();
  };
}