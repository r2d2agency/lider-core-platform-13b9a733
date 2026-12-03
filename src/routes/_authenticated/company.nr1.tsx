import { createFileRoute } from "@tanstack/react-router";
import { useCurrentOrg } from "@/lib/use-current-org";
import { Nr1Workspace, parseNr1Tab } from "@/components/nr1/Nr1Workspace";

type Search = { aba?: string; caso?: string };

export const Route = createFileRoute("/_authenticated/company/nr1")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    aba: typeof s.aba === "string" ? s.aba : undefined,
    caso: typeof s.caso === "string" ? s.caso : undefined,
  }),
  component: CompanyNr1,
  head: () => ({ meta: [{ title: "NR-1 · Portal da Empresa" }] }),
});

/** Central NR-1 no Portal da Empresa (dono e RH são coordenadores natos). */
function CompanyNr1() {
  const { orgId, current } = useCurrentOrg();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  if (!orgId) return null;
  return (
    <Nr1Workspace
      orgId={orgId}
      orgName={current?.name ?? "A empresa"}
      tab={parseNr1Tab(search.aba)}
      caseId={search.caso}
      onNavigate={(aba, caso) => navigate({ search: { aba, caso }, replace: aba === parseNr1Tab(search.aba) })}
    />
  );
}
