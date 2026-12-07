import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { useCanManageCompany } from "@/lib/company-profile";
import { downloadCsv } from "@/lib/csv-export";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/company/import")({
  component: CompanyImportPage,
  head: () => ({ meta: [{ title: "Importar planilha · Portal da Empresa" }] }),
});

type ImportRow = { line: number; ok: boolean; action?: string; message?: string; warning?: string };
type ImportResult = {
  dryRun: boolean;
  summary: {
    rows: number;
    valid: number;
    invalid: number;
    newBranches: number;
    newAreas: number;
    newTeams: number;
    newRoles?: number;
    newPeople: number;
    updatedPeople: number;
    limitErrors: string[];
  };
  rows: ImportRow[];
};

const TEMPLATE = [
  "filial;area;equipe;nome;email;cargo;papel;lider_direto;senha;telefone;whatsapp",
  "Matriz;Comercial;;Ana Souza;ana@suaempresa.com.br;Diretora Comercial;lider;;;;",
  "Matriz;Comercial;Vendas SP;Bruno Lima;bruno@suaempresa.com.br;Coordenador de Vendas;lider;ana@suaempresa.com.br;;;",
  "Matriz;Comercial;Vendas SP;Carla Dias;carla@suaempresa.com.br;Vendedora;colaborador;bruno@suaempresa.com.br;;;",
  "Matriz;Financeiro;Contas a Pagar;;;;;;;;",
  "Filial Rio;Operações;Logística;;;;;;;;",
].join("\n");

const COLUMNS: Array<{ name: string; desc: string }> = [
  { name: "filial", desc: "Unidade/filial. Opcional." },
  { name: "area", desc: "Área, setor ou departamento." },
  { name: "equipe", desc: "Equipe dentro da área. Exige área." },
  { name: "nome", desc: "Nome da pessoa (obrigatório para pessoa nova)." },
  { name: "email", desc: "Login da pessoa. Linha sem e-mail cria só a estrutura." },
  { name: "cargo", desc: "Cargo exibido no perfil." },
  { name: "papel", desc: "dono, rh, lider ou colaborador (padrão: colaborador)." },
  { name: "lider_direto", desc: "E-mail do líder direto. Monta o organograma de pessoas." },
  { name: "senha", desc: "Senha inicial (mín. 8). Ou use a senha padrão abaixo." },
  { name: "telefone / whatsapp", desc: "Opcionais." },
];

/** Lê o CSV; se não for UTF-8 (CSV salvo pelo Excel), relê como Windows-1252. */
async function readCsvFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buf);
  if (!utf8.includes("�")) return utf8;
  return new TextDecoder("windows-1252").decode(buf);
}

function CompanyImportPage() {
  const { current: org } = useCurrentOrg();
  const orgId = org?.id;
  const qc = useQueryClient();
  const canManage = useCanManageCompany();
  const fileRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);

  const run = useMutation({
    mutationFn: (dryRun: boolean) =>
      api<ImportResult>(`/companies/${orgId}/import`, {
        method: "POST",
        body: { csv, dryRun, defaultPassword: defaultPassword || undefined },
      }),
    onSuccess: (r) => {
      if (r.dryRun) {
        setPreview(r);
        setDone(null);
        return;
      }
      setDone(r);
      setPreview(null);
      ["org-chart", "kpis", "leaders", "detail", "usage"].forEach((k) =>
        qc.invalidateQueries({ queryKey: ["company", k, orgId] }),
      );
      const failed = r.rows.filter((x) => !x.ok).length;
      if (failed) toast.warning(`Importação concluída com ${plural(failed, "linha", "linhas")} com erro.`);
      else toast.success("Importação concluída.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) {
      toast.error("Envie um arquivo .csv. No Excel: Arquivo → Salvar como → CSV.");
      return;
    }
    setCsv(await readCsvFile(file));
    setFileName(file.name);
    setPreview(null);
    setDone(null);
  };

  if (!org) return null;
  if (!canManage) {
    return (
      <>
        <TenantPageHeader eyebrow="Organização" title="Importar planilha" />
        <p className="text-sm text-muted-foreground">Somente o dono ou o RH da empresa podem importar dados.</p>
      </>
    );
  }

  const result = done ?? preview;
  const s = result?.summary;
  const canImport = !!preview && preview.summary.valid > 0 && preview.summary.limitErrors.length === 0;

  return (
    <>
      <TenantPageHeader
        eyebrow="Organização"
        title="Importar planilha"
        description="Monte a estrutura (filiais, áreas, equipes) e cadastre as pessoas de uma vez. Primeiro você vê a prévia; nada é gravado antes de confirmar."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadCsv("modelo-estrutura-empresa", "﻿" + TEMPLATE)}
          >
            <Download className="mr-1 h-3.5 w-3.5" /> Baixar modelo
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-card p-6">
            <h2 className="mb-4 font-display text-lg">1. Envie a planilha</h2>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void onFile(e.dataTransfer.files?.[0]);
              }}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-background px-6 py-10 text-center transition hover:border-primary/40"
            >
              {fileName ? (
                <>
                  <FileSpreadsheet className="h-8 w-8 text-primary" />
                  <span className="text-sm font-medium">{fileName}</span>
                  <span className="text-xs text-muted-foreground">Clique para trocar o arquivo</span>
                </>
              ) : (
                <>
                  <Upload className="h-8 w-8 text-muted-foreground" />
                  <span className="text-sm font-medium">Arraste o CSV aqui ou clique para escolher</span>
                  <span className="text-xs text-muted-foreground">No Excel: Arquivo → Salvar como → CSV (separado por ponto e vírgula)</span>
                </>
              )}
            </button>

            <div className="mt-4 space-y-1.5">
              <Label>Senha padrão para pessoas novas (opcional)</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={defaultPassword}
                onChange={(e) => setDefaultPassword(e.target.value)}
                placeholder="Usada quando a coluna senha estiver vazia — mínimo 8"
              />
              <p className="text-xs text-muted-foreground">
                Contas que já existem na plataforma mantêm a senha atual.
              </p>
            </div>

            <div className="mt-4 flex justify-end">
              <Button
                onClick={() => run.mutate(true)}
                disabled={!csv || run.isPending || (!!defaultPassword && defaultPassword.length < 8)}
              >
                {run.isPending && !preview ? "Analisando…" : "2. Ver prévia"}
              </Button>
            </div>
          </section>

          {result && s && (
            <section className="rounded-2xl border border-border bg-card p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg">{done ? "Resultado da importação" : "Prévia"}</h2>
                {preview && (
                  <Button onClick={() => run.mutate(false)} disabled={!canImport || run.isPending}>
                    {run.isPending ? "Importando…" : `3. Importar ${plural(s.valid, "linha", "linhas")}`}
                  </Button>
                )}
                {done && (
                  <div className="flex gap-2">
                    <Button asChild variant="outline" size="sm"><Link to="/company/org-chart">Ver organograma</Link></Button>
                    <Button asChild variant="outline" size="sm"><Link to="/company/leaders">Ver líderes</Link></Button>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
                <Stat label="Filiais novas" value={s.newBranches} />
                <Stat label="Áreas novas" value={s.newAreas} />
                <Stat label="Equipes novas" value={s.newTeams} />
                <Stat label="Cargos novos" value={s.newRoles ?? 0} />
                <Stat label="Pessoas novas" value={s.newPeople} />
                <Stat label="Já cadastradas" value={s.updatedPeople} />
                <Stat label="Linhas com erro" value={s.invalid} tone={s.invalid ? "bad" : undefined} />
              </div>

              {s.limitErrors.length > 0 && (
                <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-700 dark:text-red-300">
                  {s.limitErrors.map((e) => <div key={e}>{e}</div>)}
                  <div className="mt-1 text-xs">Ajuste a planilha ou fale com o administrador para ampliar o plano.</div>
                </div>
              )}
              {preview && s.invalid > 0 && s.valid > 0 && (
                <p className="mt-4 text-xs text-muted-foreground">
                  As linhas com erro serão ignoradas. Corrija e importe de novo depois — a importação não duplica o que já existe.
                </p>
              )}

              <div className="mt-4 max-h-[420px] overflow-auto rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-secondary/80 text-xs uppercase tracking-wider text-muted-foreground backdrop-blur">
                    <tr>
                      <th className="w-20 px-3 py-2 text-left font-medium">Linha</th>
                      <th className="px-3 py-2 text-left font-medium">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...result.rows].sort((a, b) => Number(a.ok) - Number(b.ok) || a.line - b.line).map((r) => (
                      <tr key={r.line} className="border-t border-border">
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.line}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-start gap-1.5">
                            {r.ok ? (
                              r.warning ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" /> : <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : (
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                            )}
                            <span>
                              {r.ok ? r.action : r.message}
                              {r.warning && <span className="block text-xs text-amber-700 dark:text-amber-300">{r.warning}</span>}
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <aside className="h-fit space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-display text-base">Colunas da planilha</h2>
          <p className="text-xs text-muted-foreground">
            Uma linha por pessoa. A ordem das linhas não importa e o cabeçalho aceita maiúsculas e acentos (ex.: Área, E-mail).
          </p>
          <dl className="space-y-2 text-xs">
            {COLUMNS.map((c) => (
              <div key={c.name}>
                <dt className="font-mono font-medium">{c.name}</dt>
                <dd className="text-muted-foreground">{c.desc}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-lg bg-secondary/50 p-3 text-xs text-muted-foreground">
            Importar de novo é seguro: filiais, áreas e equipes com o mesmo nome são reaproveitadas, e pessoas já cadastradas
            são atualizadas. Um líder vira o responsável da equipe dele quando ela ainda não tem responsável. O dono nunca é rebaixado pela planilha.
          </div>
        </aside>
      </div>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" && value > 0 ? "text-red-600" : ""}`}>{value}</div>
    </div>
  );
}
