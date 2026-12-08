import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Compass,
  History,
  Info,
  Loader2,
  Plus,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  ASPIRATION,
  COMPETENCY_GUIDE,
  COMPETENCY_HELP,
  CONCEPTS,
  CONCEPTS_NOTE,
  LEVEL_LABEL,
  NO_EVIDENCE_LABEL,
  POTENTIAL_GUIDE,
  POTENTIAL_HELP,
  QUADRANTS,
  SCALE,
  TONE_CLS,
  quadrantCode,
  scoreSummary,
  useNineBox,
  useNineBoxMutations,
  type NineBoxAction,
  type NineBoxAssessment,
  type ScoreItem,
} from "@/lib/ninebox";
import { plural } from "@/lib/plural";

type Tab = "posicao" | "avaliar" | "plano" | "historico";

export function NineBoxPanel({
  orgId,
  membershipId,
  name,
  open,
  onOpenChange,
  initialTab,
}: {
  orgId: string;
  membershipId: string | null;
  name: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initialTab?: Tab;
}) {
  const q = useNineBox(orgId, open ? membershipId : null);
  const [tab, setTab] = useState<Tab>(initialTab ?? "posicao");
  useEffect(() => {
    if (open) setTab(initialTab ?? "posicao");
  }, [open, membershipId, initialTab]);

  const current = q.data?.assessments[0] ?? null;
  const code = current?.quadrant ?? null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">Nine Box</div>
          <SheetTitle className="font-display text-2xl">{name}</SheetTitle>
          <SheetDescription>
            Competências e aderência ao cargo × potencial. Apoio à gestão — não é decisão automática de promoção ou desligamento.
          </SheetDescription>
        </SheetHeader>

        {q.isLoading || !q.data || !membershipId ? (
          <div className="grid place-items-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mt-5">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="posicao">Posição</TabsTrigger>
              <TabsTrigger value="avaliar">Avaliar</TabsTrigger>
              <TabsTrigger value="plano">
                Plano
                {q.data.actions.filter((a) => a.status === "todo" || a.status === "doing").length > 0 && (
                  <span className="ml-1 rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">
                    {q.data.actions.filter((a) => a.status === "todo" || a.status === "doing").length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="historico">Histórico</TabsTrigger>
            </TabsList>

            <TabsContent value="posicao" className="mt-5 space-y-5">
              {current && code ? (
                <>
                  <PositionHeader assessment={current} />
                  <QuadrantGuide
                    code={code}
                    onAdd={(title) => setTab("plano")}
                    addable={{ orgId, membershipId, assessmentId: current.id, existing: q.data.actions }}
                  />
                </>
              ) : (
                <EmptyPosition incomplete={!!current} onStart={() => setTab("avaliar")} />
              )}
              <ConceptsBox />
            </TabsContent>

            <TabsContent value="avaliar" className="mt-5">
              <AssessmentForm
                orgId={orgId}
                membershipId={membershipId}
                data={q.data}
                last={current}
                onSaved={() => setTab("posicao")}
              />
            </TabsContent>

            <TabsContent value="plano" className="mt-5">
              <ActionPlan orgId={orgId} membershipId={membershipId} actions={q.data.actions} current={current} />
            </TabsContent>

            <TabsContent value="historico" className="mt-5">
              <HistoryView assessments={q.data.assessments} actions={q.data.actions} />
            </TabsContent>
          </Tabs>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Posição

function MiniMatrix({ code }: { code: string | null }) {
  return (
    <div className="grid w-[132px] shrink-0 grid-cols-3 gap-1">
      {[3, 2, 1].map((c) =>
        [1, 2, 3].map((p) => {
          const k = quadrantCode(c, p)!;
          const on = k === code;
          return (
            <div
              key={k}
              className={cn(
                "grid h-10 place-items-center rounded-md border text-[10px] font-semibold",
                on ? TONE_CLS[QUADRANTS[k].tone] + " ring-2 ring-primary/50" : "border-border bg-secondary/40 text-muted-foreground/60",
              )}
            >
              {k}
            </div>
          );
        }),
      )}
    </div>
  );
}

function PositionHeader({ assessment }: { assessment: NineBoxAssessment }) {
  const qd = QUADRANTS[assessment.quadrant!];
  const asp = ASPIRATION.find((a) => a.value === assessment.aspiration);
  return (
    <div className={cn("flex gap-4 rounded-2xl border p-4", TONE_CLS[qd.tone])}>
      <MiniMatrix code={assessment.quadrant} />
      <div className="min-w-0 text-foreground">
        <div className="text-[11px] font-semibold uppercase tracking-widest opacity-80">Quadrante {qd.code}</div>
        <div className="mt-0.5 font-display text-xl leading-tight">{qd.profile}</div>
        <div className="mt-1 text-xs text-muted-foreground">{qd.title}</div>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <Chip label="Competências" value={`${LEVEL_LABEL[assessment.competencyLevel!]} · ${fmt(assessment.competencyAvg)}`} />
          <Chip label="Potencial" value={`${LEVEL_LABEL[assessment.potentialLevel!]} · ${fmt(assessment.potentialAvg)}`} />
          {asp && <Chip label="Aspiração" value={asp.label} />}
        </div>
        <div className="mt-2 text-[11px] text-muted-foreground">
          Avaliado em {new Date(assessment.createdAt).toLocaleDateString("pt-BR")}
          {assessment.assessorName ? ` por ${assessment.assessorName}` : ""}
        </div>
      </div>
    </div>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background/80 px-2 py-0.5">
      <span className="text-muted-foreground">{label}:</span> <span className="font-medium text-foreground">{value}</span>
    </span>
  );
}

function EmptyPosition({ incomplete, onStart }: { incomplete: boolean; onStart: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-6 text-center">
      <Target className="mx-auto h-7 w-7 text-muted-foreground" />
      <div className="mt-2 font-medium">{incomplete ? "Avaliação incompleta" : "Ainda sem avaliação"}</div>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
        {incomplete
          ? "A última avaliação não teve critérios suficientes para gerar uma classificação. Avalie pelo menos 3 de cada 4 critérios."
          : "Avalie as competências e o potencial: o sistema calcula as médias e posiciona a pessoa na matriz automaticamente."}
      </p>
      <Button className="mt-4" onClick={onStart}>
        Avaliar agora
      </Button>
    </div>
  );
}

/** Os quatro blocos de orientação do quadrante. Com `addable`, cada sugestão vira ação do plano. */
export function QuadrantGuide({
  code,
  addable,
  onAdd,
}: {
  code: string;
  addable?: { orgId: string; membershipId: string; assessmentId: string; existing: NineBoxAction[] };
  onAdd?: (title: string) => void;
}) {
  const qd = QUADRANTS[code];
  return (
    <div className="space-y-3">
      <GuideBlock icon={Info} title="O que significa?">
        <p>{qd.meaning}</p>
      </GuideBlock>
      <GuideBlock icon={Compass} title="Interpretação gerencial">
        <p>
          <span className="font-medium text-foreground">{qd.profile}</span> Foco de desenvolvimento: {qd.focus.charAt(0).toLowerCase() + qd.focus.slice(1)}
        </p>
        <p className="mt-1.5 text-xs">Use como apoio à decisão — considere o contexto, as oportunidades oferecidas e as evidências observadas.</p>
      </GuideBlock>
      <GuideBlock icon={Target} title="O que o líder deve fazer?">
        <SuggestionList items={qd.leader} code={code} addable={addable} onAdd={onAdd} />
      </GuideBlock>
      <GuideBlock icon={Sparkles} title="Como desenvolver?">
        <SuggestionList items={qd.develop} code={code} addable={addable} onAdd={onAdd} />
      </GuideBlock>
    </div>
  );
}

function GuideBlock({ icon: Icon, title, children }: { icon: typeof Info; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-3.5 w-3.5" />
        </span>
        {title}
      </div>
      <div className="text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function SuggestionList({
  items,
  code,
  addable,
  onAdd,
}: {
  items: string[];
  code: string;
  addable?: { orgId: string; membershipId: string; assessmentId: string; existing: NineBoxAction[] };
  onAdd?: (title: string) => void;
}) {
  return (
    <ul className="space-y-1.5">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/70" />
          <span className="flex-1">{t}</span>
          {addable && <AddSuggestion title={t} code={code} addable={addable} onAdd={onAdd} />}
        </li>
      ))}
    </ul>
  );
}

function AddSuggestion({
  title,
  code,
  addable,
  onAdd,
}: {
  title: string;
  code: string;
  addable: { orgId: string; membershipId: string; assessmentId: string; existing: NineBoxAction[] };
  onAdd?: (title: string) => void;
}) {
  const { addAction } = useNineBoxMutations(addable.orgId, addable.membershipId);
  const already = addable.existing.some((a) => a.title === title && a.status !== "canceled");
  if (already) return <span className="shrink-0 text-[11px] text-emerald-600 dark:text-emerald-400">No plano</span>;
  return (
    <button
      type="button"
      disabled={addAction.isPending}
      onClick={() =>
        addAction.mutate(
          { title, origin: "suggested", quadrant: code, assessmentId: addable.assessmentId },
          {
            onSuccess: () => {
              toast.success("Ação incluída no plano. Defina prazo e responsável.");
              onAdd?.(title);
            },
            onError: (e: Error) => toast.error(e.message),
          },
        )
      }
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-secondary"
    >
      <Plus className="h-3 w-3" /> Plano
    </button>
  );
}

export function ConceptsBox() {
  return (
    <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm">
      <div className="mb-2 font-semibold text-amber-700 dark:text-amber-400">Desempenho, potencial e aspiração são coisas diferentes</div>
      <ul className="space-y-1 text-muted-foreground">
        {CONCEPTS.map((c) => (
          <li key={c.term}>
            <span className="font-medium text-foreground">{c.term}:</span> {c.text}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{CONCEPTS_NOTE}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Avaliar

function AssessmentForm({
  orgId,
  membershipId,
  data,
  last,
  onSaved,
}: {
  orgId: string;
  membershipId: string;
  data: NonNullable<ReturnType<typeof useNineBox>["data"]>;
  last: NineBoxAssessment | null;
  onSaved: () => void;
}) {
  const { assess } = useNineBoxMutations(orgId, membershipId);
  const prev = (list: ScoreItem[] | undefined, key: string) => list?.find((s) => s.key === key)?.score ?? undefined;
  const [comp, setComp] = useState<Record<string, number | null | undefined>>(() =>
    Object.fromEntries(data.criteria.competency.map((c) => [c.key, prev(last?.competencyScores, c.key)])),
  );
  const [pot, setPot] = useState<Record<string, number | null | undefined>>(() =>
    Object.fromEntries(data.criteria.potential.map((c) => [c.key, prev(last?.potentialScores, c.key)])),
  );
  const [aspiration, setAspiration] = useState<string>(last?.aspiration ?? "unknown");
  const [evidenceNotes, setEvidenceNotes] = useState("");
  const [notes, setNotes] = useState("");

  const compItems = data.criteria.competency.map((c) => ({ ...c, score: comp[c.key] ?? null }));
  const potItems = data.criteria.potential.map((c) => ({ ...c, score: pot[c.key] ?? null }));
  const cs = scoreSummary(compItems);
  const ps = scoreSummary(potItems);
  const preview = quadrantCode(cs.level, ps.level);
  const answered = [...Object.values(comp), ...Object.values(pot)].filter((v) => v !== undefined).length;
  const total = data.criteria.competency.length + data.criteria.potential.length;

  const save = () =>
    assess.mutate(
      {
        competencyScores: compItems,
        potentialScores: potItems,
        aspiration,
        evidenceNotes: evidenceNotes || null,
        notes: notes || null,
      },
      {
        onSuccess: (a) => {
          toast.success(a.quadrant ? `Avaliação salva · quadrante ${a.quadrant}` : "Avaliação salva como incompleta");
          onSaved();
        },
        onError: (e: Error) => toast.error(e.message),
      },
    );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SectionTitle n={1} title="Competências e aderência ao cargo" sub={data.roles.length ? `Cargo: ${data.roles.join(", ")}` : undefined} />
        <p className="text-sm text-muted-foreground">{COMPETENCY_GUIDE}</p>
        {data.criteria.competency.map((c) => (
          <CriterionRow
            key={c.key}
            label={c.label}
            help={COMPETENCY_HELP[c.key] ?? "Competência definida para o cargo."}
            value={comp[c.key]}
            onChange={(v) => setComp((s) => ({ ...s, [c.key]: v }))}
          />
        ))}
        <SummaryLine label="Competências" s={cs} total={compItems.length} />
      </section>

      <section className="space-y-3">
        <SectionTitle n={2} title="Potencial" />
        <div className="space-y-1.5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">
          {POTENTIAL_GUIDE.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        {data.criteria.potential.map((c) => (
          <CriterionRow
            key={c.key}
            label={c.label}
            help={POTENTIAL_HELP[c.key]}
            value={pot[c.key]}
            onChange={(v) => setPot((s) => ({ ...s, [c.key]: v }))}
          />
        ))}
        <SummaryLine label="Potencial" s={ps} total={potItems.length} />
      </section>

      <section className="space-y-3">
        <SectionTitle n={3} title="Aspiração e evidências" />
        <div>
          <div className="mb-1.5 text-sm font-medium">Qual é a aspiração da pessoa?</div>
          <div className="grid grid-cols-2 gap-2">
            {ASPIRATION.map((a) => (
              <button
                key={a.value}
                type="button"
                onClick={() => setAspiration(a.value)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left text-xs transition",
                  aspiration === a.value ? "border-primary bg-primary/10 text-foreground" : "border-border hover:bg-secondary",
                )}
              >
                {a.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">{CONCEPTS_NOTE}</p>
        </div>
        <div className="rounded-xl border border-border bg-secondary/30 p-3 text-xs text-muted-foreground">
          <div className="mb-1 font-medium text-foreground">Evidências complementares do LiderCore</div>
          <ul className="space-y-0.5">
            <li>Feedbacks nos últimos 6 meses: <b className="text-foreground">{data.evidence.feedbacks6m}</b></li>
            <li>
              PDIs: <b className="text-foreground">{data.evidence.pdis}</b>
              {Object.keys(data.evidence.pdiByStatus).length > 0 &&
                ` (${Object.entries(data.evidence.pdiByStatus)
                  .map(([k, v]) => `${v} ${k}`)
                  .join(", ")})`}
            </li>
            <li>Ações do plano Nine Box concluídas: <b className="text-foreground">{data.actions.filter((a) => a.status === "done").length}</b></li>
          </ul>
          <p className="mt-1.5">Elas apoiam sua análise, mas não substituem a avaliação dos critérios.</p>
        </div>
        <Textarea
          value={evidenceNotes}
          onChange={(e) => setEvidenceNotes(e.target.value)}
          placeholder="Evidências observadas (situações concretas que sustentam as notas)"
          rows={3}
        />
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observações e acordos com o colaborador (opcional)" rows={2} />
      </section>

      <div className="sticky bottom-0 -mx-6 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-6 py-3 backdrop-blur">
        <div className="text-xs text-muted-foreground">
          {preview ? (
            <>
              Resultado: <b className="text-foreground">quadrante {preview}</b> · {QUADRANTS[preview].profile}
            </>
          ) : (
            <>
              <b className="text-foreground">Avaliação incompleta</b> · {answered}/{total} critérios respondidos
            </>
          )}
        </div>
        <Button onClick={save} disabled={assess.isPending || answered === 0}>
          {assess.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Salvar avaliação
        </Button>
      </div>
    </div>
  );
}

function SectionTitle({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{n}</span>
      <div>
        <div className="font-display text-lg leading-tight">{title}</div>
        {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
      </div>
    </div>
  );
}

function CriterionRow({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help: string;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="text-sm font-medium">{label}</div>
      <div className="text-xs text-muted-foreground">{help}</div>
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        {SCALE.map((s) => (
          <button
            key={s.value}
            type="button"
            title={s.hint}
            onClick={() => onChange(s.value)}
            className={cn(
              "rounded-lg border px-1 py-1.5 text-center transition",
              value === s.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary",
            )}
          >
            <div className="text-sm font-semibold">{s.value}</div>
            <div className="text-[9px] leading-tight opacity-80">{s.label}</div>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange(null)}
        className={cn(
          "mt-1.5 w-full rounded-lg border px-2 py-1 text-[11px] transition",
          value === null ? "border-foreground/40 bg-secondary text-foreground" : "border-dashed border-border text-muted-foreground hover:bg-secondary",
        )}
      >
        {NO_EVIDENCE_LABEL}
      </button>
      {typeof value === "number" && <div className="mt-1 text-[11px] text-muted-foreground">{SCALE[value - 1].hint}</div>}
    </div>
  );
}

function SummaryLine({ label, s, total }: { label: string; s: ReturnType<typeof scoreSummary>; total: number }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-secondary/50 px-3 py-2 text-sm">
      <span className="text-muted-foreground">
        {label}: {s.rated}/{total} avaliados
      </span>
      <span className="font-medium">
        {s.avg == null ? "Avaliação incompleta" : `Média ${fmt(s.avg)} · ${LEVEL_LABEL[s.level!]}`}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- Plano

const STATUS: Record<NineBoxAction["status"], { label: string; cls: string }> = {
  todo: { label: "A fazer", cls: "bg-secondary text-foreground" },
  doing: { label: "Em andamento", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  done: { label: "Concluída", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  canceled: { label: "Cancelada", cls: "bg-muted text-muted-foreground line-through" },
};

function ActionPlan({
  orgId,
  membershipId,
  actions,
  current,
}: {
  orgId: string;
  membershipId: string;
  actions: NineBoxAction[];
  current: NineBoxAssessment | null;
}) {
  const { addAction } = useNineBoxMutations(orgId, membershipId);
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [responsible, setResponsible] = useState("");
  const open = actions.filter((a) => a.status === "todo" || a.status === "doing");
  const closed = actions.filter((a) => a.status === "done" || a.status === "canceled");

  const add = () =>
    addAction.mutate(
      {
        title,
        origin: "custom",
        dueAt: dueAt ? new Date(dueAt + "T12:00:00").toISOString() : null,
        responsible: responsible || null,
        quadrant: current?.quadrant ?? null,
        assessmentId: current?.id ?? null,
      },
      {
        onSuccess: () => {
          setTitle("");
          setDueAt("");
          setResponsible("");
          toast.success("Ação incluída no plano.");
        },
        onError: (e: Error) => toast.error(e.message),
      },
    );

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Transforme as recomendações do quadrante em ações concretas. Inclua sugestões na aba <b>Posição</b> ou crie ações próprias aqui.
        As ações entram no PDI da pessoa (se ainda não houver PDI, criamos um rascunho para você revisar e ativar).
      </p>

      <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
        <div className="text-sm font-semibold">Nova ação</div>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Participar do projeto de melhoria do processo comercial" />
        <div className="grid gap-2 sm:grid-cols-2">
          <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          <Input value={responsible} onChange={(e) => setResponsible(e.target.value)} placeholder="Responsável pela execução" />
        </div>
        <Button size="sm" onClick={add} disabled={title.trim().length < 2 || addAction.isPending}>
          <Plus className="mr-1 h-4 w-4" /> Incluir no plano
        </Button>
      </div>

      {open.length === 0 && closed.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          <ClipboardList className="mx-auto mb-2 h-6 w-6" /> Nenhuma ação no plano ainda.
        </div>
      )}
      <div className="space-y-3">
        {open.map((a) => (
          <ActionCard key={a.id} orgId={orgId} membershipId={membershipId} action={a} />
        ))}
      </div>
      {closed.length > 0 && (
        <details className="rounded-2xl border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">Concluídas e canceladas ({closed.length})</summary>
          <div className="mt-3 space-y-3">
            {closed.map((a) => (
              <ActionCard key={a.id} orgId={orgId} membershipId={membershipId} action={a} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function ActionCard({ orgId, membershipId, action }: { orgId: string; membershipId: string; action: NineBoxAction }) {
  const { updateAction } = useNineBoxMutations(orgId, membershipId);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState({
    dueAt: action.dueAt?.slice(0, 10) ?? "",
    responsible: action.responsible ?? "",
    notes: action.notes ?? "",
    result: action.result ?? "",
    evidence: action.evidence ?? "",
  });
  const late = action.dueAt && action.status !== "done" && action.status !== "canceled" && new Date(action.dueAt) < new Date();
  const patch = (body: Record<string, unknown>, msg?: string) =>
    updateAction.mutate({ id: action.id, ...body }, { onSuccess: () => msg && toast.success(msg), onError: (e: Error) => toast.error(e.message) });

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium">{action.title}</div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {action.quadrant && <span>Quadrante {action.quadrant}</span>}
            <span>{action.origin === "suggested" ? "Sugerida pelo sistema" : "Personalizada"}</span>
            {action.dueAt && (
              <span className={late ? "font-medium text-rose-600 dark:text-rose-400" : ""}>
                Prazo {new Date(action.dueAt).toLocaleDateString("pt-BR")}
                {late ? " · atrasada" : ""}
              </span>
            )}
            {action.responsible && <span>Responsável: {action.responsible}</span>}
          </div>
        </div>
        <select
          value={action.status}
          onChange={(e) => patch({ status: e.target.value }, "Status atualizado")}
          className={cn("shrink-0 rounded-full border-0 px-2.5 py-1 text-[11px] font-medium", STATUS[action.status].cls)}
        >
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </div>
      {!edit && (action.notes || action.result || action.evidence) && (
        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
          {action.notes && <p><b className="text-foreground">Acordos:</b> {action.notes}</p>}
          {action.result && <p><b className="text-foreground">Resultado:</b> {action.result}</p>}
          {action.evidence && <p><b className="text-foreground">Evidências:</b> {action.evidence}</p>}
        </div>
      )}
      {edit ? (
        <div className="mt-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input type="date" value={draft.dueAt} onChange={(e) => setDraft({ ...draft, dueAt: e.target.value })} />
            <Input value={draft.responsible} onChange={(e) => setDraft({ ...draft, responsible: e.target.value })} placeholder="Responsável" />
          </div>
          <Textarea rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Observações e acordos com o colaborador" />
          <Textarea rows={2} value={draft.result} onChange={(e) => setDraft({ ...draft, result: e.target.value })} placeholder="Resultado alcançado" />
          <Textarea rows={2} value={draft.evidence} onChange={(e) => setDraft({ ...draft, evidence: e.target.value })} placeholder="Evidências de evolução" />
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                patch(
                  {
                    dueAt: draft.dueAt ? new Date(draft.dueAt + "T12:00:00").toISOString() : null,
                    responsible: draft.responsible || null,
                    notes: draft.notes || null,
                    result: draft.result || null,
                    evidence: draft.evidence || null,
                  },
                  "Ação atualizada",
                );
                setEdit(false);
              }}
            >
              Salvar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEdit(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setEdit(true)} className="mt-2 text-xs font-medium text-primary hover:underline">
          Prazo, responsável, acordos e resultado
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Histórico

function HistoryView({ assessments, actions }: { assessments: NineBoxAssessment[]; actions: NineBoxAction[] }) {
  const series = useMemo(
    () =>
      [...assessments]
        .reverse()
        .map((a) => ({
          date: new Date(a.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
          competencias: a.competencyAvg,
          potencial: a.potentialAvg,
        })),
    [assessments],
  );
  if (assessments.length === 0)
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        <History className="mx-auto mb-2 h-6 w-6" /> O histórico aparece a partir da primeira avaliação. Cada nova avaliação preserva as anteriores.
      </div>
    );

  const complete = assessments.filter((a) => a.quadrant);
  const [now, before] = complete;
  const trend = now && before ? trendOf(now, before) : null;

  return (
    <div className="space-y-5">
      {trend && (
        <div className={cn("flex items-center gap-3 rounded-2xl border p-4 text-sm", trend.cls)}>
          <trend.icon className="h-5 w-5 shrink-0" />
          <div>
            <div className="font-medium text-foreground">{trend.title}</div>
            <div className="text-xs text-muted-foreground">
              De {before.quadrant} ({new Date(before.createdAt).toLocaleDateString("pt-BR")}) para {now.quadrant}. {trend.detail}
            </div>
          </div>
        </div>
      )}

      {series.length > 1 && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="mb-2 flex items-center justify-between text-sm font-semibold">
            Evolução das médias
            <span className="flex gap-3 text-[11px] font-normal text-muted-foreground">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--chart-4)]" /> Competências</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" /> Potencial</span>
            </span>
          </div>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={series} margin={{ left: -24, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="date" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis domain={[1, 5]} ticks={[1, 2.5, 3.5, 5]} stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12, color: "var(--popover-foreground)" }}
              />
              <Line type="monotone" dataKey="competencias" name="Competências" stroke="var(--chart-4)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
              <Line type="monotone" dataKey="potencial" name="Potencial" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <ol className="relative space-y-3 border-l border-border pl-5">
        {assessments.map((a) => {
          const qd = a.quadrant ? QUADRANTS[a.quadrant] : null;
          const linked = actions.filter((x) => x.quadrant === a.quadrant && x.status === "done").length;
          return (
            <li key={a.id} className="relative">
              <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />
              <div className="rounded-xl border border-border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-medium">
                    {qd ? (
                      <span className={cn("mr-2 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold", TONE_CLS[qd.tone])}>{a.quadrant}</span>
                    ) : (
                      <span className="mr-2 rounded-md border border-dashed border-border px-1.5 py-0.5 text-[11px]">Incompleta</span>
                    )}
                    {qd?.profile ?? "Sem classificação"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {new Date(a.createdAt).toLocaleDateString("pt-BR")}
                    {a.assessorName ? ` · ${a.assessorName}` : ""}
                  </div>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Competências {fmt(a.competencyAvg)} · Potencial {fmt(a.potentialAvg)}
                  {linked > 0 ? ` · ${plural(linked, "ação concluída", "ações concluídas")} neste quadrante` : ""}
                </div>
                {a.evidenceNotes && <p className="mt-1.5 text-xs text-muted-foreground">“{a.evidenceNotes}”</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function trendOf(now: NineBoxAssessment, before: NineBoxAssessment) {
  const dc = (now.competencyLevel ?? 0) - (before.competencyLevel ?? 0);
  const dp = (now.potentialLevel ?? 0) - (before.potentialLevel ?? 0);
  if (dc > 0 || dp > 0)
    if (dc >= 0 && dp >= 0)
      return { title: "Avanço", detail: "Evoluiu em relação à avaliação anterior.", icon: ArrowUpRight, cls: "border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400" };
  if (dc < 0 || dp < 0)
    if (dc <= 0 && dp <= 0)
      return { title: "Retrocesso", detail: "Investigue as causas e revise o plano de desenvolvimento.", icon: ArrowDownRight, cls: "border-rose-500/30 bg-rose-500/5 text-rose-600 dark:text-rose-400" };
  if (dc === 0 && dp === 0)
    return { title: "Estagnação", detail: "Mesma posição da avaliação anterior — vale revisar as ações do plano.", icon: ArrowRight, cls: "border-amber-500/30 bg-amber-500/5 text-amber-600 dark:text-amber-400" };
  return { title: "Movimento misto", detail: "Avançou em uma dimensão e recuou na outra.", icon: ArrowRight, cls: "border-sky-500/30 bg-sky-500/5 text-sky-600 dark:text-sky-400" };
}

function fmt(v: number | null | undefined) {
  return v == null ? "—" : v.toFixed(2).replace(".", ",");
}

/** Cartão da Nine Box no perfil do liderado: quadrante atual e atalho para o painel completo. */
export function NineBoxCard({
  orgId,
  membershipId,
  name,
  onOpenPdi,
}: {
  orgId: string;
  membershipId: string;
  name: string;
  onOpenPdi?: () => void;
}) {
  const q = useNineBox(orgId, membershipId);
  const [open, setOpen] = useState(false);
  const current = q.data?.assessments[0] ?? null;
  const qd = current?.quadrant ? QUADRANTS[current.quadrant] : null;
  const pending = q.data?.actions.filter((a) => a.status === "todo" || a.status === "doing").length ?? 0;
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start gap-4">
        <MiniMatrix code={current?.quadrant ?? null} />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">Nine Box</div>
          {qd ? (
            <>
              <div className="mt-0.5 font-display text-lg leading-tight">
                {current!.quadrant} · {qd.profile}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Avaliado em {new Date(current!.createdAt).toLocaleDateString("pt-BR")} · {plural(pending, "ação em aberto", "ações em aberto")} no PDI
                {q.data?.pdi?.status === "rascunho" && " (rascunho)"}
              </div>
            </>
          ) : (
            <div className="mt-1 text-sm text-muted-foreground">
              {q.isLoading ? "Carregando…" : current ? "Última avaliação incompleta." : "Ainda não avaliado na Nine Box."}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {/* Sem botão enquanto carrega: não pisca "Avaliar agora" antes de mostrar a posição. */}
            {!q.isLoading && (
              <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
                {qd ? "Ver posição, plano e histórico" : "Avaliar agora"}
              </Button>
            )}
            {onOpenPdi && pending > 0 && (
              <Button size="sm" variant="ghost" onClick={onOpenPdi}>
                Ver no PDI →
              </Button>
            )}
          </div>
        </div>
      </div>
      <NineBoxPanel
        orgId={orgId}
        membershipId={membershipId}
        name={name}
        open={open}
        initialTab={qd ? "posicao" : "avaliar"}
        onOpenChange={setOpen}
      />
    </div>
  );
}
