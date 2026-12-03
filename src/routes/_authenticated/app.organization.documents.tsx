import { createFileRoute } from "@tanstack/react-router";
import { useCurrentOrg } from "@/lib/use-current-org";
import { DocumentLibrary } from "@/components/documents/DocumentLibrary";

export const Route = createFileRoute("/_authenticated/app/organization/documents")({
  component: DocumentsPage,
});

/**
 * Base documental do líder: consulta a central da empresa e os arquivos das
 * áreas dele, sobe arquivos na própria área e guarda os seus. Tudo o que está
 * aqui também serve de conhecimento para a IA Coach.
 */
function DocumentsPage() {
  const { orgId } = useCurrentOrg();
  if (!orgId) return null;
  return <DocumentLibrary orgId={orgId} />;
}
