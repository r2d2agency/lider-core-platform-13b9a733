import { useCurrentOrg } from "@/lib/use-current-org";

/** Seletor global de ambiente: espaço pessoal (solo) × organizações corporativas. */
export function OrgSwitcher({ className = "" }: { className?: string }) {
  const { orgs, current, setOrgId } = useCurrentOrg();
  if (orgs.length < 2 || !current) return null;
  return (
    <select
      aria-label="Ambiente ativo"
      value={current.id}
      onChange={(e) => setOrgId(e.target.value)}
      className={`h-9 max-w-full rounded-md border border-input bg-background px-2 text-xs text-foreground ${className}`}
    >
      {orgs.map((org) => (
        <option key={org.id} value={org.id}>
          {org.kind === "personal" ? "Espaço pessoal · " : "Empresa · "}
          {org.name}
        </option>
      ))}
    </select>
  );
}
