import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/**
 * Nine Box do LiderCore — conteúdo da especificação Neo Pessoas.
 * Vertical: competências / aderência ao cargo. Horizontal: potencial.
 * Quadrante = nível de competência (1–3) + letra do potencial (A alto, B médio, C baixo).
 */

export type Criterion = { key: string; label: string };
export type ScoreItem = Criterion & { score: number | null };

export const POTENTIAL_HELP: Record<string, string> = {
  learning:
    "Assimila novos conhecimentos, aprende com experiências, incorpora feedbacks e aplica o aprendizado na prática.",
  adaptability: "Lida com mudanças, novas situações, diferentes contextos e alterações de prioridades.",
  autonomy:
    "Assume responsabilidades, demonstra iniciativa, antecipa necessidades e busca soluções sem depender constantemente de orientações.",
  bigger_challenges:
    "Lida com situações de maior complexidade, demonstra raciocínio, visão sistêmica e maturidade para assumir novas responsabilidades.",
};

export const COMPETENCY_HELP: Record<string, string> = {
  technical: "Conhece e aplica o que a função exige no dia a dia.",
  deliveries: "Entrega o que é esperado do cargo, com qualidade e regularidade.",
  responsibilities: "Cumpre as responsabilidades e entregas definidas para a posição.",
  behaviors: "Age de acordo com os comportamentos e valores esperados pela empresa.",
};

export const SCALE: Array<{ value: number; label: string; hint: string }> = [
  { value: 1, label: "Muito abaixo", hint: "Não demonstra evidências consistentes." },
  { value: 2, label: "Abaixo", hint: "Demonstra pontualmente, mas ainda apresenta limitações." },
  { value: 3, label: "Adequado", hint: "Demonstra em situações habituais." },
  { value: 4, label: "Acima", hint: "Demonstra com frequência e consistência." },
  { value: 5, label: "Excelente", hint: "Demonstra de forma diferenciada, inclusive em situações complexas." },
];

export const NO_EVIDENCE_LABEL = "Não há evidências suficientes para avaliar";

export const POTENTIAL_GUIDE = [
  "O potencial representa a capacidade do profissional de evoluir, aprender e assumir desafios de maior complexidade ao longo de sua trajetória na organização.",
  "Para avaliar, considere como a pessoa aprende com experiências e feedbacks, adapta-se a mudanças, demonstra autonomia e enfrenta situações que exigem maior capacidade de análise e decisão.",
  "Avalie comportamentos observáveis e evidências concretas, considerando não apenas o que o profissional entrega hoje, mas também sua capacidade de crescimento futuro.",
];

export const COMPETENCY_GUIDE =
  "Avalie o quanto o profissional demonstra as competências e os comportamentos esperados para o cargo atual, considerando as entregas e as expectativas da posição. Avalie as duas dimensões separadamente: excelente desempenho hoje não significa, necessariamente, o mesmo nível de potencial.";

export const CONCEPTS = [
  { term: "Desempenho", text: "Qualidade e consistência das entregas atuais." },
  { term: "Potencial", text: "Capacidade de crescimento e de assumir desafios futuros." },
  { term: "Aspiração", text: "Interesse e disposição do profissional em assumir novas responsabilidades ou crescer na organização." },
];
export const CONCEPTS_NOTE = "A ausência de interesse em uma posição de liderança, por exemplo, não significa necessariamente baixo potencial.";

export const GUIDELINES = [
  "A Nine Box apoia a gestão e o desenvolvimento de pessoas — não é decisão automática de promoção, sucessão ou desligamento.",
  "Potencial não significa necessariamente interesse em ocupar cargos de liderança.",
  "Alto desempenho atual não significa automaticamente alto potencial futuro.",
  "Baixo potencial não significa ausência de valor ou contribuição para a organização.",
  "Interprete a classificação considerando o contexto, as oportunidades oferecidas e as evidências observadas.",
  "Todo profissional deve ter oportunidades de desenvolvimento compatíveis com suas necessidades e objetivos.",
];

export const ASPIRATION: Array<{ value: "low" | "medium" | "high" | "unknown"; label: string }> = [
  { value: "high", label: "Quer crescer e assumir mais" },
  { value: "medium", label: "Aberto a novos desafios" },
  { value: "low", label: "Prefere seguir na função atual" },
  { value: "unknown", label: "Ainda não conversamos" },
];

export const LEVEL_LABEL: Record<number, string> = { 1: "Baixo", 2: "Médio", 3: "Alto" };

export type Quadrant = {
  code: string;
  title: string;
  profile: string;
  meaning: string;
  leader: string[];
  develop: string[];
  focus: string;
  tone: "great" | "good" | "mid" | "watch" | "risk";
};

export const QUADRANTS: Record<string, Quadrant> = {
  "3A": {
    code: "3A",
    title: "Alta competência · Alto potencial",
    profile: "Talento de destaque e potencial sucessor.",
    meaning:
      "Profissional que apresenta elevada aderência às competências do cargo, entrega resultados consistentes e demonstra capacidade para assumir desafios maiores, responsabilidades ampliadas ou posições mais complexas.",
    leader: [
      "Reconhecer e valorizar seu desempenho.",
      "Oferecer desafios que estimulem seu crescimento.",
      "Considerar sua participação em projetos estratégicos.",
      "Avaliar possibilidades de sucessão e movimentação de carreira.",
      "Criar oportunidades para ampliar sua influência na organização.",
    ],
    develop: [
      "Participar de projetos estratégicos e multidisciplinares.",
      "Desenvolver liderança, influência e visão de negócio.",
      "Assumir desafios de maior complexidade.",
      "Participar de programas de mentoria ou desenvolvimento acelerado.",
      "Experimentar responsabilidades de maior abrangência.",
    ],
    focus: "Retenção, aceleração do desenvolvimento e preparação para novas posições.",
    tone: "great",
  },
  "3B": {
    code: "3B",
    title: "Alta competência · Médio potencial",
    profile: "Profissional de alta entrega com possibilidades de evolução.",
    meaning:
      "Profissional que domina as competências do cargo e apresenta desempenho consistente. Demonstra capacidade de crescimento, mas ainda precisa fortalecer algumas habilidades para assumir responsabilidades mais amplas ou complexas.",
    leader: [
      "Reconhecer suas entregas e ampliar gradualmente os desafios.",
      "Identificar quais competências ainda limitam sua evolução.",
      "Oferecer feedbacks frequentes e direcionados.",
      "Proporcionar experiências que estimulem novas capacidades.",
    ],
    develop: [
      "Participar de projetos interdepartamentais.",
      "Desenvolver visão sistêmica e capacidade de planejamento.",
      "Exercitar tomada de decisão e resolução de problemas complexos.",
      "Assumir responsabilidades adicionais de forma progressiva.",
    ],
    focus: "Ampliar repertório e preparar para novos desafios.",
    tone: "good",
  },
  "3C": {
    code: "3C",
    title: "Alta competência · Baixo potencial",
    profile: "Profissional consistente e especialista.",
    meaning:
      "Profissional que apresenta excelente domínio das competências exigidas pelo cargo e entrega resultados consistentes, mas demonstra menor evidência de interesse ou capacidade para assumir desafios significativamente maiores ou diferentes.",
    leader: [
      "Reconhecer e valorizar sua experiência e contribuição.",
      "Proporcionar autonomia e estabilidade para que continue entregando.",
      "Aproveitar seu conhecimento como referência técnica para a equipe.",
      "Evitar associar crescimento profissional exclusivamente à promoção hierárquica.",
    ],
    develop: [
      "Aprofundar conhecimentos técnicos.",
      "Compartilhar experiências e orientar colegas.",
      "Participar de projetos de melhoria dentro de sua especialidade.",
      "Buscar atualização e aperfeiçoamento contínuos.",
    ],
    focus: "Valorização, retenção e excelência na função atual.",
    tone: "good",
  },
  "2A": {
    code: "2A",
    title: "Média competência · Alto potencial",
    profile: "Talento em ascensão.",
    meaning:
      "Profissional que demonstra capacidade de aprendizagem, adaptabilidade e potencial para assumir desafios maiores, mas ainda não apresenta domínio pleno das competências exigidas pelo cargo atual.",
    leader: [
      "Investir no desenvolvimento e acelerar a aprendizagem.",
      "Identificar as lacunas que impedem uma entrega mais consistente.",
      "Proporcionar desafios compatíveis com seu estágio de maturidade.",
      "Oferecer orientação e feedbacks estruturados.",
      "Evitar promover prematuramente sem consolidar as competências necessárias.",
    ],
    develop: [
      "Desenvolver competências técnicas e comportamentais prioritárias.",
      "Participar de projetos desafiadores com acompanhamento.",
      "Ampliar gradualmente a autonomia.",
      "Exercitar planejamento, tomada de decisão e resolução de problemas.",
      "Buscar experiências que aproximem suas entregas das expectativas do cargo.",
    ],
    focus: "Transformar potencial em competência e entrega consistente.",
    tone: "good",
  },
  "2B": {
    code: "2B",
    title: "Média competência · Médio potencial",
    profile: "Profissional em desenvolvimento.",
    meaning:
      "Profissional que apresenta aderência intermediária às competências do cargo e demonstra capacidade de evolução. Possui oportunidades de crescimento, mas precisa fortalecer sua atuação atual e desenvolver novas habilidades.",
    leader: [
      "Identificar prioridades de desenvolvimento.",
      "Estabelecer metas claras e progressivas.",
      "Proporcionar oportunidades de aprendizagem na prática.",
      "Acompanhar a evolução periodicamente.",
      "Reconhecer os avanços e reforçar comportamentos positivos.",
    ],
    develop: [
      "Participar de treinamentos e trilhas de aprendizagem.",
      "Buscar feedbacks e aplicar as orientações recebidas.",
      "Assumir pequenas responsabilidades adicionais.",
      "Desenvolver autonomia e capacidade de resolução de problemas.",
      "Trabalhar as lacunas identificadas na avaliação de competências.",
    ],
    focus: "Evolução consistente na função e ampliação gradual do potencial.",
    tone: "mid",
  },
  "2C": {
    code: "2C",
    title: "Média competência · Baixo potencial",
    profile: "Profissional em consolidação na função.",
    meaning:
      "Profissional que apresenta aderência parcial às competências exigidas pelo cargo e, neste momento, demonstra poucas evidências de prontidão para assumir desafios maiores. Precisa consolidar sua atuação atual.",
    leader: [
      "Identificar as competências que apresentam maiores lacunas.",
      "Estabelecer expectativas claras de desempenho.",
      "Oferecer acompanhamento e feedbacks frequentes.",
      "Verificar se as dificuldades estão relacionadas à capacitação, experiência, recursos ou clareza de responsabilidades.",
    ],
    develop: [
      "Reforçar conhecimentos técnicos essenciais.",
      "Desenvolver competências comportamentais prioritárias.",
      "Trabalhar com metas de evolução de curto prazo.",
      "Participar de treinamentos direcionados.",
      "Buscar maior consistência nas entregas.",
    ],
    focus: "Consolidar competências e melhorar a contribuição atual.",
    tone: "watch",
  },
  "1A": {
    code: "1A",
    title: "Baixa competência · Alto potencial",
    profile: "Talento promissor ainda não consolidado.",
    meaning:
      "Profissional que apresenta sinais expressivos de capacidade de aprendizagem, adaptabilidade e crescimento, mas ainda não demonstra domínio suficiente das competências necessárias para entregar o esperado no cargo atual.",
    leader: [
      "Investir em desenvolvimento estruturado.",
      "Identificar se as lacunas decorrem de pouca experiência, falta de capacitação ou inadequação à função.",
      "Oferecer orientação, mentoria e acompanhamento.",
      "Criar oportunidades de aprendizagem prática.",
      "Evitar confundir potencial com prontidão para promoção.",
    ],
    develop: [
      "Desenvolver as competências técnicas essenciais.",
      "Participar de projetos acompanhados por profissionais experientes.",
      "Receber feedbacks frequentes.",
      "Exercitar a aplicação dos conhecimentos na rotina.",
      "Construir um plano de desenvolvimento com metas progressivas.",
    ],
    focus: "Transformar potencial em capacidade efetiva de entrega.",
    tone: "mid",
  },
  "1B": {
    code: "1B",
    title: "Baixa competência · Médio potencial",
    profile: "Profissional com capacidade de evolução, mas que ainda não converte seu potencial em entrega.",
    meaning:
      "Profissional que demonstra características favoráveis ao aprendizado e ao crescimento, mas apresenta lacunas significativas nas competências exigidas pelo cargo atual.",
    leader: [
      "Identificar por que o potencial ainda não se traduz em resultados.",
      "Oferecer direcionamento e acompanhamento próximo.",
      "Estabelecer prioridades de desenvolvimento.",
      "Proporcionar condições adequadas para a aprendizagem.",
      "Monitorar a evolução das entregas.",
    ],
    develop: [
      "Investir em capacitação técnica e comportamental.",
      "Trabalhar a aplicação prática dos conhecimentos.",
      "Estabelecer metas de curto prazo.",
      "Desenvolver organização, autonomia e disciplina de execução.",
      "Realizar avaliações periódicas de evolução.",
    ],
    focus: "Converter capacidade de aprendizagem em competência e resultados.",
    tone: "watch",
  },
  "1C": {
    code: "1C",
    title: "Baixa competência · Baixo potencial",
    profile: "Profissional que exige atenção e intervenção gerencial.",
    meaning:
      "Profissional que apresenta lacunas importantes nas competências exigidas pelo cargo e, até o momento, demonstra poucas evidências de capacidade para assumir desafios maiores. É necessário compreender as causas antes de definir qualquer decisão.",
    leader: [
      "Investigar as causas das dificuldades.",
      "Verificar se há problemas de adaptação, capacitação, recursos ou compatibilidade com a função.",
      "Estabelecer expectativas e metas objetivas de melhoria.",
      "Intensificar o acompanhamento e oferecer suporte.",
      "Avaliar, com responsabilidade, a aderência do profissional à posição atual.",
    ],
    develop: [
      "Trabalhar competências essenciais para o exercício da função.",
      "Oferecer capacitação direcionada.",
      "Estabelecer um plano de melhoria com prazos e indicadores.",
      "Realizar conversas periódicas de acompanhamento.",
      "Avaliar a possibilidade de melhor aproveitamento em outra atividade, caso exista maior aderência.",
    ],
    focus: "Recuperação da performance, identificação das causas e adequação profissional.",
    tone: "risk",
  },
};

export const TONE_CLS: Record<Quadrant["tone"], string> = {
  great: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  good: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
  mid: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  watch: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  risk: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
};

export function quadrantCode(competencyLevel?: number | null, potentialLevel?: number | null) {
  if (!competencyLevel || !potentialLevel) return null;
  return `${competencyLevel}${potentialLevel === 3 ? "A" : potentialLevel === 2 ? "B" : "C"}`;
}

/** Mesma regra do servidor: média só com critérios avaliados; incompleta abaixo de 75%. */
export function scoreSummary(items: ScoreItem[]) {
  const valid = items.map((i) => i.score).filter((s): s is number => typeof s === "number");
  if (!items.length || valid.length / items.length < 0.75) return { avg: null, level: null, rated: valid.length };
  const avg = Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
  return { avg, level: avg < 2.5 ? 1 : avg < 3.5 ? 2 : 3, rated: valid.length };
}

export type NineBoxAssessment = {
  id: string;
  createdAt: string;
  competencyScores: ScoreItem[];
  potentialScores: ScoreItem[];
  competencyAvg: number | null;
  potentialAvg: number | null;
  competencyLevel: number | null;
  potentialLevel: number | null;
  quadrant: string | null;
  aspiration: string | null;
  evidenceNotes: string | null;
  notes: string | null;
  assessorName: string | null;
};

export type NineBoxAction = {
  id: string;
  title: string;
  origin: "suggested" | "custom";
  quadrant: string | null;
  dueAt: string | null;
  responsible: string | null;
  notes: string | null;
  status: "todo" | "doing" | "done" | "canceled";
  result: string | null;
  evidence: string | null;
  doneAt: string | null;
  createdAt: string;
};

export type NineBoxData = {
  criteria: { competency: Criterion[]; potential: Criterion[] };
  roles: string[];
  assessments: NineBoxAssessment[];
  actions: NineBoxAction[];
  pdi: { id: string; status: string } | null;
  evidence: { feedbacks6m: number; pdis: number; pdiByStatus: Record<string, number> };
};

export function useNineBox(orgId: string | null | undefined, membershipId: string | null | undefined) {
  return useQuery({
    queryKey: ["ninebox", orgId, membershipId],
    queryFn: () => api<NineBoxData>(`/organization/${orgId}/team/${membershipId}/ninebox`),
    enabled: !!orgId && !!membershipId,
  });
}

export function useNineBoxMutations(orgId: string, membershipId: string) {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["ninebox", orgId, membershipId] });
    qc.invalidateQueries({ queryKey: ["team", orgId] });
    qc.invalidateQueries({ queryKey: ["member-pdi", orgId, membershipId] });
  };
  const base = `/organization/${orgId}/team/${membershipId}/ninebox`;
  return {
    assess: useMutation({
      mutationFn: (body: unknown) => api<NineBoxAssessment>(`${base}/assessments`, { method: "POST", body }),
      onSuccess: refresh,
    }),
    addAction: useMutation({
      mutationFn: (body: unknown) => api<NineBoxAction>(`${base}/actions`, { method: "POST", body }),
      onSuccess: refresh,
    }),
    updateAction: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
        api<NineBoxAction>(`${base}/actions/${id}`, { method: "PATCH", body }),
      onSuccess: refresh,
    }),
  };
}
