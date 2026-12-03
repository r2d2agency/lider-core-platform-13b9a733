import { useEffect, useMemo, useState } from "react";
import { Crown, Loader2, Lock, Plus, Save, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ORG_ROLE_LABEL, ROLE_META, useCommittee, useSaveCommittee, type CommitteeRole } from "@/lib/nr1-cases";
import { cn } from "@/lib/utils";

type Row = { userId: string; role: CommitteeRole };

/**
 * Comitê NR-1: quem pode ver a NR-1 da empresa e tratar denúncias. Dono e RH
 * são coordenadores natos; os demais (gerentes e líderes) são indicados aqui.
 */
export function CommitteeManager({ orgId }: { orgId: string }) {
  const q = useCommittee(orgId);
  const save = useSaveCommittee(orgId);
  const [name, setName] = useState("");
  const [ackDays, setAckDays] = useState(3);
  const [concludeDays, setConcludeDays] = useState(30);
  const [rows, setRows] = useState<Row[]>([]);
  const [pick, setPick] = useState("");

  useEffect(() => {
    if (!q.data) return;
    setName(q.data.name);
    setAckDays(q.data.ackDays);
    setConcludeDays(q.data.concludeDays);
    setRows(q.data.members.map((m) => ({ userId: m.userId, role: m.role })));
  }, [q.data]);

  const people = useMemo(() => {
    const map = new Map<string, { name: string; email: string | null; orgRole: string | null; area?: string | null }>();
    for (const p of q.data?.candidates ?? []) map.set(p.userId, p);
    for (const p of q.data?.members ?? []) if (!map.has(p.userId)) map.set(p.userId, p);
    return map;
  }, [q.data]);

  if (q.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (q.isError || !q.data)
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border p-5 text-sm text-muted-foreground">
        <Lock className="h-4 w-4" /> {(q.error as Error)?.message ?? "Sem acesso."}
      </div>
    );

  const d = q.data;
  const canEdit = d.me.exec;
  const nativeIds = new Set(d.native.map((n) => n.userId));
  const chosen = new Set(rows.map((r) => r.userId));
  const available = d.candidates.filter((p) => !nativeIds.has(p.userId) && !chosen.has(p.userId));
  const dirty =
    name !== d.name ||
    ackDays !== d.ackDays ||
    concludeDays !== d.concludeDays ||
    JSON.stringify(rows) !== JSON.stringify(d.members.map((m) => ({ userId: m.userId, role: m.role })));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card-elevated p-5 lg:col-span-2">
          <div className="flex items-center gap-2 font-medium"><UsersRound className="h-4 w-4 text-primary" /> Membros do comitê</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Só quem está aqui vê a NR-1 da empresa. Pessoas citadas numa denúncia ficam impedidas naquele caso.
          </p>

          <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
            {d.native.map((p) => (
              <li key={p.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <Crown className="h-3.5 w-3.5 text-amber-500" /> {p.name}
                  </div>
                  <div className="text-[11px] text-muted-foreground">{ORG_ROLE_LABEL[p.orgRole ?? ""] ?? p.orgRole} · {p.email}</div>
                </div>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px]">Coordenador nato</span>
              </li>
            ))}
            {rows.map((r) => {
              const p = people.get(r.userId);
              return (
                <li key={r.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{p?.name ?? "Pessoa"}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {ORG_ROLE_LABEL[p?.orgRole ?? ""] ?? "Sem acesso ativo"}
                      {p?.area ? ` · ${p.area}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={r.role}
                      disabled={!canEdit}
                      onValueChange={(v) => setRows((cur) => cur.map((x) => (x.userId === r.userId ? { ...x, role: v as CommitteeRole } : x)))}
                    >
                      <SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ROLE_META) as CommitteeRole[]).map((k) => <SelectItem key={k} value={k}>{ROLE_META[k].label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {canEdit && (
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setRows((cur) => cur.filter((x) => x.userId !== r.userId))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {canEdit && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Select value={pick} onValueChange={setPick}>
                <SelectTrigger className="h-9 w-full sm:w-80"><SelectValue placeholder={available.length ? "Adicionar gerente ou líder…" : "Todos os líderes já estão no comitê"} /></SelectTrigger>
                <SelectContent>
                  {available.map((p) => (
                    <SelectItem key={p.userId} value={p.userId}>
                      {p.name} · {ORG_ROLE_LABEL[p.orgRole ?? ""] ?? p.orgRole}{p.area ? ` · ${p.area}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                className="gap-1.5"
                disabled={!pick}
                onClick={() => {
                  setRows((cur) => [...cur, { userId: pick, role: "investigator" }]);
                  setPick("");
                }}
              >
                <Plus className="h-4 w-4" /> Adicionar
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card-elevated p-5">
            <div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-primary" /> Papéis</div>
            <ul className="mt-3 space-y-3 text-xs">
              {(Object.keys(ROLE_META) as CommitteeRole[]).map((k) => (
                <li key={k}>
                  <div className="font-semibold">{ROLE_META[k].label}</div>
                  <div className="text-muted-foreground">{ROLE_META[k].hint}</div>
                </li>
              ))}
            </ul>
          </div>
          <div className="card-elevated space-y-3 p-5">
            <div className="font-medium">Nome e prazos</div>
            <div>
              <Label className="text-xs">Nome do comitê</Label>
              <Input className="mt-1" value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Confirmar recebimento (dias)</Label>
                <Input className="mt-1" type="number" min={1} max={30} value={ackDays} disabled={!canEdit} onChange={(e) => setAckDays(Number(e.target.value) || 1)} />
              </div>
              <div>
                <Label className="text-xs">Concluir apuração (dias)</Label>
                <Input className="mt-1" type="number" min={5} max={180} value={concludeDays} disabled={!canEdit} onChange={(e) => setConcludeDays(Number(e.target.value) || 30)} />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">Denúncias marcadas como urgentes pedem confirmação em 1 dia.</p>
          </div>
        </div>
      </div>

      {canEdit ? (
        <div className={cn("sticky bottom-4 flex justify-end transition-opacity", dirty ? "opacity-100" : "pointer-events-none opacity-0")}>
          <Button className="gap-1.5 shadow-lg" disabled={save.isPending} onClick={() => save.mutate({ name, ackDays, concludeDays, members: rows })}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar comitê
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Só o dono ou o RH alteram o comitê.</p>
      )}
    </div>
  );
}
