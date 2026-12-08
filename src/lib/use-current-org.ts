import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "./auth-context";

const KEY = "lider_core_current_org";

export type CurrentOrg = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  kind?: "personal" | "corporate";
  leadersAddMembers?: boolean;
  status?: string;
  employeeCount?: number | null;
  leaderCount?: number | null;
  licenseCount?: number | null;
};

/**
 * Organização ativa do usuário. Mantém a seleção em localStorage, mas
 * prioriza o espaço pessoal quando há mais de um ambiente e nada foi
 * escolhido explicitamente (solo × corporação são organizations distintas).
 */
export function useCurrentOrg() {
  const { user } = useAuth();
  const orgs = useMemo<CurrentOrg[]>(
    () => user?.memberships?.map((m) => m.organization) ?? [],
    [user],
  );
  const [orgId, setOrgIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      return null;
    }
  });

  const remember = useCallback((id: string | null) => {
    setOrgIdState(id);
    try {
      if (id) window.localStorage.setItem(KEY, id);
      else window.localStorage.removeItem(KEY);
    } catch {
      // localStorage pode estar bloqueado; a seleção ainda vale nesta sessão.
    }
  }, []);

  useEffect(() => {
    if (!orgs.length) {
      if (orgId) remember(null);
      return;
    }
    if (orgId && orgs.some((o) => o.id === orgId)) return;
    const personal = orgs.find((o) => o.kind === "personal") ?? orgs[0];
    remember(personal.id);
  }, [orgs, orgId, remember]);

  const current = orgs.find((o) => o.id === orgId) ?? orgs[0] ?? null;
  return {
    orgId: current?.id ?? null,
    current,
    orgs,
    setOrgId: remember,
    isPersonal: current?.kind === "personal",
    /** Líder pode incluir liderados: espaço pessoal ou produto Líder para Líder. */
    canAddMembers: current?.kind === "personal" || !!current?.leadersAddMembers,
  };
}
