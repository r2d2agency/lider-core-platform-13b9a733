import { plural } from "@/lib/plural";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Users2,
  Network,
  ChevronRight,
  GitBranch,
  Rows3,
  Workflow,
  UserRound,
  Crown,
} from "lucide-react";
import { api } from "@/lib/api";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";

/**
 * Organograma vivo (árvore, empilhado, fluxograma), usado no app do líder
 * e no Portal da Empresa. No portal as pessoas não abrem a ficha do app.
 */
type Member = {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  avatar: string | null;
  roleTitle?: string | null;
  directLeaderId?: string | null;
};
type Team = {
  id: string;
  name: string;
  objectives: string | null;
  mission: string | null;
  leaderMembershipId?: string | null;
  peopleCount: number;
  members: Member[];
};
type Area = {
  id: string;
  name: string;
  mission: string | null;
  objective: string | null;
  kpis: string[];
  peopleCount: number;
  teams: Team[];
};
type Branch = { id: string; name: string; code: string | null; city: string | null; peopleCount: number; areas: Area[] };
export type MapData = {
  canManage?: boolean;
  corporate?: boolean;
  organization: { id: string; name: string; slug: string; logoUrl: string | null };
  totals: { branches: number; areas: number; teams: number; people: number; leaders: number };
  branches: Branch[];
  areasWithoutBranch: Area[];
};

type ViewMode = "tree" | "stacked" | "flow";
type Selection = { kind: "area" | "team"; data: Area | Team };

const VIEWS: { id: ViewMode; label: string; icon: typeof GitBranch }[] = [
  { id: "tree", label: "Árvore", icon: GitBranch },
  { id: "stacked", label: "Empilhado", icon: Rows3 },
  { id: "flow", label: "Fluxograma", icon: Workflow },
];


const LinkPeople = createContext(true);

export function OrgMapView({
  orgId,
  header,
  emptyText,
  emptyAction,
  linkPeople = true,
}: {
  orgId: string;
  header?: (data: MapData) => ReactNode;
  emptyText: (data: MapData) => string;
  emptyAction?: ReactNode;
  linkPeople?: boolean;
}) {
  const [selected, setSelected] = useState<Selection | null>(null);
  const [view, setView] = useState<ViewMode>("tree");
  const q = useQuery({
    queryKey: ["org", "map", orgId],
    queryFn: () => api<MapData>(`/organization/${orgId}/map`),
    enabled: !!orgId,
  });

  if (q.isLoading) return <div className="text-sm text-muted-foreground">Carregando…</div>;
  if (!q.data) return null;

  const { totals, branches, areasWithoutBranch } = q.data;
  const allBranches: Branch[] = areasWithoutBranch.length
    ? [
        ...branches,
        {
          id: "__matriz__",
          name: "Matriz",
          code: null,
          city: null,
          peopleCount: areasWithoutBranch.reduce((s, a) => s + a.peopleCount, 0),
          areas: areasWithoutBranch,
        },
      ]
    : branches;
  const isEmpty = allBranches.every((b) => b.areas.length === 0);

  return (
    <LinkPeople.Provider value={linkPeople}>
    <div className="space-y-6">
      {header?.(q.data)}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Total label="Filiais" value={totals.branches} />
        <Total label="Áreas" value={totals.areas} />
        <Total label="Equipes" value={totals.teams} />
        <Total label="Pessoas" value={totals.people} />
        <Total label="Líderes" value={totals.leaders} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Visualização</span>
        <div className="flex gap-1 rounded-2xl border border-border bg-card p-1">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={
                "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition " +
                (view === v.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary")
              }
            >
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </button>
          ))}
        </div>
      </div>

      {isEmpty ? (
        <div className="rounded-3xl border border-dashed border-border p-10 text-center">
          <Network className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            {emptyText(q.data)}
          </p>
          {emptyAction && <div className="mt-4 flex justify-center">{emptyAction}</div>}
        </div>
      ) : view === "stacked" ? (
        <StackedView branches={allBranches} onSelect={setSelected} />
      ) : view === "tree" ? (
        <TreeView branches={allBranches} onSelect={setSelected} />
      ) : (
        <FlowView orgName={q.data.organization.name} branches={allBranches} onSelect={setSelected} />
      )}

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{selected?.data.name}</SheetTitle>
          </SheetHeader>
          {selected?.kind === "area" && <AreaPanel area={selected.data as Area} />}
          {selected?.kind === "team" && <TeamPanel team={selected.data as Team} />}
        </SheetContent>
      </Sheet>
    </div>
    </LinkPeople.Provider>
  );
}

function StackedView({ branches, onSelect }: { branches: Branch[]; onSelect: (v: Selection) => void }) {
  return (
    <div className="space-y-8">
      {branches.map((b) => (
        <div key={b.id}>
          <BranchLabel branch={b} />
          <div className="grid gap-3 md:grid-cols-2">
            {b.areas.map((a) => (
              <AreaBlock key={a.id} area={a} onSelect={onSelect} />
            ))}
            {b.areas.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
                Esta filial ainda não tem áreas estruturadas no organograma.
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function TreeView({ branches, onSelect }: { branches: Branch[]; onSelect: (v: Selection) => void }) {
  return (
    <div className="space-y-6 rounded-3xl border border-border bg-card p-5">
      {branches.map((b) => (
        <div key={b.id}>
          <BranchLabel branch={b} />
          <ul className="ml-1 space-y-3 border-l border-border pl-5">
            {b.areas.map((a) => (
              <li key={a.id} className="relative">
                <span className="absolute -left-5 top-4 h-px w-5 bg-border" />
                <button
                  onClick={() => onSelect({ kind: "area", data: a })}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2 text-left transition hover:border-accent/40"
                >
                  <span className="text-sm font-medium">{a.name}</span>
                  <span className="text-xs text-muted-foreground">{a.peopleCount} pessoas</span>
                </button>
                <ul className="ml-3 mt-2 space-y-2 border-l border-border pl-5">
                  {a.teams.map((t) => (
                    <li key={t.id} className="relative">
                      <span className="absolute -left-5 top-4 h-px w-5 bg-border" />
                      <button
                        onClick={() => onSelect({ kind: "team", data: t })}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs hover:bg-secondary"
                      >
                        <Users2 className="h-3 w-3" /> {t.name}
                        <span className="text-muted-foreground">· {t.peopleCount}</span>
                      </button>
                      <div className="ml-6 mt-1 flex flex-wrap gap-1.5">
                        {t.members.map((m) => (
                          <PersonChip key={m.id} member={m} team={t} />
                        ))}
                      </div>
                    </li>
                  ))}
                  {a.teams.length === 0 && (
                    <li className="text-xs text-muted-foreground">Sem equipes nesta área.</li>
                  )}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function FlowView({
  orgName,
  branches,
  onSelect,
}: {
  orgName: string;
  branches: Branch[];
  onSelect: (v: Selection) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-3xl border border-border bg-card p-6">
      <div className="min-w-max">
        <div className="flex justify-center">
          <div className="rounded-2xl border border-primary/40 bg-primary/10 px-5 py-3 text-center">
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Organização</div>
            <div className="font-display text-lg">{orgName}</div>
          </div>
        </div>
        <Connector />
        <div className="flex items-start justify-center gap-8">
          {branches.map((b) => (
            <div key={b.id} className="flex flex-col items-center">
              <div className="rounded-2xl border border-border bg-secondary/40 px-4 py-2 text-center">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <Building2 className="h-3.5 w-3.5" /> {b.name}
                </div>
                <div className="text-[11px] text-muted-foreground">{b.peopleCount} pessoas</div>
              </div>
              {b.areas.length > 0 && <Connector />}
              <div className="flex items-start gap-6">
                {b.areas.map((a) => (
                  <div key={a.id} className="flex flex-col items-center">
                    <button
                      onClick={() => onSelect({ kind: "area", data: a })}
                      className="rounded-2xl border border-border bg-background px-4 py-2 text-center transition hover:border-accent/50 hover:shadow-sm"
                    >
                      <div className="text-sm font-medium">{a.name}</div>
                      <div className="text-[11px] text-muted-foreground">{a.teams.length} equipes</div>
                    </button>
                    {a.teams.length > 0 && <Connector />}
                    <div className="flex items-start gap-4">
                      {a.teams.map((t) => (
                        <div key={t.id} className="flex flex-col items-center">
                          <button
                            onClick={() => onSelect({ kind: "team", data: t })}
                            className="rounded-xl border border-border bg-secondary/30 px-3 py-1.5 text-center text-xs font-medium transition hover:border-accent/50"
                          >
                            <span className="flex items-center gap-1.5">
                              <Users2 className="h-3 w-3" /> {t.name}
                            </span>
                            <span className="text-[10px] text-muted-foreground">{t.peopleCount} pessoas</span>
                          </button>
                          {t.members.length > 0 && <Connector short />}
                          <div className="flex max-w-[220px] flex-wrap justify-center gap-1.5">
                            {t.members.map((m) => (
                              <PersonChip key={m.id} member={m} team={t} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Connector({ short }: { short?: boolean }) {
  return <div className={"mx-auto w-px bg-border " + (short ? "h-4" : "h-6")} />;
}

function PersonChip({ member, team }: { member: Member; team: Team }) {
  const linkPeople = useContext(LinkPeople);
  const isLeader = team.leaderMembershipId === member.id || member.role === "leader";
  const cls =
    "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] transition " +
    (isLeader
      ? "border-primary/40 bg-primary/10 text-foreground"
      : "border-border bg-background text-muted-foreground hover:border-accent/50");
  const inner = (
    <>
      {isLeader ? <Crown className="h-3 w-3 text-primary" /> : <UserRound className="h-3 w-3" />}
      <span className="max-w-[120px] truncate">{member.name}</span>
    </>
  );
  return (
    <HoverCard openDelay={120}>
      <HoverCardTrigger asChild>
        {linkPeople ? (
          <Link to="/app/team/$membershipId" params={{ membershipId: member.id }} className={cls}>
            {inner}
          </Link>
        ) : (
          <span className={cls + " cursor-default"}>{inner}</span>
        )}
      </HoverCardTrigger>
      <HoverCardContent className="w-64 text-sm">
        <div className="font-medium">{member.name}</div>
        <div className="text-xs text-muted-foreground">{member.email}</div>
        <div className="mt-2 space-y-1 text-xs">
          <div>
            <span className="text-muted-foreground">Cargo: </span>
            {member.roleTitle ?? "Não informado"}
          </div>
          <div>
            <span className="text-muted-foreground">Equipe: </span>
            {team.name}
          </div>
          <div>
            <span className="text-muted-foreground">Perfil: </span>
            {isLeader ? "Líder da equipe" : "Liderado"}
          </div>
        </div>
        {linkPeople && <div className="mt-2 text-[11px] text-primary">Clique para abrir o perfil e o processo dessa pessoa</div>}
      </HoverCardContent>
    </HoverCard>
  );
}

function BranchLabel({ branch }: { branch: Branch }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground">
      <Building2 className="h-3.5 w-3.5" /> {branch.name}
      {branch.city && <span className="text-muted-foreground/70">· {branch.city}</span>}
      <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-[10px]">{branch.peopleCount} pessoas</span>
    </div>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl">{value}</div>
    </div>
  );
}

function AreaBlock({ area, onSelect }: { area: Area; onSelect: (v: Selection) => void }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 transition hover:border-accent/30 hover:shadow-sm">
      <button
        onClick={() => onSelect({ kind: "area", data: area })}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div>
          <div className="text-sm font-medium">{area.name}</div>
          <div className="text-xs text-muted-foreground">{area.mission ?? "Sem missão definida"}</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            <span className="rounded-full bg-secondary px-2 py-0.5">{area.peopleCount} pessoas</span>
            <span className="rounded-full bg-secondary px-2 py-0.5">{area.teams.length} equipes</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-primary">
          Ver área <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </div>
      </button>
      {area.teams.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-border pt-3">
          {area.teams.map((t) => (
            <div key={t.id}>
              <button
                onClick={() => onSelect({ kind: "team", data: t })}
                className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-xs hover:bg-secondary"
              >
                <span className="flex items-center gap-2">
                  <Users2 className="h-3 w-3" /> {t.name}
                </span>
                <span className="flex items-center gap-2 text-muted-foreground">
                  {t.peopleCount}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
              <div className="ml-4 flex flex-wrap gap-1.5 pb-1">
                {t.members.map((m) => (
                  <PersonChip key={m.id} member={m} team={t} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AreaPanel({ area }: { area: Area }) {
  const leaders = useMemo(
    () => area.teams.flatMap((t) => t.members.filter((m) => t.leaderMembershipId === m.id || m.role === "leader")),
    [area],
  );
  return (
    <div className="mt-4 space-y-4 text-sm">
      <div className="rounded-2xl border border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
        Esta área reúne {plural(area.peopleCount, "pessoa distribuída", "pessoas distribuídas")} em {plural(area.teams.length, "equipe", "equipes")}.
      </div>
      <Row label="Missão" value={area.mission ?? "—"} />
      <Row label="Objetivo" value={area.objective ?? "—"} />
      <div>
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">KPIs</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {area.kpis.length ? (
            area.kpis.map((k) => (
              <span key={k} className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                {k}
              </span>
            ))
          ) : (
            <span className="text-muted-foreground">Nenhum</span>
          )}
        </div>
      </div>
      <div>
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Líderes na área</div>
        <div className="mt-1 space-y-0.5">
          {leaders.length ? (
            leaders.map((l) => (
              <div key={l.id} className="text-sm">
                {l.name} <span className="text-xs text-muted-foreground">{l.roleTitle ?? ""}</span>
              </div>
            ))
          ) : (
            <span className="text-muted-foreground">Nenhum líder vinculado</span>
          )}
        </div>
      </div>
    </div>
  );
}

function TeamPanel({ team }: { team: Team }) {
  const linkPeople = useContext(LinkPeople);
  return (
    <div className="mt-4 space-y-4 text-sm">
      <div className="rounded-2xl border border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
        Este time tem {plural(team.members.length, "pessoa", "pessoas")}.{linkPeople ? " Clique em alguém abaixo para abrir o detalhe do liderado." : ""}
      </div>
      <Row label="Missão" value={team.mission ?? "—"} />
      <Row label="Objetivos" value={team.objectives ?? "—"} />
      <div>
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
          Membros ({team.members.length})
        </div>
        <ul className="mt-2 space-y-1">
          {team.members.map((m) => (
            <li key={m.id}>
              <PersonRow membershipId={m.id} link={linkPeople}>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-medium text-foreground">
                    {(team.leaderMembershipId === m.id || m.role === "leader") && (
                      <Crown className="h-3 w-3 text-primary" />
                    )}
                    {m.name}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {m.roleTitle ? `${m.roleTitle} · ` : ""}
                    {m.email}
                  </div>
                </div>
                <div className="ml-3 flex shrink-0 items-center gap-2">
                  <span className="text-xs text-muted-foreground">{m.role}</span>
                  {linkPeople && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                </div>
              </PersonRow>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-0.5">{value}</div>
    </div>
  );
}

function PersonRow({ membershipId, link, children }: { membershipId: string; link: boolean; children: ReactNode }) {
  const cls = "flex items-center justify-between rounded-xl px-3 py-2 transition hover:bg-secondary";
  return link ? (
    <Link to="/app/team/$membershipId" params={{ membershipId }} className={cls}>
      {children}
    </Link>
  ) : (
    <div className={cls}>{children}</div>
  );
}
