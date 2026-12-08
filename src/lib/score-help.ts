/** Uma linha por número: o que mede, de onde vem, como subir. Os mesmos textos em todas as telas. */
export const SCORE_HELP = {
  coreLeader:
    "CORE Score do líder: mede a sua prática nos últimos 30 dias — rituais realizados (35%), delegações no prazo (35%) e indicadores na meta (30%). Sobe quando você realiza rituais e 1:1, entrega delegações no prazo e lança indicadores.",
  memberEvolution:
    "Evolução do liderado: sinal de acompanhamento da pessoa — sobe com feedbacks registrados, PDI ativo e mais autonomia; cai com delegações em aberto. Não é avaliação de desempenho.",
  teamEvolution:
    "Evolução média da equipe: média da Evolução de cada liderado. Sobe com feedbacks, PDIs ativos e delegações resolvidas.",
  orgHealth:
    "Saúde da organização: mede a operação da empresa inteira (rituais, delegações, decisões, pendências). Não é a nota de nenhum líder. Sobe com rituais em dia e pendências resolvidas.",
} as const;

/** Mensagem pela faixa: abaixo de 40 nunca diz "acima da média". */
export function healthMessage(score: number) {
  if (score < 40) return { tone: "bad" as const, lead: "abaixo do esperado", rest: "Veja abaixo o que mais puxa o número para baixo e comece por ele." };
  if (score < 70) return { tone: "mid" as const, lead: "no caminho", rest: "Resolver as pendências e manter os rituais em dia leva o número para cima." };
  return { tone: "good" as const, lead: "em bom ritmo", rest: "Continue mantendo os rituais e as entregas em dia." };
}
