import { useState } from "react";
import { Info } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConceptsBox, NineBoxPanel, QuadrantGuide } from "@/components/ninebox/NineBoxPanel";
import { GUIDELINES, QUADRANTS, TONE_CLS, quadrantCode } from "@/lib/ninebox";

export type NineBoxMember = {
  membershipId: string;
  fullName: string;
  teamName?: string | null;
  profile: { roleTitle: string | null; performanceLevel: number | null; potentialLevel: number | null } | null;
};

function initials(name: string) {
  return name.split(/s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
}

/**
 * Matriz Nine Box da equipe: vertical = competências / aderência ao cargo,
 * horizontal = potencial. A posição vem da última avaliação completa.
 */
export function NineBoxMatrix({ orgId, members }: { orgId: string; members: NineBoxMember[] }) {
  const [person, setPerson] = useState<{ m: NineBoxMember; tab?: "posicao" | "avaliar" } | null>(null);
  const [guide, setGuide] = useState<string | null>(null);

  // Vertical = competências / aderência ao cargo (performanceLevel); horizontal = potencial.
  const cellOf = (comp: number, pot: number) =>
    members.filter((m) => m.profile?.performanceLevel === comp && m.profile?.potentialLevel === pot);
  const unclassified = members.filter((m) => !m.profile?.performanceLevel || !m.profile?.potentialLevel);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="font-display text-lg leading-tight">Matriz Nine Box</div>
            <p className="text-xs text-muted-foreground">
              Competências e aderência ao cargo × potencial. Avalie cada pessoa pelos critérios — o sistema calcula e posiciona.
              Toque num quadrante para entender o que ele significa.
            </p>
          </div>
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {members.length - unclassified.length}/{members.length} avaliados
          </div>
        </div>

        <div className="flex gap-2">
          <div className="flex w-5 items-center justify-center">
            <span className="-rotate-90 whitespace-nowrap text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Competências / aderência ao cargo
            </span>
          </div>
          <div className="flex w-10 flex-col justify-around text-right text-[10px] uppercase tracking-widest text-muted-foreground">
            <span>Alta</span><span>Média</span><span>Baixa</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="grid grid-cols-3 gap-2">
              {[3, 2, 1].map((comp) =>
                [1, 2, 3].map((pot) => {
                  const code = quadrantCode(comp, pot)!;
                  const qd = QUADRANTS[code];
                  const people = cellOf(comp, pot);
                  return (
                    <div key={code} className={"flex min-h-[150px] flex-col rounded-xl border p-2 " + TONE_CLS[qd.tone]}>
                      <button
                        type="button"
                        onClick={() => setGuide(code)}
                        className="mb-1.5 flex items-start justify-between gap-2 text-left"
                        title="Ver o que significa este quadrante"
                      >
                        <span>
                          <span className="text-[11px] font-bold">{code}</span>
                          <span className="block text-[11px] font-medium leading-tight text-foreground/85">{qd.profile}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1 text-[10px]">
                          {people.length}
                          <Info className="h-3 w-3 opacity-70" />
                        </span>
                      </button>
                      <div className="flex flex-1 flex-wrap content-start gap-1">
                        {people.map((m) => (
                          <button
                            key={m.membershipId}
                            title={m.fullName}
                            onClick={() => setPerson({ m })}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary"
                          >
                            <span className="grid h-4 w-4 place-items-center rounded-full bg-secondary text-[9px] font-bold">
                              {initials(m.fullName)}
                            </span>
                            <span className="max-w-[100px] truncate">{m.fullName.split(" ")[0]}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }),
              )}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[10px] uppercase tracking-widest text-muted-foreground">
              <span>Baixo (C)</span><span>Médio (B)</span><span>Alto (A)</span>
            </div>
            <div className="mt-1 text-center text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Potencial</div>
          </div>
        </div>
      </div>

      {unclassified.length > 0 && (
        <div className="rounded-2xl border border-dashed border-border p-4">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Sem avaliação completa ({unclassified.length})
          </div>
          <p className="mb-3 text-sm text-muted-foreground">
            Avalie as competências e o potencial dessas pessoas para posicioná-las na matriz.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {unclassified.map((m) => (
              <button
                key={m.membershipId}
                onClick={() => setPerson({ m, tab: "avaliar" })}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3 py-3 text-left hover:bg-secondary"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-[10px] font-bold">
                    {initials(m.fullName)}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{m.fullName}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {m.profile?.roleTitle || m.teamName || "Sem cargo definido"}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-medium text-primary">Avaliar agora</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">Como interpretar a Nine Box</summary>
        <div className="mt-3 space-y-3">
          <ConceptsBox />
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            {GUIDELINES.map((g) => (
              <li key={g} className="flex gap-2"><span className="text-primary">•</span>{g}</li>
            ))}
          </ul>
        </div>
      </details>

      <NineBoxPanel
        orgId={orgId}
        membershipId={person?.m.membershipId ?? null}
        name={person?.m.fullName ?? ""}
        open={!!person}
        initialTab={person?.tab}
        onOpenChange={(v) => !v && setPerson(null)}
      />

      <Dialog open={!!guide} onOpenChange={(o) => !o && setGuide(null)}>
        {guide && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Quadrante {guide} · {QUADRANTS[guide].profile}</DialogTitle>
              <DialogDescription>{QUADRANTS[guide].title}</DialogDescription>
            </DialogHeader>
            <QuadrantGuide code={guide} />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
