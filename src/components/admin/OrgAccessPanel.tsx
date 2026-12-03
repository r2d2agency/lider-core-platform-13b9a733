import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Plus, Trash2, UserPlus } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Access = {
  id: string;
  role: string;
  createdAt: string;
  user: {
    id: string;
    email: string;
    createdAt: string;
    profile: { fullName: string | null; lastLoginAt: string | null; lastSeenAt: string | null } | null;
  };
};

const ROLES: Array<{ value: string; label: string }> = [
  { value: "franchise_owner", label: "Dono" },
  { value: "hr_admin", label: "RH / Admin" },
  { value: "leader", label: "Líder" },
  { value: "collaborator", label: "Colaborador" },
];
const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r;

const EMPTY = { email: "", fullName: "", password: "", role: "franchise_owner" };

/**
 * Gestão de acessos de uma empresa pelo admin da plataforma: vincular uma
 * conta existente ou criar um usuário (e-mail = login) como dono/RH,
 * trocar papel, redefinir senha e remover acesso.
 */
export function OrgAccessPanel({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const q = useQuery({
    queryKey: ["admin", "org-access", orgId],
    queryFn: () => api<Access[]>(`/admin/organizations/${orgId}/access`),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "org-access", orgId] });
    qc.invalidateQueries({ queryKey: ["admin", "orgs"] });
  };

  const grant = useMutation({
    mutationFn: () =>
      api<{ created: boolean; login: string }>(`/admin/organizations/${orgId}/access`, {
        method: "POST",
        body: {
          email: form.email.trim(),
          fullName: form.fullName.trim() || undefined,
          password: form.password || undefined,
          role: form.role,
        },
      }),
    onSuccess: (r) => {
      toast.success(r.created ? `Usuário criado. Login: ${r.login}` : `Conta existente vinculada: ${r.login}`);
      setForm(EMPTY);
      setAdding(false);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: { role?: string; password?: string } }) =>
      api(`/admin/organizations/${orgId}/access/${userId}`, { method: "PATCH", body }),
    onSuccess: (_d, v) => {
      toast.success(v.body.password ? "Senha redefinida" : "Papel atualizado");
      setResetFor(null);
      setNewPassword("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => api(`/admin/organizations/${orgId}/access/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Acesso removido (histórico preservado)");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const owners = (q.data ?? []).filter((a) => a.role === "franchise_owner").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium">Acessos da empresa</div>
          <div className="text-xs text-muted-foreground">O e-mail é o usuário de login. {owners === 0 && "Esta empresa ainda não tem dono."}</div>
        </div>
        {!adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus className="mr-1 h-3.5 w-3.5" /> Vincular / criar usuário
          </Button>
        )}
      </div>

      {adding && (
        <div className="space-y-3 rounded-xl border border-border bg-secondary/30 p-4">
          <div>
            <Label>E-mail (login)</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Nome</Label>
              <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Só para usuário novo" />
            </div>
            <div>
              <Label>Senha</Label>
              <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Só para usuário novo" />
            </div>
          </div>
          <div>
            <Label>Papel na empresa</Label>
            <select
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <p className="text-xs text-muted-foreground">
            Se o e-mail já tiver conta, ela é vinculada com o papel escolhido e a senha atual é mantida. Para um usuário novo, informe nome e senha (mínimo 8 caracteres).
          </p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setAdding(false); setForm(EMPTY); }}>Cancelar</Button>
            <Button
              size="sm"
              onClick={() => grant.mutate()}
              disabled={grant.isPending || !form.email.trim() || (!!form.password && form.password.length < 8)}
            >
              <Plus className="mr-1 h-3.5 w-3.5" /> {grant.isPending ? "Salvando…" : "Salvar acesso"}
            </Button>
          </div>
        </div>
      )}

      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando acessos…</p>}
      <div className="divide-y divide-border rounded-xl border border-border">
        {(q.data ?? []).map((a) => {
          const seen = a.user.profile?.lastSeenAt ?? a.user.profile?.lastLoginAt;
          return (
            <div key={a.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{a.user.profile?.fullName ?? a.user.email}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {a.user.email} · último acesso: {seen ? new Date(seen).toLocaleString("pt-BR") : "nunca"}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <select
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    value={a.role}
                    onChange={(e) => update.mutate({ userId: a.user.id, body: { role: e.target.value } })}
                    aria-label="Papel"
                  >
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="Redefinir senha" onClick={() => { setResetFor(resetFor === a.user.id ? null : a.user.id); setNewPassword(""); }}>
                    <KeyRound className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    title="Remover acesso"
                    onClick={() => {
                      if (confirm(`Remover o acesso de ${a.user.email} (${roleLabel(a.role)}) a esta empresa?`)) remove.mutate(a.user.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {resetFor === a.user.id && (
                <div className="flex items-center gap-2">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nova senha (mínimo 8)"
                    className="h-8"
                  />
                  <Button
                    size="sm"
                    disabled={newPassword.length < 8 || update.isPending}
                    onClick={() => update.mutate({ userId: a.user.id, body: { password: newPassword } })}
                  >
                    Salvar
                  </Button>
                </div>
              )}
            </div>
          );
        })}
        {q.data && q.data.length === 0 && (
          <p className="p-4 text-center text-sm text-muted-foreground">Nenhum acesso vinculado ainda.</p>
        )}
      </div>
    </div>
  );
}
