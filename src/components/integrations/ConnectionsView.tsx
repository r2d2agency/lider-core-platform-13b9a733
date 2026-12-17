import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, Pause, Play, Plus, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { api } from "@/lib/api";
import { plural } from "@/lib/plural";

type Option = { id: string; name: string };
type TaskStatus = "open" | "in_progress" | "blocked" | "done" | "canceled";
type Config = {
  boardId?: string;
  boardName?: string;
  statusMap?: Partial<Record<TaskStatus, string>>;
  people?: Record<string, string>;
  columns?: { status?: string; date?: string; people?: string };
  cardId?: string;
};
type Provider = {
  key: string;
  label: string;
  description: string;
  fields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string; help?: string }>;
  hasBoard: boolean;
  statusBack: "auto" | "api" | "none";
};
type Connection = {
  id: string;
  provider: string;
  name: string;
  status: "setup" | "active" | "paused" | "error";
  scope: "company" | "leader";
  ownerName: string | null;
  canEdit: boolean;
  config: Config;
  includeExisting: boolean;
  instant: boolean;
  activatedAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  counts: { synced: number; pending: number; error: number };
};
type ListData = { canCreate: boolean; providers: Provider[]; connections: Connection[] };
type BoardDetail = {
  statuses: Array<Option & { done?: boolean; column?: string }>;
  people: Array<Option & { email?: string }>;
  columns?: { status: Option[]; date: Option[]; people: Option[] };
  members: Array<Option & { email: string }>;
};
type Secrets = { apiToken: string; signingSecret?: string };

const STATUS_ROWS: Array<{ key: TaskStatus; label: string; required?: boolean; empty: string }> = [
  { key: "open", label: "Aberta", required: true, empty: "Escolha" },
  { key: "in_progress", label: "Em andamento", empty: "Não mover" },
  { key: "blocked", label: "Travada", empty: "Não mover" },
  { key: "done", label: "Concluída", required: true, empty: "Escolha" },
  { key: "canceled", label: "Cancelada", empty: "Arquivar" },
];

const BADGE: Record<Connection["status"], { label: string; cls: string }> = {
  active: { label: "Ligada", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  setup: { label: "Falta configurar", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  paused: { label: "Pausada", cls: "bg-muted text-muted-foreground" },
  error: { label: "Precisa reconectar", cls: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function ConnectionsView({ orgId, scope }: { orgId: string; scope: "company" | "leader" }) {
  const base = `/organization/${orgId}/integrations`;
  const qc = useQueryClient();
  const listKey = ["integrations", orgId, scope];
  const [connecting, setConnecting] = useState<Provider | null>(null);
  const [reconnecting, setReconnecting] = useState<Connection | null>(null);
  const [configuring, setConfiguring] = useState<string | null>(null);
  const [activity, setActivity] = useState<Connection | null>(null);
  const [removing, setRemoving] = useState<Connection | null>(null);
  const [secrets, setSecrets] = useState<{ value: Secrets; connectionId: string } | null>(null);

  const q = useQuery({
    queryKey: listKey,
    queryFn: () => api<ListData>(`${base}?scope=${scope}`),
    refetchInterval: 15_000,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: listKey });

  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "activate" | "pause" | "sync" }) =>
      api(`${base}/${id}/${action}`, { method: "POST" }),
    onSuccess: (_d, v) => {
      toast.success(v.action === "pause" ? "Conexão pausada" : v.action === "sync" ? "Sincronizando" : "Conexão ligada");
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const token = useMutation({
    mutationFn: (id: string) => api<Secrets>(`${base}/${id}/token`, { method: "POST" }),
    onSuccess: (value, connectionId) => setSecrets({ value, connectionId }),
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${base}/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Conexão removida");
      setRemoving(null);
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (q.error || !q.data) return <p className="text-sm text-destructive">{(q.error as Error | null)?.message ?? "Não foi possível carregar."}</p>;

  const { providers, connections, canCreate } = q.data;
  const providerOf = (c: Connection) => providers.find((p) => p.key === c.provider);
  const current = connections.find((c) => c.id === configuring);

  return (
    <div className="space-y-8">
      {connections.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Suas conexões</h2>
          <ul className="space-y-3">
            {connections.map((c) => {
              const p = providerOf(c);
              const busy = act.isPending && act.variables?.id === c.id;
              return (
                <li key={c.id} className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{c.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${BADGE[c.status].cls}`}>{BADGE[c.status].label}</span>
                        {c.ownerName && scope === "company" && (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">De {c.ownerName}</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[
                          c.config.boardName && `Quadro ${c.config.boardName}`,
                          c.activatedAt && plural(c.counts.synced, "delegação sincronizada", "delegações sincronizadas"),
                          c.status === "active" && c.lastSyncAt && `conferido em ${when(c.lastSyncAt)}`,
                          c.status === "active" &&
                            p?.statusBack === "auto" &&
                            (c.instant ? "andamento volta na hora" : "andamento volta em até 15 minutos"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.canEdit && c.status === "error" && (
                        <Button size="sm" onClick={() => setReconnecting(c)}>
                          Reconectar
                        </Button>
                      )}
                      {c.canEdit && c.status !== "error" && (
                        <Button size="sm" variant={c.status === "setup" ? "default" : "outline"} onClick={() => setConfiguring(c.id)}>
                          <Settings2 className="mr-1.5 h-4 w-4" /> Configurar
                        </Button>
                      )}
                      {c.canEdit && c.status === "paused" && (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => act.mutate({ id: c.id, action: "activate" })}>
                          <Play className="mr-1.5 h-4 w-4" /> Ligar
                        </Button>
                      )}
                      {c.canEdit && c.status === "active" && (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => act.mutate({ id: c.id, action: "sync" })}>
                          <RefreshCw className="mr-1.5 h-4 w-4" /> Sincronizar
                        </Button>
                      )}
                      {c.status === "active" && (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => act.mutate({ id: c.id, action: "pause" })}>
                          <Pause className="mr-1.5 h-4 w-4" /> Pausar
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" aria-label={`Remover ${c.name}`} onClick={() => setRemoving(c)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  {c.lastError && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg bg-rose-500/5 p-3 text-sm text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {c.lastError}
                    </p>
                  )}
                  {c.canEdit && c.activatedAt && (
                    <div className="mt-3 flex flex-wrap gap-4 text-xs">
                      <button className="text-primary hover:underline" onClick={() => setActivity(c)}>
                        {c.counts.error > 0
                          ? `Ver ${plural(c.counts.error, "delegação com problema", "delegações com problema")}`
                          : "Ver o que foi enviado"}
                      </button>
                      {p?.statusBack === "api" && (
                        <button className="text-primary hover:underline" disabled={token.isPending} onClick={() => token.mutate(c.id)}>
                          Gerar novo token da API
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {canCreate && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Conectar uma ferramenta</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {providers.map((p) => (
              <button
                key={p.key}
                onClick={() => setConnecting(p)}
                className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-card p-5 text-left transition hover:border-primary/40 hover:bg-muted/40"
              >
                <span>
                  <span className="font-medium">{p.label}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{p.description}</span>
                </span>
                <Plus className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {scope === "company"
              ? "A conexão da empresa envia todas as delegações: título, descrição, prazo, responsável e quem delegou. Cada líder também pode ter a própria conexão."
              : "Sua conexão envia só as delegações que você fez: título, descrição, prazo e responsável. A gestão da empresa vê que ela existe e pode pausar."}
          </p>
        </section>
      )}

      {(connecting || reconnecting) && (
        <ConnectDialog
          base={base}
          scope={scope}
          provider={connecting ?? providerOf(reconnecting!)!}
          connection={reconnecting}
          onClose={() => {
            setConnecting(null);
            setReconnecting(null);
          }}
          onDone={async (id, s) => {
            setConnecting(null);
            setReconnecting(null);
            await refresh();
            if (s) setSecrets({ value: s, connectionId: id });
            else if (!reconnecting) setConfiguring(id);
          }}
        />
      )}
      {secrets && (
        <SecretsDialog
          secrets={secrets.value}
          onClose={() => {
            const id = secrets.connectionId;
            setSecrets(null);
            if (connections.find((c) => c.id === id)?.status === "setup") setConfiguring(id);
          }}
        />
      )}
      {current && (
        <ConfigSheet
          key={current.id}
          base={base}
          connection={current}
          provider={providerOf(current)!}
          onClose={() => setConfiguring(null)}
          onSaved={() => {
            setConfiguring(null);
            void refresh();
          }}
        />
      )}
      {activity && <ActivitySheet base={base} connection={activity} onClose={() => setActivity(null)} />}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover “{removing?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              As delegações continuam aqui e as tarefas já criadas continuam na ferramenta, mas deixam de se falar. Se você
              conectar de novo, as tarefas podem ser criadas outra vez lá.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (removing) remove.mutate(removing.id);
              }}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ConnectDialog({
  base,
  scope,
  provider,
  connection,
  onClose,
  onDone,
}: {
  base: string;
  scope: "company" | "leader";
  provider: Provider;
  connection: Connection | null;
  onClose: () => void;
  onDone: (id: string, secrets: Secrets | null) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: async () => {
      if (connection) {
        await api(`${base}/${connection.id}`, { method: "PATCH", body: { credentials: values } });
        return { id: connection.id, secrets: null };
      }
      const r = await api<{ connection: { id: string }; secrets: Secrets | null }>(base, {
        method: "POST",
        body: { provider: provider.key, scope, credentials: values },
      });
      return { id: r.connection.id, secrets: r.secrets };
    },
    onSuccess: (r) => {
      toast.success(connection ? "Reconectado" : `${provider.label} conectado`);
      onDone(r.id, r.secrets);
    },
  });
  const missing = provider.fields.some((f) => !values[f.key]?.trim());
  const trelloKey = provider.key === "trello" ? values.apiKey?.trim() : "";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {connection ? "Reconectar" : "Conectar"} {provider.label}
          </DialogTitle>
          <DialogDescription>Conferimos o acesso antes de salvar. As chaves ficam cifradas e não aparecem mais na tela.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!missing) save.mutate();
          }}
        >
          {provider.fields.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={`cx-${f.key}`}>{f.label}</Label>
              <Input
                id={`cx-${f.key}`}
                type={f.secret ? "password" : "text"}
                autoComplete={f.secret ? "new-password" : "off"}
                placeholder={f.placeholder}
                value={values[f.key] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
              {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
              {f.key === "token" && trelloKey && (
                <a
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  href={`https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&key=${encodeURIComponent(trelloKey)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Gerar token no Trello <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ))}
          {save.error && <p className="text-sm text-destructive">{(save.error as Error).message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={missing || save.isPending}>
              {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {save.isPending ? "Conferindo…" : "Conectar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
        <Button
          type="button"
          variant="outline"
          aria-label={`Copiar ${label}`}
          onClick={() =>
            navigator.clipboard
              .writeText(value)
              .then(() => setCopied(true))
              .catch(() => toast.error("Não foi possível copiar. Selecione o texto e copie."))
          }
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

function SecretsDialog({ secrets, onClose }: { secrets: Secrets; onClose: () => void }) {
  const url = `${(import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? ""}/api/public/v1/tasks`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Guarde estes dados agora</DialogTitle>
          <DialogDescription>
            Eles aparecem só uma vez. Com eles a outra ferramenta lê as delegações e devolve o andamento.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <CopyRow label="Endereço da API" value={url} />
          <CopyRow label="Token da API" value={secrets.apiToken} />
          {secrets.signingSecret && <CopyRow label="Segredo da assinatura dos avisos" value={secrets.signingSecret} />}
          <p className="text-xs text-muted-foreground">
            Para devolver o andamento, a ferramenta chama PATCH no endereço da API seguido do id da tarefa, com o status
            open, in_progress, blocked, done ou canceled.
          </p>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Já guardei</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Pick({
  id,
  value,
  onChange,
  options,
  empty,
  disabled,
}: {
  id: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  options: Option[];
  empty: string;
  disabled?: boolean;
}) {
  return (
    <select
      id={id}
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || undefined)}
      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
    >
      <option value="">{empty}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const GUESS: Record<TaskStatus, RegExp> = {
  open: /^(a fazer|to ?do|aberta?|novo|nova|backlog|pendente|nao iniciad[oa]|not started)$/,
  in_progress: /^(fazendo|em andamento|em progresso|doing|in progress|working on it)$/,
  blocked: /^(travad[oa]|bloquead[oa]|parad[oa]|impedid[oa]|stuck|blocked)$/,
  done: /^(feito|concluid[oa]|pronto|finalizad[oa]|done)$/,
  canceled: /^(cancelad[oa]|canceled|cancelled)$/,
};

/** Preenche o que dá para reconhecer; a pessoa confere antes de ligar. */
function suggest(config: Config, d: BoardDetail): Config {
  const columns = d.columns
    ? {
        status: config.columns?.status ?? d.columns.status[0]?.id,
        date: config.columns ? config.columns.date : d.columns.date[0]?.id,
        people: config.columns ? config.columns.people : d.columns.people[0]?.id,
      }
    : undefined;
  let statusMap = config.statusMap;
  if (!statusMap) {
    const options = d.statuses.filter((s) => !s.column || s.column === columns?.status);
    statusMap = {};
    for (const r of STATUS_ROWS) {
      const hit = options.find((o) => GUESS[r.key].test(plain(o.name))) ?? (r.key === "done" ? options.find((o) => o.done) : undefined);
      if (hit) statusMap[r.key] = hit.id;
    }
  }
  let people = config.people;
  if (!people) {
    people = {};
    for (const m of d.members) {
      const byEmail = d.people.find((p) => p.email && p.email.toLowerCase() === m.email.toLowerCase());
      const sameName = d.people.filter((p) => plain(p.name) === plain(m.name));
      const hit = byEmail ?? (sameName.length === 1 ? sameName[0] : undefined);
      if (hit) people[m.id] = hit.id;
    }
  }
  return { ...config, columns, statusMap, people };
}

function ConfigSheet({
  base,
  connection,
  provider,
  onClose,
  onSaved,
}: {
  base: string;
  connection: Connection;
  provider: Provider;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [config, setConfig] = useState<Config>(connection.config);
  const [name, setName] = useState(connection.name);
  const [includeExisting, setIncludeExisting] = useState(connection.includeExisting);
  const [ready, setReady] = useState(false);

  const boards = useQuery({
    queryKey: ["integration-boards", connection.id],
    enabled: provider.hasBoard,
    queryFn: () => api<Option[]>(`${base}/${connection.id}/boards`),
  });
  const detail = useQuery({
    queryKey: ["integration-board", connection.id, config.boardId],
    enabled: provider.hasBoard && !!config.boardId,
    queryFn: () => api<BoardDetail>(`${base}/${connection.id}/boards/${encodeURIComponent(config.boardId!)}`),
  });
  useEffect(() => {
    if (!detail.data || ready) return;
    setConfig((c) => suggest(c, detail.data!));
    setReady(true);
  }, [detail.data, ready]);

  const turnOn = connection.status !== "active";
  const save = useMutation({
    mutationFn: async () => {
      await api(`${base}/${connection.id}`, { method: "PATCH", body: { name: name.trim() || undefined, config, includeExisting } });
      if (turnOn) await api(`${base}/${connection.id}/activate`, { method: "POST" });
    },
    onSuccess: () => {
      toast.success(turnOn ? "Conexão ligada" : "Configuração salva");
      onSaved();
    },
  });

  const d = detail.data;
  const statusOptions = (d?.statuses ?? []).filter((s) => !s.column || s.column === config.columns?.status);
  const changedBoard = !!connection.activatedAt && !!connection.config.boardId && connection.config.boardId !== config.boardId;
  const incomplete =
    (provider.hasBoard && (!ready || !config.boardId || !config.statusMap?.open || !config.statusMap?.done)) ||
    (provider.key === "gleego" && !config.cardId?.trim());
  const setColumn = (key: "status" | "date" | "people", v: string | undefined) =>
    setConfig((c) => ({ ...c, columns: { ...c.columns, [key]: v }, ...(key === "status" ? { statusMap: {} } : {}) }));

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Configurar {provider.label}</SheetTitle>
          <SheetDescription>
            {provider.hasBoard
              ? "Escolha para onde vão as delegações e o que cada andamento significa lá."
              : provider.description}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-6 py-6">
          <div className="space-y-1.5">
            <Label htmlFor="cx-name">Nome da conexão</Label>
            <Input id="cx-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>

          {provider.key === "gleego" && (
            <div className="space-y-1.5">
              <Label htmlFor="cx-card">Id do card no Gleego</Label>
              <Input
                id="cx-card"
                value={config.cardId ?? ""}
                onChange={(e) => setConfig((c) => ({ ...c, cardId: e.target.value.trim() || undefined }))}
              />
              <p className="text-xs text-muted-foreground">
                No Gleego toda tarefa fica dentro de um card. Crie um card só para as delegações e informe o id dele. Delegação
                sem prazo não é enviada.
              </p>
            </div>
          )}

          {provider.hasBoard && (
            <div className="space-y-1.5">
              <Label htmlFor="cx-board">Quadro</Label>
              <Pick
                id="cx-board"
                value={config.boardId}
                empty={boards.isLoading ? "Carregando quadros…" : "Escolha o quadro"}
                options={boards.data ?? []}
                disabled={boards.isLoading}
                onChange={(boardId) => {
                  setReady(false);
                  setConfig({ boardId, boardName: boards.data?.find((b) => b.id === boardId)?.name });
                }}
              />
              {boards.error && <p className="text-sm text-destructive">{(boards.error as Error).message}</p>}
              {changedBoard && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  As tarefas já criadas ficam no quadro anterior e param de sincronizar. Só as próximas delegações vão para o novo.
                </p>
              )}
            </div>
          )}

          {provider.hasBoard && config.boardId && !ready && !detail.error && (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          )}
          {detail.error && <p className="text-sm text-destructive">{(detail.error as Error).message}</p>}

          {d && ready && (
            <>
              {d.columns && (
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium">Colunas do quadro</legend>
                  {(
                    [
                      ["status", "Status", "Escolha"],
                      ["date", "Prazo", "Não enviar"],
                      ["people", "Responsável", "Não enviar"],
                    ] as const
                  ).map(([key, label, empty]) => (
                    <div key={key} className="grid grid-cols-[9rem_1fr] items-center gap-3">
                      <Label htmlFor={`cx-col-${key}`} className="font-normal text-muted-foreground">
                        {label}
                      </Label>
                      <Pick
                        id={`cx-col-${key}`}
                        value={config.columns?.[key]}
                        empty={empty}
                        options={d.columns![key]}
                        onChange={(v) => setColumn(key, v)}
                      />
                    </div>
                  ))}
                </fieldset>
              )}

              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">Andamento</legend>
                {STATUS_ROWS.map((r) => (
                  <div key={r.key} className="grid grid-cols-[9rem_1fr] items-center gap-3">
                    <Label htmlFor={`cx-st-${r.key}`} className="font-normal text-muted-foreground">
                      {r.label}
                    </Label>
                    <Pick
                      id={`cx-st-${r.key}`}
                      value={config.statusMap?.[r.key]}
                      empty={r.empty}
                      options={statusOptions}
                      onChange={(v) => setConfig((c) => ({ ...c, statusMap: { ...c.statusMap, [r.key]: v } }))}
                    />
                  </div>
                ))}
              </fieldset>

              {(!d.columns || config.columns?.people) && d.members.length > 0 && (
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium">Quem é quem</legend>
                  <p className="text-xs text-muted-foreground">
                    Quem ficar sem ligação aparece só no texto da tarefa, sem ser marcado lá.
                  </p>
                  {d.members.map((m) => (
                    <div key={m.id} className="grid grid-cols-[9rem_1fr] items-center gap-3">
                      <Label htmlFor={`cx-p-${m.id}`} className="truncate font-normal text-muted-foreground" title={m.name}>
                        {m.name}
                      </Label>
                      <Pick
                        id={`cx-p-${m.id}`}
                        value={config.people?.[m.id]}
                        empty="Sem ligação"
                        options={d.people}
                        onChange={(v) =>
                          setConfig((c) => {
                            const people = { ...c.people };
                            if (v) people[m.id] = v;
                            else delete people[m.id];
                            return { ...c, people };
                          })
                        }
                      />
                    </div>
                  ))}
                </fieldset>
              )}
            </>
          )}

          <div className="flex items-start justify-between gap-4 rounded-xl border border-border p-4">
            <div>
              <Label htmlFor="cx-existing">Enviar também as já abertas</Label>
              <p className="mt-1 text-xs text-muted-foreground">
                Desligado, vão só as delegações criadas depois de ligar a conexão.
              </p>
            </div>
            <Switch id="cx-existing" checked={includeExisting} onCheckedChange={setIncludeExisting} />
          </div>

          {save.error && <p className="text-sm text-destructive">{(save.error as Error).message}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button disabled={incomplete || save.isPending} onClick={() => save.mutate()}>
              {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {turnOn ? "Salvar e ligar" : "Salvar"}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

type Activity = {
  id: string;
  title: string;
  state: "pending" | "synced" | "error" | "detached" | "closed";
  externalUrl: string | null;
  lastError: string | null;
  updatedAt: string;
};
const STATE_LABEL: Record<Activity["state"], string> = {
  pending: "Na fila",
  synced: "Sincronizada",
  error: "Com problema",
  detached: "Desligada",
  closed: "Encerrada",
};

function ActivitySheet({ base, connection, onClose }: { base: string; connection: Connection; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["integration-activity", connection.id],
    queryFn: () => api<Activity[]>(`${base}/${connection.id}/activity`),
    refetchInterval: 15_000,
  });
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{connection.name}</SheetTitle>
          <SheetDescription>Últimas 50 delegações enviadas por esta conexão.</SheetDescription>
        </SheetHeader>
        {q.isLoading ? (
          <Loader2 className="mt-6 h-5 w-5 animate-spin text-muted-foreground" />
        ) : q.error ? (
          <p className="mt-6 text-sm text-destructive">{(q.error as Error).message}</p>
        ) : !q.data?.length ? (
          <p className="mt-6 text-sm text-muted-foreground">
            Nada enviado ainda. A próxima delegação aparece aqui em menos de um minuto.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {q.data.map((l) => (
              <li key={l.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words text-sm font-medium">{l.title}</span>
                  <span className={`shrink-0 text-xs ${l.state === "error" ? "text-rose-600 dark:text-rose-300" : "text-muted-foreground"}`}>
                    {STATE_LABEL[l.state]}
                  </span>
                </div>
                {l.lastError && <p className="mt-1 text-xs text-muted-foreground">{l.lastError}</p>}
                <div className="mt-1 flex gap-3 text-xs text-muted-foreground">
                  <span>{when(l.updatedAt)}</span>
                  {l.externalUrl?.startsWith("https://") && (
                    <a className="inline-flex items-center gap-1 text-primary hover:underline" href={l.externalUrl} target="_blank" rel="noreferrer">
                      Abrir lá <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
