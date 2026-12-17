import { createFileRoute } from "@tanstack/react-router";
import { SectionHeader } from "@/components/ui/metric-card";
import { ClaudeAccess } from "@/components/integrations/ClaudeAccess";
import { ConnectionsView } from "@/components/integrations/ConnectionsView";
import { useCurrentOrg } from "@/lib/use-current-org";

export const Route = createFileRoute("/_authenticated/app/connections")({
  ssr: false,
  component: LeaderConnectionsPage,
  head: () => ({ meta: [{ title: "Conexões · Líder C.O.R.E." }] }),
});

function LeaderConnectionsPage() {
  const { orgId } = useCurrentOrg();
  if (!orgId) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <SectionHeader
        eyebrow="Conta"
        title="Conexões"
        description="Ligue o LíderCORE ao Claude e à ferramenta de tarefas que o time já usa."
      />
      <ClaudeAccess orgId={orgId} scope="leader" />
      <ConnectionsView orgId={orgId} scope="leader" />
    </div>
  );
}
