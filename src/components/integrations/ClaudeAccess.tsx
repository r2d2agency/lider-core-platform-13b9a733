import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { CopyRow } from "@/components/integrations/ConnectionsView";
import { api } from "@/lib/api";

type Scope = "leader" | "company";
type Grant = {
  id: string;
  name: string;
  kind: "oauth" | "token";
  scope: Scope;
  canWrite: boolean;
  mine: boolean;
  ownerName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
};
type Data = { url: string; loginReady: boolean; grants: Grant[] };

const date = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

const COPY: Record<Scope, { intro: string; examples: string[]; privacy: string }> = {
  leader: {
    intro: "Converse com o Claude sobre a sua equipe, com os dados daqui.",
    examples: ["O que pede minha atenção hoje?", "Prepare meu próximo 1:1", "Quais delegações estão atrasadas?"],
    privacy: "O Claude vê só a sua equipe. Notas privadas, humor, testes de perfil e NR-1 não são enviados.",
  },
  company: {
    intro: "Pergunte ao Claude como estão os líderes, as metas e os rituais.",
    examples: ["Quais líderes precisam de apoio?", "Que metas estão no vermelho?", "Quem não acessa há 15 dias?"],
    privacy: "O conteúdo de feedbacks, PDIs e 1:1, os testes de perfil e a NR-1 não são enviados.",
  },
};

/** Acesso do Claude (MCP) aos dados da pessoa ou da empresa. */
export function ClaudeAccess({ orgId, scope }: { orgId: string; scope: Scope }) {
  const base = `/organization/${orgId}/mcp`;
  const key = ["mcp-access", orgId, scope];
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Grant | null>(null);

  const q = useQuery({ queryKey: key, queryFn: () => api<Data>(`${base}?scope=${scope}`), retry: false });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${base}/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Acesso encerrado");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!q.data) return null;
  const { url, loginReady, grants } = q.data;
  const copy = COPY[scope];

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Claude</h2>
      <div className="rounded-2xl border bg-card p-4 sm:p-5">
        <p className="text-sm">{copy.intro}</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {copy.examples.map((e) => (
            <li key={e} className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
              {e}
            </li>
          ))}
        </ul>

        <div className="mt-5 max-w-xl">
          <CopyRow label="Endereço para o Claude" value={url} />
        </div>
        {loginReady ? (
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>No Claude, abra Configurações e depois Conectores.</li>
            <li>Adicione um conector personalizado e cole o endereço.</li>
            <li>Entre com a sua conta daqui e confirme o acesso.</li>
          </ol>
        ) : (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
            A entrada pelo login ainda não foi configurada no servidor. Por enquanto, use um token.
          </p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">{copy.privacy}</p>
        <Button variant="link" size="sm" className="mt-1 h-auto p-0 text-xs" onClick={() => setCreating(true)}>
          Criar token para o Claude Code ou outro programa
        </Button>

        {grants.length > 0 && (
          <div className="mt-5 border-t pt-4">
            <h3 className="text-sm font-medium">Quem está conectado</h3>
            <ul className="mt-2 divide-y">
              {grants.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm">
                      {g.name}
                      {!g.mine && <span className="text-muted-foreground"> · {g.ownerName}</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        scope === "company" ? (g.scope === "company" ? "Visão da empresa" : "Visão do líder") : null,
                        g.canWrite ? "Vê e altera" : "Só vê",
                        g.lastUsedAt ? `usado em ${date(g.lastUsedAt)}` : "ainda não usado",
                        g.expiresAt ? `vence em ${date(g.expiresAt)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Encerrar acesso ${g.name}`} onClick={() => setRemoving(g)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {creating && (
        <TokenDialog
          base={base}
          scope={scope}
          onClose={() => setCreating(false)}
          onCreated={(t) => {
            setCreating(false);
            setToken(t);
            void qc.invalidateQueries({ queryKey: key });
          }}
        />
      )}

      <Dialog open={!!token} onOpenChange={(o) => !o && setToken(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Guarde este token agora</DialogTitle>
            <DialogDescription>Ele aparece só uma vez e vale por um ano. Quem tiver o token entra com o seu acesso.</DialogDescription>
          </DialogHeader>
          {token && (
            <div className="min-w-0 space-y-4">
              <CopyRow label="Token" value={token} />
              <CopyRow
                label="Comando para o Claude Code"
                value={`claude mcp add --transport http --scope user lidercore-${scope === "company" ? "empresa" : "lider"} ${url} --header "Authorization: Bearer ${token}"`}
              />
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setToken(null)}>Já guardei</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Encerrar este acesso?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.name} para de ver os dados na hora. Para voltar, será preciso conectar de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && remove.mutate(removing.id)}>Encerrar acesso</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function TokenDialog({ base, scope, onClose, onCreated }: { base: string; scope: Scope; onClose: () => void; onCreated: (token: string) => void }) {
  const [name, setName] = useState("Claude Code");
  const [canWrite, setCanWrite] = useState(false);
  const create = useMutation({
    mutationFn: () => api<{ token: string }>(`${base}/tokens`, { method: "POST", body: { scope, name, canWrite } }),
    onSuccess: (r) => onCreated(r.token),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar token</DialogTitle>
          <DialogDescription>Para programas que não abrem a tela de login, como o Claude Code.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="mcp-name">Nome</Label>
            <Input id="mcp-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-xl border p-3">
            <div>
              <Label htmlFor="mcp-write">Permitir alterações</Label>
              <p className="mt-1 text-xs text-muted-foreground">Desligado, o Claude só consulta.</p>
            </div>
            <Switch id="mcp-write" checked={canWrite} onCheckedChange={setCanWrite} />
          </div>
          {create.isError && <p className="text-sm text-destructive">{(create.error as Error).message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {create.isPending ? "Criando…" : "Criar token"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
