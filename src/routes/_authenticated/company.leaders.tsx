import { plural } from "@/lib/plural";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Armchair, Eye, History, KeyRound, Plus, Search, ShieldCheck, UserMinus } from "lucide-react";
import { useCurrentOrg } from "@/lib/use-current-org";
import { useCanManageCompany } from "@/lib/company-profile";
import { api } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { HandoverSnapshot, type TeamSnapshot } from "@/components/team/HandoverSnapshot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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
  team: { id: string; name: string } | null;
};

type Overview = {
  areas: Array<{ id: string; name: string; branchId: string | null; active: boolean }>;
  teams: Array<{ id: string; name: string; areaId: string; active: boolean }>;
};

type Handover = {
  id: string;
  status: "vacant" | "completed";
  reason: string | null;
  createdAt: string;
  completedAt: string | null;
  team: { id: string; name: string; area: string | null };
  from: { userId: string; name: string } | null;
  to: { userId: string; name: string } | null;
  membersCount: number;
  snapshot: TeamSnapshot;
};

type Detail = {
  memberships: Array<{ role: string; user: { id: string; email: string; profile: { fullName: string | null } | null } }>;
};

const NONE = "__none__";
const EMPTY_FORM = { email: "", fullName: "", password: "", areaId: NONE, teamId: NONE };
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

function LeadersPage() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const qc = useQueryClient();
  const canManage = useCanManageCompany();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [search, setSearch] = useState("");
  const [offboarding, setOffboarding] = useState<Leader | null>(null);
  const [reason, setReason] = useState("");
  const [successorFor, setSuccessorFor] = useState<{ teamId: string; teamName: string; current: string | null; currentUserId?: string } | null>(null);
  const [viewing, setViewing] = useState<Handover | null>(null);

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
  const handovers = useQuery({
    queryKey: ["company", "handovers", orgId],
    queryFn: () => api<Handover[]>(`/companies/${orgId}/handovers`),
    enabled: !!orgId && canManage,
  });

  const vacant = (handovers.data ?? []).filter((h) => h.status === "vacant");
  const history = (handovers.data ?? []).filter((h) => h.status === "completed");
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
    ["leaders", "kpis", "detail", "org-chart", "usage", "handovers"].forEach((k) =>
      qc.invalidateQueries({ queryKey: ["company", k, orgId] }),
    );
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

  const offboard = useMutation({
    mutationFn: (userId: string) =>
      api<{ vacantTeams: Array<{ id: string; name: string }> }>(`/companies/${orgId}/leaders/${userId}/offboard`, {
        method: "POST",
        body: { reason: reason.trim() || undefined },
      }),
    onSuccess: (r) => {
      toast.success(
        r.vacantTeams.length
          ? `Líder desligado. ${r.vacantTeams.map((t) => t.name).join(", ")} aguarda(m) novo líder.`
          : "Líder desligado. O histórico fica preservado na empresa.",
      );
      setOffboarding(null);
      setReason("");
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
        description="Libere o app para os líderes de cada setor. Quando um líder sai, a equipe fica aguardando o sucessor, que herda a equipe e as metas."
        action={
          canManage ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <KeyRound className="mr-1 h-3.5 w-3.5" /> Liberar acesso
            </Button>
          ) : undefined
        }
      />

      {/* Cadeiras vagas */}
      {vacant.length > 0 && (
        <section className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Armchair className="h-4 w-4 text-amber-600" />
            <h2 className="font-medium">Equipes aguardando novo líder ({vacant.length})</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {vacant.map((h) => (
              <div key={h.id} className="rounded-xl border border-border bg-card p-4">
                <div className="font-medium">{h.team.name}</div>
                <div className="text-xs text-muted-foreground">
                  {h.team.area ? `${h.team.area} · ` : ""}
                  {plural(h.membersCount, "pessoa", "pessoas")} · vaga desde {date(h.createdAt)}
                  {h.from && ` · antes: ${h.from.name}`}
                </div>
                {h.reason && <div className="mt-1 text-xs text-muted-foreground">Motivo: {h.reason}</div>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {canManage && (
                    <Button size="sm" onClick={() => setSuccessorFor({ teamId: h.team.id, teamName: h.team.name, current: null })}>
                      <Plus className="mr-1 h-3.5 w-3.5" /> Definir novo líder
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setViewing(h)}>
                    <Eye className="mr-1 h-3.5 w-3.5" /> Ver snapshot
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mb-4 flex items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, e-mail, área ou equipe" />
        </div>
        <span className="text-xs text-muted-foreground">{plural(q.data?.length ?? 0, "líder", "líderes")} com acesso</span>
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
              <div className="mt-3 flex justify-end gap-1">
                {l.team && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={() => setSuccessorFor({ teamId: l.team!.id, teamName: l.team!.name, current: l.user.profile?.fullName ?? l.user.email, currentUserId: l.user.id })}
                  >
                    <ArrowRightLeft className="mr-1 h-3.5 w-3.5" /> Trocar líder
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOffboarding(l)}>
                  <UserMinus className="mr-1 h-3.5 w-3.5" /> Desligar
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

      {/* Histórico de passagens de bastão */}
      {history.length > 0 && (
        <section className="mt-8">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            <h2 className="font-medium">Passagens de bastão</h2>
          </div>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card">
            {history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <span className="font-medium">{h.team.name}</span>
                  <span className="text-muted-foreground"> · {h.from?.name ?? "vaga"} → {h.to?.name ?? "—"}</span>
                  <div className="text-xs text-muted-foreground">em {date(h.completedAt)}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setViewing(h)}>
                  <Eye className="mr-1 h-3.5 w-3.5" /> Snapshot
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Liberar acesso */}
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
                <Label>Equipe que ele vai liderar</Label>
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

      {/* Desligar líder */}
      <Dialog open={!!offboarding} onOpenChange={(v) => { if (!v) { setOffboarding(null); setReason(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Desligar {offboarding?.user.profile?.fullName ?? offboarding?.user.email}?</DialogTitle>
            <DialogDescription>
              O acesso dele ao app é encerrado e o histórico fica arquivado na empresa. A equipe que ele lidera fica
              aguardando o novo líder, com uma fotografia (snapshot) de como estava hoje. Metas e delegações passam
              para o sucessor quando ele assumir.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>Motivo (opcional, visível só para dono/RH)</Label>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: desligamento, mudança de função…" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOffboarding(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => offboarding && offboard.mutate(offboarding.user.id)} disabled={offboard.isPending}>
              {offboard.isPending ? "Desligando…" : "Desligar líder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Novo líder */}
      {orgId && successorFor && (
        <SuccessorSheet
          orgId={orgId}
          target={successorFor}
          onClose={() => setSuccessorFor(null)}
          onDone={() => {
            setSuccessorFor(null);
            refresh();
          }}
        />
      )}

      {/* Snapshot */}
      <Dialog open={!!viewing} onOpenChange={(v) => !v && setViewing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Snapshot da equipe</DialogTitle>
            <DialogDescription>Fotografia gravada no momento da troca de líder.</DialogDescription>
          </DialogHeader>
          {viewing && <HandoverSnapshot snapshot={viewing.snapshot} audience="company" />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SuccessorSheet({
  orgId,
  target,
  onClose,
  onDone,
}: {
  orgId: string;
  target: { teamId: string; teamName: string; current: string | null; currentUserId?: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<"existing" | "new">("new");
  const [userId, setUserId] = useState("");
  const [form, setForm] = useState({ email: "", fullName: "", password: "" });

  const detail = useQuery({
    queryKey: ["company", "detail", orgId],
    queryFn: () => api<Detail>(`/companies/${orgId}`),
  });
  const people = (detail.data?.memberships ?? []).filter((m) => m.role !== "franchise_owner");

  const submit = useMutation({
    mutationFn: () =>
      api<{ createdUser: boolean }>(`/companies/${orgId}/teams/${target.teamId}/successor`, {
        method: "POST",
        body: {
          ...(mode === "existing"
            ? { userId }
            : { email: form.email.trim(), fullName: form.fullName.trim() || undefined, password: form.password || undefined }),
          expectedCurrentUserId: target.currentUserId,
        },
      }),
    onSuccess: () => {
      toast.success(`Novo líder definido para ${target.teamName}. Ele herda a equipe e as metas e faz o próprio wizard no primeiro acesso.`);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const valid = mode === "existing" ? !!userId : !!form.email.trim() && (!form.password || form.password.length >= 8);

  return (
    <Sheet open onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{target.current ? "Trocar líder" : "Definir novo líder"} · {target.teamName}</SheetTitle>
          <SheetDescription>
            O novo líder entra com a própria conta e faz o wizard e o assessment dele. Ele herda a equipe, os liderados
            diretos, as metas do ciclo e as delegações abertas, e recebe o snapshot da equipe.
            {target.current && ` ${target.current} deixa a liderança desta equipe.`}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button variant={mode === "new" ? "default" : "outline"} size="sm" onClick={() => setMode("new")}>Pessoa nova</Button>
            <Button variant={mode === "existing" ? "default" : "outline"} size="sm" onClick={() => setMode("existing")}>Já está na empresa</Button>
          </div>
          {mode === "existing" ? (
            <div className="space-y-1.5">
              <Label>Quem assume</Label>
              <Select value={userId} onValueChange={setUserId}>
                <SelectTrigger><SelectValue placeholder={detail.isLoading ? "Carregando…" : "Escolha a pessoa"} /></SelectTrigger>
                <SelectContent>
                  {people.map((m) => (
                    <SelectItem key={m.user.id} value={m.user.id}>
                      {m.user.profile?.fullName ?? m.user.email} · {m.user.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Ex.: promover alguém da própria equipe.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div><Label>E-mail (login)</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label>Nome</Label><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
              <div><Label>Senha inicial</Label><Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mínimo 8 caracteres" /></div>
              <p className="text-xs text-muted-foreground">Se o e-mail já tiver conta, ela é usada e a senha atual é mantida.</p>
            </div>
          )}
          <Button className="w-full" onClick={() => submit.mutate()} disabled={!valid || submit.isPending}>
            {submit.isPending ? "Salvando…" : "Confirmar novo líder"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
