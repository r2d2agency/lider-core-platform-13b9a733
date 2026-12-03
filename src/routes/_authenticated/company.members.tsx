import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useCurrentOrg } from "@/lib/use-current-org";
import { api } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertTriangle, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/company/members")({ component: MembersPage });

type Member = {
  id: string;
  role: string;
  userId: string;
  teamId: string | null;
  areaId: string | null;
  branchId: string | null;
  directLeaderId: string | null;
  user: { id: string; email: string; profile: { fullName: string | null; jobTitle: string | null } | null };
};
type Overview = {
  areas: Array<{ id: string; name: string }>;
  teams: Array<{ id: string; name: string; areaId: string | null; responsibleUserId: string | null }>;
  members: Member[];
};

const ROLE_LABEL: Record<string, string> = {
  franchise_owner: "Dono / RH principal",
  hr_admin: "RH / Admin",
  leader: "Líder",
  collaborator: "Colaborador",
};

const nameOf = (m: Member) => m.user.profile?.fullName || m.user.email;

type Placement = { areaId: string; teamId: string; directLeaderId: string };

function MembersPage() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["company", "admin", orgId],
    queryFn: () => api<Overview>(`/companies/${orgId}/admin/overview`),
    enabled: !!orgId,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [onlyUnlinked, setOnlyUnlinked] = useState(false);

  const members = q.data?.members ?? [];
  const areaName = useMemo(() => new Map((q.data?.areas ?? []).map((a) => [a.id, a.name])), [q.data]);
  const teamById = useMemo(() => new Map((q.data?.teams ?? []).map((t) => [t.id, t])), [q.data]);
  const memberByUser = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);

  /** Quem lidera a pessoa: líder direto ou, na falta dele, o responsável pela equipe. */
  const leaderOf = (m: Member) => {
    const id = m.directLeaderId ?? (m.teamId ? teamById.get(m.teamId)?.responsibleUserId : null);
    if (!id || id === m.userId) return null;
    const l = memberByUser.get(id);
    return l ? { name: nameOf(l), viaTeam: !m.directLeaderId } : null;
  };
  const needsLeader = (m: Member) => m.role === "collaborator" && !leaderOf(m);
  const unlinkedCount = members.filter(needsLeader).length;

  const filtered = members.filter((m) => {
    if (roleFilter !== "all" && m.role !== roleFilter) return false;
    if (onlyUnlinked && !needsLeader(m)) return false;
    if (!search) return true;
    const needle = search.toLowerCase();
    return nameOf(m).toLowerCase().includes(needle) || m.user.email.toLowerCase().includes(needle);
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["company"] });
  };

  const del = useMutation({
    mutationFn: (userId: string) => api(`/companies/${orgId}/members/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Removido da empresa");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!org) return null;
  return (
    <>
      <TenantPageHeader
        eyebrow="Equipe"
        title="Colaboradores"
        description="Todas as pessoas da empresa. Diga a área, a equipe e o líder de cada uma: é isso que monta a equipe de cada líder no app."
        action={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Novo colaborador
          </Button>
        }
      />

      {unlinkedCount > 0 && (
        <button
          onClick={() => setOnlyUnlinked((v) => !v)}
          className="mb-4 flex w-full items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 flex-none" />
          <span className="flex-1">
            <b>{unlinkedCount}</b> {unlinkedCount === 1 ? "colaborador está" : "colaboradores estão"} sem líder. Eles não aparecem na equipe de
            nenhum líder no app (delegações, pulsos, 1:1).
          </span>
          <span className="text-xs font-medium underline">{onlyUnlinked ? "Ver todos" : "Ver quem falta"}</span>
        </button>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Buscar por nome ou e-mail" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="all">Todos os papéis</option>
          {Object.entries(ROLE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-secondary/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Nome</th>
              <th className="px-4 py-3 text-left font-medium">Papel</th>
              <th className="px-4 py-3 text-left font-medium">Área</th>
              <th className="px-4 py-3 text-left font-medium">Equipe</th>
              <th className="px-4 py-3 text-left font-medium">Líder</th>
              <th className="w-24 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const leader = leaderOf(m);
              return (
                <tr key={m.id} className="border-b border-border last:border-0 hover:bg-secondary/30">
                  <td className="px-4 py-3">
                    <div className="font-medium">{nameOf(m)}</div>
                    <div className="text-xs text-muted-foreground">{m.user.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-secondary px-2 py-0.5 text-xs">{ROLE_LABEL[m.role] ?? m.role}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{m.areaId ? areaName.get(m.areaId) ?? "—" : "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{m.teamId ? teamById.get(m.teamId)?.name ?? "—" : "—"}</td>
                  <td className="px-4 py-3">
                    {leader ? (
                      <span>
                        {leader.name}
                        {leader.viaTeam && <span className="ml-1 text-[11px] text-muted-foreground">(pela equipe)</span>}
                      </span>
                    ) : needsLeader(m) ? (
                      <span className="text-xs font-medium text-amber-600 dark:text-amber-300">Sem líder</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(m)} title="Editar">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Remover da empresa"
                        onClick={() => {
                          if (window.confirm(`Remover ${nameOf(m)} da empresa? O histórico fica guardado.`)) del.mutate(m.user.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!q.isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  Nenhum colaborador encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Adicionar colaborador</SheetTitle>
          </SheetHeader>
          {creating && q.data && (
            <CreateForm
              orgId={orgId!}
              data={q.data}
              onDone={() => {
                setCreating(false);
                refresh();
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Editar colaborador</SheetTitle>
          </SheetHeader>
          {editing && q.data && (
            <EditForm
              key={editing.id}
              orgId={orgId!}
              member={editing}
              data={q.data}
              onDone={() => {
                setEditing(null);
                refresh();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Área → equipe → líder direto, com a equipe filtrada pela área. */
function PlacementFields({ data, value, onChange, selfUserId }: { data: Overview; value: Placement; onChange: (v: Placement) => void; selfUserId?: string }) {
  const teams = data.teams.filter((t) => !value.areaId || t.areaId === value.areaId);
  const leaders = data.members.filter((m) => m.userId !== selfUserId && m.role !== "collaborator");
  const teamLeader = value.teamId ? data.teams.find((t) => t.id === value.teamId)?.responsibleUserId : null;
  const teamLeaderName = teamLeader ? data.members.find((m) => m.userId === teamLeader) : null;
  const sel = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
  return (
    <>
      <div className="space-y-1.5">
        <Label>Área</Label>
        <select className={sel} value={value.areaId} onChange={(e) => onChange({ ...value, areaId: e.target.value, teamId: "" })}>
          <option value="">Sem área</option>
          {data.areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label>Equipe</Label>
        <select
          className={sel}
          value={value.teamId}
          onChange={(e) => {
            const t = data.teams.find((x) => x.id === e.target.value);
            onChange({ ...value, teamId: e.target.value, areaId: t?.areaId ?? value.areaId });
          }}
        >
          <option value="">Sem equipe</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label>Líder direto</Label>
        <select className={sel} value={value.directLeaderId} onChange={(e) => onChange({ ...value, directLeaderId: e.target.value })}>
          <option value="">{teamLeaderName ? `Líder da equipe (${nameOf(teamLeaderName)})` : "Sem líder direto"}</option>
          {leaders.map((m) => (
            <option key={m.userId} value={m.userId}>
              {nameOf(m)} · {ROLE_LABEL[m.role] ?? m.role}
            </option>
          ))}
        </select>
        <p className="text-[11px] text-muted-foreground">A pessoa entra na equipe desse líder no app: delegações, pulsos, 1:1 e Nine Box.</p>
      </div>
    </>
  );
}

function CreateForm({ orgId, data, onDone }: { orgId: string; data: Overview; onDone: () => void }) {
  const [form, setForm] = useState({ email: "", fullName: "", password: "", role: "collaborator" });
  const [place, setPlace] = useState<Placement>({ areaId: "", teamId: "", directLeaderId: "" });
  const create = useMutation({
    mutationFn: async () => {
      const m = await api<{ userId: string }>(`/companies/${orgId}/members`, {
        method: "POST",
        body: { email: form.email.trim(), fullName: form.fullName || undefined, password: form.password || undefined, role: form.role },
      });
      if (place.areaId || place.teamId || place.directLeaderId) {
        await api(`/companies/${orgId}/members/${m.userId}`, {
          method: "PATCH",
          body: { areaId: place.areaId || null, teamId: place.teamId || null, directLeaderId: place.directLeaderId || null },
        });
      }
    },
    onSuccess: () => {
      toast.success("Colaborador adicionado");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="mt-6 space-y-3">
      <div className="space-y-1.5">
        <Label>E-mail</Label>
        <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Senha inicial (só para quem ainda não tem conta)</Label>
        <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Papel</Label>
        <RoleSelect value={form.role} onChange={(role) => setForm({ ...form, role })} />
      </div>
      <PlacementFields data={data} value={place} onChange={setPlace} />
      <Button className="w-full" onClick={() => create.mutate()} disabled={!form.email.trim() || create.isPending}>
        {create.isPending ? "Salvando…" : "Adicionar"}
      </Button>
    </div>
  );
}

function EditForm({ orgId, member, data, onDone }: { orgId: string; member: Member; data: Overview; onDone: () => void }) {
  const [fullName, setFullName] = useState(member.user.profile?.fullName ?? "");
  const [role, setRole] = useState(member.role);
  const [place, setPlace] = useState<Placement>({
    areaId: member.areaId ?? "",
    teamId: member.teamId ?? "",
    directLeaderId: member.directLeaderId ?? "",
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/companies/${orgId}/members/${member.userId}`, {
        method: "PATCH",
        body: {
          ...(fullName.trim() && fullName.trim() !== (member.user.profile?.fullName ?? "") ? { fullName: fullName.trim() } : {}),
          ...(role !== member.role ? { role } : {}),
          areaId: place.areaId || null,
          teamId: place.teamId || null,
          directLeaderId: place.directLeaderId || null,
        },
      }),
    onSuccess: () => {
      toast.success("Alterações salvas");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const moved = (member.areaId ?? "") !== place.areaId || (member.teamId ?? "") !== place.teamId;
  return (
    <div className="mt-6 space-y-3">
      <div className="text-xs text-muted-foreground">{member.user.email}</div>
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>Papel</Label>
        <RoleSelect value={role} onChange={setRole} />
      </div>
      <PlacementFields data={data} value={place} onChange={setPlace} selfUserId={member.userId} />
      {moved && (
        <p className={cn("rounded-lg bg-secondary/60 p-2 text-xs text-muted-foreground")}>
          Mudança de área ou equipe: a pessoa passa a aparecer para o novo líder. O histórico dela continua guardado.
        </p>
      )}
      <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>
        {save.isPending ? "Salvando…" : "Salvar"}
      </Button>
    </div>
  );
}

function RoleSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
      {Object.entries(ROLE_LABEL).map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
