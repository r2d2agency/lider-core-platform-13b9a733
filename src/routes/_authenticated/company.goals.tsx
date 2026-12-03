import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Loader2, Pencil, Plus, Send, Target, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { useCanManageCompany } from "@/lib/company-profile";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/company/goals")({
  component: CompanyGoalsPage,
  head: () => ({ meta: [{ title: "Metas · Portal da Empresa" }] }),
});

type Indicator = { id: string; name: string; unit: string | null };
type CorporateGoal = {
  id: string;
  title: string;
  indicatorId: string | null;
  targetValue: number | null;
  currentValue: number | null;
  dueAt: string | null;
  indicator: Indicator | null;
};
type Revision = { at: string; by: string; note: string | null };
type Briefing = {
  id: string;
  cycleId: string;
  context: string | null;
  priorities: string[];
  constraints: string[];
  status: "draft" | "published" | "ratified";
  revisions: Revision[];
  goals: CorporateGoal[];
  userNames: Record<string, string>;
  cycle?: { id: string; name: string };
};
type Cycle = { id: string; name: string; startAt: string; endAt: string; status: string };
type CurrentResponse = { cycleId: string | null; cycles: Cycle[]; briefing: Briefing | null };

type GoalDraft = {
  id?: string;
  title: string;
  indicatorId: string | null;
  targetValue: string;
  currentValue: string;
  dueAt: string;
};
type Draft = { context: string; priorities: string; constraints: string; goals: GoalDraft[]; note: string };

const STATUS_META: Record<Briefing["status"], { label: string; cls: string }> = {
  draft: { label: "Rascunho", cls: "bg-secondary text-foreground" },
  published: { label: "Publicado para os líderes", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  ratified: { label: "Oficial", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
};

const MIN_GOALS = 3;
const MAX_GOALS = 5;

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
const fmt = (v: number | null, unit?: string | null) => (v == null ? "—" : `${v}${unit ? ` ${unit}` : ""}`);

function toDraft(b: Briefing | null): Draft {
  return {
    context: b?.context ?? "",
    priorities: (b?.priorities ?? []).join("\n"),
    constraints: (b?.constraints ?? []).join("\n"),
    goals: (b?.goals ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      indicatorId: g.indicatorId,
      targetValue: g.targetValue != null ? String(g.targetValue) : "",
      currentValue: g.currentValue != null ? String(g.currentValue) : "",
      dueAt: g.dueAt ? g.dueAt.slice(0, 10) : "",
    })),
    note: "",
  };
}

function CompanyGoalsPage() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const qc = useQueryClient();
  const canManage = useCanManageCompany();
  const [cycleId, setCycleId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cycleOpen, setCycleOpen] = useState(false);

  const q = useQuery({
    queryKey: ["company", "corporate-briefing", orgId, cycleId],
    enabled: !!orgId,
    queryFn: () =>
      api<CurrentResponse>(
        `/organization/${orgId}/corporate-briefings/current${cycleId ? `?cycleId=${cycleId}` : ""}`,
      ),
  });
  const effectiveCycleId = cycleId ?? q.data?.cycleId ?? null;
  const briefing = q.data?.briefing ?? null;
  const cycles = q.data?.cycles ?? [];

  const invalidate = () => qc.invalidateQueries({ queryKey: ["company", "corporate-briefing", orgId] });

  const save = useMutation({
    mutationFn: (status: "draft" | "published") => {
      const d = draft!;
      const body = {
        context: d.context.trim() || null,
        priorities: lines(d.priorities),
        constraints: lines(d.constraints),
        goals: d.goals
          .filter((g) => g.title.trim())
          .map((g) => ({
            ...(g.id ? { id: g.id } : {}),
            title: g.title.trim(),
            indicatorId: g.indicatorId,
            targetValue: num(g.targetValue),
            currentValue: num(g.currentValue),
            dueAt: g.dueAt ? new Date(`${g.dueAt}T12:00:00`).toISOString() : null,
          })),
        status,
      };
      return briefing
        ? api(`/organization/${orgId}/corporate-briefings/${briefing.id}`, {
            method: "PATCH",
            body: { ...body, note: d.note.trim() || null },
          })
        : api(`/organization/${orgId}/corporate-briefings`, {
            method: "POST",
            body: { ...body, cycleId: effectiveCycleId },
          });
    },
    onSuccess: (_d, status) => {
      toast.success(status === "published" ? "Metas publicadas para os líderes" : "Rascunho salvo");
      setDraft(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ratify = useMutation({
    mutationFn: () => api(`/organization/${orgId}/corporate-briefings/${briefing!.id}/ratify`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Metas oficializadas para o ciclo");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!orgId) return null;

  const validGoals = draft?.goals.filter((g) => g.title.trim()).length ?? 0;

  return (
    <>
      <TenantPageHeader
        eyebrow="Organização"
        title="Metas corporativas"
        description="Defina as metas do ciclo. Ao publicar, os líderes vinculados recebem as metas no app e desdobram para as equipes."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {cycles.length > 0 && (
              <Select
                value={effectiveCycleId ?? ""}
                onValueChange={(v) => {
                  setCycleId(v);
                  setDraft(null);
                }}
              >
                <SelectTrigger className="w-56"><SelectValue placeholder="Ciclo" /></SelectTrigger>
                <SelectContent>
                  {cycles.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {canManage && (
              <Button variant="outline" size="sm" onClick={() => setCycleOpen(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Novo ciclo
              </Button>
            )}
          </div>
        }
      />

      {q.isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando metas…
        </div>
      )}

      {!q.isLoading && cycles.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          Nenhum ciclo criado ainda.{" "}
          {canManage ? "Crie o primeiro ciclo (ex.: 1º trimestre) para definir as metas." : "Aguarde o dono/RH criar o ciclo."}
        </div>
      )}

      {!q.isLoading && effectiveCycleId && !draft && (
        <>
          {!briefing ? (
            <div className="rounded-2xl border border-dashed border-border p-10 text-center">
              <Target className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="mt-3 text-sm text-muted-foreground">Nenhuma meta definida para este ciclo.</p>
              {canManage && (
                <Button className="mt-4" onClick={() => setDraft(toDraft(null))}>
                  <Plus className="mr-1 h-4 w-4" /> Definir metas do ciclo
                </Button>
              )}
            </div>
          ) : (
            <BriefingView
              briefing={briefing}
              canManage={canManage}
              onEdit={() => setDraft(toDraft(briefing))}
              onRatify={() => ratify.mutate()}
              ratifying={ratify.isPending}
            />
          )}
        </>
      )}

      {draft && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-card p-6">
            <h2 className="mb-4 font-display text-lg">Direcionamento do ciclo</h2>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Contexto</Label>
                <Textarea rows={4} value={draft.context} onChange={(e) => setDraft({ ...draft, context: e.target.value })} placeholder="Momento da empresa, cenário e o que esperamos deste ciclo." />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Prioridades (uma por linha)</Label>
                  <Textarea rows={5} value={draft.priorities} onChange={(e) => setDraft({ ...draft, priorities: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Restrições (uma por linha)</Label>
                  <Textarea rows={5} value={draft.constraints} onChange={(e) => setDraft({ ...draft, constraints: e.target.value })} placeholder="Orçamento, prazos, o que não fazer…" />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg">Metas ({validGoals}/{MAX_GOALS})</h2>
              <Button
                size="sm"
                variant="outline"
                disabled={draft.goals.length >= MAX_GOALS}
                onClick={() =>
                  setDraft({
                    ...draft,
                    goals: [...draft.goals, { title: "", indicatorId: null, targetValue: "", currentValue: "", dueAt: "" }],
                  })
                }
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar meta
              </Button>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">
              Para publicar são necessárias de {MIN_GOALS} a {MAX_GOALS} metas.
            </p>
            <div className="space-y-3">
              {draft.goals.map((g, i) => {
                const upd = (patch: Partial<GoalDraft>) =>
                  setDraft({ ...draft, goals: draft.goals.map((x, idx) => (idx === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} className="grid gap-2 rounded-xl border border-border bg-background p-3 md:grid-cols-[1fr_120px_120px_150px_auto]">
                    <Input value={g.title} onChange={(e) => upd({ title: e.target.value })} placeholder={`Meta ${i + 1}`} />
                    <Input type="number" value={g.targetValue} onChange={(e) => upd({ targetValue: e.target.value })} placeholder="Alvo" />
                    <Input type="number" value={g.currentValue} onChange={(e) => upd({ currentValue: e.target.value })} placeholder="Atual" />
                    <Input type="date" value={g.dueAt} onChange={(e) => upd({ dueAt: e.target.value })} />
                    <Button size="icon" variant="ghost" aria-label="Remover meta" onClick={() => setDraft({ ...draft, goals: draft.goals.filter((_, idx) => idx !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                );
              })}
              {draft.goals.length === 0 && <p className="text-sm text-muted-foreground">Adicione as metas do ciclo.</p>}
            </div>
          </section>

          {briefing && (
            <div className="space-y-1.5">
              <Label>Nota da revisão (opcional)</Label>
              <Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="O que mudou nesta versão" />
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={save.isPending}>Cancelar</Button>
            <Button variant="outline" onClick={() => save.mutate("draft")} disabled={save.isPending}>
              Salvar rascunho
            </Button>
            <Button onClick={() => save.mutate("published")} disabled={save.isPending || validGoals < MIN_GOALS}>
              <Send className="mr-1 h-4 w-4" /> Publicar para os líderes
            </Button>
          </div>
        </div>
      )}

      {orgId && <NewCycleDialog orgId={orgId} open={cycleOpen} onOpenChange={setCycleOpen} onCreated={(id) => { setCycleId(id); setDraft(null); invalidate(); }} />}
    </>
  );
}

function BriefingView({
  briefing,
  canManage,
  onEdit,
  onRatify,
  ratifying,
}: {
  briefing: Briefing;
  canManage: boolean;
  onEdit: () => void;
  onRatify: () => void;
  ratifying: boolean;
}) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-lg">{briefing.cycle?.name ?? "Ciclo"}</h2>
            <Badge className={STATUS_META[briefing.status].cls}>{STATUS_META[briefing.status].label}</Badge>
          </div>
          {canManage && briefing.status !== "ratified" && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={onEdit}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
              </Button>
              {briefing.status === "published" && (
                <Button size="sm" onClick={onRatify} disabled={ratifying}>
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Oficializar
                </Button>
              )}
            </div>
          )}
        </div>
        {briefing.context && <p className="mt-4 whitespace-pre-line text-sm">{briefing.context}</p>}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {briefing.priorities.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase text-muted-foreground">Prioridades</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{briefing.priorities.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </div>
          )}
          {briefing.constraints.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase text-muted-foreground">Restrições</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{briefing.constraints.map((c, i) => <li key={i}>{c}</li>)}</ul>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="mb-4 font-display text-lg">Metas ({briefing.goals.length})</h2>
        <div className="space-y-3">
          {briefing.goals.map((g, i) => (
            <div key={g.id} className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background p-4">
              <div className="flex items-start gap-2">
                <Target className="mt-0.5 h-4 w-4 text-primary" />
                <div>
                  <div className="font-medium">{i + 1}. {g.title}</div>
                  {g.indicator && <div className="mt-0.5 text-xs text-muted-foreground">Indicador: {g.indicator.name}</div>}
                </div>
              </div>
              <div className="text-right text-xs">
                <div>Alvo: <strong>{fmt(g.targetValue, g.indicator?.unit)}</strong></div>
                <div>Atual: {fmt(g.currentValue, g.indicator?.unit)}</div>
                {g.dueAt && (
                  <div className="mt-1 text-muted-foreground">
                    <Clock className="inline h-3 w-3" /> {new Date(g.dueAt).toLocaleDateString("pt-BR")}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {briefing.revisions.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="mb-4 font-display text-lg">Histórico de revisões</h2>
          <div className="space-y-3">
            {briefing.revisions.slice().reverse().map((r, i) => (
              <div key={i} className="border-l-2 pl-3 text-sm">
                <div className="font-medium">
                  {new Date(r.at).toLocaleString("pt-BR")} · {briefing.userNames[r.by] ?? r.by}
                </div>
                {r.note && <div className="text-muted-foreground">{r.note}</div>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function NewCycleDialog({
  orgId,
  open,
  onOpenChange,
  onCreated,
}: {
  orgId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const create = useMutation({
    mutationFn: () =>
      api<{ id: string }>(`/organization/${orgId}/cycles`, {
        method: "POST",
        body: {
          name: name.trim(),
          startAt: new Date(`${startAt}T00:00:00`).toISOString(),
          endAt: new Date(`${endAt}T23:59:59`).toISOString(),
          status: "active",
        },
      }),
    onSuccess: (c) => {
      toast.success("Ciclo criado");
      onOpenChange(false);
      setName("");
      setStartAt("");
      setEndAt("");
      onCreated(c.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const valid = name.trim().length > 0 && startAt && endAt && endAt >= startAt;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Novo ciclo</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: 1º trimestre 2027" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Início</Label>
              <Input type="date" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Fim</Label>
              <Input type="date" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => create.mutate()} disabled={!valid || create.isPending}>
            {create.isPending ? "Criando…" : "Criar ciclo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
