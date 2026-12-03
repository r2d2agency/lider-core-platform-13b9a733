import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { CheckCircle2, Circle, KeyRound, Loader2, LogOut, Paperclip, Send, ShieldCheck } from "lucide-react";
import { ACCEPT_FILES, Card, PublicShell, fieldCls, publicPost, publicUpload } from "@/components/nr1/PublicShell";
import { cn } from "@/lib/utils";

/**
 * Acompanhamento público da denúncia (sem login): protocolo + chave.
 * A chave nunca vai na URL — fica só na memória desta página.
 */
export const Route = createFileRoute("/nr1-acompanhar")({
  ssr: false,
  component: TrackPage,
  head: () => ({ meta: [{ title: "Acompanhar denúncia · NR-1" }, { name: "robots", content: "noindex" }] }),
});

type View = {
  protocol: string;
  organization: string;
  committee: string;
  status: "received" | "triage" | "investigating" | "waiting_info" | "concluded" | "archived";
  statusLabel: string;
  category: string | null;
  createdAt: string;
  receivedAt: string | null;
  concludedAt: string | null;
  outcome: string | null;
  timeline: Array<{ at: string; label: string; reason: string | null }>;
  messages: Array<{ id: string; author: "reporter" | "committee"; body: string; createdAt: string }>;
  attachments: Array<{ id: string; name: string; size: number; at: string }>;
};

const FLOW: Array<{ key: View["status"][]; label: string; hint: string }> = [
  { key: ["received"], label: "Recebida", hint: "Sua denúncia chegou ao canal." },
  { key: ["triage"], label: "Em triagem", hint: "O comitê confirmou o recebimento e está avaliando." },
  { key: ["investigating", "waiting_info"], label: "Em apuração", hint: "Os fatos estão sendo apurados." },
  { key: ["concluded", "archived"], label: "Encerrada", hint: "A apuração terminou." },
];
const dt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function TrackPage() {
  const [protocol, setProtocol] = useState("");
  const [key, setKey] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setLoading(true);
    setError(null);
    try {
      setView(await publicPost<View>("/nr1/track", { protocol, key }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  if (!view)
    return (
      <PublicShell subtitle="Acompanhar denúncia">
        <Card className="p-6 sm:p-8">
          <KeyRound className="h-8 w-8 text-rose-600" />
          <h1 className="mt-3 font-display text-3xl">Acompanhe sua denúncia</h1>
          <p className="mt-2 text-sm text-muted-foreground">Informe o protocolo e a chave que você recebeu ao enviar. Nada aqui identifica você.</p>
          <form
            className="mt-6 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              open();
            }}
          >
            <div>
              <label className="text-xs font-semibold">Protocolo</label>
              <input value={protocol} onChange={(e) => setProtocol(e.target.value.toUpperCase())} placeholder="NR1-XXXX-XXXX" className={cn(fieldCls, "font-mono")} autoComplete="off" />
            </div>
            <div>
              <label className="text-xs font-semibold">Chave de acesso</label>
              <input value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" className={cn(fieldCls, "font-mono")} autoComplete="off" type="password" />
            </div>
            {error && <div className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
            <button disabled={loading || protocol.length < 6 || key.length < 6} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-rose-600 px-6 py-3 text-sm font-semibold text-white shadow-lg disabled:opacity-40">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />} Abrir acompanhamento
            </button>
          </form>
        </Card>
      </PublicShell>
    );

  return <Tracked view={view} protocol={protocol} accessKey={key} onUpdate={setView} onExit={() => { setView(null); setKey(""); }} />;
}

function Tracked({ view, protocol, accessKey, onUpdate, onExit }: { view: View; protocol: string; accessKey: string; onUpdate: (v: View) => void; onExit: () => void }) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const currentIdx = FLOW.findIndex((f) => f.key.includes(view.status));
  const closed = view.status === "concluded" || view.status === "archived";

  async function send() {
    setSending(true);
    setNotice(null);
    try {
      onUpdate(await publicPost<View>("/nr1/track/message", { protocol, key: accessKey, body }));
      setBody("");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    setNotice(null);
    try {
      await publicUpload(protocol, accessKey, f);
      onUpdate(await publicPost<View>("/nr1/track", { protocol, key: accessKey }));
      setNotice("Arquivo enviado ao comitê.");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <PublicShell subtitle="Acompanhar denúncia">
      <div className="space-y-4">
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[11px] uppercase tracking-widest text-muted-foreground">{view.organization} · {view.committee}</div>
              <div className="mt-1 font-mono text-xl font-semibold">{view.protocol}</div>
              <div className="text-xs text-muted-foreground">{view.category ?? "Sem categoria"} · enviada em {dt(view.createdAt)}</div>
            </div>
            <button onClick={onExit} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><LogOut className="h-3.5 w-3.5" /> Sair</button>
          </div>

          <ol className="mt-6 grid gap-3 sm:grid-cols-4">
            {FLOW.map((f, i) => {
              const done = i < currentIdx || (i === currentIdx && closed);
              const now = i === currentIdx && !closed;
              return (
                <li key={f.label} className={cn("rounded-xl border p-3", now ? "border-rose-400 bg-rose-500/5" : done ? "border-emerald-500/30 bg-emerald-500/5" : "border-border opacity-60")}>
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    {done ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Circle className={cn("h-4 w-4", now ? "text-rose-600" : "text-muted-foreground")} />} {f.label}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">{f.hint}</div>
                </li>
              );
            })}
          </ol>

          {view.status === "waiting_info" && (
            <div className="mt-4 rounded-xl bg-sky-500/10 p-3 text-sm text-sky-800 dark:text-sky-300">O comitê precisa de mais informações. Veja a mensagem abaixo e responda.</div>
          )}
          {view.status === "concluded" && (
            <div className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-sm">
              <b>Apuração concluída{view.outcome ? `: ${view.outcome}` : ""}.</b> Obrigado por usar o canal. As medidas tomadas são tratadas com sigilo pela empresa.
            </div>
          )}
          {view.status === "archived" && (
            <div className="mt-4 rounded-xl bg-secondary p-3 text-sm">Este caso foi arquivado pelo comitê{view.timeline.find((t) => t.reason)?.reason ? `: ${view.timeline.find((t) => t.reason)?.reason}` : "."}</div>
          )}
        </Card>

        <Card>
          <div className="text-sm font-semibold">Conversa com o comitê</div>
          <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto">
            {view.messages.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Nenhuma mensagem ainda. Se lembrar de algo, escreva abaixo.</p>}
            {view.messages.map((m) => (
              <div key={m.id} className={cn("flex", m.author === "reporter" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", m.author === "reporter" ? "bg-rose-600 text-white" : "bg-secondary")}>
                  <div className="whitespace-pre-wrap">{m.body}</div>
                  <div className={cn("mt-1 text-[10px]", m.author === "reporter" ? "text-white/70" : "text-muted-foreground")}>{m.author === "reporter" ? "Você" : "Comitê"} · {dt(m.createdAt)}</div>
                </div>
              </div>
            ))}
          </div>
          {view.status !== "archived" && (
            <div className="mt-3 space-y-2">
              <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Escreva para o comitê…" className={cn(fieldCls, "resize-none")} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!closed ? (
                  <>
                    <input ref={fileRef} type="file" accept={ACCEPT_FILES} className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs">
                      {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />} Enviar arquivo
                    </button>
                  </>
                ) : <span />}
                <button onClick={send} disabled={!body.trim() || sending} className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar
                </button>
              </div>
              {notice && <div className="text-xs text-muted-foreground">{notice}</div>}
            </div>
          )}
          {view.attachments.length > 0 && (
            <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
              Arquivos enviados: {view.attachments.map((a) => a.name).join(", ")}
            </div>
          )}
        </Card>

        <Card>
          <div className="text-sm font-semibold">Histórico</div>
          <ol className="mt-3 space-y-2 border-l border-border pl-4">
            {[...view.timeline].reverse().map((t, i) => (
              <li key={i} className="text-sm">
                {t.label}
                <div className="text-[11px] text-muted-foreground">{dt(t.at)}</div>
              </li>
            ))}
          </ol>
        </Card>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3" /> Esta página não guarda sua chave. Ao sair, será preciso digitá-la de novo.
        </div>
      </div>
    </PublicShell>
  );
}
