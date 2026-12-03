import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type ScopeArea = {
  id: string;
  name: string;
  description?: string | null;
  mission: string | null;
  objective: string | null;
  kpis: string[];
  purpose: string | null;
  deliverables: string[];
  contextMd: string | null;
  branch?: { id: string; name: string } | null;
  _count?: { memberships: number; teams?: number };
};

export type ScopeRole = {
  id: string;
  title: string;
  mission: string | null;
  isLeader: boolean;
  responsibilities: string[];
  deliverables: string[];
  competencies: string[];
  relationships: string[];
  contextMd: string | null;
  tags: string[];
  _count: { assignments: number };
};

export type StructureScope = { canManage: boolean; areas: ScopeArea[]; roles: ScopeRole[] };

export const structureScopeKey = (orgId: string | null | undefined) => ["org", "structure-scope", orgId] as const;

/**
 * Áreas e cargos que o usuário enxerga no app do líder.
 * Em empresa, o líder só vê os do setor dele e não edita (canManage = false);
 * dono/RH e espaço pessoal veem e gerenciam tudo.
 */
export function useStructureScope(orgId: string | null | undefined) {
  return useQuery({
    queryKey: structureScopeKey(orgId),
    queryFn: () => api<StructureScope>(`/organization/${orgId}/structure-scope`),
    enabled: !!orgId,
  });
}
