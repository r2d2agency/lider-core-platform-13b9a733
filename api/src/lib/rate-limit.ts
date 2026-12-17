import type { Request } from "express";

/**
 * Limite de tentativas em memória: vale por processo e zera quando a API
 * reinicia. Com mais de uma instância, cada uma conta separado.
 */
type Entry = { count: number; resetAt: number };
const hits = new Map<string, Entry>();

setInterval(() => {
  const now = Date.now();
  for (const [k, e] of hits) if (e.resetAt <= now) hits.delete(k);
}, 5 * 60_000).unref();

export type Rule = { key: string; limit: number; windowMs: number };

/**
 * Conta uma tentativa em todas as regras. Se alguma já estourou, não conta e
 * devolve quantos segundos faltam. Conte antes de conferir a senha, para que
 * pedidos simultâneos não passem do limite.
 */
export function takeAttempt(rules: Rule[]): number {
  const now = Date.now();
  let wait = 0;
  for (const r of rules) {
    const e = hits.get(r.key);
    if (e && e.resetAt > now && e.count >= r.limit) wait = Math.max(wait, Math.ceil((e.resetAt - now) / 1000));
  }
  if (wait) return wait;
  for (const r of rules) {
    const e = hits.get(r.key);
    if (e && e.resetAt > now) e.count += 1;
    else hits.set(r.key, { count: 1, resetAt: now + r.windowMs });
  }
  return 0;
}

/** Devolve a tentativa às regras (deu certo, ou não foi culpa da pessoa). */
export function giveBack(rules: Rule[]) {
  for (const r of rules) {
    const e = hits.get(r.key);
    if (e && e.count > 0) e.count -= 1;
  }
}

export const clearAttempts = (key: string) => void hits.delete(key);

/**
 * IP de quem chamou, só para limitar tentativas. Usa o último endereço de
 * X-Forwarded-For, o que o nosso proxy acrescentou: os anteriores vêm do
 * cliente e podem ser inventados. Não ligamos o "trust proxy" do Express, que
 * mudaria o IP gravado nas pesquisas da NR-1.
 */
export function callerIp(req: Request): string {
  const last = String(req.headers["x-forwarded-for"] ?? "").split(",").pop()?.trim();
  return (last || req.socket.remoteAddress || "?").slice(0, 64);
}

export function waitText(seconds: number) {
  const min = Math.ceil(seconds / 60);
  return min <= 1 ? "1 minuto" : `${min} minutos`;
}
