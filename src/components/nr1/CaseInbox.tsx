import { useEffect, useMemo, useState } from "react";
import { Inbox, Loader2, Lock, MapPin, MessageSquare, Search, Siren, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { OPEN_STATUSES, STATUS_META, ageLabel, useCases, type CaseStatus, type CaseSummary } from "@/lib/nr1-cases";
import { CaseDetail, SeverityBadge, SlaChip, StatusBadge } from "./CaseDetail";
import { cn } from "@/lib/utils";

type Filter = "open" | "all" | "late" | "urgent" | CaseStatus;

/**
 * Caixa de casos do comitê. Abre o detalhe em painel lateral. `initialCaseId`
 * vem do link da notificação (?caso=…).
 */
export function CaseInbox({ orgId, initialCaseId, onCaseChange }: { orgId: string; initialCaseId?: string; onCaseChange?: (id: string | undefined) => void }) {
  const q = useCases(orgId);
  const [filter, setFilter] = useState<Filter>("open");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | undefined>(initialCaseId);
  useEffect(() => setOpenId(initialCaseId), [initialCaseId]);

  const rows = q.data ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = { open: 0, all: rows.length, late: 0, urgent: 0 };
    for (const r of rows) {
      c[r.status] = (c[r.status] ?? 0) + 1;
      if ((OPEN_STATUSES as string[]).includes(r.status)) c.open++;
      if (r.overdue || r.ackOverdue) c.late++;
      if (r.urgent && (OPEN_STATUSES as string[]).includes(r.status)) c.urgent++;
    }
    return c;
  }, [rows]);

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (filter === "open") return (OPEN_STATUSES as string[]).includes(r.status);
        if (filter === "late") return r.overdue || r.ackOverdue;
        if (filter === "urgent") return r.urgent && (OPEN_STATUSES as string[]).includes(r.status);
        if (filter === "all") return true;
        return r.status === filter;
      })
      .filter((r) =>
        !s ||
        [r.protocol, r.category, r.excerpt, r.area, r.branch, r.assigneeName].some((x) => x?.toLowerCase().includes(s)),
      )
      .sort((a, b) => score(b) - score(a) || +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [rows, filter, search]);

  const open = (id: string | undefined) => {
    setOpenId(id);
    onCaseChange?.(id);
  };

  if (q.isError)
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-secondary/30 p-5 text-sm text-muted-foreground">
        <Lock className="h-4 w-4" /> {(q.error as Error).message}
      </div>
    );

  const chips: Array<{ key: Filter; label: string }> = [
    { key: "open", label: "Em aberto" },
    { key: "late", label: "Atrasados" },
    { key: "urgent", label: "Urgentes" },
    { key: "received", label: STATUS_META.received.label },
    { key: "triage", label: STATUS_META.triage.label },
    { key: "investigating", label: STATUS_META.investigating.label },
    { key: "waiting_info", label: STATUS_META.waiting_info.label },
    { key: "concluded", label: STATUS_META.concluded.label },
    { key: "archived", label: STATUS_META.archived.label },
    { key: "all", label: "Todos" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Protocolo, categoria, área…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() => setFilter(c.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                filter === c.key ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:border-foreground/40",
                (c.key === "late" || c.key === "urgent") && (counts[c.key] ?? 0) > 0 && filter !== c.key && "border-destructive/40 text-destructive",
              )}
            >
              {c.label} <span className="opacity-70">{counts[c.key] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {q.isLoading ? (
        <div className="grid place-items-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <Inbox className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">{rows.length === 0 ? "Nenhuma denúncia recebida até agora." : "Nenhum caso neste filtro."}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {list.map((r) => <CaseRow key={r.id} r={r} onOpen={() => open(r.id)} />)}
        </ul>
      )}

      <Sheet open={!!openId} onOpenChange={(o) => !o && open(undefined)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle>Caso de denúncia</SheetTitle>
          </SheetHeader>
          <div className="mt-4">{openId && <CaseDetail orgId={orgId} caseId={openId} />}</div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Prioridade na lista: urgente, atrasado, sem confirmação, mensagem nova. */
function score(r: CaseSummary) {
  const open = (OPEN_STATUSES as string[]).includes(r.status);
  if (!open) return 0;
  return (r.urgent ? 8 : 0) + (r.ackOverdue ? 6 : 0) + (r.overdue ? 4 : 0) + (r.status === "received" ? 2 : 0) + (hasNewMessage(r) ? 3 : 0);
}
function hasNewMessage(r: CaseSummary) {
  return !!r.lastReporterMessageAt && r.status !== "waiting_info" && new Date(r.lastReporterMessageAt).getTime() > new Date(r.updatedAt).getTime() - 1000;
}

function CaseRow({ r, onOpen }: { r: CaseSummary; onOpen: () => void }) {
  return (
    <li>
      <button
        onClick={onOpen}
        className={cn(
          "w-full rounded-2xl border bg-card p-4 text-left transition hover:border-foreground/30 hover:shadow-sm",
          r.urgent && (OPEN_STATUSES as string[]).includes(r.status) ? "border-rose-400/60" : "border-border",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold">{r.protocol ?? r.id.slice(0, 8)}</span>
          <StatusBadge status={r.status} />
          {r.urgent && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
              <Siren className="h-3 w-3" /> Urgente
            </span>
          )}
          <SeverityBadge severity={r.severity} />
          {hasNewMessage(r) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
              <MessageSquare className="h-3 w-3" /> Nova mensagem
            </span>
          )}
          <span className="ml-auto text-[11px] text-muted-foreground">{ageLabel(r.createdAt)}</span>
        </div>
        <div className="mt-2 text-sm font-medium">{r.category ?? "Sem categoria"}</div>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{r.excerpt}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
          {(r.area || r.branch) && (
            <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {[r.branch, r.area].filter(Boolean).join(" · ")}</span>
          )}
          <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" /> {r.assigneeName ?? "Sem responsável"}</span>
          {(OPEN_STATUSES as string[]).includes(r.status) && (
            <>
              <SlaChip label="Recebimento" due={r.ackDueAt} done={!!r.receivedAt} />
              <SlaChip label="Conclusão" due={r.dueAt} done={false} />
            </>
          )}
        </div>
      </button>
    </li>
  );
}
