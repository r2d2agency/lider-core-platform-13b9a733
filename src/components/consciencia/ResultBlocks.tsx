import { AlertTriangle, ArrowUpRight, Brain, Compass, Gauge, Lightbulb, MessageCircle, ShieldAlert, Sparkles, Target, Users, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CEREBRAL_INSIGHTS,
  CEREBRAL_ORDER,
  DISC_INSIGHTS,
  RADAR_INSIGHTS,
  RISK_INSIGHTS,
  discComboText,
  radarBand,
  type CerebralMode,
  type DiscFactor,
  type RadarDim,
} from "@/lib/consciencia-insights";
import { SABOTAGEM_PATTERNS, sabotagemBand, sabotagemPattern } from "@/lib/sabotadores";

/**
 * Blocos de resultado do módulo C. Usados na tela de resultado de cada teste
 * e no “Meu relatório de Consciência”.
 */

function List({ items, tone = "default" }: { items: string[]; tone?: "default" | "good" | "warn" }) {
  return (
    <ul className="space-y-1.5">
      {items.map((t) => (
        <li key={t} className="flex gap-2 text-sm leading-snug">
          <span
            className={cn(
              "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
              tone === "good" ? "bg-emerald-500" : tone === "warn" ? "bg-amber-500" : "bg-primary",
            )}
          />
          <span className="text-muted-foreground">{t}</span>
        </li>
      ))}
    </ul>
  );
}

function Box({ title, icon: Icon, children, className }: { title: string; icon: typeof Target; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-border bg-card p-4", className)}>
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
        <Icon className="h-3.5 w-3.5 text-primary" /> {title}
      </div>
      {children}
    </div>
  );
}

function Bar({ label, value, highlight, color = "var(--primary)" }: { label: string; value: number; highlight?: boolean; color?: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-sm">
        <span className={cn(highlight ? "font-semibold" : "text-muted-foreground")}>{label}</span>
        <span className="font-mono text-xs text-muted-foreground">{value}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: color, opacity: highlight ? 1 : 0.55 }} />
      </div>
    </div>
  );
}

// =====================================================================
// DISC
// =====================================================================

export function DiscResult({
  primary,
  secondary,
  ranking,
}: {
  primary: DiscFactor;
  secondary?: DiscFactor | null;
  ranking?: Array<{ factor: DiscFactor; percent: number }> | null;
}) {
  const p = DISC_INSIGHTS[primary];
  const s = secondary ? DISC_INSIGHTS[secondary] : null;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Seu perfil DISC</div>
        <div className="mt-1 font-display text-3xl">
          {primary}
          {secondary ?? ""} · {p.name}
          {s ? ` com ${s.name}` : ""}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.essence}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{discComboText(primary, secondary)}</p>
      </div>

      {ranking && ranking.length > 0 && (
        <Box title="Intensidade de cada estilo" icon={Gauge}>
          <div className="space-y-2.5">
            {ranking.map((r) => (
              <Bar key={r.factor} label={`${r.factor} · ${DISC_INSIGHTS[r.factor].name} — ${DISC_INSIGHTS[r.factor].short}`} value={r.percent} highlight={r.factor === primary || r.factor === secondary} />
            ))}
          </div>
        </Box>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Box title="Suas forças" icon={Sparkles}>
          <List items={p.strengths} tone="good" />
        </Box>
        <Box title="Pontos de atenção" icon={AlertTriangle}>
          <List items={p.attention} tone="warn" />
        </Box>
        <Box title="Como você se comunica" icon={MessageCircle}>
          <p className="text-sm text-muted-foreground">{p.communication}</p>
        </Box>
        <Box title="Como você decide" icon={Compass}>
          <p className="text-sm text-muted-foreground">{p.decision}</p>
        </Box>
        <Box title="Sob pressão" icon={Zap}>
          <p className="text-sm text-muted-foreground">{p.underPressure}</p>
          {s && <p className="mt-2 text-sm text-muted-foreground">Com seu lado {s.name.toLowerCase()}: {s.underPressure.charAt(0).toLowerCase() + s.underPressure.slice(1)}</p>}
        </Box>
        <Box title="Para crescer como líder" icon={ArrowUpRight}>
          <List items={p.growth} />
        </Box>
      </div>

      <Box title="Como liderar cada perfil do seu time" icon={Users}>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(DISC_INSIGHTS) as DiscFactor[]).map((f) => (
            <div key={f} className={cn("rounded-xl border p-3", f === primary ? "border-primary/30 bg-primary/5" : "border-border")}>
              <div className="text-sm font-semibold">
                {f} · {DISC_INSIGHTS[f].name}
                {f === primary && <span className="ml-1.5 text-[11px] font-normal text-primary">(seu estilo)</span>}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{DISC_INSIGHTS[f].howToLead}</p>
            </div>
          ))}
        </div>
      </Box>
    </div>
  );
}

// =====================================================================
// Predominância cerebral
// =====================================================================

export function CerebralResult({ primary, profile }: { primary: CerebralMode; profile?: Partial<Record<CerebralMode, number>> | null }) {
  const c = CEREBRAL_INSIGHTS[primary];
  const ordered = CEREBRAL_ORDER.map((m) => ({ m, v: profile?.[m] ?? 0 })).sort((a, b) => b.v - a.v);
  const second = ordered[1] && ordered[1].v > 0 && ordered[1].m !== primary ? ordered[1] : null;
  const tie = second && ordered[0].v - second.v <= 13;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Sua predominância cerebral</div>
        <div className="mt-1 flex items-center gap-2 font-display text-3xl">
          <span>{c.emoji}</span> {c.name} · {c.tagline}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.essence}</p>
        {second && (
          <p className="mt-2 text-sm text-muted-foreground">
            {tie ? "Quase empatado com" : "Seu segundo modo é"} <b className="text-foreground">{CEREBRAL_INSIGHTS[second.m].name}</b> ({CEREBRAL_INSIGHTS[second.m].tagline.toLowerCase()})
            {tie ? " — você alterna entre os dois conforme a situação." : "."}
          </p>
        )}
      </div>

      {profile && (
        <Box title="Seus quatro modos" icon={Brain}>
          <div className="space-y-2.5">
            {ordered.map(({ m, v }) => (
              <Bar key={m} label={`${CEREBRAL_INSIGHTS[m].emoji} ${CEREBRAL_INSIGHTS[m].name} — ${CEREBRAL_INSIGHTS[m].tagline}`} value={v} highlight={m === primary} />
            ))}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">Todo mundo usa os quatro modos; o resultado mostra para qual você vai primeiro, principalmente sob pressão.</p>
        </Box>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Box title="Forças" icon={Sparkles}>
          <List items={c.strengths} tone="good" />
        </Box>
        <Box title="Riscos" icon={AlertTriangle}>
          <List items={c.risks} tone="warn" />
        </Box>
        <Box title="Sob pressão" icon={Zap}>
          <p className="text-sm text-muted-foreground">{c.underPressure}</p>
        </Box>
        <Box title="No time" icon={Users}>
          <p className="text-sm text-muted-foreground">{c.inTeam}</p>
        </Box>
      </div>
      <Box title="Para desenvolver" icon={ArrowUpRight}>
        <List items={c.develop} />
      </Box>
    </div>
  );
}

// =====================================================================
// Radar de Autogestão (IPM)
// =====================================================================

export function RadarResult({ hard, soft, heart }: { hard: number | null | undefined; soft: number | null | undefined; heart: number | null | undefined }) {
  const vals: Record<RadarDim, number | null> = { hard: hard ?? null, soft: soft ?? null, heart: heart ?? null };
  const filled = (Object.values(vals).filter((v) => v != null) as number[]);
  const ipm = filled.length ? Math.round(filled.reduce((s, v) => s + v, 0) / filled.length) : null;
  const weakest = (Object.keys(vals) as RadarDim[]).filter((k) => vals[k] != null).sort((a, b) => (vals[a] ?? 0) - (vals[b] ?? 0))[0];
  const ipmBand = radarBand(ipm);
  const colors: Record<RadarDim, string> = { hard: "var(--primary)", soft: "var(--accent)", heart: "var(--success)" };
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Radar de Autogestão · IPM</div>
        <div className="mt-1 flex flex-wrap items-baseline gap-3">
          <span className="font-display text-4xl tabular-nums">{ipm ?? "—"}%</span>
          {ipmBand && <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", ipmBand.cls)}>{ipmBand.label}</span>}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          O IPM mede quanto você responde de forma consciente em vez de reagir no automático. Ele passa por três etapas: <b className="text-foreground">perceber</b> o que está
          acontecendo, <b className="text-foreground">regular</b> a reação e <b className="text-foreground">escolher</b> a resposta.
        </p>
        {weakest && (
          <p className="mt-2 text-sm text-muted-foreground">
            Seu ponto de alavanca agora é <b className="text-foreground">{RADAR_INSIGHTS[weakest].name.toLowerCase()}</b> — é a etapa mais baixa e a que mais trava as outras.
          </p>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {(Object.keys(RADAR_INSIGHTS) as RadarDim[]).map((k) => {
          const d = RADAR_INSIGHTS[k];
          const band = radarBand(vals[k]);
          return (
            <div key={k} className={cn("rounded-2xl border bg-card p-4", k === weakest ? "border-primary/40 ring-1 ring-primary/20" : "border-border")}>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{d.subtitle}</div>
              <div className="mt-0.5 font-semibold">{d.name}</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums">{vals[k] ?? "—"}%</span>
                {band && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", band.cls)}>{band.label}</span>}
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                <div className="h-full rounded-full" style={{ width: `${vals[k] ?? 0}%`, background: colors[k] }} />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{d.what}</p>
              {band && <p className="mt-2 text-sm leading-relaxed">{d[band.key]}</p>}
              <div className="mt-3 border-t border-border pt-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground">Pratique</div>
                <List items={d.practices} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">Faixas: abaixo de 40% baixa · 40 a 69% em desenvolvimento · 70% ou mais alta. Refaça o radar a cada 3 meses para ver a evolução.</p>
    </div>
  );
}

// =====================================================================
// Riscos
// =====================================================================

export function RisksResult({ flags }: { flags: string[] }) {
  const known = flags.map((f) => ({ key: f, r: RISK_INSIGHTS[f] }));
  if (known.length === 0)
    return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Nenhum risco marcado.</p>;
  const order = { Alta: 0, "Média": 1, Baixa: 2 } as const;
  known.sort((a, b) => (a.r ? order[a.r.intensity] : 3) - (b.r ? order[b.r.intensity] : 3));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Estes são os padrões que você reconheceu em si quando a pressão sobe. Não são defeitos: são reações automáticas que custam caro ao time quando ninguém está de olho nelas.
      </p>
      {known.map(({ key, r }) =>
        r ? (
          <div key={key} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 text-amber-500" /> {r.label}
              </div>
              <div className="flex gap-1.5 text-[11px]">
                <span className="rounded-full bg-secondary px-2 py-0.5">Origem: {r.origin}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-medium",
                    r.intensity === "Alta" ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : r.intensity === "Média" ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-secondary",
                  )}
                >
                  Intensidade {r.intensity.toLowerCase()}
                </span>
              </div>
            </div>
            <p className="mt-2 text-sm">{r.meaning}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              <b className="text-foreground">Efeito no time:</b> {r.teamImpact}
            </p>
            <div className="mt-3 rounded-xl bg-secondary/40 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                <Lightbulb className="h-3.5 w-3.5 text-primary" /> Como prevenir
              </div>
              <List items={r.prevent} />
            </div>
          </div>
        ) : (
          <div key={key} className="rounded-2xl border border-border bg-card p-4 text-sm font-medium">
            {key}
          </div>
        ),
      )}
    </div>
  );
}

// =====================================================================
// Sabotadores (versão compacta para o relatório)
// =====================================================================

export function SabotagesResult({ top, scores }: { top: string[]; scores?: Record<string, number> | null }) {
  const ranked = SABOTAGEM_PATTERNS.map((p) => ({ id: p.id, v: scores?.[p.id] })).filter((x): x is { id: string; v: number } => typeof x.v === "number").sort((a, b) => b.v - a.v);
  return (
    <div className="space-y-4">
      {ranked.length > 0 && (
        <Box title="Ativação de cada sabotador" icon={Gauge}>
          <div className="space-y-2.5">
            {ranked.map((r) => (
              <Bar key={r.id} label={`${r.id} · ${sabotagemBand(r.v).band}`} value={r.v} highlight={top.includes(r.id)} />
            ))}
          </div>
        </Box>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {top.slice(0, 3).map((id) => {
          const p = sabotagemPattern(id);
          if (!p) return null;
          return (
            <div key={id} className="rounded-2xl border border-border bg-card p-4 text-sm">
              <div className="font-display text-lg">{p.id}</div>
              <p className="mt-1 text-muted-foreground">
                <b className="text-foreground">Mecanismo:</b> {p.mechanism}
              </p>
              <p className="mt-1 text-muted-foreground">
                <b className="text-foreground">Quando regulado:</b> {p.strength}
              </p>
              <p className="mt-1 text-muted-foreground">
                <b className="text-foreground">Quando domina:</b> {p.cost}
              </p>
              <p className="mt-2 italic text-muted-foreground">{p.question}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
