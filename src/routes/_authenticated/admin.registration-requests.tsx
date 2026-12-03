import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, KeyRound, Pencil, User } from "lucide-react";
import { api } from "@/lib/api";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated/admin/registration-requests")({ component: Page });

type Plan = { id: string; name: string; slug: string; target: string; active: boolean; features: string[] };
type Req = {
  id: string;
  type: "corporate" | "solo";
  status: "pending" | "approved" | "rejected";
  name: string;
  contactName: string | null;
  email: string;
  phone?: string | null;
  whatsapp?: string | null;
  cnpj?: string | null;
  notes?: string | null;
  planId?: string | null;
  hasPassword: boolean;
  plan?: { id: string; name: string; target: string } | null;
  createdAt: string;
  reviewedAt?: string | null;
};

type EditForm = {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  whatsapp: string;
  cnpj: string;
  password: string;
};

const STATUS_LABEL: Record<Req["status"], { label: string; cls: string }> = {
  pending: { label: "Pendente", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  approved: { label: "Aprovada", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  rejected: { label: "Rejeitada", cls: "bg-secondary text-muted-foreground" },
};

function Page() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["reg-reqs"], queryFn: () => api<Req[]>("/admin/registration-requests") });
  const plans = useQuery({ queryKey: ["admin", "plans"], queryFn: () => api<Plan[]>("/admin/plans") });
  const [selectedPlan, setSelectedPlan] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Req["status"] | "all">("pending");
  const [editing, setEditing] = useState<Req | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);

  const list = useMemo(() => (q.data ?? []).filter((r) => filter === "all" || r.status === filter), [q.data, filter]);
  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0 };
    for (const r of q.data ?? []) c[r.status] += 1;
    return c;
  }, [q.data]);

  const approve = useMutation({
    mutationFn: ({ id, planId }: { id: string; planId?: string }) =>
      api<{ login: string }>(`/admin/registration-requests/${id}/approve`, { method: "POST", body: { planId: planId || undefined } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["reg-reqs"] });
      qc.invalidateQueries({ queryKey: ["admin", "orgs"] });
      toast.success(`Aprovado. Login liberado para ${r.login}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const reject = useMutation({
    mutationFn: (id: string) => api(`/admin/registration-requests/${id}/reject`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reg-reqs"] });
      toast.success("Rejeitado");
    },
  });
  const save = useMutation({
    mutationFn: () => {
      const f = form!;
      return api(`/admin/registration-requests/${editing!.id}`, {
        method: "PATCH",
        body: {
          name: f.name.trim(),
          contactName: f.contactName.trim() || null,
          email: f.email.trim(),
          phone: f.phone.trim() || null,
          whatsapp: f.whatsapp.trim() || null,
          cnpj: f.cnpj.trim() || null,
          ...(f.password ? { password: f.password } : {}),
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reg-reqs"] });
      toast.success("Solicitação atualizada");
      setEditing(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openEdit = (r: Req) => {
    setEditing(r);
    setForm({
      name: r.name,
      contactName: r.contactName ?? "",
      email: r.email,
      phone: r.phone ?? "",
      whatsapp: r.whatsapp ?? "",
      cnpj: r.cnpj ?? "",
      password: "",
    });
  };

  return (
    <>
      <AdminPageHeader
        title="Solicitações de Cadastro"
        description="Cadastros vindos da landing page. O e-mail do responsável é o login e a senha é a que ele cadastrou. Corrija os dados ou defina outra senha antes de aprovar."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {(["pending", "approved", "rejected", "all"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={`rounded-full border px-3 py-1.5 text-xs ${filter === s ? "border-foreground/30 bg-secondary" : "border-border text-muted-foreground"}`}
          >
            {s === "all" ? `Todas (${q.data?.length ?? 0})` : `${STATUS_LABEL[s].label} (${counts[s]})`}
          </button>
        ))}
      </div>

      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando solicitações...</p>}
      {q.isError && <p className="text-sm text-destructive">Não foi possível carregar as solicitações.</p>}
      <div className="space-y-3">
        {q.data && list.length === 0 && (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma solicitação aqui.</p>
        )}
        {list.map((r) => (
          <div key={r.id} className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                {r.type === "corporate" ? <Building2 className="h-4 w-4 text-muted-foreground" /> : <User className="h-4 w-4 text-muted-foreground" />}
                {r.name}
                <span className="text-xs font-normal text-muted-foreground">({r.type === "corporate" ? "empresa" : "líder solo"})</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_LABEL[r.status].cls}`}>{STATUS_LABEL[r.status].label}</span>
              </div>
              <div className="text-sm">
                <span className="text-muted-foreground">Responsável:</span> {r.contactName ?? (r.type === "solo" ? r.name : "—")}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <KeyRound className="h-3.5 w-3.5" /> Login: <span className="text-foreground">{r.email}</span>
                </span>
                <span>{r.hasPassword ? "Senha cadastrada" : "Sem senha — defina antes de aprovar"}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {[r.cnpj && `CNPJ ${r.cnpj}`, r.phone && `Tel ${r.phone}`, r.whatsapp && `WhatsApp ${r.whatsapp}`].filter(Boolean).join(" · ")}
              </div>
              <div className="text-xs text-muted-foreground">Solicitado em {new Date(r.createdAt).toLocaleString("pt-BR")}</div>
            </div>
            {r.status === "pending" && (
              <div className="flex flex-col gap-2 sm:w-80">
                {r.plan ? (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                    Plano solicitado: <span className="font-medium">{r.plan.name}</span>
                  </div>
                ) : (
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
                )}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={approve.isPending || !r.hasPassword || (!r.planId && !selectedPlan[r.id])}
                    onClick={() => approve.mutate({ id: r.id, planId: selectedPlan[r.id] || r.planId || undefined })}
                  >
                    Aprovar
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEdit(r)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => reject.mutate(r.id)} disabled={reject.isPending}>Rejeitar</Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <Sheet open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Editar solicitação</SheetTitle>
            <SheetDescription>O e-mail é o login do responsável. Deixe a senha em branco para manter a cadastrada.</SheetDescription>
          </SheetHeader>
          {form && editing && (
            <div className="mt-6 space-y-3">
              <div><Label>{editing.type === "corporate" ? "Nome da empresa" : "Nome"}</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              {editing.type === "corporate" && (
                <>
                  <div><Label>Nome do responsável</Label><Input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></div>
                  <div><Label>CNPJ</Label><Input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} /></div>
                </>
              )}
              <div><Label>E-mail (login)</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Telefone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
                <div><Label>WhatsApp</Label><Input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} /></div>
              </div>
              <div>
                <Label>Nova senha (opcional)</Label>
                <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mínimo 8 caracteres" />
              </div>
            </div>
          )}
          <SheetFooter className="mt-6">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button
              onClick={() => save.mutate()}
              disabled={save.isPending || !form?.name.trim() || !form?.email.trim() || (!!form?.password && form.password.length < 8)}
            >
              {save.isPending ? "Salvando…" : "Salvar"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
