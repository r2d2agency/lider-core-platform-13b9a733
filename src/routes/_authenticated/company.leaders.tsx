import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Plus, Search, ShieldCheck, UserX } from "lucide-react";
import { useCurrentOrg } from "@/lib/use-current-org";
import { useCanManageCompany } from "@/lib/company-profile";
import { api } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/company/leaders")({
  component: LeadersPage,
  head: () => ({ meta: [{ title: "Líderes e acessos · Portal da Empresa" }] }),
});

type Leader = {
  id: string;
  role: string;
  createdAt: string;
  user: { id: string; email: string; profile: { fullName: string | null; jobTitle: string | null } | null };
  branch: { name: string } | null;
  area: { name: string } | null;
  team: { name: string } | null;
};

type Overview = {
  areas: Array<{ id: string; name: string; branchId: string | null; active: boolean }>;
  teams: Array<{ id: string; name: string; areaId: string; active: boolean }>;
};

const NONE = "__none__";
const EMPTY_FORM = { email: "", fullName: "", password: "", areaId: NONE, teamId: NONE };

function LeadersPage() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const qc = useQueryClient();
  const canManage = useCanManageCompany();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [search, setSearch] = useState("");
  const [revoking, setRevoking] = useState<Leader | null>(null);

  const q = useQuery({
    queryKey: ["company", "leaders", orgId],
    queryFn: () => api<Leader[]>(`/companies/${orgId}/leaders`),
    enabled: !!orgId,
  });
  const overview = useQuery({
    queryKey: ["company", "org-chart", orgId],
    queryFn: () => api<Overview>(`/companies/${orgId}/admin/overview`),
    enabled: !!orgId && open,
  });

  const areas = (overview.data?.areas ?? []).filter((a) => a.active);
  const teams = (overview.data?.teams ?? []).filter((t) => t.active && t.areaId === form.areaId);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (q.data ?? []).filter(
      (l) =>
        !needle ||
        (l.user.profile?.fullName ?? "").toLowerCase().includes(needle) ||
        l.user.email.toLowerCase().includes(needle) ||
        (l.area?.name ?? "").toLowerCase().includes(needle) ||
        (l.team?.name ?? "").toLowerCase().includes(needle),
    );
  }, [q.data, search]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["company", "leaders", orgId] });
    qc.invalidateQueries({ queryKey: ["company", "kpis", orgId] });
    qc.invalidateQueries({ queryKey: ["company", "detail", orgId] });
    qc.invalidateQueries({ queryKey: ["company", "org-chart", orgId] });
  };

  const grant = useMutation({
    mutationFn: async () => {
      const membership = await api<{ userId: string }>(`/companies/${orgId}/members`, {
        method: "POST",
        body: {
          email: form.email.trim(),
          fullName: form.fullName.trim() || undefined,
          password: form.password || undefined,
          role: "leader",
        },
      });
      if (form.areaId !== NONE) {
        const area = areas.find((a) => a.id === form.areaId);
        await api(`/companies/${orgId}/members/${membership.userId}/assignment`, {
          method: "POST",
          body: {
            areaId: form.areaId,
            teamId: form.teamId !== NONE ? form.teamId : null,
            branchId: area?.branchId ?? null,
          },
        });
      }
    },
    onSuccess: () => {
      toast.success("Acesso ao app liberado para o líder");
      refresh();
      setOpen(false);
      setForm(EMPTY_FORM);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: (userId: string) => api(`/companies/${orgId}/members/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Acesso revogado. O histórico do líder fica preservado na empresa.");
      setRevoking(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!org) return null;

  return (
    <>
      <TenantPageHeader
        eyebrow="Pessoas"
        title="Líderes e acessos"
        description="Libere o acesso ao app para os líderes de cada setor. Cada líder recebe no app a estrutura, a cultura e as metas da empresa."
        action={
          canManage ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <KeyRound className="mr-1 h-3.5 w-3.5" /> Liberar acesso
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, e-mail, área ou equipe" />
        </div>
        <span className="text-xs text-muted-foreground">{q.data?.length ?? 0} líder(es) com acesso</span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {filtered.map((l) => (
          <div key={l.id} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{l.user.profile?.fullName ?? l.user.email}</div>
                <div className="truncate text-xs text-muted-foreground">{l.user.email}</div>
                {l.user.profile?.jobTitle && <div className="mt-1 text-xs">{l.user.profile.jobTitle}</div>}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> App liberado
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1 text-[10px] text-muted-foreground">
              {l.branch && <span className="rounded bg-secondary px-1.5 py-0.5">Filial: {l.branch.name}</span>}
              {l.area && <span className="rounded bg-secondary px-1.5 py-0.5">Área: {l.area.name}</span>}
              {l.team && <span className="rounded bg-secondary px-1.5 py-0.5">Equipe: {l.team.name}</span>}
              {!l.area && !l.team && (
                <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
                  Sem setor — vincule em Estrutura
                </span>
              )}
            </div>
            {canManage && (
              <div className="mt-3 flex justify-end">
                <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setRevoking(l)}>
                  <UserX className="mr-1 h-3.5 w-3.5" /> Revogar acesso
                </Button>
              </div>
            )}
          </div>
        ))}
        {q.data && filtered.length === 0 && (
          <div className="col-span-2 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            {q.data.length === 0 ? "Nenhum líder com acesso ainda." : "Nenhum líder encontrado."}
          </div>
        )}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader><SheetTitle>Liberar acesso ao app</SheetTitle></SheetHeader>
          <p className="mt-2 text-xs text-muted-foreground">
            Se o e-mail já tiver conta, basta informar o e-mail. Para uma pessoa nova, informe nome e senha inicial.
          </p>
          <div className="mt-6 space-y-3">
            <div><Label>E-mail</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label>Nome (novo usuário)</Label><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
            <div><Label>Senha inicial (novo usuário)</Label><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mínimo 8 caracteres" /></div>
            <div>
              <Label>Setor / área</Label>
              <Select value={form.areaId} onValueChange={(v) => setForm({ ...form, areaId: v, teamId: NONE })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Vincular depois</SelectItem>
                  {areas.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {form.areaId !== NONE && (
              <div>
                <Label>Equipe</Label>
                <Select value={form.teamId} onValueChange={(v) => setForm({ ...form, teamId: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Toda a área</SelectItem>
                    {teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            {areas.length === 0 && !overview.isLoading && (
              <p className="text-xs text-muted-foreground">Nenhuma área cadastrada. Crie as áreas em Estrutura para vincular o líder.</p>
            )}
            <Button className="w-full" onClick={() => grant.mutate()} disabled={!form.email.trim() || grant.isPending}>
              <Plus className="mr-1 h-4 w-4" /> {grant.isPending ? "Liberando…" : "Liberar acesso"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!revoking} onOpenChange={(v) => !v && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar acesso de {revoking?.user.profile?.fullName ?? revoking?.user.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              O líder deixa de acessar o app pela empresa. O histórico (PDIs, 1:1s, avaliações) continua arquivado na empresa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => revoking && revoke.mutate(revoking.user.id)}>Revogar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
