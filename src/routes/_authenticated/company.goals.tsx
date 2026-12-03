import { createFileRoute } from "@tanstack/react-router";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Target } from "lucide-react";

export const Route = createFileRoute("/_authenticated/company/goals")({
  component: CompanyGoalsPage,
});

function CompanyGoalsPage() {
  return (
    <>
      <TenantPageHeader
        eyebrow="Empresa"
        title="Metas corporativas"
        description="Objetivos da organização, cascata para áreas, equipes e líderes."
      />
      <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Gestão de metas corporativas da empresa. Em breve: criação de metas, cascata por área/equipe/líder e acompanhamento de progresso.
      </div>
    </>
  );
}