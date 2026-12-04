import { createFileRoute, Link } from "@tanstack/react-router";
import { useCurrentOrg } from "@/lib/use-current-org";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet } from "lucide-react";
import { OrgMapView } from "@/components/org/OrgMapView";

export const Route = createFileRoute("/_authenticated/company/org-chart")({
  component: CompanyOrgChartPage,
});

/** Organograma da empresa com as mesmas visualizações do app do líder. */
function CompanyOrgChartPage() {
  const { current: org } = useCurrentOrg();
  if (!org) return null;

  const importButton = (
    <Button asChild size="sm" variant="outline">
      <Link to="/company/import">
        <FileSpreadsheet className="mr-1 h-3.5 w-3.5" /> Importar planilha
      </Link>
    </Button>
  );

  return (
    <>
      <TenantPageHeader
        eyebrow="Empresa"
        title="Organograma"
        description="Filiais, áreas, equipes e pessoas em árvore, empilhado ou fluxograma. Passe o mouse nas pessoas para ver cargo e equipe; clique nos blocos para abrir o detalhe."
        action={importButton}
      />
      <OrgMapView
        orgId={org.id}
        linkPeople={false}
        emptyText={() => "Nenhuma área cadastrada ainda. Monte a estrutura em Estrutura ou importe uma planilha."}
        emptyAction={importButton}
      />
    </>
  );
}
