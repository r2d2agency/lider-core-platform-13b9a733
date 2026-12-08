import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CalendarPlus, Loader2, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { QUADRANTS } from "@/lib/ninebox";
import {
  addDaysISO,
  CADENCE_LABEL,
  ddmm,
  nextReviewISO,
  ORIGIN_LABEL,
  useMemberPdiMutations,
  type Cadence,
  type GoalDraft,
  type MemberPdi,
  type PdiOrigin,
  type PdiSuggestions,
} from "@/lib/member-pdi";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { plural } from "@/lib/plural";

type Candidate = Omit<GoalDraft, "dueAt"> & { dueInDays: number; group: string };

let seq = 0;
const nk = () => `g${++seq}`;

function emptyGoal(origin: PdiOrigin = "manual"): GoalDraft {
  return { key: nk(), title: "", focusArea: "", action: "", dueAt: addDaysISO(60), expectedEvidence: "", teamGoalId: null, origin };
}

/**
 * Assistente de PDI em 3 passos, numa gaveta, sem sair da ficha:
 * 1) ponto de partida · 2) metas · 3) ritmo de revisão.
 */
export function PdiWizard({
  orgId,
  membershipId,
  data,
  teamGoals,
  open,
  onOpenChange,
  onEditProfile,
}: {
  orgId: string;
  membershipId: string;
  data: MemberPdi;
  teamGoals: Array<{ id: string; title: string }>;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEditProfile: () => void;
}) {
  const first = data.member.firstName;
  const draft = data.current?.status === "rascunho" ? data.current : null;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [aiGoals, setAiGoals] = useState<Candidate[]>([]);
  const [goals, setGoals] = useState<GoalDraft[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [cadence, setCadence] = useState<Cadence>(draft?.reviewCadence ?? "mensal");
  const [reviewAt, setReviewAt] = useState<string>("");
  const { save, patchGoal } = useMemberPdiMutations(orgId, membershipId);

  const sug = useQuery({
    queryKey: ["member-pdi-suggestions", orgId, membershipId],
    enabled: open && data.canEdit,
    queryFn: () => api<PdiSuggestions>(`/organization/${orgId}/team/${membershipId}/pdi/suggestions`),
  });

  const ai = useMutation({
    mutationFn: () =>
      api<{ goals: Array<{ title: string; focusArea?: string | null; action?: string | null; expectedEvidence?: string | null; dueInDays?: number | null }> }>(
        `/organization/${orgId}/team/${membershipId}/pdi/ai-suggestions`,
        { method: "POST", body: {} },
      ),
    onSuccess: (r) => {
      const list: Candidate[] = r.goals.map((g) => ({
        key: nk(),
        group: "ia",
        title: g.title,
        focusArea: g.focusArea ?? "",
        action: g.action ?? "",
        expectedEvidence: g.expectedEvidence ?? "",
        dueInDays: g.dueInDays ?? 60,
        teamGoalId: null,
        origin: "ia",
      }));
      setAiGoals(list);
      setPicked((p) => new Set([...p, ...list.map((c) => c.key)]));
      if (!list.length) toast.message("A IA não trouxe sugestões desta vez.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Candidatos agrupados por origem.
  const groups = useMemo(() => {
    const s = sug.data;
    const out: Array<{ id: string; title: string; items: Candidate[]; action?: { label: string; run: () => void } }> = [];
    if (draft?.goals.length) {
      out.push({
        id: "draft",
        title: "Já no rascunho",
        items: draft.goals
          .filter((g) => g.status !== "cancelado")
          .map((g) => ({
            key: `x-${g.id}`,
            existingId: g.id,
            group: "draft",
            title: g.title ?? "",
            focusArea: g.focusArea ?? "",
            action: g.action ?? "",
            expectedEvidence: g.expectedEvidence ?? "",
            teamGoalId: g.teamGoalId,
            origin: (g.origin as PdiOrigin) ?? "manual",
            originRefId: g.originRefId,
            quadrant: g.quadrant,
            dueInDays: g.dueAt ? Math.max(1, Math.round((+new Date(g.dueAt) - Date.now()) / 86_400_000)) : 60,
          })),
      });
    }
    if (!s) return out;
    const q = s.quadrant ? QUADRANTS[s.quadrant] : null;
    if (q) {
      const already = new Set((draft?.goals ?? []).map((g) => (g.title ?? "").toLowerCase()));
      const items = q.develop
        .filter((t) => !already.has(t.toLowerCase()))
        .map<Candidate>((t, i) => ({
          key: `nb-${i}`,
          group: "nine_box",
          title: t.replace(/\.$/, ""),
          focusArea: q.focus,
          action: t,
          expectedEvidence: "",
          dueInDays: 60,
          teamGoalId: null,
          origin: "nine_box",
          originRefId: s.assessmentId,
          quadrant: s.quadrant,
        }));
      if (items.length) out.push({ id: "nine_box", title: `9-Box · quadrante ${q.code} (${q.title})`, items });
    }
    if (s.profile.length)
      out.push({
        id: "perfil",
        title: `O que ${first} precisa desenvolver`,
        items: s.profile.map((p, i) => ({
          key: `pf-${i}`,
          group: "perfil",
          title: p.title,
          focusArea: p.focusArea,
          action: "",
          expectedEvidence: "",
          dueInDays: 60,
          teamGoalId: null,
          origin: "perfil",
        })),
      });
    if (s.feedback.length)
      out.push({
        id: "feedback",
        title: "Feedbacks de desenvolvimento recentes",
        items: s.feedback.map((f, i) => ({
          key: `fb-${i}`,
          group: "feedback",
          title: f.title,
          focusArea: "",
          action: f.action,
          expectedEvidence: "",
          dueInDays: 45,
          teamGoalId: null,
          origin: "feedback",
          originRefId: f.refId,
        })),
      });
    for (const r of s.roles) {
      const items = r.items.map<Candidate>((it, i) => ({
        key: `rl-${r.id}-${i}`,
        group: "modelo_cargo",
        title: it.title,
        focusArea: it.focusArea ?? "",
        action: it.action ?? "",
        expectedEvidence: it.expectedEvidence ?? "",
        dueInDays: it.dueInDays ?? 90,
        teamGoalId: null,
        origin: "modelo_cargo",
      }));
      out.push({
        id: `role-${r.id}`,
        title: `Modelo do cargo · ${r.title}`,
        items,
        action: { label: "Aplicar modelo do cargo", run: () => setPicked((p) => new Set([...p, ...items.map((x) => x.key)])) },
      });
    }
    if (aiGoals.length) out.push({ id: "ia", title: "Sugestões da IA (revise antes de usar)", items: aiGoals });
    return out;
  }, [sug.data, draft, aiGoals, first]);

  // Abrindo: rascunho existente já vem marcado; próxima 1:1 vira a 1ª revisão.
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setShowErrors(false);
    setAiGoals([]);
    setGoals([]);
    setPicked(new Set((draft?.goals ?? []).filter((g) => g.status !== "cancelado").map((g) => `x-${g.id}`)));
    const c = draft?.reviewCadence ?? "mensal";
    setCadence(c);
    setReviewAt(data.nextOneOnOne ? data.nextOneOnOne.scheduledAt.slice(0, 10) : nextReviewISO(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function toStep2(fromScratch = false) {
    const all = groups.flatMap((g) => g.items);
    const chosen = all.filter((c) => picked.has(c.key));
    const list: GoalDraft[] = chosen.map(({ dueInDays, group: _g, ...c }) => ({ ...c, dueAt: c.existingId && draft ? (draft.goals.find((g) => g.id === c.existingId)?.dueAt?.slice(0, 10) ?? addDaysISO(dueInDays)) : addDaysISO(dueInDays) }));
    if (fromScratch || !list.length) list.push(emptyGoal());
    setGoals(list);
    setStep(2);
  }

  const invalid = (g: GoalDraft) => ({ title: g.title.trim().length < 2, action: g.action.trim().length < 2, dueAt: !g.dueAt });
  const anyInvalid = goals.some((g) => Object.values(invalid(g)).some(Boolean));
  const set = (key: string, patch: Partial<GoalDraft>) => setGoals((gs) => gs.map((g) => (g.key === key ? { ...g, ...patch } : g)));

  async function submit(activate: boolean) {
    if (anyInvalid) {
      setStep(2);
      setShowErrors(true);
      return;
    }
    try {
      const iso = (d: string) => new Date(`${d}T12:00:00`).toISOString();
      // Metas que já existem: grava o que mudou (ação e prazo são obrigatórios).
      for (const g of goals.filter((x) => x.existingId)) {
        await patchGoal.mutateAsync({
          goalId: g.existingId!,
          title: g.title.trim(),
          focusArea: g.focusArea.trim() || null,
          action: g.action.trim(),
          dueAt: iso(g.dueAt),
          expectedEvidence: g.expectedEvidence.trim() || null,
          teamGoalId: g.teamGoalId,
        });
      }
      const r = await save.mutateAsync({
        reviewCadence: cadence,
        reviewAt: reviewAt ? iso(reviewAt) : null,
        keepGoalIds: draft ? goals.filter((g) => g.existingId).map((g) => g.existingId) : undefined,
        goals: goals
          .filter((g) => !g.existingId)
          .map((g) => ({
            title: g.title.trim(),
            focusArea: g.focusArea.trim() || null,
            action: g.action.trim(),
            dueAt: iso(g.dueAt),
            expectedEvidence: g.expectedEvidence.trim() || null,
            teamGoalId: g.teamGoalId,
            origin: g.origin,
            originRefId: g.originRefId ?? null,
            quadrant: g.quadrant ?? null,
          })),
        activate,
      });
      toast.success(activate ? `PDI do ${first} ativado — próxima revisão em ${ddmm(r.reviewAt)}` : "Rascunho do PDI salvo.");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o PDI.");
    }
  }

  const busy = save.isPending || patchGoal.isPending;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{draft ? `Revisar e ativar o PDI de ${first}` : `Criar PDI de ${first}`}</SheetTitle>
          <SheetDescription>Cada meta tem uma ação, um prazo e uma forma de comprovar.</SheetDescription>
        </SheetHeader>

        <ol className="mt-4 flex gap-2 text-[11px]">
          {["Ponto de partida", "Metas", "Ritmo"].map((t, i) => (
            <li
              key={t}
              className={cn(
                "flex-1 rounded-full px-3 py-1.5 text-center font-medium",
                step === i + 1 ? "bg-foreground text-background" : step > i + 1 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-secondary text-muted-foreground",
              )}
            >
              {i + 1}. {t}
            </li>
          ))}
        </ol>

        {!data.member.profileComplete && step < 3 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span className="min-w-0 flex-1">
              Para um PDI melhor, complete o cargo e o que {first} precisa desenvolver (2 min).
            </span>
            <Button size="sm" variant="outline" onClick={onEditProfile}>
              Completar perfil
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-muted-foreground">Marque de onde partir. Você ajusta tudo no próximo passo.</p>
            {sug.isLoading && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Buscando sugestões…
              </div>
            )}
            {groups.map((g) => (
              <div key={g.id} className="rounded-2xl border border-border p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</div>
                  {g.action && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={g.action.run}>
                      <Wand2 className="mr-1 h-3 w-3" /> {g.action.label}
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5">
                  {g.items.map((c) => (
                    <label key={c.key} className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 text-sm hover:bg-secondary/50">
                      <Checkbox
                        className="mt-0.5"
                        checked={picked.has(c.key)}
                        onCheckedChange={(v) =>
                          setPicked((p) => {
                            const n = new Set(p);
                            if (v) n.add(c.key);
                            else n.delete(c.key);
                            return n;
                          })
                        }
                      />
                      <span className="min-w-0">
                        {c.title}
                        {c.action && c.action !== c.title && <span className="block text-xs text-muted-foreground">{c.action}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {!sug.isLoading && groups.length === 0 && (
              <p className="rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
                Ainda não há 9-Box, pontos a desenvolver, feedbacks ou modelo do cargo para sugerir. Use a IA ou comece do zero.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => ai.mutate()} disabled={ai.isPending}>
                {ai.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                Sugerir metas com IA
              </Button>
              <Button variant="ghost" onClick={() => toStep2(true)}>
                Começar do zero
              </Button>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button onClick={() => toStep2(false)}>Continuar ({picked.size})</Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-4 space-y-3">
            {goals.length > data.maxGoalsHint && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                Recomendamos até {data.maxGoalsHint} metas ativas. Com {goals.length}, fica difícil acompanhar — considere deixar algumas para o próximo ciclo.
              </div>
            )}
            {goals.map((g, i) => {
              const err = showErrors ? invalid(g) : { title: false, action: false, dueAt: false };
              return (
                <div key={g.key} className="space-y-2 rounded-2xl border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Meta {i + 1} · {ORIGIN_LABEL[g.origin] ?? g.origin}
                    </span>
                    <button
                      type="button"
                      aria-label="Remover meta"
                      onClick={() => setGoals((gs) => gs.filter((x) => x.key !== g.key))}
                      className="rounded-full p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div>
                    <Label className="text-xs">Meta *</Label>
                    <Input value={g.title} onChange={(e) => set(g.key, { title: e.target.value })} placeholder="Ex.: Conduzir reuniões de alinhamento do time" className={cn(err.title && "border-rose-500")} />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <Label className="text-xs">Foco / competência</Label>
                      <Input value={g.focusArea} onChange={(e) => set(g.key, { focusArea: e.target.value })} placeholder="Ex.: Comunicação" />
                    </div>
                    <div>
                      <Label className="text-xs">Prazo *</Label>
                      <Input type="date" value={g.dueAt} onChange={(e) => set(g.key, { dueAt: e.target.value })} className={cn(err.dueAt && "border-rose-500")} />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Ação concreta *</Label>
                    <Textarea rows={2} value={g.action} onChange={(e) => set(g.key, { action: e.target.value })} placeholder="O que vai fazer, na prática" className={cn(err.action && "border-rose-500")} />
                    {err.action && <p className="mt-1 text-[11px] text-rose-600">Toda meta precisa de uma ação.</p>}
                  </div>
                  <div>
                    <Label className="text-xs">Evidência esperada</Label>
                    <Input value={g.expectedEvidence} onChange={(e) => set(g.key, { expectedEvidence: e.target.value })} placeholder="Como vamos saber que aconteceu" />
                  </div>
                  {teamGoals.length > 0 && (
                    <div>
                      <Label className="text-xs">Serve a qual meta do time? (opcional)</Label>
                      <Select value={g.teamGoalId ?? "none"} onValueChange={(v) => set(g.key, { teamGoalId: v === "none" ? null : v })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Nenhuma</SelectItem>
                          {teamGoals.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              );
            })}
            <Button variant="outline" size="sm" onClick={() => setGoals((gs) => [...gs, emptyGoal()])}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar meta
            </Button>
            {showErrors && anyInvalid && <p className="text-xs text-rose-600">Preencha meta, ação e prazo em todas as metas.</p>}
            <div className="flex justify-between gap-2 border-t border-border pt-4">
              <Button variant="ghost" onClick={() => setStep(1)}>
                Voltar
              </Button>
              <Button
                disabled={!goals.length}
                onClick={() => {
                  if (anyInvalid) return setShowErrors(true);
                  const past = goals.filter((g) => new Date(`${g.dueAt}T23:59:59`).getTime() < Date.now());
                  if (past.length && !window.confirm(past.length === 1 ? "O prazo de uma meta já passou. Continuar mesmo assim?" : `O prazo de ${past.length} metas já passou. Continuar mesmo assim?`)) return;
                  setStep(3);
                }}
              >
                Continuar
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-4 space-y-4">
            <div>
              <Label className="text-xs">Cadência de revisão</Label>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {(["quinzenal", "mensal", "trimestral"] as Cadence[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setCadence(c);
                      if (!data.nextOneOnOne) setReviewAt(nextReviewISO(c));
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-sm",
                      cadence === c ? "border-foreground bg-foreground text-background" : "border-border hover:bg-secondary",
                    )}
                  >
                    {CADENCE_LABEL[c]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label className="text-xs">Primeira revisão</Label>
              <Input type="date" value={reviewAt} onChange={(e) => setReviewAt(e.target.value)} />
              <p className="mt-1 text-[11px] text-muted-foreground">
                {data.nextOneOnOne ? (
                  <>Sugerimos o próximo 1:1, em {ddmm(data.nextOneOnOne.scheduledAt)}. A pauta ganha o item “Revisar PDI”.</>
                ) : (
                  <>
                    Não há 1:1 agendado.{" "}
                    <Link to="/app/one-on-ones" search={{ para: data.member.userId } as never} className="inline-flex items-center gap-1 text-primary hover:underline">
                      <CalendarPlus className="h-3 w-3" /> Agendar 1:1
                    </Link>
                  </>
                )}
              </p>
            </div>
            <div className="rounded-xl bg-secondary/40 p-3 text-xs text-muted-foreground">
              {plural(goals.length, "meta", "metas")} · revisão {CADENCE_LABEL[cadence].toLowerCase()}
              {reviewAt && <> · primeira em {ddmm(`${reviewAt}T12:00:00`)}</>}
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
              <Button variant="ghost" onClick={() => setStep(2)}>
                Voltar
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" disabled={busy} onClick={() => submit(false)}>
                  Salvar como rascunho
                </Button>
                <Button disabled={busy} onClick={() => submit(true)}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Ativar PDI
                </Button>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
