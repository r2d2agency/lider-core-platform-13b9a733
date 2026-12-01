import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/registration-requests")({ component: Page });

type Plan = { id: string; name: string; slug: string; target: string; active: boolean; features: string[] };
type Req = { id: string; type: string; status: string; name: string; email: string; phone?: string; whatsapp?: string; cnpj?: string; createdAt: string };

function Page() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["reg-reqs"], queryFn: () => api<Req[]>("/admin/registration-requests") });
  const plans = useQuery({ queryKey: ["admin", "plans"], queryFn: () => api<Plan[]>("/admin/plans") });
  const [selectedPlan, setSelectedPlan] = useState<Record<string, string>>({});
  const [includeNr1, setIncludeNr1] = useState<Record<string, boolean>>({});
  const approve = useMutation({
    mutationFn: ({ id, planId, nr1 }: { id: string; planId: string; nr1: boolean }) =>
      api(`/admin/registration-requests/${id}/approve`, { method: "POST", body: { planId, includeNr1: nr1 } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["reg-reqs"] }); toast.success("Aprovado e ambiente liberado"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reject = useMutation({ mutationFn: (id: string) => api(`/admin/registration-requests/${id}/reject`, { method: "POST" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reg-reqs"] }); toast.success("Rejeitado"); } });

  return (
    <>
      <AdminPageHeader
        title="Solicitações de Cadastro"
        description="Aprove ou rejeite solicitações vindas da landing page. Ao aprovar, o usuário e o ambiente (empresa ou líder solo) são criados."
      />
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando solicitações...</p>}
      {q.isError && <p className="text-sm text-destructive">Não foi possível carregar as solicitações.</p>}
      <div className="space-y-3">
        {q.data?.length === 0 && (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma solicitação por enquanto.</p>
        )}
        {q.data?.map((r) => (
          <div key={r.id} className="rounded-xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-medium">
                {r.name}{" "}
                <span className="text-xs text-muted-foreground">({r.type === "corporate" ? "empresa" : "líder solo"})</span>
              </div>
              <div className="text-sm text-muted-foreground">
                {r.email}{r.cnpj ? ` · CNPJ ${r.cnpj}` : ""}{r.whatsapp ? ` · WhatsApp ${r.whatsapp}` : ""}
              </div>
              <div className="text-xs text-muted-foreground">
                Solicitado em {new Date(r.createdAt).toLocaleString("pt-BR")} · status: {r.status}
              </div>
            </div>
            {r.status === "pending" && (
              <div className="flex flex-col gap-2 sm:w-80">
                <select
                  value={selectedPlan[r.id] ?? ""}
                  onChange={(e) => setSelectedPlan((s) => ({ ...s, [r.id]: e.target.value }))}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  aria-label="Plano da organização"
                >
                  <option value="">Selecione o plano...</option>
                  {plans.data?.filter((p) => p.active).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.target === "individual" ? "solo" : "empresa"})</option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={includeNr1[r.id] ?? false}
                    onChange={(e) => setIncludeNr1((s) => ({ ...s, [r.id]: e.target.checked }))}
                  />
                  Incluir NR-1 (add-on)
                </label>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={approve.isPending || !selectedPlan[r.id]}
                    onClick={() => approve.mutate({ id: r.id, planId: selectedPlan[r.id], nr1: includeNr1[r.id] ?? false })}
                  >
                    Aprovar
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => reject.mutate(r.id)} disabled={reject.isPending}>Rejeitar</Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}