import { ToolError } from "./params.js";
import { ACEITE, ANDAMENTO, ANDAMENTO_IN, FAROL, clip, day, namesOf, page, pct, stamp, type Tool, type ToolContext } from "./tool.js";

/**
 * Ferramentas do líder: só a equipe direta e o que é dele. Quem também é
 * dono/RH enxerga mais nas rotas, por isso tudo aqui é filtrado de novo.
 * Notas privadas do 1:1, humor, testes de perfil e NR-1 ficam de fora.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

type Member = {
  membershipId: string;
  userId: string;
  fullName: string;
  areaName: string | null;
  teamName: string | null;
  profile: { roleTitle: string | null; strengths: string[] | null; developPoints: string[] | null } | null;
  openDelegations: number;
  hasActivePdi: boolean;
};
type Delegation = {
  id: string;
  title: string;
  description: string | null;
  doneCriteria: string | null;
  status: string;
  dueAt: string | null;
  assigneeId: string | null;
  delegatorId: string | null;
  createdBy: string | null;
  updatedAt: string;
};

async function myTeam(ctx: ToolContext): Promise<Member[]> {
  const all: Member[] = await ctx.app("GET", `/organization/${ctx.orgId}/team`);
  return all.filter((m) => m.userId !== ctx.userId);
}
async function teammate(ctx: ToolContext, pessoaId: string) {
  const m = (await myTeam(ctx)).find((x) => x.userId === pessoaId);
  if (!m) throw new ToolError("Essa pessoa não está na sua equipe. Use minha_equipe para ver os ids.");
  return m;
}
async function myDelegations(ctx: ToolContext): Promise<Delegation[]> {
  const all: Delegation[] = await ctx.app("GET", `/organization/${ctx.orgId}/delegations`);
  return all.filter((d) => [d.delegatorId, d.createdBy, d.assigneeId].includes(ctx.userId));
}
async function myDelegation(ctx: ToolContext, id: string) {
  const d = (await myDelegations(ctx)).find((x) => x.id === id);
  if (!d) throw new ToolError("Delegação não encontrada. Use minhas_delegacoes para ver os ids.");
  return d;
}
const isOpen = (d: Delegation) => !["done", "canceled"].includes(d.status);
const isLate = (d: Delegation) => isOpen(d) && !!d.dueAt && new Date(d.dueAt).getTime() < Date.now();

async function viewDelegations(ctx: ToolContext, rows: Delegation[]) {
  const names = await namesOf(rows.flatMap((d) => [d.assigneeId, d.delegatorId]));
  return rows.map((d) => ({
    id: d.id,
    titulo: d.title,
    descricao: clip(d.description, 300),
    criterio_de_pronto: clip(d.doneCriteria, 300),
    andamento: ANDAMENTO[d.status] ?? d.status,
    prazo: day(d.dueAt),
    atrasada: isLate(d),
    responsavel: d.assigneeId ? (names.get(d.assigneeId) ?? null) : null,
    delegada_por: d.delegatorId === ctx.userId ? "você" : d.delegatorId ? (names.get(d.delegatorId) ?? null) : null,
    ultima_mudanca: day(d.updatedAt),
  }));
}

type Session = {
  id: string;
  subjectUserId: string | null;
  scheduledAt: string;
  durationMin: number;
  status: string;
  summary: string | null;
  items: Array<{ kind: string; content: string; done: boolean; dueAt: string | null }>;
};
const SESSION: Record<string, string> = { scheduled: "agendado", in_progress: "em andamento", done: "realizado", canceled: "cancelado" };
const viewSession = (s: Session, names: Map<string, string>) => ({
  id: s.id,
  pessoa: s.subjectUserId ? (names.get(s.subjectUserId) ?? null) : null,
  quando: stamp(s.scheduledAt),
  duracao_min: s.durationMin,
  situacao: SESSION[s.status] ?? s.status,
  resumo: clip(s.summary),
  pauta: s.items.filter((i) => i.kind !== "action").map((i) => clip(i.content, 300)),
  acoes_combinadas: s.items.filter((i) => i.kind === "action").map((i) => ({ acao: clip(i.content, 300), feita: i.done, prazo: day(i.dueAt) })),
});

type Feedback = {
  type: string;
  subjectUserId: string | null;
  subjectLabel: string | null;
  fact: string;
  impact: string;
  expectation: string;
  agreement: string | null;
  status: string;
  followUpAt: string | null;
  createdAt: string;
};
const viewFeedback = (f: Feedback, names: Map<string, string>) => ({
  pessoa: f.subjectUserId ? (names.get(f.subjectUserId) ?? null) : f.subjectLabel,
  tipo: f.type,
  data: day(f.createdAt),
  fato: clip(f.fact),
  impacto: clip(f.impact),
  expectativa: clip(f.expectation),
  combinado: clip(f.agreement),
  situacao: f.status.replace(/_/g, " "),
  acompanhar_em: day(f.followUpAt),
});

const PESSOA = { kind: "id", about: "Id da pessoa, vindo de minha_equipe" } as const;
const DELEGACAO = { kind: "id", required: true, about: "Id vindo de minhas_delegacoes" } as const;

export const leaderTools: Tool[] = [
  {
    name: "meu_dia",
    title: "Meu dia",
    description: "O que pede atenção do líder hoje: atrasos, 1:1 e rituais do dia e os alertas da tela inicial. Bom ponto de partida.",
    params: {},
    async run(_a, ctx) {
      const [today, attention, team, rows] = await Promise.all([
        ctx.app("GET", `/organization/${ctx.orgId}/dashboard/today`),
        ctx.app("GET", `/me/home/attention?orgId=${ctx.orgId}`),
        myTeam(ctx),
        myDelegations(ctx),
      ]);
      const late = rows.filter(isLate);
      return {
        pessoas_na_equipe: team.length,
        delegacoes_atrasadas: page(await viewDelegations(ctx, late.slice(0, 15)), 15),
        // Sinais (humor, pulso) e NR-1 não saem por aqui.
        agenda: (today.items as any[])
          .filter((i) => i.type === "one_on_one" || i.type === "ritual_today")
          .map((i) => ({ o_que: i.title, detalhe: i.subtitle })),
        alertas: (attention.items as any[])
          .filter((i) => i.kind !== "nr1" && i.kind !== "onboarding")
          .map((i) => ({
          o_que: i.title,
          motivo: i.reason,
          urgencia: { high: "alta", medium: "média", low: "baixa" }[i.severity as string] ?? i.severity,
        })),
      };
    },
  },
  {
    name: "minha_equipe",
    title: "Minha equipe",
    description: "Lista as pessoas da equipe direta, com o id usado nas outras ferramentas, cargo, delegações abertas e se há PDI ativo.",
    params: {},
    async run(_a, ctx) {
      return page(
        (await myTeam(ctx)).map((m) => ({
          pessoa_id: m.userId,
          nome: m.fullName,
          cargo: m.profile?.roleTitle ?? null,
          area: m.areaName,
          time: m.teamName,
          delegacoes_abertas: m.openDelegations,
          tem_pdi_ativo: m.hasActivePdi,
        })),
        100,
      );
    },
  },
  {
    name: "ver_pessoa",
    title: "Ver uma pessoa da equipe",
    description:
      "Reúne o que o líder precisa para preparar uma conversa com alguém da equipe: pontos fortes e a desenvolver, delegações, PDI, últimos 1:1 e os feedbacks que o próprio líder registrou.",
    params: { pessoa_id: { ...PESSOA, required: true } },
    async run(a, ctx) {
      const m = await teammate(ctx, a.pessoa_id);
      const org = `/organization/${ctx.orgId}`;
      const [pdi, sessions, feedbacks, delegations] = await Promise.all([
        ctx.app("GET", `${org}/team/${m.membershipId}/pdi`),
        ctx.app("GET", `${org}/one-on-ones?subjectUserId=${m.userId}`) as Promise<Session[]>,
        ctx.app("GET", `${org}/feedbacks?subjectUserId=${m.userId}`) as Promise<Feedback[]>,
        myDelegations(ctx),
      ]);
      const names = new Map([[m.userId, m.fullName]]);
      const current = pdi.canSee ? pdi.current : null;
      return {
        nome: m.fullName,
        cargo: m.profile?.roleTitle ?? null,
        area: m.areaName,
        pontos_fortes: m.profile?.strengths ?? [],
        pontos_a_desenvolver: m.profile?.developPoints ?? [],
        delegacoes_abertas: await viewDelegations(ctx, delegations.filter((d) => d.assigneeId === m.userId && isOpen(d)).slice(0, 20)),
        pdi: current
          ? {
              titulo: current.title,
              foco: clip(current.focus),
              revisar_em: day(current.reviewAt),
              metas: (current.goals as any[]).map((g) => ({
                titulo: g.title,
                acao: clip(g.action, 300),
                prazo: day(g.dueAt),
                andamento_pct: g.progress,
                atrasada: g.late,
              })),
            }
          : null,
        ultimos_1a1: sessions.slice(0, 5).map((s) => viewSession(s, names)),
        feedbacks_que_voce_deu: feedbacks.slice(0, 5).map((f) => viewFeedback(f, names)),
      };
    },
  },
  {
    name: "minhas_delegacoes",
    title: "Minhas delegações",
    description: "Delegações feitas pelo líder ou atribuídas a ele. Sem filtro, traz as que estão em aberto.",
    params: {
      situacao: { kind: "enum", options: ["abertas", "atrasadas", "concluidas", "todas"], about: "Quais trazer. Padrão: abertas" },
      pessoa_id: { ...PESSOA, about: "Só as desta pessoa" },
    },
    async run(a, ctx) {
      const keep: Record<string, (d: Delegation) => boolean> = {
        abertas: isOpen,
        atrasadas: isLate,
        concluidas: (d) => d.status === "done",
        todas: () => true,
      };
      const rows = (await myDelegations(ctx)).filter((d) => (!a.pessoa_id || d.assigneeId === a.pessoa_id) && keep[a.situacao ?? "abertas"](d));
      const shown = page(rows);
      return { ...shown, itens: await viewDelegations(ctx, shown.itens) };
    },
  },
  {
    name: "meus_1a1",
    title: "Meus 1:1",
    description: "Conversas 1:1 que o líder conduz, com pauta, resumo e ações combinadas. As notas privadas não são enviadas.",
    params: {
      quais: { kind: "enum", options: ["proximos", "realizados"], about: "Padrão: proximos" },
      pessoa_id: { ...PESSOA, about: "Só com esta pessoa" },
    },
    async run(a, ctx) {
      const all: Session[] = await ctx.app("GET", `/organization/${ctx.orgId}/one-on-ones${a.pessoa_id ? `?subjectUserId=${a.pessoa_id}` : ""}`);
      const rows =
        a.quais === "realizados"
          ? all.filter((s) => s.status === "done")
          : all.filter((s) => s.status === "scheduled" || s.status === "in_progress").reverse();
      const names = await namesOf(rows.map((s) => s.subjectUserId));
      return page(rows.map((s) => viewSession(s, names)), 20);
    },
  },
  {
    name: "meus_feedbacks",
    title: "Feedbacks que registrei",
    description: "Feedbacks escritos pelo próprio líder. Use para lembrar o que foi combinado.",
    params: { pessoa_id: { ...PESSOA, about: "Só os desta pessoa" } },
    async run(a, ctx) {
      const rows: Feedback[] = await ctx.app("GET", `/organization/${ctx.orgId}/feedbacks${a.pessoa_id ? `?subjectUserId=${a.pessoa_id}` : ""}`);
      const names = await namesOf(rows.map((f) => f.subjectUserId));
      return page(rows.map((f) => viewFeedback(f, names)), 30);
    },
  },
  {
    name: "minhas_metas",
    title: "Minhas metas",
    description: "Metas que o líder recebeu da empresa (com farol, previsão e últimos check-ins) e as metas do time nos ciclos abertos.",
    params: {},
    async run(_a, ctx) {
      const [received, cycles] = (await Promise.all([
        ctx.app("GET", `/organization/${ctx.orgId}/my-results`),
        ctx.app("GET", `/organization/${ctx.orgId}/cycles`),
      ])) as [any[], any[]];
      return {
        recebidas_da_empresa: received
          .filter((g) => g.cycle.status !== "closed")
          .map((g) => ({
            meta_id: g.id,
            titulo: g.title ?? g.corporateGoalTitle,
            ciclo: g.cycle.name,
            unidade: g.unit,
            base: g.baseline,
            alvo: g.target,
            atual: g.current,
            progresso_pct: pct(g.progress),
            farol: FAROL[g.farol] ?? g.farol,
            previsao_do_alvo_pct: pct(g.forecast),
            aceite: ACEITE[g.status] ?? g.status,
            ultimo_checkin: day(g.lastCheckinAt),
            checkins: (g.checkins as any[]).slice(0, 3).map((c) => ({
              data: day(c.createdAt),
              valor: c.value,
              confianca: c.confidence,
              avancos: clip(c.progressNote, 300),
              travas: clip(c.blockers, 300),
              comentario_da_empresa: clip(c.companyComment, 300),
            })),
          })),
        do_time: cycles
          .filter((c) => c.status !== "closed")
          .flatMap((c) =>
            (c.goals as any[])
              .filter((g) => [g.createdBy, g.ownerUserId].includes(ctx.userId))
              .map((g) => ({ titulo: g.title, ciclo: c.name, unidade: g.unit, alvo: g.targetValue, atual: g.currentValue, prazo: day(g.dueAt) })),
          ),
      };
    },
  },
  {
    name: "meus_rituais",
    title: "Rituais que a empresa pede",
    description: "Rituais de liderança que a empresa pede ao líder e quanto ele cumpriu nas últimas 4 semanas.",
    params: {},
    async run(_a, ctx) {
      const r = await ctx.app("GET", `/organization/${ctx.orgId}/ritual-policies/mine`);
      return {
        cumprimento_pct: r.pct,
        rituais: (r.items as any[]).map((i) => ({
          nome: i.name,
          cadencia: i.cadence,
          por_pessoa: i.perMember,
          esperados: i.expected,
          feitos: i.done,
          perdidos: i.missed,
          cumprimento_pct: i.pct,
        })),
      };
    },
  },

  // ---------------- Alteram dados ----------------
  {
    name: "criar_delegacao",
    title: "Criar delegação",
    description: "Cria uma delegação e avisa o responsável. Confirme título, responsável e prazo com o líder antes.",
    write: true,
    params: {
      titulo: { kind: "text", max: 200, required: true, about: "O que precisa ser feito" },
      pessoa_id: { ...PESSOA, about: "Responsável, da equipe do líder" },
      prazo: { kind: "date", about: "Prazo" },
      descricao: { kind: "text", max: 4000, about: "Contexto" },
      criterio_de_pronto: { kind: "text", max: 2000, about: "Como saber que ficou pronto" },
      prioridade: { kind: "enum", options: ["baixa", "media", "alta", "critica"], about: "Padrão: media" },
    },
    async run(a, ctx) {
      if (a.pessoa_id && a.pessoa_id !== ctx.userId) await teammate(ctx, a.pessoa_id);
      const d: Delegation = await ctx.app("POST", `/organization/${ctx.orgId}/delegations`, {
        title: a.titulo,
        assigneeId: a.pessoa_id ?? null,
        dueAt: a.prazo ?? null,
        description: a.descricao ?? null,
        doneCriteria: a.criterio_de_pronto ?? null,
        priority: { baixa: "low", media: "medium", alta: "high", critica: "critical" }[(a.prioridade ?? "media") as string],
      });
      return { criada: (await viewDelegations(ctx, [d]))[0] };
    },
  },
  {
    name: "atualizar_delegacao",
    title: "Atualizar delegação",
    description: "Muda andamento, título, prazo ou responsável de uma delegação do líder. Informe só o que muda.",
    write: true,
    params: {
      delegacao_id: DELEGACAO,
      andamento: { kind: "enum", options: Object.keys(ANDAMENTO_IN), about: "Novo andamento" },
      titulo: { kind: "text", max: 200, about: "Novo título" },
      prazo: { kind: "date", about: "Novo prazo" },
      pessoa_id: { ...PESSOA, about: "Novo responsável, da equipe do líder" },
    },
    async run(a, ctx) {
      await myDelegation(ctx, a.delegacao_id);
      if (a.pessoa_id && a.pessoa_id !== ctx.userId) await teammate(ctx, a.pessoa_id);
      const change = {
        ...(a.andamento ? { status: ANDAMENTO_IN[a.andamento] } : {}),
        ...(a.titulo ? { title: a.titulo } : {}),
        ...(a.prazo ? { dueAt: a.prazo } : {}),
        ...(a.pessoa_id ? { assigneeId: a.pessoa_id } : {}),
      };
      if (!Object.keys(change).length) throw new ToolError("Diga o que deve mudar.");
      const d: Delegation = await ctx.app("PATCH", `/organization/${ctx.orgId}/delegations/${a.delegacao_id}`, change);
      return { atualizada: (await viewDelegations(ctx, [d]))[0] };
    },
  },
  {
    name: "comentar_delegacao",
    title: "Comentar delegação",
    description: "Registra um comentário numa delegação do líder.",
    write: true,
    params: {
      delegacao_id: DELEGACAO,
      comentario: { kind: "text", max: 4000, required: true, about: "Texto do comentário" },
    },
    async run(a, ctx) {
      const d = await myDelegation(ctx, a.delegacao_id);
      await ctx.app("POST", `/organization/${ctx.orgId}/delegations/${d.id}/comments`, { body: a.comentario });
      return { comentado: d.title };
    },
  },
  {
    name: "cobrar_delegacao",
    title: "Cobrar delegação",
    description: "Manda um lembrete ao responsável por uma delegação. Mostre o texto ao líder antes de enviar.",
    write: true,
    params: {
      delegacao_id: DELEGACAO,
      mensagem: { kind: "text", max: 500, about: "Texto do lembrete. Sem ele, vai um texto padrão" },
    },
    async run(a, ctx) {
      const d = await myDelegation(ctx, a.delegacao_id);
      await ctx.app("POST", `/organization/${ctx.orgId}/delegations/${d.id}/nudge`, a.mensagem ? { message: a.mensagem } : {});
      return { lembrete_enviado: d.title };
    },
  },
  {
    name: "agendar_1a1",
    title: "Agendar 1:1",
    description: "Marca um 1:1 com alguém da equipe, com a pauta padrão, e avisa a pessoa.",
    write: true,
    params: {
      pessoa_id: { ...PESSOA, required: true },
      quando: { kind: "datetime", required: true, about: "Data e hora" },
      duracao_min: { kind: "int", min: 5, max: 240, about: "Duração em minutos. Padrão: 30" },
    },
    async run(a, ctx) {
      const m = await teammate(ctx, a.pessoa_id);
      const s: Session = await ctx.app("POST", `/organization/${ctx.orgId}/one-on-ones`, {
        subjectUserId: m.userId,
        scheduledAt: a.quando,
        durationMin: a.duracao_min ?? 30,
      });
      return { agendado: viewSession(s, new Map([[m.userId, m.fullName]])) };
    },
  },
  {
    name: "registrar_feedback",
    title: "Registrar feedback",
    description:
      "Registra um feedback para alguém da equipe. A pessoa recebe na hora um aviso com o começo do fato: mostre o texto completo ao líder e só registre depois do ok.",
    write: true,
    params: {
      pessoa_id: { ...PESSOA, required: true },
      tipo: { kind: "enum", options: ["positivo", "reconhecimento", "alinhamento", "corretivo"], required: true, about: "Tipo do feedback" },
      fato: { kind: "text", min: 3, required: true, about: "O que aconteceu, sem julgamento. A pessoa vê no aviso" },
      impacto: { kind: "text", min: 3, required: true, about: "Que efeito teve" },
      expectativa: { kind: "text", min: 3, required: true, about: "O que se espera daqui para frente" },
      combinado: { kind: "text", about: "O que ficou combinado" },
      acompanhar_em: { kind: "date", about: "Quando retomar" },
    },
    async run(a, ctx) {
      const m = await teammate(ctx, a.pessoa_id);
      const f: Feedback = await ctx.app("POST", `/organization/${ctx.orgId}/feedbacks`, {
        type: a.tipo,
        subjectUserId: m.userId,
        fact: a.fato,
        impact: a.impacto,
        expectation: a.expectativa,
        agreement: a.combinado ?? null,
        followUpAt: a.acompanhar_em ?? null,
      });
      return { registrado: viewFeedback(f, new Map([[m.userId, m.fullName]])) };
    },
  },
  {
    name: "fazer_checkin_meta",
    title: "Fazer check-in de meta",
    description:
      "Registra o valor atual de uma meta recebida da empresa. A empresa vê o check-in e é avisada se a meta estiver no vermelho ou se o líder pedir ajuda. Confirme os números antes.",
    write: true,
    params: {
      meta_id: { kind: "id", required: true, about: "Id vindo de minhas_metas" },
      valor_atual: { kind: "number", required: true, about: "Valor acumulado até agora, na unidade da meta" },
      confianca: { kind: "int", min: 1, max: 5, required: true, about: "Confiança em bater a meta, de 1 a 5, dita pelo líder" },
      avancos: { kind: "text", max: 3000, about: "O que avançou" },
      travas: { kind: "text", max: 3000, about: "O que está travando" },
      pede_ajuda: { kind: "bool", about: "O líder quer ajuda da empresa" },
    },
    async run(a, ctx) {
      await ctx.app("POST", `/organization/${ctx.orgId}/my-results/${a.meta_id}/checkins`, {
        value: a.valor_atual,
        confidence: a.confianca,
        progressNote: a.avancos,
        blockers: a.travas,
        needHelp: a.pede_ajuda,
      });
      return { checkin_registrado: { valor: a.valor_atual, confianca: a.confianca } };
    },
  },
];
