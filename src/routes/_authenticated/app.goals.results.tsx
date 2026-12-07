import { plural } from "@/lib/plural";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  HandHelping,
  HelpCircle,
  Loader2,
  Plus,
  Users,
  MessageSquare,
  Send,
  Sparkles,
  Target,
  ThumbsUp,
} from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  CADENCE_LABEL,
  CONFIDENCE_LABEL,
  FAROL_META,
  STATUS_META,
  fmtDay,
  fmtNum,
  pct,
  sinceLabel,
  type MyAssignment,
} from "@/lib/results";

export const Route = createFileRoute("/_authenticated/app/goals/results")({
  component: MyResultsPage,
  head: () => ({ meta: [{ title: "Check-in de metas · Líder C.O.R.E." }] }),
});

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;

function MyResultsPage() {
  const { orgId } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["my-results", orgId],
    queryFn: () => api<MyAssignment[]>(`/organization/${orgId}/my-results`),
    enabled: !!orgId,
  });
  if (!orgId) return null;
  const items = q.data ?? [];
  const open = items.filter((a) => a.cycle.status !== "closed");
  const due = open.filter((a) => a.status === "pending" || a.stale || !a.lastCheckinAt).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-sm">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
        <div className="relative">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <Target className="h-3.5 w-3.5 text-primary" /> Resultado
          </div>
          <h1 className="mt-2 font-display text-3xl">Check-in de metas</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            As metas que a empresa passou para você. Aceite (ou questione) o número, desdobre com a sua equipe e atualize o andamento na cadência combinada — a empresa acompanha pelo farol.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to="/app/organization/cycles" search={{ nova: "minha" }}>
                <Plus className="mr-1.5 h-4 w-4" /> Nova meta minha
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link to="/app/organization/cycles">Ver metas do time</Link>
            </Button>
          </div>
          {open.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-border bg-background/70 px-3 py-1">{plural(open.length, "meta", "metas")} no ciclo</span>
              {due > 0 && <span className="rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground">{due} pedindo sua atualização</span>}
            </div>
          )}
        </div>
      </section>

      {q.isLoading ? (
        <div className="grid place-items-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : items.length === 0 ? (
        <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-border bg-card p-10 text-center">
          <Target className="mx-auto h-8 w-8 text-primary" />
          <h2 className="mt-3 font-display text-2xl">Nenhuma meta da empresa para você ainda</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Quando o dono ou o RH desdobrar uma meta para a sua equipe, ela aparece aqui e você recebe um aviso.
          </p>
          <Button asChild variant="outline" className="mt-5">
            <Link to="/app/goals/corporate">Ver metas da empresa</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((a) => (
            <AssignmentCard key={a.id} a={a} orgId={orgId} />
          ))}
        </div>
      )}
    </div>
  );
}

function AssignmentCard({ a, orgId }: { a: MyAssignment; orgId: string }) {
  const [mode, setMode] = useState<null | "checkin" | "question" | "history" | "coach">(
    a.status === "pending" ? null : !a.lastCheckinAt || a.stale ? "checkin" : null,
  );
  const closed = a.cycle.status === "closed";
  const f = FAROL_META[a.farol];
  const remainingDays = Math.max(0, Math.ceil((new Date(a.dueAt ?? a.cycle.endAt).getTime() - Date.now()) / 86_400_000));
  const missing = a.target - (a.current ?? a.baseline ?? 0);
  const weeksLeft = Math.max(1, remainingDays / 7);

  return (
    <article className={cn("overflow-hidden rounded-3xl border bg-card shadow-sm", a.farol === "red" ? "border-rose-500/30" : "border-border", closed && "opacity-70")}>
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {a.cycle.name} · meta da empresa
            </div>
            <h2 className="mt-0.5 font-display text-xl">{a.corporateGoalTitle}</h2>
            {a.title && <div className="text-sm text-muted-foreground">Sua parte: {a.title}</div>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", f.cls)}>
              <span className={cn("h-2 w-2 rounded-full", f.dot)} /> {f.label}
            </span>
            <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", STATUS_META[a.status].cls)}>{STATUS_META[a.status].label}</span>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
              <span>
                {fmtNum(a.baseline ?? 0, a.unit)} → <b className="text-foreground">{fmtNum(a.target, a.unit)}</b>
              </span>
              <span>
                Atual <b className="text-foreground">{fmtNum(a.current, a.unit)}</b> · {pct(Math.min(1, a.progress))}
              </span>
            </div>
            <div className="relative h-3 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, a.progress * 100)}%`, background: f.color }} />
              <div className="absolute top-0 h-full w-0.5 bg-foreground/60" style={{ left: `${a.elapsed * 100}%` }} title="Prazo decorrido" />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span>{pct(a.elapsed)} do prazo · até {fmtDay(a.dueAt ?? a.cycle.endAt)} ({remainingDays} dias)</span>
              <span>Check-in {CADENCE_LABEL[a.cadence].toLowerCase()}</span>
              <span className={cn(a.stale && "font-medium text-amber-600 dark:text-amber-400")}>
                <Clock className="mr-1 inline h-3 w-3" />
                {a.lastCheckinAt ? `Último check-in ${sinceLabel(a.daysSinceUpdate)}` : "Nenhum check-in ainda"}
              </span>
              {a.forecast != null && <span>No ritmo atual fecha em {pct(a.forecast)} do alvo</span>}
              {a.farol !== "done" && missing > 0 && !closed && (
                <span>
                  Faltam {fmtNum(Number(missing.toFixed(2)), a.unit)} (~{fmtNum(Number((missing / weeksLeft).toFixed(2)), a.unit)}/semana)
                </span>
              )}
            </div>
          </div>
          {!closed && (
            <div className="flex flex-wrap gap-2">
              {a.status !== "accepted" && <AcceptButton a={a} orgId={orgId} />}
              <Button size="sm" variant={mode === "checkin" ? "default" : "outline"} onClick={() => setMode(mode === "checkin" ? null : "checkin")}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Fazer check-in
              </Button>
              <Button size="sm" variant={mode === "coach" ? "default" : "outline"} onClick={() => setMode(mode === "coach" ? null : "coach")}>
                <Sparkles className="mr-1.5 h-4 w-4" /> Ajuda da IA
              </Button>
            </div>
          )}
        </div>

        {a.status === "questioned" && a.leaderNote && (
          <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            <b>Você questionou:</b> “{a.leaderNote}” — a empresa foi avisada e pode ajustar o alvo.
          </div>
        )}
        {a.status === "pending" && !closed && (
          <div className="mt-4 rounded-xl border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">
            A empresa espera que você confirme esse número. Se ele não for possível, use <b>Questionar</b> e explique o porquê.
            {a.context && <div className="mt-2 text-xs">Contexto da empresa: {a.context}</div>}
          </div>
        )}
      </div>

      {!closed && <TeamStrip a={a} orgId={orgId} />}

      {mode === "checkin" && !closed && <CheckinForm a={a} orgId={orgId} onDone={() => setMode("history")} />}
      {mode === "question" && !closed && <QuestionForm a={a} orgId={orgId} onDone={() => setMode(null)} />}
      {mode === "coach" && !closed && <CoachPanel a={a} orgId={orgId} />}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-secondary/30 px-5 py-2.5">
        <button onClick={() => setMode(mode === "history" ? null : "history")} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
          <ChevronDown className={cn("h-3.5 w-3.5 transition", mode === "history" && "rotate-180")} /> Histórico ({a.checkins.length})
          {a.checkins.some((c) => c.companyComment) && <span className="ml-1 rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">comentário da empresa</span>}
        </button>
        {!closed && a.status !== "questioned" && (
          <button onClick={() => setMode(mode === "question" ? null : "question")} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <HelpCircle className="h-3.5 w-3.5" /> Questionar o alvo
          </button>
        )}
      </div>
      {mode === "history" && <History a={a} />}
    </article>
  );
}

/** Desdobramento com a equipe: meta do time ligada, partes dos liderados e ações. */
function TeamStrip({ a, orgId }: { a: MyAssignment; orgId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const unfold = useMutation({
    mutationFn: () => api<{ goalId: string; cycleId: string; created: boolean }>(`/organization/${orgId}/my-results/${a.id}/unfold`, { method: "POST" }),
    onSuccess: (r) => {
      if (r.created) toast.success("Meta do time criada com o alvo da empresa. Agora divida com os liderados e monte o plano de ação.");
      qc.invalidateQueries({ queryKey: ["my-results", orgId] });
      qc.invalidateQueries({ queryKey: ["cycles", orgId] });
      void navigate({ to: "/app/organization/cycles", search: { goal: r.goalId } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const t = a.team;
  if (!t) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
        <p className="text-sm text-muted-foreground">
          <Users className="mr-1.5 inline h-4 w-4 text-primary" />
          Divida esta meta com a sua equipe: cada liderado recebe a parte dele, e cada ação vira delegação.
        </p>
        <Button size="sm" onClick={() => unfold.mutate()} disabled={unfold.isPending}>
          {unfold.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Desdobrar com minha equipe
        </Button>
      </div>
    );
  }
  const covered = t.partsTarget != null ? t.partsTarget / a.target : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <Users className="h-4 w-4 text-primary" /> Com a equipe
        </span>
        <span>
          {plural(t.parts, "parte dividida", "partes divididas")}
          {t.partsTarget != null && (
            <>
              {" "}
              · {fmtNum(t.partsTarget, a.unit)} de {fmtNum(a.target, a.unit)}
              {covered != null && covered < 0.999 && <b className="ml-1 text-amber-600">(falta dividir)</b>}
            </>
          )}
        </span>
        {t.partsCurrent != null && <span>Equipe realizou {fmtNum(t.partsCurrent, a.unit)}</span>}
        <span>
          {t.actionsDone}/{t.actions} ações concluídas
        </span>
      </div>
      <Button asChild size="sm" variant="outline">
        <Link to="/app/organization/cycles" search={{ goal: t.goalId }}>
          Abrir desdobramento
        </Link>
      </Button>
    </div>
  );
}

function AcceptButton({ a, orgId }: { a: MyAssignment; orgId: string }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api(`/organization/${orgId}/my-results/${a.id}/respond`, { method: "POST", body: { status: "accepted" } }),
    onSuccess: () => {
      toast.success("Meta aceita. Agora é fazer os check-ins!");
      qc.invalidateQueries({ queryKey: ["my-results", orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Button size="sm" variant="outline" onClick={() => m.mutate()} disabled={m.isPending}>
      <ThumbsUp className="mr-1.5 h-4 w-4" /> Aceitar meta
    </Button>
  );
}

function QuestionForm({ a, orgId, onDone }: { a: MyAssignment; orgId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const m = useMutation({
    mutationFn: () => api(`/organization/${orgId}/my-results/${a.id}/respond`, { method: "POST", body: { status: "questioned", note } }),
    onSuccess: () => {
      toast.success("Questionamento enviado para a empresa");
      qc.invalidateQueries({ queryKey: ["my-results", orgId] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-2 border-t border-border bg-amber-500/5 p-5">
      <Label className="text-xs">Por que esse alvo precisa ser revisto? Que número seria realista e o que precisaria para chegar nele?</Label>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Ex.: a equipe está com 2 vagas abertas; com o time atual o realista é 80…" />
      <div className="flex justify-end">
        <Button size="sm" disabled={note.trim().length < 5 || m.isPending} onClick={() => m.mutate()}>
          <Send className="mr-1.5 h-3.5 w-3.5" /> Enviar para a empresa
        </Button>
      </div>
    </div>
  );
}

function CheckinForm({ a, orgId, onDone }: { a: MyAssignment; orgId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(a.current != null ? String(a.current).replace(".", ",") : "");
  const [confidence, setConfidence] = useState(a.checkins[0]?.confidence ?? 3);
  const [progressNote, setProgressNote] = useState("");
  const [blockers, setBlockers] = useState("");
  const [needHelp, setNeedHelp] = useState(false);
  const parsed = Number(value.replace(/\./g, "").replace(",", "."));
  const m = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/my-results/${a.id}/checkins`, {
        method: "POST",
        body: { value: parsed, confidence, progressNote: progressNote || undefined, blockers: blockers || undefined, needHelp },
      }),
    onSuccess: () => {
      toast.success("Check-in registrado. A empresa já vê o farol atualizado.");
      qc.invalidateQueries({ queryKey: ["my-results", orgId] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-4 border-t border-border bg-primary/[0.03] p-5">
      <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <div>
          <Label className="text-xs">Valor atual {a.unit ? `(${a.unit})` : ""}</Label>
          <Input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" className="mt-1 text-lg font-semibold" autoFocus />
          {a.team?.partsCurrent != null && (
            <button
              type="button"
              onClick={() => setValue(String(a.team!.partsCurrent).replace(".", ","))}
              className="mt-1.5 text-left text-[11px] text-primary hover:underline"
              title="Soma do realizado por cada liderado no desdobramento"
            >
              Valor da equipe: {fmtNum(a.team.partsCurrent, a.unit)} (soma dos liderados) · usar
            </button>
          )}
        </div>
        <div>
          <Label className="text-xs">Qual a sua confiança de bater o alvo no prazo?</Label>
          <div className="mt-1 grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setConfidence(n)}
                className={cn(
                  "rounded-xl border px-1 py-2 text-center text-xs transition",
                  confidence === n ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/40",
                )}
              >
                <div className="text-base font-semibold">{n}</div>
                <div className="truncate opacity-80">{CONFIDENCE_LABEL[n]}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label className="text-xs">O que você e a equipe fizeram desde o último check-in?</Label>
          <Textarea value={progressNote} onChange={(e) => setProgressNote(e.target.value)} rows={3} className="mt-1" />
        </div>
        <div>
          <Label className="text-xs">O que está travando? (opcional)</Label>
          <Textarea value={blockers} onChange={(e) => setBlockers(e.target.value)} rows={3} className="mt-1" />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={needHelp} onChange={(e) => setNeedHelp(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
          <HandHelping className="h-4 w-4 text-rose-500" /> Preciso de ajuda da empresa nesta meta
        </label>
        <Button disabled={value.trim() === "" || !Number.isFinite(parsed) || m.isPending} onClick={() => m.mutate()}>
          {m.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Registrar check-in
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">A empresa vê o número, a confiança e o que você escrever aqui. Suas conversas de 1:1 e feedbacks continuam privados.</p>
    </div>
  );
}

function CoachPanel({ a, orgId }: { a: MyAssignment; orgId: string }) {
  const [question, setQuestion] = useState("");
  const [out, setOut] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (q?: string) => api<{ markdown: string }>(`/organization/${orgId}/my-results/${a.id}/coach`, { method: "POST", body: q ? { question: q } : {} }),
    onSuccess: (d) => setOut(d.markdown),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-3 border-t border-border bg-primary/[0.03] p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => m.mutate(undefined)} disabled={m.isPending}>
          {m.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />} Montar plano de ação
        </Button>
        <span className="text-xs text-muted-foreground">ou pergunte algo específico:</span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim().length >= 3) m.mutate(question.trim());
        }}
        className="flex gap-2"
      >
        <Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ex.: como recuperar o atraso em 3 semanas?" />
        <Button type="submit" size="sm" variant="outline" disabled={question.trim().length < 3 || m.isPending}>
          <MessageSquare className="h-4 w-4" />
        </Button>
      </form>
      {m.isPending && <p className="text-sm text-muted-foreground">Analisando sua meta e seus check-ins…</p>}
      {out && !m.isPending && (
        <article className="prose prose-sm max-w-none rounded-2xl border border-border bg-background p-4 dark:prose-invert prose-headings:font-display prose-h2:mt-4 prose-h2:text-base">
          <ReactMarkdown>{out}</ReactMarkdown>
        </article>
      )}
    </div>
  );
}

function History({ a }: { a: MyAssignment }) {
  if (a.checkins.length === 0) return <p className="border-t border-border p-5 text-center text-sm text-muted-foreground">Nenhum check-in ainda.</p>;
  const chart = a.checkins
    .slice()
    .reverse()
    .map((c) => ({ day: fmtDay(c.createdAt), valor: c.value }));
  return (
    <div className="space-y-4 border-t border-border p-5">
      {chart.length > 1 && (
        <ResponsiveContainer width="100%" height={150}>
          <LineChart data={chart} margin={{ left: -18, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="day" {...axis} />
            <YAxis {...axis} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--popover-foreground)", fontSize: 12 }}
            />
            <ReferenceLine y={a.target} stroke="var(--chart-2)" strokeDasharray="4 4" />
            <Line dataKey="valor" name="Valor" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      )}
      <ul className="space-y-3">
        {a.checkins.map((c) => (
          <li key={c.id} className="rounded-2xl border border-border p-3 text-sm">
            <div className="flex items-center justify-between">
              <b className="tabular-nums">{fmtNum(c.value, a.unit)}</b>
              <span className="text-xs text-muted-foreground">
                {new Date(c.createdAt).toLocaleDateString("pt-BR")} · confiança {c.confidence}/5{c.needHelp ? " · pediu ajuda" : ""}
              </span>
            </div>
            {c.progressNote && <p className="mt-1 text-muted-foreground">{c.progressNote}</p>}
            {c.blockers && <p className="mt-1 text-muted-foreground">Travando: {c.blockers}</p>}
            {c.companyComment && (
              <div className="mt-2 rounded-xl bg-primary/5 p-2.5">
                <b className="text-xs text-primary">{c.commentedByName ?? "Empresa"}: </b>
                {c.companyComment}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
