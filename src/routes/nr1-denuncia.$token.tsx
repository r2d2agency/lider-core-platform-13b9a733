import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Paperclip,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Trash2,
} from "lucide-react";
import { ACCEPT_FILES, Card, Chip, PUBLIC_API, PublicShell, fieldCls, publicUpload } from "@/components/nr1/PublicShell";
import { cn } from "@/lib/utils";

/**
 * Canal público de denúncia (NR-1) — sem login.
 * URL: /nr1-denuncia/:token (link fixo por empresa).
 * Formulário em passos; ao final a pessoa recebe protocolo + chave para
 * acompanhar o caso em /nr1-acompanhar.
 */
export const Route = createFileRoute("/nr1-denuncia/$token")({
  ssr: false,
  component: PublicComplaintPage,
});

type Meta = {
  organization: string;
  committee: string;
  ackDays: number;
  branches: Array<{ id: string; name: string }>;
  areas: Array<{ id: string; name: string; branchId: string | null }>;
  categories: string[];
};
type Accused = { name: string; role: string; relation: string };
type YesNo = "yes" | "no" | "unknown" | "";

const RELATIONS = ["Líder direto", "Gestor de outra área", "Colega de equipe", "Colega de outra área", "Subordinado", "Cliente ou fornecedor", "Não sei"];
const LOCATIONS: Array<[string, string]> = [
  ["presencial", "No local de trabalho"],
  ["remoto", "Online / remoto"],
  ["evento", "Evento ou confraternização"],
  ["viagem", "Viagem a trabalho"],
  ["outro", "Outro lugar"],
];
const STEPS = ["O que", "Quando", "Onde", "Quem", "Testemunhas", "Enviar"];
const yn = (v: YesNo) => (v === "yes" ? true : v === "no" ? false : null);

function PublicComplaintPage() {
  const { token } = Route.useParams();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(-1);

  // Respostas
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [occurredPeriod, setOccurredPeriod] = useState("");
  const [ongoing, setOngoing] = useState<YesNo>("");
  const [branchId, setBranchId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [locationType, setLocationType] = useState("");
  const [locationDetail, setLocationDetail] = useState("");
  const [accused, setAccused] = useState<Accused[]>([{ name: "", role: "", relation: "" }]);
  const [affected, setAffected] = useState("");
  const [affectedDetail, setAffectedDetail] = useState("");
  const [hasWitnesses, setHasWitnesses] = useState<YesNo>("");
  const [witnesses, setWitnesses] = useState("");
  const [reportedBefore, setReportedBefore] = useState<YesNo>("");
  const [reportedBeforeDetail, setReportedBeforeDetail] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [identified, setIdentified] = useState(false);
  const [reporterName, setReporterName] = useState("");
  const [reporterContact, setReporterContact] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<{ protocol: string; key: string; ackDays: number; uploadErrors: string[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const res = await fetch(`${PUBLIC_API}/api/public/nr1/complaint/${token}`);
        const json = await res.json().catch(() => ({}));
        if (cancel) return;
        if (!res.ok) setLoadError(json.error ?? "Canal não encontrado.");
        else setMeta(json as Meta);
      } catch {
        if (!cancel) setLoadError("Erro de conexão. Tente novamente.");
      }
    })();
    return () => {
      cancel = true;
    };
  }, [token]);

  const areas = useMemo(() => (meta?.areas ?? []).filter((a) => !branchId || !a.branchId || a.branchId === branchId), [meta, branchId]);

  const canNext = [message.trim().length >= 10, true, true, true, true, true][Math.max(0, step)];

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`${PUBLIC_API}/api/public/nr1/complaint/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: category || null,
          message,
          occurredAt: occurredAt ? new Date(`${occurredAt}T12:00:00`).toISOString() : null,
          occurredPeriod: occurredPeriod || null,
          ongoing: yn(ongoing),
          branchId: branchId || null,
          areaId: areaId || null,
          locationType: locationType || null,
          locationDetail: locationDetail || null,
          accused: accused.filter((a) => a.name.trim() || a.role.trim()).map((a) => ({ name: a.name, role: a.role || null, relation: a.relation || null })),
          affected: affected || null,
          affectedDetail: affectedDetail || null,
          hasWitnesses: yn(hasWitnesses),
          witnesses: witnesses || null,
          reportedBefore: yn(reportedBefore),
          reportedBeforeDetail: reportedBeforeDetail || null,
          urgent,
          identified,
          reporterName: identified ? reporterName || null : null,
          reporterContact: identified ? reporterContact || null : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Falha ao enviar.");
      const uploadErrors: string[] = [];
      for (const f of files) {
        try {
          await publicUpload(json.protocol, json.key, f);
        } catch (e) {
          uploadErrors.push(`${f.name}: ${(e as Error).message}`);
        }
      }
      setResult({ protocol: json.protocol, key: json.key, ackDays: json.ackDays, uploadErrors });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Falha ao enviar.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError)
    return (
      <PublicShell>
        <Card className="p-8 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-destructive/10 text-2xl font-bold text-destructive">!</div>
          <h1 className="mt-4 text-lg font-semibold">{loadError}</h1>
        </Card>
      </PublicShell>
    );
  if (!meta)
    return (
      <PublicShell>
        <div className="grid place-items-center py-20 text-muted-foreground"><Loader2 className="h-8 w-8 animate-spin" /></div>
      </PublicShell>
    );
  if (result) return <PublicShell><Receipt org={meta.organization} protocol={result.protocol} accessKey={result.key} ackDays={result.ackDays} uploadErrors={result.uploadErrors} /></PublicShell>;

  if (step === -1)
    return (
      <PublicShell>
        <header className="rounded-3xl border border-rose-200/60 bg-card p-6 shadow-xl dark:border-rose-500/25 sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white shadow-md">
            <ShieldAlert className="h-3 w-3" /> Canal de denúncia · {meta.organization}
          </span>
          <h1 className="mt-4 font-display text-3xl leading-tight sm:text-4xl">Conte o que aconteceu. Você está protegido.</h1>
          <ul className="mt-5 space-y-3 text-sm">
            {[
              ["Anônimo", "Não pedimos nome, e-mail nem guardamos dados do seu celular ou rede."],
              ["Sigiloso", `Só o ${meta.committee} lê. Quem for citado na denúncia não tem acesso a ela.`],
              ["Com retorno", `Você recebe um protocolo para acompanhar. O comitê confirma o recebimento em até ${plural(meta.ackDays, "dia", "dias")}.`],
              ["Sem retaliação", "Retaliar quem denuncia de boa-fé é proibido e também pode ser denunciado aqui."],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span><b>{t}.</b> <span className="text-muted-foreground">{d}</span></span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            <Siren className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Se alguém corre perigo agora, ligue 190 (Polícia) ou 192 (SAMU). Para apoio emocional, o CVV atende 24h pelo 188.</span>
          </div>
          <button
            onClick={() => setStep(0)}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-rose-600 px-6 py-3.5 text-base font-semibold text-white shadow-xl transition hover:scale-[1.01] active:scale-95"
          >
            Começar <ArrowRight className="h-4 w-4" />
          </button>
          <div className="mt-4 text-center text-xs text-muted-foreground">
            Já fez uma denúncia? <Link to="/nr1-acompanhar" className="font-medium text-rose-600 hover:underline">Acompanhe pelo protocolo</Link>
          </div>
        </header>
      </PublicShell>
    );

  return (
    <PublicShell>
      {/* Progresso */}
      <div className="mb-5">
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>Passo {step + 1} de {STEPS.length} · {STEPS[step]}</span>
          <span>Tudo é opcional, exceto o relato</span>
        </div>
        <div className="mt-2 flex gap-1">
          {STEPS.map((s, i) => (
            <div key={s} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-rose-500" : "bg-secondary")} />
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {step === 0 && (
          <>
            <Card>
              <label className="text-sm font-semibold">Que tipo de situação é?</label>
              <div className="mt-3 flex flex-wrap gap-2">
                {meta.categories.map((c) => <Chip key={c} active={category === c} onClick={() => setCategory((cur) => (cur === c ? "" : c))}>{c}</Chip>)}
              </div>
            </Card>
            <Card>
              <label className="text-sm font-semibold">O que aconteceu?</label>
              <p className="mt-1 text-xs text-muted-foreground">Descreva os fatos: o que foi dito ou feito, como você se sentiu, se aconteceu mais de uma vez. Evite colocar seu nome se quiser ficar anônimo.</p>
              <textarea rows={8} value={message} onChange={(e) => setMessage(e.target.value)} className={cn(fieldCls, "resize-none")} placeholder="Conte com suas palavras…" />
              <div className="mt-1 text-right text-[11px] text-muted-foreground">{message.trim().length < 10 ? "Escreva pelo menos algumas palavras" : `${message.length} caracteres`}</div>
            </Card>
          </>
        )}

        {step === 1 && (
          <Card>
            <label className="text-sm font-semibold">Quando aconteceu?</label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <span className="text-xs text-muted-foreground">Data (se souber)</span>
                <input type="date" max={new Date().toISOString().slice(0, 10)} value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} className={fieldCls} />
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Ou descreva o período</span>
                <input value={occurredPeriod} onChange={(e) => setOccurredPeriod(e.target.value)} placeholder="Ex.: desde março, toda segunda-feira" className={fieldCls} />
              </div>
            </div>
            <div className="mt-5 text-sm font-semibold">Ainda está acontecendo?</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Chip active={ongoing === "yes"} onClick={() => setOngoing("yes")}>Sim</Chip>
              <Chip active={ongoing === "no"} onClick={() => setOngoing("no")}>Não</Chip>
              <Chip active={ongoing === "unknown"} onClick={() => setOngoing("unknown")}>Não sei</Chip>
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <label className="text-sm font-semibold">Onde aconteceu?</label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {meta.branches.length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground">Unidade</span>
                  <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setAreaId(""); }} className={fieldCls}>
                    <option value="">Prefiro não dizer / não sei</option>
                    {meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              )}
              {areas.length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground">Área / setor</span>
                  <select value={areaId} onChange={(e) => setAreaId(e.target.value)} className={fieldCls}>
                    <option value="">Prefiro não dizer / não sei</option>
                    {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div className="mt-5 text-sm font-semibold">Em que tipo de lugar?</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {LOCATIONS.map(([k, l]) => <Chip key={k} active={locationType === k} onClick={() => setLocationType((cur) => (cur === k ? "" : k))}>{l}</Chip>)}
            </div>
            <input value={locationDetail} onChange={(e) => setLocationDetail(e.target.value)} placeholder="Detalhe (opcional): sala de reunião, grupo de WhatsApp, refeitório…" className={cn(fieldCls, "mt-3")} />
          </Card>
        )}

        {step === 3 && (
          <>
            <Card>
              <label className="text-sm font-semibold">Quem praticou?</label>
              <p className="mt-1 text-xs text-muted-foreground">Se não quiser ou não souber o nome, informe só o cargo ou a relação com você.</p>
              <div className="mt-3 space-y-3">
                {accused.map((a, i) => (
                  <div key={i} className="rounded-xl border border-border p-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input value={a.name} onChange={(e) => setAccused((cur) => cur.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Nome" className={cn(fieldCls, "mt-0")} />
                      <input value={a.role} onChange={(e) => setAccused((cur) => cur.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} placeholder="Cargo / função" className={cn(fieldCls, "mt-0")} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {RELATIONS.map((r) => <Chip key={r} active={a.relation === r} onClick={() => setAccused((cur) => cur.map((x, j) => (j === i ? { ...x, relation: x.relation === r ? "" : r } : x)))}>{r}</Chip>)}
                    </div>
                    {accused.length > 1 && (
                      <button type="button" onClick={() => setAccused((cur) => cur.filter((_, j) => j !== i))} className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive">
                        <Trash2 className="h-3 w-3" /> Remover
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {accused.length < 5 && (
                <button type="button" onClick={() => setAccused((cur) => [...cur, { name: "", role: "", relation: "" }])} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline">
                  <Plus className="h-3 w-3" /> Outra pessoa envolvida
                </button>
              )}
            </Card>
            <Card>
              <label className="text-sm font-semibold">Quem foi afetado?</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <Chip active={affected === "self"} onClick={() => setAffected("self")}>Eu mesmo(a)</Chip>
                <Chip active={affected === "other"} onClick={() => setAffected("other")}>Outra pessoa</Chip>
                <Chip active={affected === "group"} onClick={() => setAffected("group")}>Um grupo / equipe</Chip>
              </div>
              {(affected === "other" || affected === "group") && (
                <input value={affectedDetail} onChange={(e) => setAffectedDetail(e.target.value)} placeholder="Quem? (opcional)" className={fieldCls} />
              )}
            </Card>
          </>
        )}

        {step === 4 && (
          <>
            <Card>
              <label className="text-sm font-semibold">Alguém presenciou?</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <Chip active={hasWitnesses === "yes"} onClick={() => setHasWitnesses("yes")}>Sim</Chip>
                <Chip active={hasWitnesses === "no"} onClick={() => setHasWitnesses("no")}>Não</Chip>
                <Chip active={hasWitnesses === "unknown"} onClick={() => setHasWitnesses("unknown")}>Não sei</Chip>
              </div>
              {hasWitnesses === "yes" && (
                <textarea rows={3} value={witnesses} onChange={(e) => setWitnesses(e.target.value)} placeholder="Quem? (nome, cargo ou área — opcional)" className={cn(fieldCls, "resize-none")} />
              )}
            </Card>
            <Card>
              <label className="text-sm font-semibold">Você já relatou isso antes?</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <Chip active={reportedBefore === "yes"} onClick={() => setReportedBefore("yes")}>Sim</Chip>
                <Chip active={reportedBefore === "no"} onClick={() => setReportedBefore("no")}>Não</Chip>
              </div>
              {reportedBefore === "yes" && (
                <textarea rows={3} value={reportedBeforeDetail} onChange={(e) => setReportedBeforeDetail(e.target.value)} placeholder="Para quem e o que aconteceu depois?" className={cn(fieldCls, "resize-none")} />
              )}
            </Card>
            <Card className={cn(urgent && "border-rose-400")}>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="mt-1 h-4 w-4 accent-rose-600" />
                <span>
                  <span className="text-sm font-semibold">Existe risco imediato para alguém?</span>
                  <span className="block text-xs text-muted-foreground">Ameaça, violência ou risco à saúde. O comitê é avisado com prioridade.</span>
                </span>
              </label>
            </Card>
          </>
        )}

        {step === 5 && (
          <>
            <Card>
              <label className="text-sm font-semibold">Provas ou anexos (opcional)</label>
              <p className="mt-1 text-xs text-muted-foreground">Prints, fotos, áudios, PDFs. Removemos a localização das fotos, mas evite arquivos com seu nome.</p>
              <input ref={fileInput} type="file" multiple accept={ACCEPT_FILES} className="hidden" onChange={(e) => { setFiles((cur) => [...cur, ...Array.from(e.target.files ?? [])].slice(0, 10)); if (fileInput.current) fileInput.current.value = ""; }} />
              <button type="button" onClick={() => fileInput.current?.click()} className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs hover:border-rose-300">
                <Paperclip className="h-3.5 w-3.5" /> Escolher arquivos
              </button>
              {files.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs">
                  {files.map((f, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-secondary/60 px-2.5 py-1.5">
                      <span className="truncate">{f.name} · {(f.size / 1024 / 1024).toFixed(1)} MB</span>
                      <button type="button" onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <label className="text-sm font-semibold">Como você quer enviar?</label>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => setIdentified(false)} className={cn("rounded-xl border p-3 text-left text-sm", !identified ? "border-rose-500 bg-rose-500/5" : "border-border")}>
                  <b>Anônimo</b>
                  <span className="block text-xs text-muted-foreground">Recomendado. Você acompanha pelo protocolo.</span>
                </button>
                <button type="button" onClick={() => setIdentified(true)} className={cn("rounded-xl border p-3 text-left text-sm", identified ? "border-rose-500 bg-rose-500/5" : "border-border")}>
                  <b>Me identificar</b>
                  <span className="block text-xs text-muted-foreground">Só o comitê vê seus dados. Pode agilizar a apuração.</span>
                </button>
              </div>
              {identified && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input value={reporterName} onChange={(e) => setReporterName(e.target.value)} placeholder="Seu nome" className={fieldCls} />
                  <input value={reporterContact} onChange={(e) => setReporterContact(e.target.value)} placeholder="E-mail ou telefone" className={fieldCls} />
                </div>
              )}
            </Card>
            <Card className="bg-secondary/30">
              <div className="text-sm font-semibold">Resumo</div>
              <dl className="mt-2 space-y-1 text-xs">
                <Row k="Tipo" v={category || "Não informado"} />
                <Row k="Quando" v={occurredAt ? new Date(`${occurredAt}T12:00:00`).toLocaleDateString("pt-BR") : occurredPeriod || "Não informado"} />
                <Row k="Onde" v={[meta.branches.find((b) => b.id === branchId)?.name, meta.areas.find((a) => a.id === areaId)?.name, LOCATIONS.find(([k]) => k === locationType)?.[1]].filter(Boolean).join(" · ") || "Não informado"} />
                <Row k="Envolvidos" v={accused.filter((a) => a.name || a.role).map((a) => a.name || a.role).join(", ") || "Não informado"} />
                <Row k="Testemunhas" v={hasWitnesses === "yes" ? "Sim" : hasWitnesses === "no" ? "Não" : "Não informado"} />
                <Row k="Urgente" v={urgent ? "Sim" : "Não"} />
                <Row k="Anexos" v={String(files.length)} />
              </dl>
            </Card>
            {submitError && <div className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{submitError}</div>}
          </>
        )}
      </div>

      <footer className="mt-6 flex items-center gap-3">
        <button type="button" onClick={() => setStep((s) => s - 1)} className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-3 text-sm">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            disabled={!canNext}
            onClick={() => { setStep((s) => s + 1); window.scrollTo({ top: 0 }); }}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 px-6 py-3 text-sm font-semibold text-white shadow-lg disabled:opacity-40"
          >
            Continuar <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting || message.trim().length < 10}
            onClick={submit}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 px-6 py-3 text-sm font-semibold text-white shadow-lg disabled:opacity-40"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />} Enviar denúncia
          </button>
        )}
      </footer>
      <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
        <ShieldCheck className="h-3 w-3" /> {identified ? "Seus dados ficam visíveis só para o comitê." : "Nenhum dado que identifique você é coletado."}
      </div>
    </PublicShell>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-24 shrink-0 text-muted-foreground">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Receipt({ org, protocol, accessKey, ackDays, uploadErrors }: { org: string; protocol: string; accessKey: string; ackDays: number; uploadErrors: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = `Denúncia registrada no canal NR-1 de ${org}
Protocolo: ${protocol}
Chave: ${accessKey}
Acompanhe em: ${typeof window !== "undefined" ? window.location.origin : ""}/nr1-acompanhar

Guarde a chave em local seguro: ela não pode ser recuperada.`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(`Protocolo: ${protocol}
Chave: ${accessKey}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  function download() {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `protocolo-${protocol}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  return (
    <div className="relative overflow-hidden rounded-3xl border border-border bg-card p-8 text-center shadow-2xl">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white shadow-xl ring-8 ring-emerald-500/10">
        <CheckCircle2 className="h-8 w-8" />
      </div>
      <h1 className="mt-5 font-display text-3xl">Denúncia registrada</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        O comitê foi avisado e deve confirmar o recebimento em até {plural(ackDays, "dia", "dias")}. Use os dados abaixo para acompanhar e conversar com o comitê sem se identificar.
      </p>
      <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
        <div className="rounded-2xl border border-border bg-secondary/40 p-4">
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Protocolo</div>
          <div className="mt-1 font-mono text-xl font-semibold">{protocol}</div>
        </div>
        <div className="rounded-2xl border border-rose-300 bg-rose-500/5 p-4">
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Chave de acesso</div>
          <div className="mt-1 font-mono text-xl font-semibold">{accessKey}</div>
        </div>
      </div>
      <div className="mt-3 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
        Anote ou salve agora. Por segurança, <b>a chave não aparece de novo</b> e ninguém consegue recuperá-la.
      </div>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <button onClick={copy} className="inline-flex items-center justify-center gap-1.5 rounded-full border border-border px-4 py-2.5 text-sm">
          <Copy className="h-4 w-4" /> {copied ? "Copiado!" : "Copiar protocolo e chave"}
        </button>
        <button onClick={download} className="inline-flex items-center justify-center gap-1.5 rounded-full border border-border px-4 py-2.5 text-sm">
          <Download className="h-4 w-4" /> Baixar comprovante
        </button>
        <Link to="/nr1-acompanhar" className="inline-flex items-center justify-center gap-1.5 rounded-full bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white">
          Acompanhar denúncia <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {uploadErrors.length > 0 && (
        <div className="mt-4 rounded-xl bg-destructive/10 p-3 text-left text-xs text-destructive">
          Alguns anexos não foram enviados. Você pode reenviar pela página de acompanhamento:
          <ul className="mt-1 list-disc pl-4">{uploadErrors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
