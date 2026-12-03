import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HardDrive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { DocumentLibrary, formatBytes } from "@/components/documents/DocumentLibrary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";

export const Route = createFileRoute("/_authenticated/company/documents")({
  ssr: false,
  component: CompanyDocumentsPage,
});

type Storage = {
  perLeaderMb: number | null;
  maxFileMb: number;
  overrides: Record<string, number>;
  orgLimitBytes: number | null;
  orgUsedBytes: number;
  people: Array<{ userId: string; role: string; name: string; usedBytes: number; files: number }>;
};

function CompanyDocumentsPage() {
  const { orgId } = useCurrentOrg();
  const [quotaOpen, setQuotaOpen] = useState(false);
  if (!orgId) return null;
  return (
    <>
      <TenantPageHeader
        eyebrow="Empresa"
        title="Base documental"
        description="Central única da empresa: POPs, procedimentos e políticas que todos os líderes consultam. Cada área tem seu espaço, e a IA dos líderes usa esse conteúdo como referência."
        action={
          <Button variant="outline" size="sm" onClick={() => setQuotaOpen(true)}>
            <HardDrive className="h-3.5 w-3.5" /> Espaço e limites
          </Button>
        }
      />
      <DocumentLibrary orgId={orgId} companyMode />
      <Sheet open={quotaOpen} onOpenChange={setQuotaOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Espaço e limites</SheetTitle>
          </SheetHeader>
          {quotaOpen && <StoragePanel orgId={orgId} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function StoragePanel({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["docs", "storage", orgId],
    queryFn: () => api<Storage>(`/organization/${orgId}/docs/storage`),
  });
  const [perLeader, setPerLeader] = useState("");
  const [maxFile, setMaxFile] = useState("50");
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!q.data) return;
    setPerLeader(q.data.perLeaderMb == null ? "" : String(q.data.perLeaderMb));
    setMaxFile(String(q.data.maxFileMb));
    setOverrides(Object.fromEntries(Object.entries(q.data.overrides).map(([k, v]) => [k, String(v)])));
  }, [q.data]);

  const save = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/docs/storage`, {
        method: "PUT",
        body: {
          perLeaderMb: perLeader.trim() ? Number(perLeader) : null,
          maxFileMb: Number(maxFile) || 50,
          overrides: Object.fromEntries(
            Object.entries(overrides)
              .filter(([, v]) => v.trim() !== "")
              .map(([k, v]) => [k, Number(v)]),
          ),
        },
      }),
    onSuccess: () => {
      toast.success("Limites salvos.");
      qc.invalidateQueries({ queryKey: ["docs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading || !q.data) {
    return (
      <div className="grid place-items-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const d = q.data;
  const pct = d.orgLimitBytes ? Math.min(100, (d.orgUsedBytes / d.orgLimitBytes) * 100) : null;

  return (
    <div className="mt-4 space-y-6 text-sm">
      <div className="rounded-xl border border-border p-4">
        <div className="text-xs text-muted-foreground">Espaço do plano</div>
        <div className="mt-1 text-lg font-semibold">
          {formatBytes(d.orgUsedBytes)} {d.orgLimitBytes ? `de ${formatBytes(d.orgLimitBytes)}` : "usados (plano sem limite)"}
        </div>
        {pct != null && (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
            <div className={pct >= 90 ? "h-full bg-destructive" : "h-full bg-primary"} style={{ width: `${pct}%` }} />
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">O total vem do plano contratado. Para mais espaço, fale com a Neo.</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Espaço de cada líder (MB)</Label>
          <Input type="number" min={1} value={perLeader} onChange={(e) => setPerLeader(e.target.value)} placeholder="sem limite" />
        </div>
        <div className="space-y-1.5">
          <Label>Máximo por arquivo (MB)</Label>
          <Input type="number" min={1} value={maxFile} onChange={(e) => setMaxFile(e.target.value)} />
        </div>
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        Evita que um vídeo grande ocupe todo o espaço. Dono e RH não têm limite individual, só o do plano.
      </p>

      <div>
        <div className="mb-2 font-medium">Uso por pessoa</div>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {d.people.map((p) => (
            <li key={p.userId} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate">{p.name}</div>
                <div className="text-[11px] text-muted-foreground">
                  {formatBytes(p.usedBytes)} · {p.files} {p.files === 1 ? "arquivo" : "arquivos"}
                </div>
              </div>
              {p.role === "leader" && (
                <Input
                  type="number"
                  min={0}
                  className="h-8 w-28 text-xs"
                  placeholder={perLeader ? `${perLeader} MB` : "padrão"}
                  value={overrides[p.userId] ?? ""}
                  onChange={(e) => setOverrides((o) => ({ ...o, [p.userId]: e.target.value }))}
                  title="Limite próprio deste líder (MB)"
                />
              )}
            </li>
          ))}
          {d.people.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted-foreground">Nenhum líder ainda.</li>}
        </ul>
        <p className="mt-1 text-[11px] text-muted-foreground">Deixe em branco para usar o padrão. Preencha para dar mais (ou menos) espaço a alguém.</p>
      </div>

      <Button className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Salvando…" : "Salvar limites"}
      </Button>
    </div>
  );
}
