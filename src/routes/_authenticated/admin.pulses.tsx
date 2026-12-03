import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Building2, Globe2, MessageSquareHeart, Pencil, Plus, Trash2, User, X } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated/admin/pulses")({
  head: () => ({ meta: [{ title: "Pulsos da Neo — Admin" }] }),
  component: AdminPulses,
});

type QType = "scale" | "text" | "choice";
type Question = { id: string; type: QType; label: string; minLabel?: string; maxLabel?: string; options?: string[]; multi?: boolean; required?: boolean };
type Template = {
  id: string;
  kind: string;
  title: string;
  intro: string | null;
  questions: Question[];
  organizationId: string | null;
  organizationName: string | null;
  targetUserId: string | null;
  targetUserName: string | null;
  createdAt: string;
  _count: { sends: number };
};

const KIND_LABEL: Record<string, string> = { feedback: "Feedback", climate: "Clima", custom: "Personalizado" };
const TYPE_LABEL: Record<QType, string> = { scale: "Nota de 1 a 5", text: "Resposta aberta", choice: "Múltipla escolha" };

function AdminPulses() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Template | "new" | null>(null);
  const list = useQuery({ queryKey: ["admin", "pulse-templates"], queryFn: () => api<Template[]>("/admin/pulse-templates") });
  const del = useMutation({
    mutationFn: (id: string) => api(`/admin/pulse-templates/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Pulso removido");
      qc.invalidateQueries({ queryKey: ["admin", "pulse-templates"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">Pulsos da Neo</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Crie pesquisas rápidas e libere para todas as empresas, para uma empresa ou para um líder. Elas aparecem em Pulsos do time, prontas para o
            líder enviar aos liderados.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" /> Novo pulso
        </Button>
      </header>

      <div className="divide-y divide-border rounded-xl border bg-card">
        {list.data?.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <MessageSquareHeart className="h-5 w-5 text-violet-500" />
            <div className="min-w-[220px] flex-1">
              <div className="font-medium">{t.title}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded bg-secondary px-1.5 py-0.5">{KIND_LABEL[t.kind] ?? t.kind}</span>
                <span>{t.questions.length} perguntas</span>
                <span>·</span>
                <Reach t={t} />
                <span>·</span>
                <span>
                  {t._count.sends} {t._count.sends === 1 ? "envio" : "envios"}
                </span>
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={t._count.sends > 0}
              title={t._count.sends > 0 ? "Já tem envios: não pode ser apagado" : "Apagar"}
              onClick={() => window.confirm(`Apagar "${t.title}"?`) && del.mutate(t.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        {list.data?.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">Nenhum pulso publicado pela Neo ainda.</div>}
      </div>

      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{editing === "new" ? "Novo pulso" : "Editar pulso"}</SheetTitle>
          </SheetHeader>
          {editing && (
            <Editor
              key={editing === "new" ? "new" : editing.id}
              initial={editing === "new" ? null : editing}
              onDone={() => {
                setEditing(null);
                qc.invalidateQueries({ queryKey: ["admin", "pulse-templates"] });
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Reach({ t }: { t: Template }) {
  if (t.targetUserId)
    return (
      <span className="inline-flex items-center gap-1">
        <User className="h-3 w-3" /> {t.targetUserName ?? "líder"} · {t.organizationName}
      </span>
    );
  if (t.organizationId)
    return (
      <span className="inline-flex items-center gap-1">
        <Building2 className="h-3 w-3" /> Líderes de {t.organizationName}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Globe2 className="h-3 w-3" /> Todas as empresas
    </span>
  );
}

let seq = 0;
const newId = () => `q${Date.now().toString(36)}${seq++}`;

function Editor({ initial, onDone }: { initial: Template | null; onDone: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [intro, setIntro] = useState(initial?.intro ?? "");
  const [kind, setKind] = useState(initial?.kind ?? "custom");
  const [reach, setReach] = useState<"all" | "org" | "leader">(initial?.targetUserId ? "leader" : initial?.organizationId ? "org" : "all");
  const [organizationId, setOrganizationId] = useState(initial?.organizationId ?? "");
  const [targetUserId, setTargetUserId] = useState(initial?.targetUserId ?? "");
  const [questions, setQuestions] = useState<Question[]>(
    initial?.questions ?? [{ id: newId(), type: "scale", label: "", minLabel: "Discordo", maxLabel: "Concordo", required: true }],
  );

  const orgs = useQuery({
    queryKey: ["admin", "pulse-targets", "orgs"],
    queryFn: () => api<{ organizations: Array<{ id: string; name: string; kind: string }> }>("/admin/pulse-templates/targets"),
    enabled: reach !== "all",
  });
  const leaders = useQuery({
    queryKey: ["admin", "pulse-targets", organizationId],
    queryFn: () => api<{ leaders: Array<{ userId: string; name: string; role: string }> }>(`/admin/pulse-templates/targets?organizationId=${organizationId}`),
    enabled: reach === "leader" && !!organizationId,
  });

  const update = (i: number, patch: Partial<Question>) => setQuestions((qs) => qs.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const move = (i: number, d: -1 | 1) =>
    setQuestions((qs) => {
      const j = i + d;
      if (j < 0 || j >= qs.length) return qs;
      const c = [...qs];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  const save = useMutation({
    mutationFn: () => {
      const body = {
        kind,
        title: title.trim(),
        intro: intro.trim() || null,
        organizationId: reach === "all" ? null : organizationId || null,
        targetUserId: reach === "leader" ? targetUserId || null : null,
        questions: questions.map((q) => {
          const base = { id: q.id, label: q.label.trim(), required: q.required ?? false };
          if (q.type === "scale") return { ...base, type: "scale", minLabel: q.minLabel || undefined, maxLabel: q.maxLabel || undefined };
          if (q.type === "text") return { ...base, type: "text" };
          return { ...base, type: "choice", options: (q.options ?? []).map((o) => o.trim()).filter(Boolean), multi: !!q.multi };
        }),
      };
      return initial
        ? api(`/admin/pulse-templates/${initial.id}`, { method: "PUT", body })
        : api("/admin/pulse-templates", { method: "POST", body });
    },
    onSuccess: () => {
      toast.success(initial ? "Pulso atualizado" : "Pulso publicado");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const invalidReach = (reach !== "all" && !organizationId) || (reach === "leader" && !targetUserId);
  const invalidQuestions = questions.some((q) => q.label.trim().length < 2 || (q.type === "choice" && (q.options ?? []).filter((o) => o.trim()).length < 2));
  const sel = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

  return (
    <div className="mt-6 space-y-5 text-sm">
      <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
        <div className="space-y-1.5">
          <Label>Título</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ex: Pulso de clima — fim de ano" />
        </div>
        <div className="space-y-1.5">
          <Label>Tipo</Label>
          <select className={sel} value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(KIND_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Texto de abertura (o liderado vê antes das perguntas)</Label>
        <Textarea rows={2} value={intro} onChange={(e) => setIntro(e.target.value)} />
      </div>

      <div className="space-y-2 rounded-xl border border-border p-4">
        <Label>Para quem fica disponível</Label>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "Todas as empresas"],
              ["org", "Uma empresa"],
              ["leader", "Um líder"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setReach(v)}
              className={`rounded-full border px-3 py-1 text-xs ${reach === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary"}`}
            >
              {l}
            </button>
          ))}
        </div>
        {reach !== "all" && (
          <select
            className={sel}
            value={organizationId}
            onChange={(e) => {
              setOrganizationId(e.target.value);
              setTargetUserId("");
            }}
          >
            <option value="">Escolha a empresa…</option>
            {orgs.data?.organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.kind === "personal" ? " (espaço pessoal)" : ""}
              </option>
            ))}
          </select>
        )}
        {reach === "leader" && organizationId && (
          <select className={sel} value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)}>
            <option value="">Escolha o líder…</option>
            {leaders.data?.leaders.map((l) => (
              <option key={l.userId} value={l.userId}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        <p className="text-[11px] text-muted-foreground">Os líderes de uma empresa (ou o líder escolhido) recebem um aviso no app.</p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Perguntas</Label>
          <span className="text-xs text-muted-foreground">{questions.length} de 30</span>
        </div>
        {questions.map((q, i) => (
          <div key={q.id} className="space-y-2 rounded-xl border border-border p-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground">{i + 1}.</span>
              <select className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={q.type} onChange={(e) => update(i, { type: e.target.value as QType, options: e.target.value === "choice" ? q.options ?? ["", ""] : q.options })}>
                {Object.entries(TYPE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <label className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                <input type="checkbox" checked={!!q.required} onChange={(e) => update(i, { required: e.target.checked })} /> Obrigatória
              </label>
              <button type="button" onClick={() => move(i, -1)} className="rounded p-1 text-muted-foreground hover:text-foreground">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => move(i, 1)} className="rounded p-1 text-muted-foreground hover:text-foreground">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={questions.length === 1}
                onClick={() => setQuestions((qs) => qs.filter((_, k) => k !== i))}
                className="rounded p-1 text-muted-foreground hover:text-destructive disabled:opacity-30"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <Input value={q.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="Escreva a pergunta" />
            {q.type === "scale" && (
              <div className="grid grid-cols-2 gap-2">
                <Input className="h-8 text-xs" value={q.minLabel ?? ""} onChange={(e) => update(i, { minLabel: e.target.value })} placeholder="Texto da nota 1" />
                <Input className="h-8 text-xs" value={q.maxLabel ?? ""} onChange={(e) => update(i, { maxLabel: e.target.value })} placeholder="Texto da nota 5" />
              </div>
            )}
            {q.type === "choice" && (
              <div className="space-y-1.5">
                {(q.options ?? []).map((o, k) => (
                  <div key={k} className="flex gap-1.5">
                    <Input
                      className="h-8 text-xs"
                      value={o}
                      onChange={(e) => update(i, { options: (q.options ?? []).map((x, n) => (n === k ? e.target.value : x)) })}
                      placeholder={`Opção ${k + 1}`}
                    />
                    <button type="button" onClick={() => update(i, { options: (q.options ?? []).filter((_, n) => n !== k) })} className="rounded p-1 text-muted-foreground hover:text-destructive">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => update(i, { options: [...(q.options ?? []), ""] })} className="text-xs text-primary hover:underline">
                    + opção
                  </button>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    <input type="checkbox" checked={!!q.multi} onChange={(e) => update(i, { multi: e.target.checked })} /> Pode marcar mais de uma
                  </label>
                </div>
              </div>
            )}
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={questions.length >= 30}
          onClick={() => setQuestions((qs) => [...qs, { id: newId(), type: "scale", label: "", minLabel: "Discordo", maxLabel: "Concordo", required: true }])}
        >
          <Plus className="h-3.5 w-3.5" /> Adicionar pergunta
        </Button>
      </div>

      <Button className="w-full" disabled={!title.trim() || invalidReach || invalidQuestions || save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Salvando…" : initial ? "Salvar alterações" : "Publicar pulso"}
      </Button>
    </div>
  );
}
