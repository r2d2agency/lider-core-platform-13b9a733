/**
 * Leitura dos testes do módulo C (Consciência): o que cada resultado significa
 * para a liderança e o que fazer com ele. Conteúdo estático — o resultado do
 * líder vem do perfil salvo; aqui só a interpretação.
 */

export type DiscFactor = "D" | "I" | "S" | "C";
export type CerebralMode = "aguia" | "lobo" | "gato" | "tubarao";

// =====================================================================
// DISC
// =====================================================================

export type DiscInsight = {
  name: string;
  short: string;
  essence: string;
  strengths: string[];
  attention: string[];
  communication: string;
  decision: string;
  underPressure: string;
  growth: string[];
  /** Como esse perfil prefere ser liderado — útil para ler os liderados. */
  howToLead: string;
};

export const DISC_INSIGHTS: Record<DiscFactor, DiscInsight> = {
  D: {
    name: "Dominância",
    short: "Resultado e decisão",
    essence: "Você lidera pelo resultado: assume o comando, decide rápido e não foge de desafio. O time sabe para onde vai e sente o ritmo.",
    strengths: [
      "Decide com velocidade, mesmo com informação incompleta",
      "Assume responsabilidade e enfrenta problemas de frente",
      "Coloca metas ambiciosas e puxa o ritmo do time",
      "Destrava situações paradas",
    ],
    attention: [
      "Atropelar pessoas e processos para chegar mais rápido",
      "Ouvir pouco e decidir sozinho",
      "Impaciência com quem tem outro ritmo",
      "Cobrança dura que gera medo em vez de compromisso",
    ],
    communication: "Direta, curta e objetiva. Vai ao ponto — às vezes antes de o outro estar pronto para ouvir.",
    decision: "Rápida, pragmática e orientada ao resultado. Prefere errar fazendo a esperar.",
    underPressure: "Fica mais controlador e autoritário; passa a fazer em vez de delegar.",
    growth: [
      "Antes de decidir, pergunte a opinião de pelo menos uma pessoa do time",
      "Nos 1:1s, fale menos da metade do tempo",
      "Reconheça o esforço, não só a entrega",
    ],
    howToLead: "Dê autonomia, desafios claros e metas mensuráveis. Seja direto, sem rodeios, e combine o “o quê” — deixe o “como” com ele.",
  },
  I: {
    name: "Influência",
    short: "Pessoas e entusiasmo",
    essence: "Você lidera pela energia e pelo relacionamento: inspira, mobiliza e cria clima. As pessoas gostam de trabalhar perto de você.",
    strengths: [
      "Engaja e motiva o time com facilidade",
      "Comunica a visão de um jeito que contagia",
      "Cria conexões e resolve pelo relacionamento",
      "Traz otimismo em momentos difíceis",
    ],
    attention: [
      "Prometer mais do que dá para entregar",
      "Pouco acompanhamento e falta de rotina",
      "Evitar conversas duras para não perder a simpatia",
      "Dispersão: muitas ideias, pouco fechamento",
    ],
    communication: "Calorosa, expressiva e cheia de histórias. Convence pela emoção mais do que pelos números.",
    decision: "Intuitiva e influenciada pelas pessoas envolvidas. Gosta de decidir em grupo.",
    underPressure: "Fala mais, organiza menos; pode desorganizar a agenda e perder prazos.",
    growth: [
      "Feche cada reunião com quem faz o quê até quando",
      "Use os rituais da semana para acompanhar, não só para animar",
      "Treine o feedback corretivo: é cuidado, não falta de carinho",
    ],
    howToLead: "Dê reconhecimento público, espaço para falar e participar. Combine prazos e pontos de controle por escrito para não se perder.",
  },
  S: {
    name: "Estabilidade",
    short: "Constância e cooperação",
    essence: "Você lidera pela confiança e pela constância: escuta, apoia e mantém o time unido. As pessoas se sentem seguras com você.",
    strengths: [
      "Escuta de verdade e cria segurança psicológica",
      "Constância: o time sabe o que esperar",
      "Coopera e evita conflitos desnecessários",
      "Lealdade e cuidado com cada pessoa",
    ],
    attention: [
      "Resistir a mudanças e manter o que já funciona por conforto",
      "Evitar conflitos e adiar decisões difíceis",
      "Dizer sim para tudo e se sobrecarregar",
      "Demorar para cobrar quem não entrega",
    ],
    communication: "Calma, cordial e paciente. Prefere conversas individuais a grandes discursos.",
    decision: "Cuidadosa e consultiva. Pensa no impacto nas pessoas antes de agir.",
    underPressure: "Fica mais quieto, cede para evitar atrito e pode guardar insatisfação.",
    growth: [
      "Coloque prazo nas decisões que você vem adiando",
      "Diga “não” a pelo menos um pedido que não é prioridade",
      "Trate o conflito como parte do trabalho — combine o desconforto antes da conversa",
    ],
    howToLead: "Explique o porquê das mudanças com antecedência, dê tempo de adaptação e segurança. Reconheça a constância e a colaboração.",
  },
  C: {
    name: "Conformidade",
    short: "Qualidade e precisão",
    essence: "Você lidera pela qualidade: analisa, organiza e garante que as coisas sejam bem feitas. O time sabe que pode confiar no que sai da sua área.",
    strengths: [
      "Análise profunda e decisões bem fundamentadas",
      "Processos claros e padrões de qualidade",
      "Antecipa riscos e erros",
      "Organização e cumprimento de regras",
    ],
    attention: [
      "Perfeccionismo que atrasa entregas",
      "Ficar preso na análise e demorar para decidir",
      "Crítica excessiva que desmotiva o time",
      "Distância emocional: parecer frio ou exigente demais",
    ],
    communication: "Precisa, lógica e baseada em fatos. Prefere escrito e detalhado.",
    decision: "Analítica: busca dados e quer ter certeza antes de agir.",
    underPressure: "Fica mais crítico e detalhista; centraliza para garantir que saia certo.",
    growth: [
      "Defina o “bom o suficiente” antes de começar cada entrega",
      "Decida com 80% da informação quando o custo de esperar for maior",
      "Para cada correção, faça também um reconhecimento",
    ],
    howToLead: "Dê informação, critérios claros e tempo para analisar. Seja preciso nos combinados e evite mudanças de última hora sem explicação.",
  },
};

export function discComboText(primary: DiscFactor, secondary?: DiscFactor | null) {
  const p = DISC_INSIGHTS[primary];
  if (!secondary) return `Seu estilo dominante é ${p.name.toLowerCase()} (${p.short.toLowerCase()}).`;
  const s = DISC_INSIGHTS[secondary];
  return `Você combina ${p.name.toLowerCase()} (${p.short.toLowerCase()}) com ${s.name.toLowerCase()} (${s.short.toLowerCase()}). O primeiro é seu jeito natural; o segundo aparece como apoio e equilibra o principal.`;
}

// =====================================================================
// Predominância cerebral
// =====================================================================

export type CerebralInsight = {
  name: string;
  emoji: string;
  tagline: string;
  essence: string;
  strengths: string[];
  risks: string[];
  underPressure: string;
  inTeam: string;
  develop: string[];
};

export const CEREBRAL_INSIGHTS: Record<CerebralMode, CerebralInsight> = {
  aguia: {
    name: "Águia",
    emoji: "🦅",
    tagline: "Visão de alto",
    essence: "Você enxerga o todo antes de agir: padrões, cenários e o longo prazo. É quem traz estratégia e sentido para o time.",
    strengths: ["Pensamento estratégico", "Enxerga riscos e oportunidades antes dos outros", "Decisões fundamentadas em dados e cenários"],
    risks: ["Ficar preso na análise e demorar a agir", "Distância do dia a dia do time", "Comunicar ideias complexas demais"],
    underPressure: "Se isola para pensar e pode demorar a decidir justamente quando o time precisa de direção.",
    inTeam: "Dá direção e prioridade. Precisa de alguém de execução ao lado para transformar visão em entrega.",
    develop: ["Coloque prazo para a análise e decida no prazo", "Traduza a estratégia em 3 prioridades simples para o time", "Passe mais tempo perto da operação"],
  },
  lobo: {
    name: "Lobo",
    emoji: "🐺",
    tagline: "Liderança de grupo",
    essence: "Você lidera a matilha: articula pessoas, protege o time e cria senso de pertencimento. O grupo é sua força.",
    strengths: ["Forma times fortes e leais", "Coordena pessoas em torno de um objetivo", "Protege e desenvolve o time"],
    risks: ["Exigir demais do time em nome do grupo", "Proteger demais e evitar expor problemas", "Decisões que dependem do consenso e atrasam"],
    underPressure: "Chama o time, coordena a frente e pode carregar o peso de todos — ou cobrar além da conta.",
    inTeam: "É a cola do time: cria compromisso coletivo. Precisa cuidar para não criar dependência de si.",
    develop: ["Dê autonomia real: deixe o time decidir algumas coisas sem você", "Separe proteger de poupar — feedback difícil também é cuidado", "Desenvolva um sucessor no time"],
  },
  gato: {
    name: "Gato",
    emoji: "🐈",
    tagline: "Criativo independente",
    essence: "Você lê o clima, se adapta e encontra saídas criativas. Trabalha bem com liberdade e muda a rota quando precisa.",
    strengths: ["Criatividade e soluções fora do padrão", "Adaptação rápida a mudanças", "Leitura fina do ambiente e das pessoas"],
    risks: ["Fugir de compromissos longos ou de rotina", "Pouca previsibilidade para o time", "Trabalhar sozinho e não envolver o grupo"],
    underPressure: "Improvisa e muda de tática — bom em crise, mas pode deixar o time sem saber o plano.",
    inTeam: "Traz inovação e flexibilidade. Precisa de rituais e combinados que deem previsibilidade ao time.",
    develop: ["Mantenha 1 ou 2 rituais fixos mesmo quando a rota muda", "Comunique a mudança de plano antes de executá-la", "Escolha um compromisso de longo prazo e acompanhe até o fim"],
  },
  tubarao: {
    name: "Tubarão",
    emoji: "🦈",
    tagline: "Foco em resultado",
    essence: "Você vai para cima: foco total na meta, velocidade e competitividade. Gosta de placar visível e de vencer.",
    strengths: ["Execução rápida e foco no resultado", "Coragem para decidir e agir", "Energia competitiva que puxa o time"],
    risks: ["Passar por cima das pessoas", "Cobrança dura e impaciência", "Resultado de curto prazo à custa do longo prazo"],
    underPressure: "Acelera e força o resultado; aumenta a cobrança e reduz a escuta.",
    inTeam: "Puxa o ritmo e a entrega. Precisa equilibrar com escuta para o time não se desgastar.",
    develop: ["Escute antes de reagir — conte até 5 numa conversa difícil", "Comemore o processo, não só a meta batida", "Pergunte “como você está?” antes de “cadê o número?”"],
  },
};

export const CEREBRAL_ORDER: CerebralMode[] = ["aguia", "lobo", "gato", "tubarao"];

// =====================================================================
// Radar de Autogestão (IPM)
// =====================================================================

export type RadarDim = "hard" | "soft" | "heart";

export const RADAR_INSIGHTS: Record<
  RadarDim,
  { name: string; subtitle: string; what: string; low: string; mid: string; high: string; practices: string[] }
> = {
  hard: {
    name: "Autopercepção",
    subtitle: "Hard · perceber",
    what: "Capacidade de perceber pensamentos, emoções e reações do corpo no momento em que acontecem — antes de virarem ação.",
    low: "Você tende a perceber o que sentiu só depois que já reagiu. O padrão automático decide por você com frequência.",
    mid: "Você percebe suas reações em boa parte das situações, mas sob pressão ainda é pego de surpresa.",
    high: "Você nota o que está acontecendo por dentro enquanto acontece. Isso te dá espaço para escolher a resposta.",
    practices: [
      "Três vezes por dia, pare 30 segundos e nomeie o que está sentindo",
      "Depois de uma reunião tensa, anote: o que pensei, o que senti, o que fiz",
      "Repare onde a tensão aparece no corpo (ombro, mandíbula, estômago)",
    ],
  },
  soft: {
    name: "Autorregulação",
    subtitle: "Soft · regular",
    what: "Capacidade de voltar ao equilíbrio e mudar o próprio estado quando percebe que está reagindo no automático.",
    low: "Quando a emoção sobe, ela costuma ganhar. É difícil se acalmar no meio de um conflito ou de uma cobrança.",
    mid: "Você consegue se reequilibrar, mas leva tempo — às vezes só depois que a situação passou.",
    high: "Você recupera o equilíbrio rápido e mantém o foco mesmo com pressão e distração.",
    practices: [
      "Respiração 4-4-6 (inspira 4, segura 4, solta 6) antes de conversas difíceis",
      "Combine com você mesmo uma pausa antes de responder mensagens irritantes",
      "Bloqueie na agenda um tempo de foco sem notificações",
    ],
  },
  heart: {
    name: "Escolha consciente",
    subtitle: "Heart · escolher",
    what: "Capacidade de agir pelos seus valores e pelo que é útil para o resultado — e não pelo medo, pelo ego ou pelo hábito.",
    low: "Muitas decisões saem por reação: para se proteger, ter razão ou evitar desconforto.",
    mid: "Você escolhe conscientemente em várias situações, mas em momentos de tensão o hábito ainda prevalece.",
    high: "Você escolhe a resposta alinhada aos seus valores mesmo quando é a mais difícil.",
    practices: [
      "Antes de uma decisão importante, pergunte: o que eu faria se não estivesse com medo?",
      "Escreva seus 3 valores de liderança e revise uma vez por semana se agiu por eles",
      "Depois de um erro, troque “quem errou” por “o que aprendemos”",
    ],
  },
};

export function radarBand(score: number | null | undefined): { key: "low" | "mid" | "high"; label: string; cls: string } | null {
  if (score == null) return null;
  if (score < 40) return { key: "low", label: "Baixa", cls: "bg-rose-500/10 text-rose-700 dark:text-rose-300" };
  if (score < 70) return { key: "mid", label: "Em desenvolvimento", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300" };
  return { key: "high", label: "Alta", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" };
}

// =====================================================================
// Análise de riscos
// =====================================================================

export const RISK_INSIGHTS: Record<
  string,
  { label: string; origin: string; intensity: "Alta" | "Média" | "Baixa"; meaning: string; teamImpact: string; prevent: string[] }
> = {
  controle: {
    label: "Controle excessivo",
    origin: "Tubarão / Perfeccionista",
    intensity: "Alta",
    meaning: "Necessidade de garantir o resultado pela microgestão.",
    teamImpact: "Cria gargalos em você, o time para de pensar e espera sua aprovação para tudo.",
    prevent: ["Combine o resultado esperado e deixe o “como” com a pessoa", "Troque checagens diárias por pontos de controle combinados", "Delegue uma decisão por semana que hoje é só sua"],
  },
  evita_conflito: {
    label: "Evita conflito",
    origin: "Gato / Evasivo",
    intensity: "Média",
    meaning: "Dificuldade em ter conversas difíceis ou dar feedback corretivo.",
    teamImpact: "Os problemas se acumulam, os bons se frustram e os que não entregam não percebem que precisam mudar.",
    prevent: ["Dê o feedback em até 48h depois do fato", "Use o roteiro situação, comportamento, impacto", "Liste as conversas que você está adiando e marque a primeira"],
  },
  cobranca_dura: {
    label: "Cobrança dura",
    origin: "Tubarão / Juiz interno",
    intensity: "Alta",
    meaning: "Foco exclusivo no “quê” em detrimento do “como”.",
    teamImpact: "Clima de medo: as pessoas escondem problemas e deixam de arriscar.",
    prevent: ["Comece a cobrança perguntando o que está travando", "Separe a pessoa do problema na conversa", "Reconheça em público, corrija em particular"],
  },
  perfeccionismo: {
    label: "Perfeccionismo",
    origin: "Águia / Perfeccionista",
    intensity: "Média",
    meaning: "Segurar entregas buscando um padrão irreal.",
    teamImpact: "A operação fica lenta e o time sente que nunca está bom o suficiente.",
    prevent: ["Defina o “bom o suficiente” antes de começar", "Entregue uma primeira versão cedo e melhore depois", "Pergunte: esse detalhe muda o resultado para o cliente?"],
  },
  impaciencia: {
    label: "Impaciência",
    origin: "Tubarão / Inquieto",
    intensity: "Média",
    meaning: "Dificuldade em respeitar o tempo de aprendizado ou execução dos outros.",
    teamImpact: "Gera ansiedade e faz você assumir tarefas do time, que deixa de aprender.",
    prevent: ["Combine prazos realistas com quem vai executar", "Antes de assumir a tarefa de alguém, pergunte de que ajuda a pessoa precisa", "Acompanhe o aprendizado, não só a velocidade"],
  },
  acomodacao: {
    label: "Acomodação",
    origin: "Lobo / Estável",
    intensity: "Baixa",
    meaning: "Manter o que já funciona para evitar desconforto.",
    teamImpact: "O time perde oportunidades de melhoria e os mais inquietos buscam desafio em outro lugar.",
    prevent: ["Uma vez por mês, pergunte ao time o que dá para melhorar", "Teste uma pequena mudança por ciclo", "Coloque uma meta de crescimento, não só de manutenção"],
  },
};
