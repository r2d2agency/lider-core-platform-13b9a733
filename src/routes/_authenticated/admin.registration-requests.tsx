import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/registration-requests")({ component: Page });

type Req = { id: string; type: string; status: string; name: string; email: string; phone?: string; whatsapp?: string; cnpj?: string; createdAt: string };

function Page() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["reg-reqs"], queryFn: () => api<Req[]>("/admin/registration-requests") });
  const approve = useMutation({ mutationFn: (id: string) => api(`/admin/registration-requests/${id}/approve`, { method: "POST" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reg-reqs"] }); toast.success("Aprovado"); } });
  const reject = useMutation({ mutationFn: (id: string) => api(`/admin/registration-requests/${id}/reject`, { method: "POST" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reg-reqs"] }); toast.success("Rejeitado"); } });

  return (
    <>
      <AdminPageHeader title="Solicitações de Cadastro" description="Aprove ou rejeite solicitações vindas da landing page." />
      <div className="space-y-3">
        {q.data?.map((r) => (
          <div key={r.id} className="rounded-xl border p-4 flex items-center justify-between">
            <div>
              <div className="font-medium">{r.name} <span className="text-xs text-muted-foreground">({r.type})</span></div>
              <div className="text-sm text-muted-foreground">{r.email} · {r.status}</div>
            </div>
            {r.status === "pending" && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => approve.mutate(r.id)}>Aprovar</Button>
                <Button size="sm" variant="outline" onClick={() => reject.mutate(r.id)}>Rejeitar</Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}