import { ToolError } from "./params.js";
import { ACEITE, ANDAMENTO, FAROL, clip, day, namesOf, page, pct, type Tool, type ToolContext } from "./tool.js";

/**
 * Ferramentas da empresa (dono/RH): uso, metas, rituais e delegações.
 * Nunca devolvem conteúdo de feedback, PDI ou 1:1, testes de perfil, pulsos
 * nem casos de NR-1: de feedback, PDI e 1:1, só a contagem de uso.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

const company = (ctx: ToolContext) => `/companies/${ctx.orgId}`;

async function results(ctx: ToolContext, cicloId?: string): Promise<{ cycles: any[]; result: any }> {
  return ctx.app("GET", `${company(ctx)}/results${cicloId ? `?cycleId=${cicloId}` : ""}`);
}

const viewAssignment = (a: any) => ({
  meta_do_lider_id: a.id,
  lider: a.leaderName,
  time: a.teamName,
  unidade: a.unit,
  base: a.baseline,
  alvo: a.target,
  atual: a.current,
  progresso_pct: pct(a.progress),
  farol: FAROL[a.farol] ?? a.farol,
  previsao_do_alvo_pct: pct(a.forecast),
  aceite: ACEITE[a.status] ?? a.status,
  questionamento: a.status === "questioned" ? clip(a.leaderNote, 300) : null,
  sem_atualizacao: a.stale,
  dias_desde_atualizacao: a.daysSinceUpdate,
  ultimo_checkin: a.lastCheckin
    ? {
        data: day(a.lastCheckin.createdAt),
        confianca: a.lastCheckin.confidence,
        pediu_ajuda: a.lastCheckin.needHelp,
        avancos: clip(a.lastCheckin.progressNote, 300),
        travas: clip(a.lastCheckin.blockers, 300),
        comentario_da_empresa: clip(a.lastCheckin.companyComment, 300),
      }
    : null,
});

export const companyTools: Tool[] = [
  {
    name: "panorama_da_empresa",
    title: "Panorama da empresa",
    description:
      "Visão geral: pessoas, uso do sistema, práticas de liderança nos últimos 30 dias e andamento do ciclo de metas. Bom ponto de partida.",
    params: {},
    async run(_a, ctx) {
      const [d, u] = await Promise.all([ctx.app("GET", `${company(ctx)}/dashboard`), ctx.app("GET", `${company(ctx)}/usage`)]);
      return {
        pessoas_ativas: u.summary.total,
        lideres: u.summary.leaders,
        lideres_ativos_7_dias: u.summary.leadersActive7d,
        nunca_acessaram: u.summary.neverAccessed,
        saidas_12_meses: d.turnover12m,
        praticas_dos_lideres_30_dias: {
          um_a_um: u.leadership30d.oneOnOnes,
          feedbacks: u.leadership30d.feedbacks,
          pdis: u.leadership30d.pdis,
          lideres_sem_nenhuma: u.leadership30d.leadersWithoutRituals,
        },
        uso_por_area: (u.byArea as any[]).map((a) => ({ area: a.area, pessoas: a.total, ativas_7_dias: a.active7d })),
        ciclo: d.cycle
          ? {
              nome: d.cycle.name,
              inicio: day(d.cycle.startAt),
              fim: day(d.cycle.endAt),
              tempo_decorrido_pct: pct(d.cycle.elapsed),
              metas: d.cycle.goals,
              progresso_medio_pct: pct(d.cycle.avgProgress),
            }
          : null,
      };
    },
  },
  {
    name: "uso_dos_lideres",
    title: "Uso por líder",
    description:
      "Quem está usando o sistema: último acesso e quantos 1:1, feedbacks e PDIs cada líder criou em 30 dias. Só contagens, sem conteúdo.",
    params: {
      sem_acesso_ha_dias: { kind: "int", min: 1, max: 365, about: "Só quem está sem acessar há este número de dias ou mais, ou nunca acessou" },
    },
    async run(a, ctx) {
      const u = await ctx.app("GET", `${company(ctx)}/usage`);
      const rows = (u.people as any[]).filter(
        (p) => p.role === "leader" && (a.sem_acesso_ha_dias == null || p.daysInactive == null || p.daysInactive >= a.sem_acesso_ha_dias),
      );
      return page(
        rows.map((p) => ({
          lider_id: p.userId,
          nome: p.fullName ?? p.email,
          area: p.area,
          time: p.team,
          ultimo_acesso: day(p.lastSeenAt),
          dias_sem_acessar: p.daysInactive,
          um_a_um_30_dias: p.activity30d.oneOnOnes,
          feedbacks_30_dias: p.activity30d.feedbacks,
          pdis_30_dias: p.activity30d.pdis,
        })),
        100,
      );
    },
  },
  {
    name: "metas_da_empresa",
    title: "Metas da empresa",
    description:
      "Metas corporativas do ciclo com o desdobramento por líder, farol, previsão, último check-in e ranking de entrega. Sem ciclo_id, usa o ciclo atual.",
    params: {
      ciclo_id: { kind: "id", about: "Outro ciclo, com id vindo desta mesma ferramenta" },
      farol: { kind: "enum", options: Object.values(FAROL), about: "Só os desdobramentos com este farol" },
    },
    async run(a, ctx) {
      const { cycles, result } = await results(ctx, a.ciclo_id);
      const all = ((result?.goals ?? []) as any[]).flatMap((g) => g.assignments as any[]);
      // Empresa grande: só o essencial de cada um. O filtro de farol traz o detalhe.
      const short = !a.farol && all.length > 60;
      const view = (x: any) => {
        const v = viewAssignment(x);
        return short ? { meta_do_lider_id: v.meta_do_lider_id, lider: v.lider, progresso_pct: v.progresso_pct, farol: v.farol, pediu_ajuda: !!v.ultimo_checkin?.pediu_ajuda } : v;
      };
      return {
        ...(short ? { aviso: "Lista resumida. Para ver check-ins e previsões, peça com o filtro farol." } : {}),
        ciclos: cycles.slice(0, 12).map((c) => ({ ciclo_id: c.id, nome: c.name, inicio: day(c.startAt), fim: day(c.endAt) })),
        metas: ((result?.goals ?? []) as any[]).map((g) => ({
          titulo: g.title,
          unidade: g.unit,
          alvo: g.targetValue,
          atual: g.currentValue,
          progresso_pct: pct(g.progress),
          por_lider: (g.assignments as any[]).map(view).filter((x) => !a.farol || x.farol === a.farol),
        })),
        ranking: ((result?.ranking ?? []) as any[]).map((l) => ({
          lider: l.name,
          nota: l.score,
          metas: l.assignments,
          progresso_medio_pct: pct(l.avgProgress),
          no_vermelho: l.red,
          sem_atualizacao: l.stale,
        })),
      };
    },
  },
  {
    name: "rituais_da_empresa",
    title: "Cumprimento dos rituais",
    description: "Quanto os líderes cumprem os rituais que a empresa pede, por ritual, por área e por líder.",
    params: { semanas: { kind: "enum", options: ["4", "8", "12"], about: "Janela em semanas. Padrão: 4" } },
    async run(a, ctx) {
      const r = await ctx.app("GET", `/organization/${ctx.orgId}/ritual-policies/compliance?weeks=${a.semanas ?? 4}`);
      const byLeader = (r.leaders as any[])
        .map((l) => ({ lider: l.name, area: l.area, pessoas_no_time: l.teamSize, cumprimento_pct: l.pct, rituais_nao_feitos: l.missing }))
        .sort((x, y) => (x.cumprimento_pct ?? 101) - (y.cumprimento_pct ?? 101));
      return {
        semanas: r.weeks,
        cumprimento_pct: r.summary.pct,
        lideres_em_dia: r.summary.onTrack,
        lideres_abaixo: r.summary.behind,
        por_ritual: (r.byPolicy as any[]).map((p) => ({ nome: p.name, cadencia: p.cadence, cumprimento_pct: p.pct, feitos: p.done, esperados: p.expected })),
        por_area: (r.byArea as any[]).map((x) => ({ area: x.area, lideres: x.leaders, cumprimento_pct: x.pct })),
        por_lider: page(byLeader, 60),
      };
    },
  },
  {
    name: "delegacoes_da_empresa",
    title: "Delegações por líder",
    description: "Quantas delegações cada líder tem em aberto, atrasadas e travadas, e a lista das mais atrasadas.",
    params: { lider_id: { kind: "id", about: "Só as deste líder, com id vindo de uso_dos_lideres" } },
    async run(a, ctx) {
      const all: any[] = await ctx.app("GET", `/organization/${ctx.orgId}/delegations`);
      const now = Date.now();
      const owner = (d: any): string | null => d.delegatorId ?? d.createdBy;
      const late = (d: any) => !!d.dueAt && new Date(d.dueAt).getTime() < now;
      const open = all.filter((d) => !["done", "canceled"].includes(d.status) && (!a.lider_id || owner(d) === a.lider_id));
      const names = await namesOf(open.flatMap((d) => [owner(d), d.assigneeId]));
      const name = (id: string | null) => (id ? (names.get(id) ?? null) : null);
      const by = new Map<string, { lider: string; abertas: number; atrasadas: number; travadas: number; sem_prazo: number }>();
      for (const d of open) {
        const key = owner(d) ?? "";
        const row = by.get(key) ?? { lider: name(owner(d)) ?? "Sem líder", abertas: 0, atrasadas: 0, travadas: 0, sem_prazo: 0 };
        row.abertas++;
        if (late(d)) row.atrasadas++;
        if (d.status === "blocked") row.travadas++;
        if (!d.dueAt) row.sem_prazo++;
        by.set(key, row);
      }
      const oldest = open.filter(late).sort((x, y) => +new Date(x.dueAt) - +new Date(y.dueAt));
      return {
        por_lider: page(
          [...by.values()].sort((x, y) => y.atrasadas - x.atrasadas),
          60,
        ),
        mais_atrasadas: page(
          oldest.map((d) => ({
            titulo: d.title,
            lider: name(owner(d)),
            responsavel: name(d.assigneeId),
            prazo: day(d.dueAt),
            andamento: ANDAMENTO[d.status] ?? d.status,
          })),
          30,
        ),
      };
    },
  },

  // ---------------- Alteram dados ----------------
  {
    name: "cobrar_checkin",
    title: "Cobrar check-in de meta",
    description: "Manda ao líder um lembrete para aceitar ou atualizar uma meta. Mostre o texto antes de enviar.",
    write: true,
    params: {
      meta_do_lider_id: { kind: "id", required: true, about: "Id vindo de metas_da_empresa" },
      mensagem: { kind: "text", max: 500, about: "Texto do lembrete. Sem ele, vai um texto padrão" },
    },
    async run(a, ctx) {
      await ctx.app("POST", `${company(ctx)}/results/assignments/${a.meta_do_lider_id}/remind`, a.mensagem ? { message: a.mensagem } : {});
      return { lembrete_enviado: true };
    },
  },
  {
    name: "comentar_checkin",
    title: "Comentar check-in",
    description:
      "Escreve o comentário da empresa no último check-in de um líder no ciclo e avisa o líder. Cada check-in tem um só comentário: se já houver um, só troque com substituir=true e o ok da pessoa.",
    write: true,
    params: {
      meta_do_lider_id: { kind: "id", required: true, about: "Id vindo de metas_da_empresa" },
      comentario: { kind: "text", max: 2000, required: true, about: "Texto do comentário" },
      ciclo_id: { kind: "id", about: "Ciclo da meta, se não for o atual" },
      substituir: { kind: "bool", about: "Trocar um comentário já feito" },
    },
    async run(a, ctx) {
      const { result } = await results(ctx, a.ciclo_id);
      const target = ((result?.goals ?? []) as any[]).flatMap((g) => g.assignments as any[]).find((x) => x.id === a.meta_do_lider_id);
      if (!target) throw new ToolError("Meta não encontrada neste ciclo. Use metas_da_empresa para ver os ids.");
      const last = target.lastCheckin;
      if (!last) throw new ToolError("Esse líder ainda não fez check-in nesta meta.");
      if (last.companyComment && !a.substituir) {
        throw new ToolError(`Esse check-in já tem comentário: “${clip(last.companyComment, 300)}”. Para trocar, use substituir=true.`);
      }
      await ctx.app("POST", `${company(ctx)}/results/checkins/${last.id}/comment`, { comment: a.comentario });
      return { comentado: { lider: target.leaderName } };
    },
  },
];
