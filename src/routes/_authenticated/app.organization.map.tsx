import { plural } from "@/lib/plural";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { Network, Upload, Download, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { OrgMapView } from "@/components/org/OrgMapView";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/app/organization/map")({
  component: OrgMap,
  head: () => ({
    meta: [
      { title: "Organograma vivo · LíderCore" },
      {
        name: "description",
        content:
          "Visualize a estrutura da empresa em árvore, empilhado ou fluxograma, importe o organograma por CSV e vincule cargos de líderes e equipes.",
      },
      { property: "og:title", content: "Organograma vivo · LíderCore" },
      {
        property: "og:description",
        content: "Importe e navegue o organograma da empresa com cargos, líderes e equipes conectados ao processo C.O.R.E.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function OrgMap() {
  const { orgId } = useCurrentOrg();
  if (!orgId) return null;
  return (
    <OrgMapView
      orgId={orgId}
      header={(data) => {
        // Em empresa, a estrutura é cadastrada no Portal da Empresa; o líder só consulta.
        const canImport = data.canManage !== false;
        return (
            <section className="rounded-3xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-secondary text-foreground">
                    <Network className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      Organograma
                    </div>
                    <h1 className="mt-1 font-display text-2xl leading-tight">Mapa vivo da empresa</h1>
                    <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                      {canImport
                        ? "Importe a estrutura da empresa e navegue por filiais, áreas, equipes e cargos."
                        : "A estrutura cadastrada pela empresa: filiais, áreas, equipes e pessoas. Só para consulta; mudanças são feitas pelo RH no Portal da Empresa."}{" "}
                      Passe o mouse nas pessoas para ver cargo e líder direto; clique nos blocos para abrir o detalhe.
                    </p>
                  </div>
                </div>
                {canImport ? (
                  <ImportDialog orgId={orgId} />
                ) : (
                  <span className="rounded-full bg-secondary px-3 py-1 text-xs text-muted-foreground">Definido pela empresa</span>
                )}
              </div>
            </section>
        );
      }}
      emptyText={(data) =>
        data.canManage !== false
          ? "Ainda não há estrutura cadastrada. Importe o organograma da empresa por CSV para começar."
          : "A empresa ainda não cadastrou a estrutura. Assim que o RH montar áreas e equipes no Portal da Empresa, o mapa aparece aqui."
      }
    />
  );
}

// ------------------------------------------------------------
// Importação CSV
// ------------------------------------------------------------
const TEMPLATE_CSV = [
  "filial,area,equipe,cargo,nome,email,whatsapp,nivel,lider_email",
  "Matriz,Comercial,Vendas Interna,Gerente Comercial,Ana Souza,ana@empresa.com,+5511999990000,lider,",
  "Matriz,Comercial,Vendas Interna,Executivo de Vendas,Bruno Lima,bruno@empresa.com,+5511999990001,colaborador,ana@empresa.com",
  "Matriz,Operações,Logística,Coordenador de Logística,Carla Dias,carla@empresa.com,,lider,",
].join("\n");

type ImportSummary = {
  branches: number;
  areas: number;
  teams: number;
  roles: number;
  people: number;
  leaders: number;
  linkedLeaders?: number;
  errors: string[];
};

export function ImportDialog({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ImportSummary | null>(null);

  const run = useMutation({
    mutationFn: (dryRun: boolean) =>
      api<ImportSummary>(`/organization/${orgId}/map/import`, { method: "POST", body: { csv, dryRun } }),
    onSuccess: (data, dryRun) => {
      setPreview(data);
      if (!dryRun) {
        toast.success(
          `Organograma importado: ${plural(data.areas, "área", "áreas")}, ${plural(data.teams, "equipe", "equipes")}, ${plural(data.people, "pessoa", "pessoas")}.`,
        );
        qc.invalidateQueries({ queryKey: ["org", "map", orgId] });
        setOpen(false);
        setCsv("");
        setPreview(null);
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha na importação"),
  });

  const downloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-organograma.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const [parsing, setParsing] = useState(false);

  const fileToBase64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
      reader.onerror = () => reject(new Error("Falha ao ler o arquivo"));
      reader.readAsDataURL(file);
    });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setPreview(null);
    const isCsv = /\.csv$/i.test(file.name) || file.type.includes("csv") || file.type.startsWith("text/");
    if (isCsv) {
      setCsv(await file.text());
      return;
    }
    setParsing(true);
    try {
      const base64 = await fileToBase64(file);
      const out = await api<{ csv: string }>(`/organization/${orgId}/map/import/parse-file`, {
        method: "POST",
        body: { filename: file.name, mimeType: file.type || "application/pdf", base64 },
      });
      setCsv(out.csv);
      toast.success("Organograma lido do arquivo. Revise antes de importar.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ler este arquivo");
    } finally {
      setParsing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Upload className="h-4 w-4" /> Importar organograma
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar estrutura da empresa</DialogTitle>
          <DialogDescription>
            Envie um <strong>PDF, DOCX, imagem ou CSV</strong> do organograma. Em arquivos que não são CSV, a IA lê o
            documento e monta a planilha (filial, área, equipe, cargo, nome, e-mail, whatsapp, nível, líder direto) para
            você revisar antes de importar.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="gap-2" onClick={downloadTemplate}>
              <Download className="h-4 w-4" /> Baixar modelo CSV
            </Button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm hover:bg-secondary">
              {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {parsing ? "Lendo arquivo…" : "Escolher arquivo (PDF, DOCX, imagem ou CSV)"}
              <input
                type="file"
                accept=".csv,text/csv,.pdf,application/pdf,.docx,.doc,image/*"
                className="hidden"
                disabled={parsing}
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          </div>


          <Textarea
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setPreview(null);
            }}
            rows={10}
            placeholder={TEMPLATE_CSV}
            className="font-mono text-xs"
          />

          {preview && (
            <div className="rounded-2xl border border-border bg-secondary/30 p-4 text-sm">
              <div className="font-medium">Pré-visualização</div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground md:grid-cols-3">
                <span>{plural(preview.branches, "filial", "filiais")}</span>
                <span>{plural(preview.areas, "área", "áreas")}</span>
                <span>{plural(preview.teams, "equipe", "equipes")}</span>
                <span>{plural(preview.roles, "cargo", "cargos")}</span>
                <span>{plural(preview.people, "pessoa", "pessoas")}</span>
                <span>{plural(preview.leaders, "líder", "líderes")}</span>
              </div>
              {preview.errors?.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-destructive">
                  {preview.errors.slice(0, 8).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={!csv.trim() || run.isPending} onClick={() => run.mutate(true)}>
              {run.isPending && run.variables === true ? <Loader2 className="h-4 w-4 animate-spin" /> : "Validar"}
            </Button>
            <Button disabled={!csv.trim() || run.isPending} onClick={() => run.mutate(false)}>
              {run.isPending && run.variables === false ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Importar estrutura"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------
// Visualizações
// ------------------------------------------------------------
