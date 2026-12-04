import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, SlidersHorizontal, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";
import { GrowthView, RETEST_STATUS, intervalLabel, type Growth, type RetestRow } from "@/components/growth/GrowthView";

export const Route = createFileRoute("/_authenticated/company/reassessment")({
  ssr: false,
  component: ReassessmentPage,
});

type Policies = {
  instruments: Array<{ instrument: string; label: string; defaultDays: number; orgDays: number | null }>;
  overrides: Array<{ userId: string; name: string; instrument: string; days: number }>;
  leaders: Array<{ userId: string; name: string; area: string | null }>;
};

type Compliance = {
  summary: { total: number; upToDate: number; dueSoon: number; late: number };
  leaders: Array<{
    userId: string;
    name: string;
    area: string | null;
    overdue: number;
    warning: number;
    statuses: Array<{
      instrument: string;
      label: string;
      status: RetestRow["status"];
      takenAt: string | null;
      dueAt: string | null;
      intervalDays: number;
    }>;
  }>;
};

const OPTIONS = [30, 60, 90, 120, 180, 270, 365];
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

function ReassessmentPage() {
  const { orgId } = useCurrentOrg();
  const [filter, setFilter] = useState<"all" | "late" | "soon" | "ok">("all");
  const [search, setSearch] = useState("");
  const [override, setOverride] = useState<{ userId: string; name: string } | null>(null);
  const [growth, setGrowth] = useState<{ userId: string; name: string } | null>(null);

  const policies = useQuery({
    queryKey: ["reassessment", "policies", orgId],
    enabled: !!orgId,
    queryFn: () => api<Policies>(`/organization/${orgId}/reassessment/policies`),
  });
  const compliance = useQuery({
    queryKey: ["reassessment", "compliance", orgId],
    enabled: !!orgId,
    queryFn: () => api<Compliance>(`/organization/${orgId}/reassessment/compliance`),
  });

  const rows = useMemo(() => {
    const list = compliance.data?.leaders ?? [];
    const term = search.trim().toLowerCase();
    return list.filter((l) => {
      if (term && !`${l.name} ${l.area ?? ""}`.toLowerCase().includes(term)) return false;
      if (filter === "late") return l.overdue > 0;
      if (filter === "soon") return l.overdue === 0 && l.warning > 0;
      if (filter === "ok") return l.overdue === 0 && l.warning === 0;
      return true;
    });
  }, [compliance.data, filter, search]);

  if (!orgId) return null;
  const s = compliance.data?.summary;
  const customized = new Set((policies.data?.overrides ?? []).map((o) => o.userId));

  return (
    <>
      <TenantPageHeader
        eyebrow="Pessoas"
        title="Reavaliação dos líderes"
        description="Defina de quanto em quanto tempo cada líder refaz o DISC, o Radar Hard · Soft · Heart e as demais avaliações. Cada vez fica no histórico, e você acompanha a evolução de cada um."
      />

      <div className="space-y-6">
        <OrgPolicyCard orgId={orgId} data={policies.data} loading={policies.isLoading} error={policies.error as Error | null} />

        <section className="grid gap-3 sm:grid-cols-4">
          {[
            { key: "all", label: "Líderes", value: s?.total },
            { key: "ok", label: "Em dia", value: s?.upToDate },
            { key: "soon", label: "Vencem logo", value: s?.dueSoon },
            { key: "late", label: "Atrasados", value: s?.late },
          ].map((c) => (
            <button
              key={c.key}
              onClick={() => setFilter(c.key as typeof filter)}
              className={`rounded-2xl border p-4 text-left transition ${filter === c.key ? "border-accent bg-accent/5" : "border-border bg-card hover:bg-muted/40"}`}
            >
              <div className="text-xs text-muted-foreground">{c.label}</div>
              <div className="mt-1 font-display text-2xl font-semibold">{c.value ?? "—"}</div>
            </button>
          ))}
        </section>

        <section className="rounded-2xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <h3 className="font-display text-lg font-semibold">Quem está em dia</h3>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar líder ou área" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          {compliance.isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : compliance.error ? (
            <p className="p-4 text-sm text-destructive">{(compliance.error as Error).message}</p>
          ) : rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Nenhum líder neste filtro.</p>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((l) => (
                <li key={l.userId} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 lg:w-56">
                    <div className="truncate font-medium">{l.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {l.area ?? "Sem área"}
                      {customized.has(l.userId) ? " · prazo próprio" : ""}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {l.statuses.map((st) => (
                      <span
                        key={st.instrument}
                        title={st.takenAt ? `Feita em ${fmt(st.takenAt)} · vence em ${fmt(st.dueAt)}` : "Ainda não feita"}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${RETEST_STATUS[st.status].cls}`}
                      >
                        {st.label}: {RETEST_STATUS[st.status].label}
                        {st.dueAt && st.status !== "never" ? ` · ${fmt(st.dueAt)}` : ""}
                      </span>
                    ))}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="outline" onClick={() => setOverride({ userId: l.userId, name: l.name })}>
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Prazo próprio
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setGrowth({ userId: l.userId, name: l.name })}>
                      <TrendingUp className="h-3.5 w-3.5" /> Ver evolução
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Sheet open={!!override} onOpenChange={(o) => !o && setOverride(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Prazo próprio · {override?.name}</SheetTitle>
          </SheetHeader>
          {override && policies.data && (
            <LeaderPolicy orgId={orgId} leader={override} data={policies.data} onDone={() => setOverride(null)} />
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={!!growth} onOpenChange={(o) => !o && setGrowth(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle>Evolução · {growth?.name}</SheetTitle>
          </SheetHeader>
          {growth && <LeaderGrowth orgId={orgId} userId={growth.userId} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function IntervalSelect({
  value,
  fallbackLabel,
  onChange,
}: {
  value: number | null;
  fallbackLabel: string;
  onChange: (v: number | null) => void;
}) {
  return (
    <Select value={value == null ? "default" : String(value)} onValueChange={(v) => onChange(v === "default" ? null : Number(v))}>
      <SelectTrigger className="w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="default">{fallbackLabel}</SelectItem>
        {OPTIONS.map((d) => (
          <SelectItem key={d} value={String(d)}>
            A cada {intervalLabel(d)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function OrgPolicyCard({
  orgId,
  data,
  loading,
  error,
}: {
  orgId: string;
  data?: Policies;
  loading: boolean;
  error: Error | null;
}) {
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<string, number | null>>({});
  useEffect(() => {
    if (data) setValues(Object.fromEntries(data.instruments.map((i) => [i.instrument, i.orgDays])));
  }, [data]);

  const save = useMutation({
    mutationFn: () => api(`/organization/${orgId}/reassessment/policies`, { method: "PUT", body: { userId: null, intervals: values } }),
    onSuccess: () => {
      toast.success("Prazos salvos. Os líderes passam a ver os novos prazos.");
      qc.invalidateQueries({ queryKey: ["reassessment"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dirty = !!data && data.instruments.some((i) => (values[i.instrument] ?? null) !== i.orgDays);

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h3 className="font-display text-lg font-semibold">Prazos da empresa</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Vale para todos os líderes. O líder recebe aviso no app 7 dias antes de vencer.
      </p>
      {loading ? (
        <Loader2 className="mt-4 h-5 w-5 animate-spin text-muted-foreground" />
      ) : error ? (
        <p className="mt-4 text-sm text-destructive">{error.message}</p>
      ) : data ? (
        <>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {data.instruments.map((i) => (
              <div key={i.instrument} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                <div className="text-sm font-medium">{i.label}</div>
                <IntervalSelect
                  value={values[i.instrument] ?? null}
                  fallbackLabel={`Padrão: ${intervalLabel(i.defaultDays)}`}
                  onChange={(v) => setValues({ ...values, [i.instrument]: v })}
                />
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar prazos
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}

function LeaderPolicy({
  orgId,
  leader,
  data,
  onDone,
}: {
  orgId: string;
  leader: { userId: string; name: string };
  data: Policies;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const initial = useMemo(
    () =>
      Object.fromEntries(
        data.instruments.map((i) => [
          i.instrument,
          data.overrides.find((o) => o.userId === leader.userId && o.instrument === i.instrument)?.days ?? null,
        ]),
      ) as Record<string, number | null>,
    [data, leader.userId],
  );
  const [values, setValues] = useState(initial);

  const save = useMutation({
    mutationFn: () =>
      api(`/organization/${orgId}/reassessment/policies`, { method: "PUT", body: { userId: leader.userId, intervals: values } }),
    onSuccess: () => {
      toast.success("Prazo do líder salvo.");
      qc.invalidateQueries({ queryKey: ["reassessment"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-muted-foreground">
        Use quando este líder precisa de outro ritmo (ex.: está em desenvolvimento intenso). Sem prazo próprio, vale o da empresa.
      </p>
      {data.instruments.map((i) => {
        const company = i.orgDays ?? i.defaultDays;
        return (
          <div key={i.instrument} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
            <div className="text-sm font-medium">{i.label}</div>
            <IntervalSelect
              value={values[i.instrument] ?? null}
              fallbackLabel={`Da empresa: ${intervalLabel(company)}`}
              onChange={(v) => setValues({ ...values, [i.instrument]: v })}
            />
          </div>
        );
      })}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
        </Button>
      </div>
    </div>
  );
}

function LeaderGrowth({ orgId, userId }: { orgId: string; userId: string }) {
  const q = useQuery({
    queryKey: ["growth", "leader", orgId, userId],
    queryFn: () => api<Growth>(`/organization/${orgId}/growth/leaders/${userId}`),
  });
  if (q.isLoading)
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (q.error) return <p className="mt-4 text-sm text-destructive">{(q.error as Error).message}</p>;
  if (!q.data) return null;
  return (
    <div className="mt-4">
      <GrowthView data={q.data} orgId={orgId} intimate={false} />
    </div>
  );
}
