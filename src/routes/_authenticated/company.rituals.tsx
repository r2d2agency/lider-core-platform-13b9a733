import { createFileRoute } from "@tanstack/react-router";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Calendar } from "lucide-react";

export const Route = createFileRoute("/_authenticated/company/rituals")({
  component: CompanyRitualsPage,
});

function CompanyRitualsPage() {
  return (
    <>
      <TenantPageHeader
        eyebrow="Empresa"
        title="Ritmos e rituais"
        description="Cadência de 1:1s, reuniões, feedback e reviews da organização."
      />
      <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Gestão de ritmos corporativos. Em breve: agenda de 1:1s, feedbacks e reviews com visão da empresa.
      </div>
    </>
  );
}