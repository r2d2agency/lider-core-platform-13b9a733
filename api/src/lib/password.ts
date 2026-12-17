import bcrypt from "bcryptjs";
import { prisma } from "../prisma.js";

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);

/**
 * Troca a senha e encerra tudo o que estava aberto com a anterior: as sessões
 * (o número da sessão muda e os tokens antigos deixam de valer) e os acessos do
 * Claude. Toda troca de senha passa por aqui. Devolve o número novo.
 */
export async function changePassword(userId: string, plain: string): Promise<number> {
  const passwordHash = await hashPassword(plain);
  const now = new Date();
  const [user] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    }),
    prisma.mcpGrant.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
    prisma.passwordResetCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }),
  ]);
  return user.sessionVersion;
}
