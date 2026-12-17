import { createFileRoute } from "@tanstack/react-router";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { ClaudeAccess } from "@/components/integrations/ClaudeAccess";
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
        description="Ligue o LíderCORE ao Claude e à ferramenta de tarefas que a empresa já usa."
      />
      <div className="space-y-8">
        <ClaudeAccess orgId={orgId} scope="company" />
        <ConnectionsView orgId={orgId} scope="company" />
      </div>
    </>
  );
}
