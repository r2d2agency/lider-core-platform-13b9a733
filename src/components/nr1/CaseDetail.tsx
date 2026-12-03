import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Paperclip,
  Send,
  ShieldOff,
  Siren,
  Target,
  UserRound,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  AFFECTED_LABEL,
  LOCATION_LABEL,
  OUTCOME_LABEL,
  ROLE_META,
  SEVERITY_META,
  STATUS_META,
  daysFromNow,
  downloadCaseAttachment,
  fmtDate,
  fmtDateTime,
  uploadCaseAttachment,
  useCase,
  useCaseMutation,
  useCommittee,
  type CaseDetail as CaseDetailT,
  type CaseStatus,
  type Outcome,
  type Severity,
} from "@/lib/nr1-cases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const NO_ONE = "__none__";

export function StatusBadge({ status, className }: { status: CaseStatus; className?: string }) {
  const m = STATUS_META[status] ?? STATUS_META.received;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold", m.cls, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", m.dot)} /> {m.label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: Severity | null }) {
  if (!severity) return null;
  const m = SEVERITY_META[severity];
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", m.cls)}>Gravidade {m.label.toLowerCase()}</span>;
}

export function SlaChip({ label, due, done }: { label: string; due: string | null; done: boolean }) {
  if (!due) return null;
  if (done)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> {label} ok
      </span>
    );
  const d = daysFromNow(due) ?? 0;
  const late = d < 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]",
        late ? "bg-destructive/10 font-semibold text-destructive" : d <= 2 ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-secondary text-muted-foreground",
      )}
    >
      <Clock className="h-3 w-3" />
      {label}: {late ? `atrasado ${Math.abs(d)}d` : d === 0 ? "vence hoje" : `${d}d`}
    </span>
  );
}

function Fact({ icon: Icon, title, children }: { icon: typeof Clock; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {title}
      </div>
      <div className="mt-1.5 text-sm">{children}</div>
    </div>
  );
}
const yesNo = (v: boolean | null | undefined) => (v == null ? "Não informado" : v ? "Sim" : "Não");

export function CaseDetail({ orgId, caseId }: { orgId: string; caseId: string }) {
  const q = useCase(orgId, caseId);
  if (q.isLoading) return <div className="grid place-items-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data)
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border p-5 text-sm text-muted-foreground">
        <Lock className="h-4 w-4" /> {(q.error as Error)?.message ?? "Caso indisponível."}
      </div>
    );
  return <CaseBody orgId={orgId} c={q.data} />;
}

function CaseBody({ orgId, c }: { orgId: string; c: CaseDetailT }) {
  const coordinator = c.myRole === "coordinator";
  const committee = useCommittee(orgId);
  const people = useMemo(() => {
    const d = committee.data;
    if (!d) return [];
    return [
      ...d.native.map((p) => ({ ...p, role: "coordinator" as const })),
      ...d.members.filter((m) => !m.inactive),
    ];
  }, [committee.data]);
  const impededIds = new Set(c.impeded.map((i) => i.userId));
  const assignable = people.filter((p) => p.role !== "observer" && !impededIds.has(p.userId));

  const patch = useCaseMutation(orgId, c.id, (body: Record<string, unknown>) => api(`/organization/${orgId}/nr1-cases/${c.id}`, { method: "PATCH", body }), "Caso atualizado");
  const ack = useCaseMutation(orgId, c.id, () => api(`/organization/${orgId}/nr1-cases/${c.id}/acknowledge`, { method: "POST" }), "Recebimento confirmado");

  const [statusDialog, setStatusDialog] = useState<CaseStatus | null>(null);
  const [actionOpen, setActionOpen] = useState(false);

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="rounded-2xl border border-border bg-gradient-to-br from-rose-500/5 via-background to-amber-500/5 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold">{c.protocol ?? c.id.slice(0, 8)}</span>
          <StatusBadge status={c.status} />
          {c.urgent && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white">
              <Siren className="h-3 w-3" /> Urgente
            </span>
          )}
          <SeverityBadge severity={c.severity} />
          {c.identified && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">Identificada</span>}
        </div>
        <div className="mt-2 text-xs text-muted-foreground">
          {c.category ?? "Sem categoria"} · registrada em {fmtDateTime(c.createdAt)}
          {c.assigneeName && <> · responsável: <span className="font-medium text-foreground">{c.assigneeName}</span></>}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <SlaChip label="Confirmar recebimento" due={c.ackDueAt} done={!!c.receivedAt} />
          <SlaChip label="Concluir" due={c.dueAt} done={c.status === "concluded" || c.status === "archived"} />
        </div>

        {!c.receivedAt && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-500/10 p-3 text-sm">
            <span>O denunciante ainda não sabe que a denúncia chegou. Confirme o recebimento.</span>
            <Button size="sm" onClick={() => ack.mutate(undefined as never)} disabled={ack.isPending}>
              {ack.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />} Confirmar recebimento
            </Button>
          </div>
        )}

        {/* Controles */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label className="text-xs">Status</Label>
            <Select value={c.status} onValueChange={(v) => setStatusDialog(v as CaseStatus)}>
              <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(STATUS_META) as CaseStatus[]).map((s) => (
                  <SelectItem key={s} value={s} disabled={!coordinator && (s === "concluded" || s === "archived")}>
                    {STATUS_META[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Responsável pela apuração</Label>
            <Select
              value={c.assigneeUserId ?? NO_ONE}
              disabled={!coordinator}
              onValueChange={(v) => patch.mutate({ assigneeUserId: v === NO_ONE ? null : v })}
            >
              <SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Ninguém" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_ONE}>Ninguém</SelectItem>
                {assignable.map((p) => (
                  <SelectItem key={p.userId} value={p.userId}>
                    {p.name} · {ROLE_META[p.role ?? "coordinator"].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Gravidade</Label>
            <Select value={c.severity ?? NO_ONE} onValueChange={(v) => patch.mutate({ severity: v === NO_ONE ? null : v })}>
              <SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Não avaliada" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_ONE}>Não avaliada</SelectItem>
                {(Object.keys(SEVERITY_META) as Severity[]).map((s) => (
                  <SelectItem key={s} value={s}>{SEVERITY_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Prazo para concluir</Label>
            <Input
              type="date"
              className="mt-1 h-9"
              disabled={!coordinator}
              defaultValue={c.dueAt ? c.dueAt.slice(0, 10) : ""}
              onBlur={(e) => {
                const v = e.target.value;
                const cur = c.dueAt ? c.dueAt.slice(0, 10) : "";
                if (v !== cur) patch.mutate({ dueAt: v ? new Date(`${v}T23:59:00`).toISOString() : null });
              }}
            />
          </div>
        </div>
        {coordinator && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setActionOpen(true)}>
              <Target className="h-3.5 w-3.5" /> Criar ação no plano de riscos
            </Button>
          </div>
        )}
      </div>

      <Tabs defaultValue="facts">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="facts">Relato</TabsTrigger>
          <TabsTrigger value="chat">
            Conversa {c.messages.length > 0 && <span className="ml-1 rounded-full bg-secondary px-1.5 text-[10px]">{c.messages.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="files">
            Anexos {c.attachments.length > 0 && <span className="ml-1 rounded-full bg-secondary px-1.5 text-[10px]">{c.attachments.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="timeline">Linha do tempo</TabsTrigger>
          {c.status === "concluded" || coordinator ? <TabsTrigger value="verdict">Parecer</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="facts" className="space-y-3 pt-3">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">O que aconteceu</div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{c.message}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Fact icon={CalendarClock} title="Quando">
              {c.occurredAt ? fmtDate(c.occurredAt) : c.occurredPeriod ?? "Não informado"}
              {c.occurredAt && c.occurredPeriod && <div className="text-xs text-muted-foreground">{c.occurredPeriod}</div>}
              <div className="text-xs text-muted-foreground">Ainda acontece: {yesNo(c.ongoing)}</div>
            </Fact>
            <Fact icon={MapPin} title="Onde">
              {[c.branch, c.area].filter(Boolean).join(" · ") || "Unidade/área não informada"}
              {c.locationType && <div className="text-xs text-muted-foreground">{LOCATION_LABEL[c.locationType] ?? c.locationType}</div>}
              {c.locationDetail && <div className="text-xs text-muted-foreground">{c.locationDetail}</div>}
            </Fact>
            <Fact icon={UserRound} title="Quem praticou">
              {c.accused.length === 0 ? (
                "Não informado"
              ) : (
                <ul className="space-y-1">
                  {c.accused.map((a, i) => (
                    <li key={i}>
                      <span className="font-medium">{a.name || "Nome não informado"}</span>
                      <span className="text-xs text-muted-foreground">{[a.role, a.relation].filter(Boolean).length ? ` · ${[a.role, a.relation].filter(Boolean).join(" · ")}` : ""}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Fact>
            <Fact icon={Users} title="Quem foi afetado">
              {c.affected ? AFFECTED_LABEL[c.affected] ?? c.affected : "Não informado"}
              {c.affectedDetail && <div className="text-xs text-muted-foreground">{c.affectedDetail}</div>}
            </Fact>
            <Fact icon={EyeOff} title="Testemunhas">
              {yesNo(c.hasWitnesses)}
              {c.witnesses && <div className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{c.witnesses}</div>}
            </Fact>
            <Fact icon={MessageSquare} title="Já relatou antes?">
              {yesNo(c.reportedBefore)}
              {c.reportedBeforeDetail && <div className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{c.reportedBeforeDetail}</div>}
            </Fact>
          </div>
          {c.identified && (
            <Fact icon={UserRound} title="Denunciante (escolheu se identificar)">
              {c.reporterName ?? "—"} {c.reporterContact && <span className="text-xs text-muted-foreground">· {c.reporterContact}</span>}
            </Fact>
          )}
          <Impediments orgId={orgId} c={c} people={people} coordinator={coordinator} />
        </TabsContent>

        <TabsContent value="chat" className="pt-3">
          <Conversation orgId={orgId} c={c} />
        </TabsContent>

        <TabsContent value="files" className="pt-3">
          <Attachments orgId={orgId} c={c} />
        </TabsContent>

        <TabsContent value="timeline" className="pt-3">
          <ol className="relative space-y-3 border-l border-border pl-5">
            {[...c.history].reverse().map((h, i) => (
              <li key={i} className="relative">
                <span className={cn("absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-background", h.public ? "bg-primary" : "bg-muted-foreground/50")} />
                <div className="text-sm">{h.label}</div>
                {h.reason && <div className="text-xs text-muted-foreground">Motivo: {h.reason}</div>}
                <div className="text-[11px] text-muted-foreground">
                  {fmtDateTime(h.at)} · {h.byName ?? (h.by ? "comitê" : "sistema / denunciante")}
                  {h.public && " · visível ao denunciante"}
                </div>
              </li>
            ))}
          </ol>
        </TabsContent>

        <TabsContent value="verdict" className="pt-3">
          <Verdict orgId={orgId} c={c} coordinator={coordinator} />
        </TabsContent>
      </Tabs>

      <StatusDialog orgId={orgId} c={c} target={statusDialog} onClose={() => setStatusDialog(null)} />
      <ActionFromCaseDialog orgId={orgId} c={c} open={actionOpen} onOpenChange={setActionOpen} />
    </div>
  );
}

function Impediments({
  orgId,
  c,
  people,
  coordinator,
}: {
  orgId: string;
  c: CaseDetailT;
  people: Array<{ userId: string; name: string }>;
  coordinator: boolean;
}) {
  const [pick, setPick] = useState<string>("");
  const m = useCaseMutation(
    orgId,
    c.id,
    (body: { userId: string; impeded: boolean }) => api(`/organization/${orgId}/nr1-cases/${c.id}/impediments`, { method: "POST", body }),
    "Impedimento atualizado",
  );
  const impededIds = new Set(c.impeded.map((i) => i.userId));
  const options = people.filter((p) => !impededIds.has(p.userId));
  return (
    <div className="rounded-xl border border-amber-300/50 bg-amber-500/5 p-4">
      <div className="flex items-center gap-1.5 text-sm font-semibold">
        <ShieldOff className="h-4 w-4 text-amber-600" /> Impedimentos (conflito de interesse)
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Membro do comitê envolvido no caso não vê nada dele. Citados pelo nome são impedidos automaticamente.
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {c.impeded.length === 0 && <span className="text-xs text-muted-foreground">Nenhum impedimento.</span>}
        {c.impeded.map((i) => (
          <span key={i.userId} className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs">
            {i.name}
            {coordinator && (
              <button className="ml-0.5 text-muted-foreground hover:text-foreground" title="Retirar impedimento" onClick={() => m.mutate({ userId: i.userId, impeded: false })}>
                ×
              </button>
            )}
          </span>
        ))}
      </div>
      {coordinator && options.length > 0 && (
        <div className="mt-3 flex gap-2">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger className="h-8 max-w-xs text-xs"><SelectValue placeholder="Impedir membro do comitê…" /></SelectTrigger>
            <SelectContent>
              {options.map((p) => <SelectItem key={p.userId} value={p.userId}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" disabled={!pick || m.isPending} onClick={() => { m.mutate({ userId: pick, impeded: true }); setPick(""); }}>
            Impedir
          </Button>
        </div>
      )}
    </div>
  );
}

function Conversation({ orgId, c }: { orgId: string; c: CaseDetailT }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [wait, setWait] = useState(true);
  const send = useCaseMutation(
    orgId,
    c.id,
    (b: { body: string; internal: boolean; waitForReply: boolean }) => api(`/organization/${orgId}/nr1-cases/${c.id}/messages`, { method: "POST", body: b }),
  );
  const closed = c.status === "archived";
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Mensagens chegam ao denunciante pela página de acompanhamento (protocolo + chave). Notas internas ficam só no comitê.
      </p>
      <div className="max-h-[420px] space-y-2 overflow-y-auto rounded-xl border border-border bg-secondary/20 p-3">
        {c.messages.length === 0 && <div className="py-6 text-center text-xs text-muted-foreground">Nenhuma mensagem ainda.</div>}
        {c.messages.map((m) => (
          <div key={m.id} className={cn("flex", m.author === "reporter" ? "justify-start" : "justify-end")}>
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                m.author === "reporter"
                  ? "bg-card shadow-sm"
                  : m.internal
                    ? "border border-dashed border-amber-400 bg-amber-500/10"
                    : "bg-primary text-primary-foreground",
              )}
            >
              <div className="whitespace-pre-wrap">{m.body}</div>
              <div className={cn("mt-1 text-[10px]", m.author === "committee" && !m.internal ? "text-primary-foreground/70" : "text-muted-foreground")}>
                {m.author === "reporter" ? "Denunciante" : m.internal ? `Nota interna · ${m.byName ?? "comitê"}` : `Comitê · ${m.byName ?? ""}`} · {fmtDateTime(m.createdAt)}
              </div>
            </div>
          </div>
        ))}
      </div>
      {!closed && (
        <div className="space-y-2 rounded-xl border border-border p-3">
          <Textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={internal ? "Nota interna (o denunciante não vê)…" : "Mensagem para o denunciante. Ex.: pode descrever quando isso começou?"}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2"><Switch checked={internal} onCheckedChange={setInternal} /> Nota interna</label>
              {!internal && <label className="flex items-center gap-2"><Switch checked={wait} onCheckedChange={setWait} /> Aguardar resposta (muda status)</label>}
            </div>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!body.trim() || send.isPending}
              onClick={() => send.mutate({ body, internal, waitForReply: !internal && wait }, { onSuccess: () => setBody("") })}
            >
              <Send className="h-3.5 w-3.5" /> {internal ? "Salvar nota" : "Enviar ao denunciante"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Attachments({ orgId, c }: { orgId: string; c: CaseDetailT }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function onFile(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      await uploadCaseAttachment(orgId, c.id, f);
      toast.success("Anexo enviado");
      qc.invalidateQueries({ queryKey: ["nr1", "case", orgId, c.id] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Arquivos ficam em área protegida: só o comitê baixa, nunca por link público.</p>
        <input ref={input} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.mp3,.m4a,.mp4" onChange={(e) => onFile(e.target.files?.[0])} />
        <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />} Anexar evidência
        </Button>
      </div>
      {c.attachments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">Nenhum anexo.</div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {c.attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="truncate">{a.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {a.by === "reporter" ? "Enviado pelo denunciante" : `Comitê · ${a.byName ?? ""}`} · {(a.size / 1024).toFixed(0)} KB · {fmtDateTime(a.at)}
                  </div>
                </div>
              </div>
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => downloadCaseAttachment(orgId, c.id, a.id, a.name)}>
                <Download className="h-3.5 w-3.5" /> Baixar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Verdict({ orgId, c, coordinator }: { orgId: string; c: CaseDetailT; coordinator: boolean }) {
  const [outcome, setOutcome] = useState<Outcome | "">(c.outcome ?? "");
  const [text, setText] = useState(c.conclusion ?? "");
  const save = useCaseMutation(orgId, c.id, (body: Record<string, unknown>) => api(`/organization/${orgId}/nr1-cases/${c.id}`, { method: "PATCH", body }), "Parecer salvo");
  if (!coordinator)
    return (
      <div className="rounded-xl border border-border p-4 text-sm">
        <div className="font-semibold">{c.outcome ? OUTCOME_LABEL[c.outcome] : "Sem parecer"}</div>
        <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{c.conclusion ?? "—"}</p>
      </div>
    );
  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">
        O resultado aparece para o denunciante quando o caso é concluído. A conclusão detalhada fica só no comitê.
      </p>
      <div>
        <Label className="text-xs">Resultado da apuração</Label>
        <Select value={outcome} onValueChange={(v) => setOutcome(v as Outcome)}>
          <SelectTrigger className="mt-1"><SelectValue placeholder="Escolha" /></SelectTrigger>
          <SelectContent>
            {(Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => <SelectItem key={o} value={o}>{OUTCOME_LABEL[o]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label className="text-xs">Conclusão e providências</Label>
        <Textarea rows={6} className="mt-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="O que foi apurado, quem foi ouvido, medidas tomadas (advertência, treinamento, mudança de equipe…)" />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" disabled={save.isPending} onClick={() => save.mutate({ outcome: outcome || null, conclusion: text || null })}>
          Salvar rascunho
        </Button>
        {c.status !== "concluded" && (
          <Button size="sm" disabled={!outcome || !text.trim() || save.isPending} onClick={() => save.mutate({ outcome, conclusion: text, status: "concluded" })}>
            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Concluir caso
          </Button>
        )}
      </div>
    </div>
  );
}

function StatusDialog({ orgId, c, target, onClose }: { orgId: string; c: CaseDetailT; target: CaseStatus | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<Outcome | "">(c.outcome ?? "");
  const [conclusion, setConclusion] = useState(c.conclusion ?? "");
  const m = useCaseMutation(orgId, c.id, (body: Record<string, unknown>) => api(`/organization/${orgId}/nr1-cases/${c.id}`, { method: "PATCH", body }), "Status atualizado");
  if (!target || target === c.status) return null;
  const needsVerdict = target === "concluded";
  const needsReason = target === "archived";
  const can = (!needsReason || reason.trim()) && (!needsVerdict || (outcome && conclusion.trim()));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mudar para “{STATUS_META[target].label}”</DialogTitle>
          <DialogDescription>{STATUS_META[target].hint} O denunciante vê a mudança de status no acompanhamento.</DialogDescription>
        </DialogHeader>
        {needsVerdict && (
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Resultado</Label>
              <Select value={outcome} onValueChange={(v) => setOutcome(v as Outcome)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => <SelectItem key={o} value={o}>{OUTCOME_LABEL[o]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Conclusão (interna)</Label>
              <Textarea rows={4} className="mt-1" value={conclusion} onChange={(e) => setConclusion(e.target.value)} />
            </div>
          </div>
        )}
        <div>
          <Label className="text-xs">{needsReason ? "Motivo do arquivamento (obrigatório)" : "Observação (opcional)"}</Label>
          <Textarea rows={3} className="mt-1" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button
            disabled={!can || m.isPending}
            onClick={() =>
              m.mutate(
                { status: target, reason: reason || null, ...(needsVerdict ? { outcome, conclusion } : {}) },
                { onSuccess: () => { setReason(""); onClose(); } },
              )
            }
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ActionFromCaseDialog({ orgId, c, open, onOpenChange }: { orgId: string; c: CaseDetailT; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [situation, setSituation] = useState("");
  const [description, setDescription] = useState("");
  const [due, setDue] = useState("");
  const m = useCaseMutation(
    orgId,
    c.id,
    (body: Record<string, unknown>) => api(`/organization/${orgId}/nr1-cases/${c.id}/action`, { method: "POST", body }),
    "Ação criada no plano de riscos",
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar ação no plano de riscos</DialogTitle>
          <DialogDescription>
            A ação fica visível para quem acompanha o plano. Escreva sem expor o relato nem identificar pessoas.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Situação de risco</Label>
            <Input className="mt-1" value={situation} onChange={(e) => setSituation(e.target.value)} placeholder="Ex.: comunicação agressiva em reuniões da área" />
          </div>
          <div>
            <Label className="text-xs">O que será feito</Label>
            <Textarea rows={4} className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: treinamento de comunicação não violenta para a liderança da área…" />
          </div>
          <div>
            <Label className="text-xs">Prazo</Label>
            <Input type="date" className="mt-1" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> A origem fica registrada como “Canal de denúncia · {c.protocol}”.
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={situation.trim().length < 2 || description.trim().length < 2 || m.isPending}
            onClick={() =>
              m.mutate(
                { situation, description, dueDate: due ? new Date(`${due}T23:59:00`).toISOString() : null },
                { onSuccess: () => { onOpenChange(false); setSituation(""); setDescription(""); setDue(""); } },
              )
            }
          >
            Criar ação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
