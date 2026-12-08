import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  Link2,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  Target,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  CADENCE_LABEL,
  ddmm,
  GOAL_STATUS,
  ORIGIN_LABEL,
  useMemberPdi,
  useMemberPdiMutations,
  type MemberPdi,
  type MemberPdiGoal,
} from "@/lib/member-pdi";
import { MemberGoalWork } from "@/components/goals/MemberGoalWork";
import { PdiWizard } from "@/components/pdi/PdiWizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { plural } from "@/lib/plural";

type GoalWork = {
  parts: Array<{ goal: { id: string; title: string } }>;
  actions: Array<{ goal: { id: string; title: string } }>;
};

/** Metas do time em que a pessoa tem parte ou ação: dá para ligar uma meta do PDI a elas. */
export function useTeamGoalsOf(orgId: string, userId: string | undefined) {
  const q = useQuery({
    queryKey: ["member-goal-work", orgId, userId],
    enabled: !!orgId && !!userId,
    queryFn: () => api<GoalWork>(`/organization/${orgId}/members/${userId}/goal-work`),
  });
  const map = new Map<string, string>();
  for (const x of [...(q.data?.parts ?? []), ...(q.data?.actions ?? [])]) map.set(x.goal.id, x.goal.title);
  return Array.from(map, ([id, title]) => ({ id, title }));
}

/**
 * Aba Metas e PDI do liderado. Duas colunas: Entregar (metas do time) ×
 * Desenvolver (PDI). O PDI se cria e se ativa aqui mesmo, numa gaveta.
 */
export function MemberPdiTab({
  orgId,
  membershipId,
  userId,
  onEditProfile,
}: {
  orgId: string;
  membershipId: string;
  userId: string;
  onEditProfile: () => void;
}) {
  const q = useMemberPdi(orgId, membershipId);
  const teamGoals = useTeamGoalsOf(orgId, userId);
  const [wizard, setWizard] = useState(false);

  if (q.isLoading || !q.data)
    return (
      <div className="grid place-items-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  const d = q.data;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className="rounded-3xl border border-border bg-card shadow-sm">
        <header className="flex items-center gap-2 p-4 pb-2">
          <Target className="h-4 w-4 text-primary" />
          <h3 className="text-[13px] font-semibold">Entregar · metas do time</h3>
        </header>
        <p className="px-4 text-xs text-muted-foreground">O que {d.member.firstName} precisa entregar no ciclo.</p>
        <div className="p-4 pt-2">
          <MemberGoalWork orgId={orgId} userId={userId} emptyText="Nenhuma parte de meta do time com esta pessoa." />
        </div>
      </section>

      <section className="rounded-3xl border border-border bg-card shadow-sm">
        <header className="flex items-center gap-2 p-4 pb-2">
          <GraduationCap className="h-4 w-4 text-violet-600" />
          <h3 className="text-[13px] font-semibold">Desenvolver · PDI</h3>
        </header>
        <div className="space-y-3 p-4 pt-1">
          <p className="text-xs text-muted-foreground">
            O PDI mostra o que {d.member.firstName} vai desenvolver nos próximos meses. Cada meta tem uma ação, um prazo e uma forma de comprovar.
          </p>
          <PdiBody data={d} orgId={orgId} membershipId={membershipId} onCreate={() => setWizard(true)} onEditProfile={onEditProfile} />
        </div>
      </section>

      {d.canEdit && (
        <PdiWizard
          orgId={orgId}
          membershipId={membershipId}
          data={d}
          teamGoals={teamGoals}
          open={wizard}
          onOpenChange={setWizard}
          onEditProfile={() => {
            setWizard(false);
            onEditProfile();
          }}
        />
      )}
    </div>
  );
}

function PdiBody({
  data: d,
  orgId,
  membershipId,
  onCreate,
  onEditProfile,
}: {
  data: MemberPdi;
  orgId: string;
  membershipId: string;
  onCreate: () => void;
  onEditProfile: () => void;
}) {
  const first = d.member.firstName;
  const cur = d.current;
  const s = d.summary;
  const m = useMemberPdiMutations(orgId, membershipId);
  const [closing, setClosing] = useState<"complete" | "archive" | null>(null);

  const profileWarn = !d.member.profileComplete && d.canEdit && (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
      <span className="min-w-0 flex-1">Para um PDI melhor, complete o cargo e o que {first} precisa desenvolver (2 min).</span>
      <Button size="sm" variant="outline" onClick={onEditProfile}>
        Completar perfil
      </Button>
    </div>
  );

  // Sem PDI (nunca teve ou o último terminou).
  if (!cur || !s) {
    return (
      <div className="space-y-3">
        {profileWarn}
        {d.lastCompleted && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
            <CheckCircle2 className="mr-1 inline h-4 w-4 text-emerald-600" />
            Último PDI{d.lastCompleted.title ? ` (“${d.lastCompleted.title}”)` : ""} concluído em {ddmm(d.lastCompleted.completedAt)}.
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          {d.lastCompleted ? `Hora de definir os próximos passos de ${first}.` : `${first} ainda não tem PDI.`}
          {d.canEdit && (
            <Button size="sm" onClick={onCreate}>
              <Plus className="mr-1 h-3.5 w-3.5" /> {d.lastCompleted ? "Novo PDI" : "Criar PDI"}
            </Button>
          )}
        </div>
        <PdiHistory data={d} />
      </div>
    );
  }

  const goals = [...cur.goals]
    .filter((g) => g.status !== "cancelado")
    .sort((a, b) => Number(b.late) - Number(a.late) || +new Date(a.dueAt ?? 0) - +new Date(b.dueAt ?? 0));
  const nbCount = cur.goals.filter((g) => g.origin === "nine_box" && g.status !== "cancelado").length;

  return (
    <div className="space-y-3">
      {cur.status === "rascunho" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
          <ClipboardCheck className="h-4 w-4 shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1">
            {nbCount > 0 && nbCount === s.total
              ? nbCount === 1
                ? "Criamos um rascunho com a ação da avaliação 9-Box. Revise e ative."
                : `Criamos um rascunho com as ${nbCount} ações da avaliação 9-Box. Revise e ative.`
              : `PDI em rascunho com ${plural(s.total, "ação", "ações")}. Revise e ative.`}
          </span>
          {d.canEdit && (
            <Button size="sm" onClick={onCreate}>
              Revisar e ativar
            </Button>
          )}
        </div>
      )}
      {cur.status === "ativo" && s.reviewOverdueDays > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span className="min-w-0 flex-1 font-medium text-rose-700 dark:text-rose-300">Revisão vencida há {plural(s.reviewOverdueDays, "dia", "dias")}.</span>
          {d.canEdit && (
            <Button
              size="sm"
              variant="outline"
              disabled={m.review.isPending}
              onClick={() =>
                m.review.mutate(
                  { pdiId: cur.id },
                  { onSuccess: (r) => toast.success(`PDI revisado. Próxima revisão em ${ddmm(r.nextReviewAt)}.`), onError: (e: Error) => toast.error(e.message) },
                )
              }
            >
              Revisar PDI
            </Button>
          )}
          <Button asChild size="sm">
            <Link to="/app/one-on-ones" search={{ para: d.member.userId } as never}>
              <CalendarPlus className="mr-1 h-3.5 w-3.5" /> Agendar 1:1
            </Link>
          </Button>
        </div>
      )}
      {cur.status === "rascunho" && profileWarn}

      <div className="rounded-2xl border border-border bg-background p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{cur.title ?? "PDI"}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium",
                  cur.status === "ativo" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                )}
              >
                {cur.status === "ativo" ? "Ativo" : "Rascunho"}
              </span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {cur.authorName && <>Por {cur.authorName} · </>}
              revisão {CADENCE_LABEL[cur.reviewCadence].toLowerCase()}
              {cur.reviewAt && cur.status === "ativo" && (
                <span className={s.reviewOverdueDays ? "font-medium text-rose-600" : ""}> · próxima em {ddmm(cur.reviewAt)}</span>
              )}
            </div>
          </div>
          {d.canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Mais ações do PDI">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {cur.status === "ativo" && (
                  <DropdownMenuItem
                    onClick={() =>
                      m.review.mutate(
                        { pdiId: cur.id },
                        { onSuccess: (r) => toast.success(`PDI revisado. Próxima revisão em ${ddmm(r.nextReviewAt)}.`) },
                      )
                    }
                  >
                    Registrar revisão
                  </DropdownMenuItem>
                )}
                {cur.status === "rascunho" && <DropdownMenuItem onClick={onCreate}>Revisar e ativar</DropdownMenuItem>}
                <DropdownMenuSeparator />
                {cur.status === "ativo" && <DropdownMenuItem onClick={() => setClosing("complete")}>Concluir PDI</DropdownMenuItem>}
                <DropdownMenuItem onClick={() => setClosing("archive")}>Arquivar</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-xs text-muted-foreground">
            <span>
              {s.done} de {plural(s.total, "meta concluída", "metas concluídas")}
              {s.late > 0 && <span className="font-medium text-amber-600"> · {plural(s.late, "atrasada", "atrasadas")}</span>}
            </span>
            <span>{s.pct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${s.pct}%` }} />
          </div>
        </div>
      </div>

      {!d.canSee ? (
        <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Lock className="h-3 w-3" /> O conteúdo do PDI fica com quem conduz. Aqui você vê só o andamento.
        </p>
      ) : (
        <>
          {goals.length > d.maxGoalsHint && cur.status === "ativo" && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              {goals.length} metas abertas. Recomendamos até {d.maxGoalsHint} ao mesmo tempo.
            </p>
          )}
          <ul className="space-y-2">
            {goals.map((g) => (
              <GoalRow key={`${g.id}-${g.progress}-${g.status}`} goal={g} canEdit={d.canEdit} orgId={orgId} membershipId={membershipId} />
            ))}
          </ul>
          {d.canEdit && cur.status === "ativo" && <AddGoal pdiId={cur.id} orgId={orgId} membershipId={membershipId} />}
        </>
      )}

      {d.canSee && cur.events.length > 0 && (
        <details className="rounded-xl border border-border p-3 text-xs">
          <summary className="cursor-pointer font-medium text-foreground">Histórico do PDI</summary>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {cur.events.map((e) => (
              <li key={e.id}>
                <span className="text-foreground">{ddmm(e.createdAt)}</span> · {e.text}
              </li>
            ))}
          </ul>
        </details>
      )}
      <PdiHistory data={d} />

      <Dialog open={!!closing} onOpenChange={(v) => !v && setClosing(null)}>
        {closing && (
          <CloseDialog
            kind={closing}
            busy={m.close.isPending}
            onConfirm={(summary) =>
              m.close.mutate(
                { pdiId: cur.id, action: closing, summary },
                {
                  onSuccess: () => {
                    toast.success(closing === "complete" ? "PDI concluído." : "PDI arquivado.");
                    setClosing(null);
                  },
                  onError: (e: Error) => toast.error(e.message),
                },
              )
            }
          />
        )}
      </Dialog>
    </div>
  );
}

function CloseDialog({ kind, busy, onConfirm }: { kind: "complete" | "archive"; busy: boolean; onConfirm: (summary: string) => void }) {
  const [summary, setSummary] = useState("");
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{kind === "complete" ? "Concluir PDI" : "Arquivar PDI"}</DialogTitle>
      </DialogHeader>
      <Label className="text-xs">{kind === "complete" ? "O que ficou de aprendizado (resumo)" : "Por que arquivar (opcional)"}</Label>
      <Textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
      <DialogFooter>
        <Button disabled={busy} onClick={() => onConfirm(summary)}>
          {kind === "complete" ? "Concluir" : "Arquivar"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function PdiHistory({ data }: { data: MemberPdi }) {
  if (!data.history.length) return null;
  return (
    <details className="rounded-xl border border-border p-3 text-xs">
      <summary className="cursor-pointer font-medium text-foreground">PDIs anteriores ({data.history.length})</summary>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        {data.history.map((h) => (
          <li key={h.id}>
            {h.title ?? "PDI"} · {h.status}
            {h.completedAt && <> em {ddmm(h.completedAt)}</>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function GoalRow({ goal: g, canEdit, orgId, membershipId }: { goal: MemberPdiGoal; canEdit: boolean; orgId: string; membershipId: string }) {
  const m = useMemberPdiMutations(orgId, membershipId);
  const [progress, setProgress] = useState(g.progress);
  const [evOpen, setEvOpen] = useState(false);
  const st = g.late ? GOAL_STATUS.atrasado : GOAL_STATUS[g.status] ?? GOAL_STATUS.a_fazer;
  const commit = (v: number) => {
    if (v === g.progress) return;
    m.patchGoal.mutate({ goalId: g.id, progress: v }, { onError: (e: Error) => toast.error(e.message) });
  };
  return (
    <li className={cn("rounded-xl border p-3", g.late ? "border-amber-500/40 bg-amber-500/5" : "border-border/70")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium">{g.title}</div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>{ORIGIN_LABEL[g.origin] ?? g.origin}</span>
            {g.focusArea && <span>Foco: {g.focusArea}</span>}
            {g.dueAt && <span className={g.late ? "font-medium text-amber-700 dark:text-amber-300" : ""}>Prazo {ddmm(g.dueAt)}</span>}
            {g.stalled && <span className="text-amber-700 dark:text-amber-300">Parada há +30 dias</span>}
            {g.teamGoalTitle && (
              <span className="inline-flex items-center gap-0.5">
                <Link2 className="h-3 w-3" /> {g.teamGoalTitle}
              </span>
            )}
          </div>
        </div>
        {canEdit ? (
          <select
            value={g.status === "atrasado" ? "em_andamento" : g.status}
            onChange={(e) => m.patchGoal.mutate({ goalId: g.id, status: e.target.value }, { onSuccess: () => setProgress(e.target.value === "concluido" ? 100 : progress) })}
            className={cn("shrink-0 rounded-full border-0 px-2.5 py-1 text-[11px] font-medium", st.cls)}
            aria-label="Status da meta"
          >
            {(["a_fazer", "em_andamento", "bloqueado", "concluido", "cancelado"] as const).map((k) => (
              <option key={k} value={k}>
                {GOAL_STATUS[k].label}
              </option>
            ))}
          </select>
        ) : (
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", st.cls)}>{st.label}</span>
        )}
      </div>
      {g.action && <p className="mt-1.5 text-xs text-muted-foreground">Ação: {g.action}</p>}
      {g.expectedEvidence && <p className="text-xs text-muted-foreground">Como comprovar: {g.expectedEvidence}</p>}
      <div className="mt-2 flex items-center gap-3">
        {canEdit ? (
          <Slider
            className="flex-1"
            value={[progress]}
            min={0}
            max={100}
            step={10}
            onValueChange={(v) => setProgress(v[0])}
            onValueCommit={(v) => commit(v[0])}
            aria-label="Andamento"
          />
        ) : (
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${g.progress}%` }} />
          </div>
        )}
        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{progress}%</span>
        {canEdit && (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setEvOpen(true)}>
            <FileCheck2 className="mr-1 h-3.5 w-3.5" /> Registrar evidência
          </Button>
        )}
      </div>
      {(g.evidences.length > 0 || g.evidence) && (
        <ul className="mt-2 space-y-0.5 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
          {g.evidence && <li>• {g.evidence}</li>}
          {g.evidences.map((e) => (
            <li key={e.id}>
              • {e.description} <span className="opacity-70">({ddmm(e.createdAt)})</span>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={evOpen} onOpenChange={setEvOpen}>
        {evOpen && (
          <EvidenceDialog
            title={g.title ?? ""}
            busy={m.evidence.isPending}
            onSave={(description) =>
              m.evidence.mutate(
                { goalId: g.id, description },
                {
                  onSuccess: () => {
                    toast.success("Evidência registrada.");
                    setEvOpen(false);
                  },
                  onError: (e: Error) => toast.error(e.message),
                },
              )
            }
          />
        )}
      </Dialog>
    </li>
  );
}

function EvidenceDialog({ title, busy, onSave }: { title: string; busy: boolean; onSave: (d: string) => void }) {
  const [text, setText] = useState("");
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Registrar evidência</DialogTitle>
      </DialogHeader>
      <p className="text-xs text-muted-foreground">{title}</p>
      <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="O que aconteceu que mostra o avanço? (fato, link, entrega)" />
      <DialogFooter>
        <Button disabled={busy || text.trim().length < 2} onClick={() => onSave(text.trim())}>
          Salvar
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function AddGoal({ pdiId, orgId, membershipId }: { pdiId: string; orgId: string; membershipId: string }) {
  const m = useMemberPdiMutations(orgId, membershipId);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", action: "", dueAt: "", expectedEvidence: "" });
  const ok = f.title.trim().length >= 2 && f.action.trim().length >= 2 && !!f.dueAt;
  if (!open)
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Plus className="mr-1 h-3.5 w-3.5" /> Nova meta
      </Button>
    );
  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <Input placeholder="Meta *" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <Textarea rows={2} placeholder="Ação concreta *" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input type="date" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} aria-label="Prazo" />
        <Input placeholder="Evidência esperada" value={f.expectedEvidence} onChange={(e) => setF({ ...f, expectedEvidence: e.target.value })} />
      </div>
      {!ok && <p className="text-[11px] text-muted-foreground">Meta, ação e prazo são obrigatórios.</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={!ok || m.addGoal.isPending}
          onClick={() => {
            if (new Date(`${f.dueAt}T23:59:59`).getTime() < Date.now() && !window.confirm("O prazo já passou. Salvar mesmo assim?")) return;
            m.addGoal.mutate(
              {
                pdiId,
                title: f.title.trim(),
                action: f.action.trim(),
                dueAt: new Date(`${f.dueAt}T12:00:00`).toISOString(),
                expectedEvidence: f.expectedEvidence.trim() || null,
              },
              {
                onSuccess: () => {
                  setF({ title: "", action: "", dueAt: "", expectedEvidence: "" });
                  setOpen(false);
                },
                onError: (e: Error) => toast.error(e.message),
              },
            );
          }}
        >
          Adicionar
        </Button>
      </div>
    </div>
  );
}
