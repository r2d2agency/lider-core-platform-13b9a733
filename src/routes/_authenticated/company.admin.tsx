import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { KpiCard, TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated/company/admin")({
  component: CorporateAdminPage,
});

type Member = {
  id: string;
  role: string;
  userId: string;
  teamId: string | null;
  user: { id: string; email: string; profile: { fullName: string | null; jobTitle: string | null } | null };
  roleAssignments: Array<{ role: { id: string; title: string } }>;
};

type Overview = {
  org: { id: string; name: string; slug: string; plan: string; kind: string; legalName: string | null; tradeName: string | null; segment: string | null };
  branches: Array<{ id: string; name: string; code: string | null; active: boolean }>;
  areas: Array<{ id: string; name: string; branchId: string | null; mission: string | null; objective: string | null; active: boolean }>;
  teams: Array<{ id: string; name: string; areaId: string; responsibleUserId: string | null; leaderMembershipId: string | null; mission: string | null; objectives: string | null; active: boolean }>;
  roles: Array<{ id: string; title: string; isLeader: boolean; mission: string | null }>;
  members: Member[];
  briefings: Array<{ id: string; status: string; context: string | null; createdAt: string; _count: { goals: number } }>;
};

function CorporateAdminPage() {
  const { current: org } = useCurrentOrg();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["company", "admin", org?.id],
    queryFn: () => api<Overview>(`/companies/${org!.id}/admin/overview`),
    enabled: !!org,
  });

  const [teamId, setTeamId] = useState("");
  const [fromUserId, setFromUserId] = useState("");
  const [toUserId, setToUserId] = useState("");
  const [open, setOpen] = useState(false);

  const transfer = useMutation({
    mutationFn: () =>
      api(`/companies/${org!.id}/teams/${teamId}/transfer-leader`, {
        method: "POST",
        body: { fromUserId, toUserId },
      }),
    onSuccess: () => {
      toast.success("Liderança transferida. O histórico do líder anterior foi preservado.");
      qc.invalidateQueries({ queryKey: ["company", "admin", org?.id] });
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!org) return null;
  const data = q.data;
  const leaders = data?.members.filter((m) => m.role === "leader" || m.role === "hr_admin" || m.role === "franchise_owner") ?? [];

  return (
    <>
      <TenantPageHeader
        eyebrow="Estrutura"
        title="Estrutura da empresa"
        description="Filiais, áreas, equipes e cargos da organização."
        action={
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button size="sm">Transferir líder</Button>
            </SheetTrigger>
            <SheetContent className="w-full sm:max-w-md">
              <SheetHeader>
                <SheetTitle>Transferir liderança</SheetTitle>
              </SheetHeader>
              <div className="mt-6 space-y-4">
                <div>
                  <Label>Equipe</Label>
                  <Select value={teamId} onValueChange={setTeamId}>
                    <SelectTrigger><SelectValue placeholder="Selecione a equipe" /></SelectTrigger>
                    <SelectContent>
                      {data?.teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>{team.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Líder atual</Label>
                  <Select value={fromUserId} onValueChange={setFromUserId}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {leaders.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.user.profile?.fullName ?? m.user.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Novo líder</Label>
                  <Select value={toUserId} onValueChange={setToUserId}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {leaders.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.user.profile?.fullName ?? m.user.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground">
                  O líder anterior terá o acesso arquivado e aparecerá em “Minha trajetória”. Equipe, metas e histórico permanecem na empresa.
                </p>
                <Button
                  className="w-full"
                  disabled={!teamId || !fromUserId || !toUserId || fromUserId === toUserId || transfer.isPending}
                  onClick={() => transfer.mutate()}
                >
                  {transfer.isPending ? "Transferindo…" : "Confirmar transferência"}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        }
      />

      {q.isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Não foi possível carregar os dados da empresa.</p>
      ) : (
        <div className="space-y-8">
          <div className="grid gap-4 md:grid-cols-4">
            <KpiCard label="Filiais" value={data.branches.length} />
            <KpiCard label="Áreas" value={data.areas.length} />
            <KpiCard label="Equipes" value={data.teams.length} />
            <KpiCard label="Cargos" value={data.roles.length} />
          </div>

          <section>
            <h2 className="mb-3 font-display text-xl">Identidade e cultura</h2>
            <div className="grid gap-3 rounded-xl border border-border bg-card p-5 text-sm sm:grid-cols-2">
              <div><span className="text-xs text-muted-foreground">Razão social</span><p>{data.org.legalName ?? "—"}</p></div>
              <div><span className="text-xs text-muted-foreground">Nome fantasia</span><p>{data.org.tradeName ?? "—"}</p></div>
              <div><span className="text-xs text-muted-foreground">Segmento</span><p>{data.org.segment ?? "—"}</p></div>
              <div><span className="text-xs text-muted-foreground">Plano</span><p>{data.org.plan}</p></div>
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl">Organograma</h2>
            <div className="space-y-2">
              {data.branches.map((branch) => (
                <div key={branch.id} className="rounded-lg border border-border bg-card p-4">
                  <p className="font-medium">{branch.name}</p>
                  <ul className="mt-2 ml-4 list-disc text-sm text-muted-foreground">
                    {data.areas.filter((a) => a.branchId === branch.id).map((area) => (
                      <li key={area.id}>
                        {area.name}
                        <ul className="ml-4 list-disc">
                          {data.teams.filter((t) => t.areaId === area.id).map((team) => (
                            <li key={team.id}>
                              {team.name} · líder:{" "}
                              {data.members.find((m) => m.userId === team.responsibleUserId)?.user.profile?.fullName ?? "não definido"}
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {!data.branches.length && <p className="text-sm text-muted-foreground">Nenhuma filial cadastrada.</p>}
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl">Metas corporativas</h2>
            <div className="space-y-2">
              {data.briefings.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-lg border border-border bg-card p-4 text-sm">
                  <span>{b.context ?? "Sem contexto"}</span>
                  <span className="text-muted-foreground">{b._count.goals} metas · {b.status}</span>
                </div>
              ))}
              {!data.briefings.length && <p className="text-sm text-muted-foreground">Nenhum briefing publicado ainda. Use o fluxo de Metas da Corporação no módulo Resultado.</p>}
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl">Cargos e líderes</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-semibold">Cargos</h3>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {data.roles.map((role) => <li key={role.id}>{role.title}{role.isLeader ? " · líder" : ""}</li>)}
                  {!data.roles.length && <li>Nenhum cargo cadastrado.</li>}
                </ul>
              </div>
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-semibold">Líderes e acessos</h3>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {leaders.map((m) => (
                    <li key={m.id}>
                      {m.user.profile?.fullName ?? m.user.email} · {m.role}
                      {m.roleAssignments.length ? ` · ${m.roleAssignments.map((r) => r.role.title).join(", ")}` : ""}
                    </li>
                  ))}
                  {!leaders.length && <li>Nenhum líder ativo.</li>}
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
