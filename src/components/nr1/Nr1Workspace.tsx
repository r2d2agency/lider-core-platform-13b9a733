import { plural } from "@/lib/plural";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ClipboardList,
  FileText,
  Inbox,
  Loader2,
  Lock,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ROLE_META, useCaseStats, useCommitteeMe } from "@/lib/nr1-cases";
import { AssessmentCatalog, NR1Overview, RiskWorkspace, SurveysSection } from "@/routes/_authenticated/app.nr1";
import { CaseInbox } from "./CaseInbox";
import { ChannelPanel } from "./ChannelPanel";
import { CommitteeManager } from "./CommitteeManager";
import { Nr1Dashboard, type Nr1Tab } from "./Nr1Dashboard";
import { Nr1Report } from "./Nr1Report";
import { cn } from "@/lib/utils";

export type { Nr1Tab };

const TABS: Array<{ key: Nr1Tab; label: string; icon: typeof Inbox; hideForObserver?: boolean }> = [
  { key: "painel", label: "Painel", icon: BarChart3 },
  { key: "denuncias", label: "Denúncias", icon: Inbox, hideForObserver: true },
  { key: "diagnostico", label: "Diagnóstico", icon: Stethoscope },
  { key: "riscos", label: "Riscos e ações", icon: ClipboardList },
  { key: "comite", label: "Comitê", icon: UsersRound },
  { key: "canal", label: "Canal", icon: Megaphone },
  { key: "relatorio", label: "Relatório", icon: FileText },
];

/**
 * Área completa da NR-1 para o comitê. Usada no Portal da Empresa (dono/RH)
 * e no app (gerentes e líderes do comitê) — mesmas telas, mesmas regras.
 */
export function Nr1Workspace({
  orgId,
  orgName,
  tab,
  caseId,
  onNavigate,
}: {
  orgId: string;
  orgName: string;
  tab: Nr1Tab;
  caseId?: string;
  onNavigate: (tab: Nr1Tab, caseId?: string) => void;
}) {
  const me = useCommitteeMe(orgId);
  const stats = useCaseStats(orgId);

  if (me.isLoading) return <div className="grid place-items-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!me.data?.active) return <NotActive orgId={orgId} exec={!!me.data?.exec} />;
  if (!me.data.role)
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border bg-card p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 font-display text-2xl">Acesso restrito ao comitê NR-1</h2>
        <p className="mt-2 text-sm text-muted-foreground">Peça ao dono ou ao RH da empresa para incluir você no comitê.</p>
      </div>
    );

  const role = me.data.role;
  const tabs = TABS.filter((t) => !(t.hideForObserver && role === "observer"));
  const current = tabs.some((t) => t.key === tab) ? tab : "painel";
  const openCount = stats.data?.open ?? 0;
  const lateCount = (stats.data?.overdue ?? 0) + (stats.data?.ackOverdue ?? 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-rose-200/60 bg-gradient-to-br from-rose-500/10 via-background to-amber-500/10 p-6 dark:border-rose-500/25">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-rose-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600" /> NR-1 · Riscos psicossociais
            </div>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl">Central NR-1</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Diagnóstico, plano de ação e canal de denúncia num só lugar — com comitê, prazos e sigilo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-3 py-1">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" /> Você: {me.data.exec ? "coordenador nato" : ROLE_META[role].label.toLowerCase()}
            </span>
            {role !== "observer" && openCount > 0 && (
              <button onClick={() => onNavigate("denuncias")} className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 text-background">
                {openCount} em aberto{lateCount > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-white">{plural(lateCount, "atrasada", "atrasadas")}</span>}
              </button>
            )}
          </div>
        </div>
        <nav className="relative mt-5 flex gap-1 overflow-x-auto pb-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => onNavigate(t.key)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition-colors",
                current === t.key ? "bg-foreground text-background shadow" : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
              )}
            >
              <t.icon className="h-4 w-4" /> {t.label}
              {t.key === "denuncias" && openCount > 0 && (
                <span className={cn("rounded-full px-1.5 text-[10px] font-semibold", current === t.key ? "bg-background/20" : lateCount ? "bg-rose-500 text-white" : "bg-secondary")}>{openCount}</span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {current === "painel" && <Nr1Dashboard orgId={orgId} role={role} go={onNavigate} />}
      {current === "denuncias" && <CaseInbox orgId={orgId} initialCaseId={caseId} onCaseChange={(id) => onNavigate("denuncias", id)} />}
      {current === "diagnostico" && (
        <div className="space-y-7">
          <NR1Overview orgId={orgId} />
          <AssessmentCatalog />
          <SurveysSection orgId={orgId} />
        </div>
      )}
      {current === "riscos" && <RiskWorkspace orgId={orgId} />}
      {current === "comite" && (
        <div className="space-y-6">
          <CommitteeManager orgId={orgId} />
          {me.data.owner && <DeactivateNr1 orgId={orgId} />}
        </div>
      )}
      {current === "canal" && <ChannelPanel orgId={orgId} orgName={orgName} canManage={me.data.exec} />}
      {current === "relatorio" && <Nr1Report orgId={orgId} />}
    </div>
  );
}

/** Só o dono desliga a NR-1: tira o canal do ar e o comitê perde o acesso aos casos. */
function DeactivateNr1({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const off = useMutation({
    mutationFn: () => api(`/organization/${orgId}/nr1-activation`, { method: "PUT", body: { active: false } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nr1"] });
      qc.invalidateQueries({ queryKey: ["company", "nr1", orgId] });
      toast.success("NR-1 desativada");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5">
      <div className="font-medium text-destructive">Desativar a NR-1</div>
      <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
        Só o dono da empresa pode fazer isso. O canal de denúncia sai do ar, quem tem protocolo deixa de acompanhar o caso e o comitê perde o acesso.
        Os dados ficam guardados e voltam se a NR-1 for reativada.
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-3 border-destructive/40 text-destructive hover:bg-destructive/10"
        disabled={off.isPending}
        onClick={() => {
          if (window.confirm("Desativar a NR-1? O canal de denúncia sai do ar e o comitê perde o acesso aos casos.")) off.mutate();
        }}
      >
        {off.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Desativar NR-1
      </Button>
    </div>
  );
}

function NotActive({ orgId, exec }: { orgId: string; exec: boolean }) {
  const qc = useQueryClient();
  const activate = useMutation({
    mutationFn: () => api(`/organization/${orgId}/nr1-activation`, { method: "PUT", body: { active: true } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nr1"] });
      qc.invalidateQueries({ queryKey: ["company", "nr1", orgId] });
      toast.success("NR-1 ativada para a empresa");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const items = [
    ["Diagnóstico psicossocial", "Pesquisa anônima por equipe, com análise por fator e IA."],
    ["Plano de ação (GRO/PGR)", "Inventário de riscos, ações, prazos, evidências e eficácia."],
    ["Canal de denúncia", "Anônimo, com protocolo para acompanhar e conversar com o comitê."],
    ["Comitê com sigilo", "Papéis, prazos e impedimento automático de quem for citado."],
    ["Relatório para fiscalização", "Documento consolidado pronto para imprimir."],
  ];
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-border bg-card p-8">
      <ShieldAlert className="h-8 w-8 text-rose-600" />
      <h1 className="mt-3 font-display text-3xl">NR-1 não está ativa para a empresa</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        A NR-1 exige que a empresa identifique, avalie e controle os riscos psicossociais. Ativando o módulo, você tem:
      </p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {items.map(([t, d]) => (
          <li key={t} className="rounded-xl border border-border p-3">
            <div className="text-sm font-medium">{t}</div>
            <div className="text-xs text-muted-foreground">{d}</div>
          </li>
        ))}
      </ul>
      {exec ? (
        <Button className="mt-6" disabled={activate.isPending} onClick={() => activate.mutate()}>
          {activate.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Ativar NR-1
        </Button>
      ) : (
        <p className="mt-6 text-xs text-muted-foreground">Peça ao dono ou ao RH para ativar.</p>
      )}
    </div>
  );
}

/** Lê/valida a aba vinda da URL. */
export function parseNr1Tab(v: unknown): Nr1Tab {
  return TABS.some((t) => t.key === v) ? (v as Nr1Tab) : "painel";
}

export function useNr1Activation(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["company", "nr1", orgId],
    queryFn: () => api<{ active: boolean }>(`/organization/${orgId}/nr1-activation`),
    enabled: !!orgId,
  });
}
