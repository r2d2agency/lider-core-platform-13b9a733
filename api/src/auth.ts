import type { Request, Response, NextFunction } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "./env.js";
import { prisma } from "./prisma.js";

export type JwtPayload = { sub: string; email: string };

export function signToken(payload: JwtPayload): string {
  const options: SignOptions = { expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"] };
  return jwt.sign(payload, env.JWT_SECRET, options);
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
  try {
    const payload = verifyToken(header.slice(7));
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) return res.status(401).json({ error: "Invalid token" });
    req.userId = user.id;
    req.userEmail = user.email;
    touchLastSeen(user.id);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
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