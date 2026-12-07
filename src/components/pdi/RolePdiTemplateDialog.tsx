import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type PdiTemplateItem = { title: string; focusArea?: string | null; action?: string | null; expectedEvidence?: string | null; dueInDays?: number | null };

/** Modelo de PDI do cargo (Admin da empresa). Aparece no assistente como "Aplicar modelo do cargo". */
export function RolePdiTemplateDialog({
  companyId,
  role,
  open,
  onOpenChange,
  onSaved,
}: {
  companyId: string;
  role: { id: string; title: string; pdiTemplate?: unknown };
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const initial = Array.isArray(role.pdiTemplate) ? (role.pdiTemplate as PdiTemplateItem[]) : [];
  const [items, setItems] = useState<PdiTemplateItem[]>(initial.length ? initial : [{ title: "", action: "", dueInDays: 90 }]);
  const set = (i: number, p: Partial<PdiTemplateItem>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const save = useMutation({
    mutationFn: () =>
      api(`/companies/${companyId}/roles/${role.id}/pdi-template`, {
        method: "PUT",
        body: {
          items: items
            .filter((x) => x.title.trim().length >= 2)
            .map((x) => ({
              title: x.title.trim(),
              focusArea: x.focusArea?.trim() || null,
              action: x.action?.trim() || null,
              expectedEvidence: x.expectedEvidence?.trim() || null,
              dueInDays: x.dueInDays || null,
            })),
        },
      }),
    onSuccess: () => {
      toast.success("Modelo de PDI salvo.");
      onSaved();
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Modelo de PDI · {role.title}</DialogTitle>
          <DialogDescription>Metas que todo líder pode aplicar ao criar o PDI de alguém com este cargo. Ele ajusta antes de ativar.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {items.map((it, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">Meta {i + 1}</span>
                <button aria-label="Remover" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} className="rounded p-1 text-muted-foreground hover:bg-secondary">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Input placeholder="Meta" value={it.title} onChange={(e) => set(i, { title: e.target.value })} />
              <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
                <Input placeholder="Foco / competência" value={it.focusArea ?? ""} onChange={(e) => set(i, { focusArea: e.target.value })} />
                <div>
                  <Label className="sr-only">Prazo em dias</Label>
                  <Input type="number" min={7} max={365} placeholder="Prazo (dias)" value={it.dueInDays ?? ""} onChange={(e) => set(i, { dueInDays: e.target.value ? Number(e.target.value) : null })} />
                </div>
              </div>
              <Textarea rows={2} placeholder="Ação sugerida" value={it.action ?? ""} onChange={(e) => set(i, { action: e.target.value })} />
              <Input placeholder="Evidência esperada" value={it.expectedEvidence ?? ""} onChange={(e) => set(i, { expectedEvidence: e.target.value })} />
            </div>
          ))}
          {items.length < 8 && (
            <Button size="sm" variant="outline" onClick={() => setItems((xs) => [...xs, { title: "", action: "", dueInDays: 90 }])}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar meta
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            Salvar modelo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
