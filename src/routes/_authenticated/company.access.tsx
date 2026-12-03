import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { downloadCsv, toCsv } from "@/lib/csv-export";
import {
  ACCESS_META,
  type AccessStatus,
  ROLE_LABEL,
  type UsagePerson,
  accessStatus,
  lastSeenLabel,
  useCompanyUsage,
} from "@/lib/company-usage";

export const Route = createFileRoute("/_authenticated/company/access")({
  component: CompanyAccessPage,
  head: () => ({ meta: [{ title: "Acessos e uso · Portal da Empresa" }] }),
});

const ALL = "all";

function CompanyAccessPage() {
  const q = useCompanyUsage();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<AccessStatus | typeof ALL>(ALL);
  const [role, setRole] = useState<string>(ALL);
  const [area, setArea] = useState<string>(ALL);

  const people = q.data?.people ?? [];
  const areas = useMemo(
    () => [...new Set(people.map((p) => p.area ?? "Sem área"))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [people],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return people.filter((p) => {
      if (status !== ALL && accessStatus(p) !== status) return false;
      if (role !== ALL && p.role !== role) return false;
      if (area !== ALL && (p.area ?? "Sem área") !== area) return false;
      if (!needle) return true;
      return (
        (p.fullName ?? "").toLowerCase().includes(needle) ||
        p.email.toLowerCase().includes(needle) ||
        (p.team ?? "").toLowerCase().includes(needle)
      );
    });
  }, [people, search, status, role, area]);

  const counts = useMemo(() => {
    const c: Record<AccessStatus, number> = { online: 0, active: 0, idle: 0, inactive: 0, never: 0 };
    for (const p of people) c[accessStatus(p)] += 1;
    return c;
  }, [people]);

  const exportRows = () =>
    downloadCsv(
      `acessos-${new Date().toISOString().slice(0, 10)}`,
      toCsv(filtered as unknown as Array<Record<string, unknown>>, [
        { key: "fullName", label: "Nome" },
        { key: "email", label: "E-mail" },
        { key: "role", label: "Papel", get: (r) => ROLE_LABEL[(r as UsagePerson).role] ?? (r as UsagePerson).role },
        { key: "area", label: "Área" },
        { key: "team", label: "Equipe" },
        { key: "status", label: "Situação", get: (r) => ACCESS_META[accessStatus(r as UsagePerson)].label },
        { key: "lastSeenAt", label: "Último acesso", get: (r) => ((r as UsagePerson).lastSeenAt ? new Date((r as UsagePerson).lastSeenAt!).toLocaleString("pt-BR") : "Nunca") },
        { key: "daysInactive", label: "Dias sem acessar" },
        { key: "oneOnOnes", label: "1:1s (30d)", get: (r) => (r as UsagePerson).activity30d.oneOnOnes },
        { key: "feedbacks", label: "Feedbacks (30d)", get: (r) => (r as UsagePerson).activity30d.feedbacks },
        { key: "pdis", label: "PDIs (30d)", get: (r) => (r as UsagePerson).activity30d.pdis },
      ]),
    );

  return (
    <>
      <TenantPageHeader
        eyebrow="Pessoas"
        title="Acessos e uso do app"
        description="Quem está usando o app, quem está há dias sem acessar e o ritmo de liderança de cada líder."
        action={
          <Button size="sm" variant="outline" onClick={exportRows} disabled={filtered.length === 0}>
            <Download className="mr-1 h-3.5 w-3.5" /> Exportar CSV
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <StatusChip active={status === ALL} onClick={() => setStatus(ALL)} label="Todos" count={people.length} />
        {(Object.keys(ACCESS_META) as AccessStatus[]).map((s) => (
          <StatusChip
            key={s}
            active={status === s}
            onClick={() => setStatus(s)}
            label={ACCESS_META[s].label}
            count={counts[s]}
            dot={ACCESS_META[s].dot}
          />
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar nome, e-mail ou equipe" />
        </div>
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os papéis</SelectItem>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={area} onValueChange={setArea}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as áreas</SelectItem>
            {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="ml-auto text-xs text-muted-foreground">
          {q.data ? `Atualizado ${new Date(q.data.generatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
        </span>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-border bg-secondary/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Pessoa</th>
              <th className="px-4 py-3 text-left font-medium">Setor</th>
              <th className="px-4 py-3 text-left font-medium">Situação</th>
              <th className="px-4 py-3 text-left font-medium">Último acesso</th>
              <th className="px-4 py-3 text-center font-medium" title="Últimos 30 dias">1:1s</th>
              <th className="px-4 py-3 text-center font-medium" title="Últimos 30 dias">Feedbacks</th>
              <th className="px-4 py-3 text-center font-medium" title="Últimos 30 dias">PDIs</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => {
              const st = accessStatus(p);
              const isLeader = p.role === "leader";
              return (
                <tr key={p.membershipId} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-medium">{p.fullName ?? p.email}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.email} · {ROLE_LABEL[p.role] ?? p.role}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{p.area ?? <span className="text-muted-foreground">Sem área</span>}</div>
                    {p.team && <div className="text-muted-foreground">{p.team}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${ACCESS_META[st].cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${ACCESS_META[st].dot}`} />
                      {ACCESS_META[st].label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{lastSeenLabel(p.lastSeenAt)}</div>
                    {p.lastSeenAt && (
                      <div className="text-muted-foreground">{new Date(p.lastSeenAt).toLocaleDateString("pt-BR")}</div>
                    )}
                  </td>
                  <Activity value={p.activity30d.oneOnOnes} show={isLeader} />
                  <Activity value={p.activity30d.feedbacks} show={isLeader} />
                  <Activity value={p.activity30d.pdis} show={isLeader} />
                </tr>
              );
            })}
            {!q.isLoading && filtered.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Ninguém encontrado com esses filtros.</td></tr>
            )}
            {q.isLoading && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Carregando acessos…</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        A empresa vê apenas contagens de 1:1s, feedbacks e PDIs — o conteúdo é privado entre líder e liderado.
      </p>
    </>
  );
}

function Activity({ value, show }: { value: number; show: boolean }) {
  return (
    <td className="px-4 py-3 text-center tabular-nums">
      {!show ? <span className="text-muted-foreground">—</span> : value === 0 ? <span className="text-amber-600">0</span> : value}
    </td>
  );
}

function StatusChip({
  active,
  onClick,
  label,
  count,
  dot,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  dot?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors ${
        active ? "border-foreground/30 bg-secondary text-foreground" : "border-border text-muted-foreground hover:bg-secondary/60"
      }`}
    >
      {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
      {label}
      <span className="tabular-nums font-semibold">{count}</span>
    </button>
  );
}
