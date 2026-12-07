import { plural } from "@/lib/plural";
import { useQuery } from "@tanstack/react-query";
import { FileDown, Loader2, Printer } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ROLE_META, fmtDate, type CommitteeRole } from "@/lib/nr1-cases";
import { downloadCsv, toCsv } from "@/lib/csv-export";

type Report = {
  generatedAt: string;
  organization: { name: string; legalName: string | null; cnpj: string | null } | null;
  activatedAt: string | null;
  committee: { name: string; ackDays: number; concludeDays: number; members: Array<{ name: string; role: string }> };
  surveys: Array<{ title: string; status: string; createdAt: string; responses: number }>;
  actions: Array<{ situation: string; status: string; dueDate: string | null; origin: string; factorId: string | null; outcome: string | null; sufficiency: string | null; responsible: string | null }>;
  complaints: {
    total: number;
    byStatus: Array<{ label: string; value: number }>;
    byCategory: Array<{ label: string; value: number }>;
    byOutcome: Array<{ label: string; value: number }>;
    avgDaysToAck: number | null;
    avgDaysToConclude: number | null;
  };
};

const ACTION_STATUS: Record<string, string> = {
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  completed: "Concluída",
  overdue: "Atrasada",
  cancelled: "Cancelada",
};
const ORIGIN: Record<string, string> = {
  core_assessment: "Diagnóstico",
  risk_inventory: "Inventário de riscos",
  existing_action_plan: "Plano existente",
  external_assessment: "Avaliação externa",
  leader_identification: "Identificado pela liderança",
  guided_conversation: "Conversa guiada",
  other: "Outra origem",
};

/**
 * Relatório consolidado da NR-1 (GRO/PGR): comitê, diagnósticos, plano de
 * ação e estatísticas do canal — sem nenhum conteúdo de denúncia. Pensado
 * para imprimir/salvar em PDF e apresentar em auditoria ou fiscalização.
 */
export function Nr1Report({ orgId }: { orgId: string }) {
  const q = useQuery({ queryKey: ["nr1", "report", orgId], queryFn: () => api<Report>(`/organization/${orgId}/nr1-report`) });
  if (q.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (!q.data) return <p className="text-sm text-muted-foreground">{(q.error as Error)?.message ?? "Relatório indisponível."}</p>;
  const r = q.data;
  const role = (x: string) => ROLE_META[x as CommitteeRole]?.label ?? x;

  function exportActions() {
    downloadCsv(
      `plano-acao-nr1-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(
        r.actions.map((a) => ({
          situacao: a.situation,
          origem: ORIGIN[a.origin] ?? a.origin,
          status: ACTION_STATUS[a.status] ?? a.status,
          prazo: a.dueDate ? fmtDate(a.dueDate) : "",
          responsavel: a.responsible ?? "",
          resultado: a.outcome ?? "",
          suficiencia: a.sufficiency ?? "",
        })),
        [
          { key: "situacao", label: "Situação" },
          { key: "origem", label: "Origem" },
          { key: "status", label: "Status" },
          { key: "prazo", label: "Prazo" },
          { key: "responsavel", label: "Responsável" },
          { key: "resultado", label: "Resultado" },
          { key: "suficiencia", label: "Suficiência" },
        ],
      ),
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-muted-foreground">Documento para auditoria e fiscalização. Não contém o conteúdo de nenhuma denúncia.</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportActions}><FileDown className="h-4 w-4" /> Plano de ação (CSV)</Button>
          <Button size="sm" className="gap-1.5" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / salvar PDF</Button>
        </div>
      </div>

      <article id="nr1-report" className="space-y-8 rounded-2xl border border-border bg-card p-8 text-sm print:border-0 print:p-0">
        <header className="border-b border-border pb-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Relatório NR-1 · Gerenciamento de riscos psicossociais</div>
          <h1 className="mt-2 font-display text-3xl">{r.organization?.legalName ?? r.organization?.name}</h1>
          <div className="mt-1 text-xs text-muted-foreground">
            {r.organization?.cnpj && <>CNPJ {r.organization.cnpj} · </>}Gerado em {new Date(r.generatedAt).toLocaleString("pt-BR")}
            {r.activatedAt && <> · Módulo ativo desde {fmtDate(r.activatedAt)}</>}
          </div>
        </header>

        <section>
          <h2 className="font-display text-xl">1. Comitê responsável</h2>
          <p className="mt-1 text-muted-foreground">
            {r.committee.name}. Prazos: confirmação de recebimento em até {plural(r.committee.ackDays, "dia", "dias")} e conclusão da apuração em até {r.committee.concludeDays} dias.
          </p>
          <table className="mt-3 w-full text-left">
            <thead className="text-xs text-muted-foreground"><tr><th className="py-1">Nome</th><th>Papel</th></tr></thead>
            <tbody>
              {r.committee.members.map((m, i) => (
                <tr key={i} className="border-t border-border"><td className="py-1.5">{m.name}</td><td>{role(m.role)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="font-display text-xl">2. Identificação e avaliação (diagnósticos)</h2>
          {r.surveys.length === 0 ? (
            <p className="mt-1 text-muted-foreground">Nenhuma rodada de diagnóstico registrada.</p>
          ) : (
            <table className="mt-3 w-full text-left">
              <thead className="text-xs text-muted-foreground"><tr><th className="py-1">Rodada</th><th>Data</th><th>Status</th><th className="text-right">Respostas</th></tr></thead>
              <tbody>
                {r.surveys.map((s, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="py-1.5">{s.title}</td>
                    <td>{fmtDate(s.createdAt)}</td>
                    <td>{s.status === "open" ? "Aberta" : "Encerrada"}</td>
                    <td className="text-right">{s.responses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h2 className="font-display text-xl">3. Plano de ação</h2>
          {r.actions.length === 0 ? (
            <p className="mt-1 text-muted-foreground">Nenhuma ação registrada.</p>
          ) : (
            <table className="mt-3 w-full text-left">
              <thead className="text-xs text-muted-foreground"><tr><th className="py-1">Situação</th><th>Origem</th><th>Responsável</th><th>Prazo</th><th>Status</th></tr></thead>
              <tbody>
                {r.actions.map((a, i) => (
                  <tr key={i} className="border-t border-border align-top">
                    <td className="py-1.5 pr-3">{a.situation}</td>
                    <td className="pr-3">{ORIGIN[a.origin] ?? a.origin}</td>
                    <td className="pr-3">{a.responsible ?? "—"}</td>
                    <td className="pr-3">{fmtDate(a.dueDate)}</td>
                    <td>{ACTION_STATUS[a.status] ?? a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h2 className="font-display text-xl">4. Canal de denúncia (dados agregados)</h2>
          <p className="mt-1 text-muted-foreground">
            Canal anônimo, sem coleta de dados do denunciante, com protocolo de acompanhamento e impedimento de membros envolvidos.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Stat label="Denúncias recebidas" value={r.complaints.total} />
            <Stat label="Média até confirmar" value={r.complaints.avgDaysToAck != null ? `${r.complaints.avgDaysToAck} dias` : "—"} />
            <Stat label="Média até concluir" value={r.complaints.avgDaysToConclude != null ? `${r.complaints.avgDaysToConclude} dias` : "—"} />
          </div>
          <div className="mt-4 grid gap-6 sm:grid-cols-3">
            <List title="Por status" data={r.complaints.byStatus} />
            <List title="Por categoria" data={r.complaints.byCategory} />
            <List title="Pareceres" data={r.complaints.byOutcome} />
          </div>
        </section>

        <footer className="border-t border-border pt-4 text-[11px] text-muted-foreground">
          Gerado pelo LíderCore. Informações de diagnósticos são agregadas e anônimas; denúncias aparecem apenas em números.
        </footer>
      </article>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="metric-number mt-1 text-2xl">{value}</div>
    </div>
  );
}
function List({ title, data }: { title: string; data: Array<{ label: string; value: number }> }) {
  return (
    <div>
      <div className="text-xs font-semibold text-muted-foreground">{title}</div>
      {data.length === 0 ? (
        <div className="mt-1 text-xs text-muted-foreground">—</div>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {data.map((d) => <li key={d.label} className="flex justify-between gap-2"><span>{d.label}</span><span>{d.value}</span></li>)}
        </ul>
      )}
    </div>
  );
}
