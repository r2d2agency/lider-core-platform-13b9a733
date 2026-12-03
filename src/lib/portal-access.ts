import type { Me } from "@/lib/api";

/**
 * Papéis que gerem a empresa no Portal da Empresa. Líderes e colaboradores
 * vinculados à empresa usam o app (/app), nunca o portal.
 */
export const PORTAL_ROLES = ["franchise_owner", "hr_admin"] as const;

type UserLike = Pick<Me, "roles" | "memberships"> | null | undefined;

/** Dono ou RH de pelo menos uma empresa (workspace corporativo). */
export function managesACompany(user: UserLike): boolean {
  return (
    user?.memberships?.some(
      (m) => m.organization.kind === "corporate" && (PORTAL_ROLES as readonly string[]).includes(m.role),
    ) ?? false
  );
}

/**
 * Só colaborador: tem vínculos e todos são de colaborador. O app atual é o do
 * líder; enquanto o app do colaborador não existe, ele vê /colaborador.
 */
export function isOnlyCollaborator(user: UserLike): boolean {
  const ms = user?.memberships ?? [];
  if (user?.roles?.includes("super_admin")) return false;
  return ms.length > 0 && ms.every((m) => m.role === "collaborator");
}

/** Para onde a pessoa vai depois do login. */
export function homeFor(user: UserLike): "/admin" | "/company" | "/app" | "/colaborador" {
  if (user?.roles?.includes("super_admin")) return "/admin";
  if (managesACompany(user)) return "/company";
  if (isOnlyCollaborator(user)) return "/colaborador";
  return "/app";
}
