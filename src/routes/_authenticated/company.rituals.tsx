import { plural } from "@/lib/plural";
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, Pause, Pencil, Play, Plus, Search, Trash2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { CADENCES, RITUAL_STATUS, RITUAL_TYPE_LABEL, cadenceText, type ComplianceItem } from "@/lib/ritual-policies";

export const Route = createFileRoute("/_authenticated/company/rituals")({
  ssr: false,
  component: CompanyRitualsPage,
});

type Policy = {
  id: string;
  name: string;
  type: string;
  cadence: string;
  perMember: boolean;
  areaId: string | null;
  durationMin: number;
  objective: string | null;
  active: boolean;
};

type PoliciesResp = { policies: Policy[]; areas: Array<{ id: string; name: string }>; canManage: boolean };

type Compliance = {
  weeks: number;
  summary: {
    policies: number;
    leaders: number;
    pct: number | null;
    onTrack: number;
    behind: number;
    missingRituals: number;
    done: number;
    missed: number;
  };
  weekly: Array<{ week: string; done: number; missed: number }>;
  byPolicy: Array<{ policyId: string; leaders: number; pct: number | null; missing: number; done: number; expected: number }>;
  byArea: Array<{ area: string; leaders: number; pct: number | null; missing: number }>;
  leaders: Array<{
    userId: string;
    name: string;
    area: string | null;
    teamSize: number;
    pct: number | null;
    missing: number;
    items: ComplianceItem[];
  }>;
};

const SUGGESTIONS: Array<Omit<Policy, "id" | "active" | "areaId">> = [
  { name: "Reunião semanal do time", type: "weekly", cadence: "semanal", perMember: false, durationMin: 60, objective: "Revisar a semana, prioridades e pendências com o time." },
  { name: "1:1 com cada liderado", type: "one_on_one", cadence: "quinzenal", perMember: true, durationMin: 45, objective: "Conversa individual sobre desempenho, carreira e bem-estar." },
  { name: "Checkpoint de indicadores", type: "indicators", cadence: "mensal", perMember: false, durationMin: 60, objective: "Acompanhar metas e desvios dos indicadores do time." },
];

function pctTone(p: number | null) {
  if (p == null) return "text-muted-foreground";
  if (p >= 80) return "text-emerald-600 dark:text-emerald-400";
  if (p >= 50) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function Bar100({ value }: { value: number | null }) {
  const v = value ?? 0;
  const cls = v >= 80 ? "bg-emerald-500" : v >= 50 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className={`h-full ${cls}`} style={{ width: `${v}%` }} />
    </div>
  );
}

function CompanyRitualsPage() {
  const { orgId } = useCurrentOrg();
  const qc = useQueryClient();
  const [weeks, setWeeks] = useState(4);
  const [editing, setEditing] = useState<Partial<Policy> | null>(null);
  const [search, setSearch] = useState("");
  const [area, setArea] = useState<string | null>(null);
  const [onlyBehind, setOnlyBehind] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const policiesQ = useQuery({
    queryKey: ["ritual-policies", orgId],
    enabled: !!orgId,
    queryFn: () => api<PoliciesResp>(`/organization/${orgId}/ritual-policies`),
  });
  const compQ = useQuery({
    queryKey: ["ritual-policies", "compliance", orgId, weeks],
    enabled: !!orgId,
    queryFn: () => api<Compliance>(`/organization/${orgId}/ritual-policies/compliance?weeks=${weeks}`),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["ritual-policies"] });
  const save = useMutation({
    mutationFn: (p: Partial<Policy>) => {
      const body = {
        name: p.name,
        type: p.type,
        cadence: p.cadence,
        perMember: !!p.perMember,
        areaId: p.areaId ?? null,
        durationMin: p.durationMin ?? 30,
        objective: p.objective || null,
        ...(p.active !== undefined ? { active: p.active } : {}),
      };
      return p.id
        ? api(`/organization/${orgId}/ritual-policies/${p.id}`, { method: "PATCH", body })
        : api(`/organization/${orgId}/ritual-policies`, { method: "POST", body });
    },
    onSuccess: () => {
      setEditing(null);
      refresh();
      toast.success("Ritual salvo. Os líderes já veem o que a empresa pede.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: (p: Policy) => api(`/organization/${orgId}/ritual-policies/${p.id}`, { method: "PATCH", body: { active: !p.active } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/organization/${orgId}/ritual-policies/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const leaders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (compQ.data?.leaders ?? [])
      .filter((l) => !term || `${l.name} ${l.area ?? ""}`.toLowerCase().includes(term))
      .filter((l) => !area || (l.area ?? "Sem área") === area)
      .filter((l) => !onlyBehind || (l.pct != null && l.pct < 80) || l.missing > 0)
      .sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1));
  }, [compQ.data, search, area, onlyBehind]);

  if (!orgId) return null;
  const policies = policiesQ.data?.policies ?? [];
  const areas = policiesQ.data?.areas ?? [];
  const areaName = (id: string | null) => (id ? (areas.find((a) => a.id === id)?.name ?? "Área") : "Todos os líderes");
  const s = compQ.data?.summary;
  const stat = (id: string) => compQ.data?.byPolicy.find((b) => b.policyId === id);

  return (
    <>
      <TenantPageHeader
        eyebrow="Organização"
        title="Ritmos e rituais"
        description="Defina os rituais que todo líder precisa manter e acompanhe quem cumpre. A empresa vê só quantos encontros aconteceram: ata, notas e decisões são do líder."
        action={
          <div className="flex gap-2">
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={weeks}
              onChange={(e) => setWeeks(Number(e.target.value))}
            >
              <option value={4}>Últimas 4 semanas</option>
              <option value={8}>Últimas 8 semanas</option>
              <option value={12}>Últimas 12 semanas</option>
            </select>
            <Button size="sm" onClick={() => setEditing({ type: "weekly", cadence: "semanal", durationMin: 60, areaId: null })}>
              <Plus className="h-3.5 w-3.5" /> Ritual exigido
            </Button>
          </div>
        }
      />

      <div className="space-y-6">
        {/* Rituais exigidos */}
        <section className="rounded-2xl border border-border bg-card p-5">
          <h3 className="font-display text-lg font-semibold">Rituais exigidos</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            O que a empresa pede de cada líder. O líder vê a lista no app e cria o ritual com um clique.
          </p>
          {policiesQ.isLoading ? (
            <Loader2 className="mt-4 h-5 w-5 animate-spin text-muted-foreground" />
          ) : policies.length === 0 ? (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted-foreground">Nenhum ritual exigido ainda. Comece por um destes:</p>
              <div className="grid gap-3 md:grid-cols-3">
                {SUGGESTIONS.map((sg) => (
                  <button
                    key={sg.name}
                    onClick={() => setEditing({ ...sg, areaId: null })}
                    className="rounded-xl border border-dashed border-border p-4 text-left transition hover:bg-muted/40"
                  >
                    <div className="text-sm font-medium">{sg.name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {cadenceText(sg.cadence, sg.perMember)} · {sg.durationMin} min
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {policies.map((p) => {
                const st = stat(p.id);
                return (
                  <li key={p.id} className={`rounded-xl border border-border p-4 ${p.active ? "" : "opacity-60"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {RITUAL_TYPE_LABEL[p.type] ?? p.type} · {cadenceText(p.cadence, p.perMember)} · {areaName(p.areaId)}
                          {!p.active ? " · pausado" : ""}
                        </div>
                      </div>
                      <div className="flex shrink-0">
                        <Button size="icon" variant="ghost" title="Editar" onClick={() => setEditing(p)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" title={p.active ? "Pausar" : "Retomar"} onClick={() => toggle.mutate(p)}>
                          {p.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Excluir"
                          onClick={() => {
                            if (confirm(`Excluir o ritual exigido "${p.name}"? Os rituais que os líderes já criaram continuam no app deles.`)) remove.mutate(p.id);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    {p.active && st && (
                      <div className="mt-3 space-y-1">
                        <Bar100 value={st.pct} />
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>
                            {st.done} de {st.expected} encontros · {plural(st.leaders, "líder", "líderes")}
                          </span>
                          <span className={pctTone(st.pct)}>{st.pct ?? "—"}%</span>
                        </div>
                        {st.missing > 0 && <div className="text-xs text-red-600 dark:text-red-400">{plural(st.missing, "líder ainda não criou", "líderes ainda não criaram")}</div>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {compQ.isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : compQ.error ? (
          <p className="text-sm text-destructive">{(compQ.error as Error).message}</p>
        ) : compQ.data && s ? (
          <>
            <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Tile label="Cumprimento médio" value={s.pct == null ? "—" : `${s.pct}%`} tone={pctTone(s.pct)} />
              <Tile label="Líderes em dia" value={s.onTrack} hint="80% ou mais" />
              <Tile label="Abaixo do ritmo" value={s.behind} />
              <Tile label="Rituais não criados" value={s.missingRituals} />
              <Tile label="Encontros realizados" value={s.done} />
              <Tile label="Perdidos ou cancelados" value={s.missed} />
            </section>

            <div className="grid gap-4 lg:grid-cols-3">
              <section className="rounded-2xl border border-border bg-card p-5 lg:col-span-2">
                <h3 className="font-display text-lg font-semibold">Encontros por semana</h3>
                <p className="mt-1 text-xs text-muted-foreground">Todos os rituais dos líderes, últimas 12 semanas.</p>
                <div className="mt-4" style={{ width: "100%", height: 240 }}>
                  <ResponsiveContainer>
                    <BarChart data={compQ.data.weekly} margin={{ left: -18, right: 4, top: 8 }}>
                      <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                      <XAxis dataKey="week" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} />
                      <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="done" name="Realizados" stackId="a" fill="var(--pilar-o)" />
                      <Bar dataKey="missed" name="Perdidos ou cancelados" stackId="a" fill="var(--pilar-r)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <section className="rounded-2xl border border-border bg-card p-5">
                <h3 className="font-display text-lg font-semibold">Por área</h3>
                <p className="mt-1 text-xs text-muted-foreground">Clique para filtrar os líderes.</p>
                <ul className="mt-3 space-y-2">
                  {compQ.data.byArea.map((a) => (
                    <li key={a.area}>
                      <button
                        onClick={() => setArea(area === a.area ? null : a.area)}
                        className={`w-full rounded-xl border p-3 text-left transition ${area === a.area ? "border-accent bg-accent/5" : "border-border hover:bg-muted/40"}`}
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{a.area}</span>
                          <span className={pctTone(a.pct)}>{a.pct ?? "—"}%</span>
                        </div>
                        <div className="mt-2">
                          <Bar100 value={a.pct} />
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {plural(a.leaders, "líder", "líderes")}{a.missing ? ` · ${plural(a.missing, "ritual não criado", "rituais não criados")}` : ""}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="rounded-2xl border border-border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                <div>
                  <h3 className="font-display text-lg font-semibold">Líderes</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Encontros realizados em relação ao previsto nas últimas {compQ.data.weeks} semanas. Quem está mais atrás aparece primeiro.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={onlyBehind} onCheckedChange={setOnlyBehind} /> Só quem precisa de atenção
                  </label>
                  <div className="relative w-56">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input className="pl-8" placeholder="Buscar líder" value={search} onChange={(e) => setSearch(e.target.value)} />
                  </div>
                </div>
              </div>
              {policies.filter((p) => p.active).length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Crie um ritual exigido para acompanhar o cumprimento dos líderes.</p>
              ) : leaders.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Nenhum líder neste filtro.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {leaders.map((l) => (
                    <li key={l.userId}>
                      <button
                        onClick={() => setExpanded(expanded === l.userId ? null : l.userId)}
                        className="flex w-full flex-col gap-2 p-4 text-left hover:bg-muted/40 lg:flex-row lg:items-center"
                      >
                        <div className="min-w-0 lg:w-60">
                          <div className="truncate font-medium">{l.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {l.area ?? "Sem área"} · {plural(l.teamSize, "liderado direto", "liderados diretos")}
                          </div>
                        </div>
                        <div className="flex flex-1 flex-wrap gap-1.5">
                          {l.items.map((i) => (
                            <span key={i.policyId} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${RITUAL_STATUS[i.status].cls}`}>
                              {i.name}: {i.status === "missing" ? "não criado" : i.status === "no_team" ? "sem equipe" : i.status === "starting" ? "começando" : `${i.done}/${i.expected}`}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center gap-3 lg:w-40">
                          <div className="flex-1">
                            <Bar100 value={l.pct} />
                          </div>
                          <span className={`w-10 text-right text-sm font-medium ${pctTone(l.pct)}`}>{l.pct ?? "—"}%</span>
                          <ChevronDown className={`h-4 w-4 text-muted-foreground transition ${expanded === l.userId ? "rotate-180" : ""}`} />
                        </div>
                      </button>
                      {expanded === l.userId && (
                        <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
                          {l.items.map((i) => (
                            <div key={i.policyId} className="rounded-xl border border-border p-3 text-sm">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium">{i.name}</span>
                                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${RITUAL_STATUS[i.status].cls}`}>
                                  {RITUAL_STATUS[i.status].label}
                                </span>
                              </div>
                              <div className="mt-1 text-xs text-muted-foreground">
                                {cadenceText(i.cadence, i.perMember)} · previsto {i.expected} · realizado {i.done} · perdido {i.missed}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar ritual exigido" : "Novo ritual exigido"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Nome</Label>
                <Input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Ex.: Reunião semanal do time" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Tipo</Label>
                  <Select value={editing.type ?? "weekly"} onValueChange={(v) => setEditing({ ...editing, type: v, perMember: v === "one_on_one" ? editing.perMember ?? true : false })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(RITUAL_TYPE_LABEL).map(([k, v]) => (
                        <SelectItem key={k} value={k}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Frequência</Label>
                  <Select value={editing.cadence ?? "semanal"} onValueChange={(v) => setEditing({ ...editing, cadence: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CADENCES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c.charAt(0).toUpperCase() + c.slice(1)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {editing.type === "one_on_one" && (
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={!!editing.perMember} onCheckedChange={(v) => setEditing({ ...editing, perMember: v })} />
                  Com cada liderado direto (a frequência vale por pessoa)
                </label>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Para quem</Label>
                  <Select value={editing.areaId ?? "all"} onValueChange={(v) => setEditing({ ...editing, areaId: v === "all" ? null : v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os líderes</SelectItem>
                      {areas.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          Líderes da área {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Duração (min)</Label>
                  <Input
                    type="number"
                    min={5}
                    max={600}
                    value={editing.durationMin ?? 30}
                    onChange={(e) => setEditing({ ...editing, durationMin: Number(e.target.value) || 30 })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Objetivo</Label>
                <Textarea rows={3} value={editing.objective ?? ""} onChange={(e) => setEditing({ ...editing, objective: e.target.value })} placeholder="Para que serve este ritual" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button disabled={save.isPending || !(editing?.name ?? "").trim()} onClick={() => editing && save.mutate(editing)}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 font-display text-2xl font-semibold ${tone ?? ""}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
