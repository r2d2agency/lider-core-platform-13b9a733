/**
 * Fuso dos usuários (Brasil). O servidor roda em UTC; sem isto, horas e "hoje"
 * formatados no backend saem 3h adiantados (ex.: 1:1 às 17:26 aparecia 20:26).
 * Importado primeiro em index.ts. APP_TZ permite trocar por ambiente.
 */
process.env.TZ = process.env.APP_TZ || process.env.TZ || "America/Sao_Paulo";
export const APP_TZ = process.env.TZ;
