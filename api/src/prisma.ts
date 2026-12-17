import { Prisma, PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "production" ? ["error"] : ["error", "warn"],
  // Só sai quando pedido pelo nome num select (login e troca de senha). Assim
  // nenhuma rota devolve isso por engano ao incluir o usuário ou a empresa.
  omit: {
    user: { passwordHash: true, sessionVersion: true },
    organization: { calendarToken: true },
  },
});

/**
 * O que uma pessoa pode ver de outra. Use nas respostas no lugar de
 * `include: { user: { include: { profile: true } } }`, que leva CPF e telefone.
 */
export const publicUser = {
  id: true,
  email: true,
  profile: { select: { fullName: true, avatarUrl: true, jobTitle: true } },
} satisfies Prisma.UserSelect;