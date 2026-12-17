import { createFileRoute } from "@tanstack/react-router";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { ConnectionsView } from "@/components/integrations/ConnectionsView";
import { useCurrentOrg } from "@/lib/use-current-org";

export const Route = createFileRoute("/_authenticated/company/connections")({
  ssr: false,
  component: CompanyConnectionsPage,
  head: () => ({ meta: [{ title: "Conexões · Portal da Empresa" }] }),
});

function CompanyConnectionsPage() {
  const { orgId } = useCurrentOrg();
  if (!orgId) return null;
  return (
    <>
      <TenantPageHeader
        eyebrow="Conta"
        title="Conexões"
        description="Leve as delegações dos líderes para a ferramenta de tarefas que a empresa já usa. O andamento volta para cá."
      />
      <ConnectionsView orgId={orgId} scope="company" />
    </>
  );
}
