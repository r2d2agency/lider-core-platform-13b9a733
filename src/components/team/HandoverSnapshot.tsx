import { plural } from "@/lib/plural";
import { Calendar, ClipboardList, Target, Users } from "lucide-react";

export type TeamSnapshot = {
  takenAt: string;
  team: { id: string; name: string; area: string | null; branch: string | null; mission: string | null; objectives: string | null };
  previousLeader: { userId: string; name: string; email: string; leaderSince: string | null } | null;
  members: Array<{
    userId: string;
    name: string;
    email: string;
    jobTitle: string | null;
    roleTitle: string | null;
    expectedDeliverables: string[];
    keyIndicators: string[];
    autonomyLevel: string | null;
    memberSince: string;
    activePdis: string[];
    lastOneOnOneAt: string | null;
    openDelegations: number;
  }>;
  goals: Array<{ cycle: string; title: string; status: string; targetValue: number | null; currentValue: number | null; dueAt: string | null }>;
  openDelegations: Array<{ title: string; assignee: string | null; dueAt: string | null; status: string }>;
};

const GOAL_STATUS: Record<string, string> = {
  on_track: "No ritmo",
  at_risk: "Em risco",
  off_track: "Fora do ritmo",
  done: "Concluída",
  dropped: "Descartada",
};
const AUTONOMY: Record<string, string> = {
  n1_direciono: "N1 · direciono",
  n2_acompanho: "N2 · acompanho",
  n3_valido: "N3 · valido",
  n4_delego: "N4 · delego",
  n5_autonomo: "N5 · autônomo",
};
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
const daysSince = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);

/**
 * Snapshot da passagem de bastão: fotografia da equipe no dia da troca de
 * líder. Só fatos operacionais — sem notas privadas nem avaliações do líder
 * anterior sobre as pessoas.
 */
export function HandoverSnapshot({ snapshot, audience }: { snapshot: TeamSnapshot; audience: "company" | "leader" }) {
  const s = snapshot;
  return (
    <div className="space-y-6 text-sm">
      <div className="rounded-xl border border-border bg-secondary/30 p-4">
        <div className="font-display text-lg">{s.team.name}</div>
        <div className="text-xs text-muted-foreground">
          {[s.team.branch, s.team.area].filter(Boolean).join(" · ") || "—"} · fotografia de {date(s.takenAt)}
        </div>
        {s.previousLeader && (
          <div className="mt-2 text-xs">
            Líder anterior: <span className="font-medium">{s.previousLeader.name}</span>
            {s.previousLeader.leaderSince && <> · desde {date(s.previousLeader.leaderSince)}</>}
          </div>
        )}
        {s.team.mission && <p className="mt-3 whitespace-pre-line">{s.team.mission}</p>}
        {s.team.objectives && <p className="mt-2 whitespace-pre-line text-muted-foreground">{s.team.objectives}</p>}
      </div>

      <section>
        <h3 className="mb-2 flex items-center gap-2 font-medium"><Users className="h-4 w-4 text-primary" /> Pessoas ({s.members.length})</h3>
        {s.members.length === 0 && <p className="text-muted-foreground">Ninguém vinculado à equipe no momento da troca.</p>}
        <div className="space-y-2">
          {s.members.map((m) => {
            const d = daysSince(m.lastOneOnOneAt);
            return (
              <div key={m.userId} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-medium">{m.name}</span>
                    <span className="text-xs text-muted-foreground"> · {m.roleTitle ?? m.jobTitle ?? "sem cargo"}</span>
                  </div>
                  <span className={`text-xs ${d == null || d > 30 ? "text-amber-600" : "text-muted-foreground"}`}>
                    Última 1:1: {d == null ? "nunca" : d === 0 ? "hoje" : `há ${d} dias`}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                  {m.autonomyLevel && <span className="rounded bg-secondary px-1.5 py-0.5">{AUTONOMY[m.autonomyLevel] ?? m.autonomyLevel}</span>}
                  {m.activePdis.map((p) => <span key={p} className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">PDI: {p}</span>)}
                  {m.openDelegations > 0 && <span className="rounded bg-secondary px-1.5 py-0.5">{plural(m.openDelegations, "delegação aberta", "delegações abertas")}</span>}
                </div>
                {m.expectedDeliverables.length > 0 && (
                  <div className="mt-2 text-xs text-muted-foreground">Entregas esperadas: {m.expectedDeliverables.join(" · ")}</div>
                )}
                {m.keyIndicators.length > 0 && (
                  <div className="text-xs text-muted-foreground">Indicadores: {m.keyIndicators.join(" · ")}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h3 className="mb-2 flex items-center gap-2 font-medium"><Target className="h-4 w-4 text-primary" /> Metas em andamento ({s.goals.length})</h3>
        {s.goals.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma meta de ciclo ativa ligada à equipe ou ao líder.</p>
        ) : (
          <ul className="space-y-1.5">
            {s.goals.map((g, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <span>{g.title} <span className="text-xs text-muted-foreground">· {g.cycle}</span></span>
                <span className="text-xs text-muted-foreground">
                  {GOAL_STATUS[g.status] ?? g.status}
                  {g.targetValue != null && ` · ${g.currentValue ?? 0}/${g.targetValue}`}
                  {g.dueAt && ` · até ${date(g.dueAt)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 flex items-center gap-2 font-medium"><ClipboardList className="h-4 w-4 text-primary" /> Delegações abertas ({s.openDelegations.length})</h3>
        {s.openDelegations.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma delegação aberta.</p>
        ) : (
          <ul className="space-y-1">
            {s.openDelegations.map((d, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 text-xs">
                <span>{d.title}{d.assignee && <span className="text-muted-foreground"> · {d.assignee}</span>}</span>
                <span className="flex items-center gap-1 text-muted-foreground"><Calendar className="h-3 w-3" /> {date(d.dueAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="rounded-lg bg-secondary/50 p-3 text-xs text-muted-foreground">
        {audience === "leader"
          ? "Esta é a fotografia da equipe no dia em que você assumiu. Notas privadas e avaliações do líder anterior não são repassadas — conheça cada pessoa com seus próprios 1:1s."
          : "O snapshot guarda só fatos operacionais. Notas privadas, conteúdo de 1:1/feedback e avaliações do líder anterior sobre as pessoas não entram."}
      </p>
    </div>
  );
}
