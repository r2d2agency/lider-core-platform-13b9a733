import { createFileRoute } from "@tanstack/react-router";
import { useCurrentOrg } from "@/lib/use-current-org";
import { useAuth } from "@/lib/auth-context";
import { Nr1Workspace, parseNr1Tab } from "@/components/nr1/Nr1Workspace";

type Search = { aba?: string; caso?: string };

export const Route = createFileRoute("/_authenticated/app/comite-nr1")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    aba: typeof s.aba === "string" ? s.aba : undefined,
    caso: typeof s.caso === "string" ? s.caso : undefined,
  }),
  component: AppCommitteeNr1,
  head: () => ({ meta: [{ title: "Comitê NR-1 · LíderCore" }] }),
});

/** Central NR-1 no app, para gerentes e líderes que fazem parte do comitê. */
function AppCommitteeNr1() {
  const { current, orgs } = useCurrentOrg();
  const { user } = useAuth();
  // O comitê é da empresa: se o líder está no espaço pessoal, usamos a empresa dele.
  const corporate =
    current?.kind === "corporate"
      ? current
      : orgs.find((o) => o.id === user?.memberships?.find((m) => m.organization.kind === "corporate")?.organization.id) ??
        orgs.find((o) => o.kind === "corporate");
  const orgId = corporate?.id;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  if (!orgId) return null;
  return (
    <Nr1Workspace
      orgId={orgId}
      orgName={corporate?.name ?? "A empresa"}
      tab={parseNr1Tab(search.aba)}
      caseId={search.caso}
      onNavigate={(aba, caso) => navigate({ search: { aba, caso }, replace: aba === parseNr1Tab(search.aba) })}
    />
  );
}
