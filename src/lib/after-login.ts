/**
 * Guarda para onde voltar depois do login. Só serve para a autorização do
 * Claude: qualquer outro endereço é ignorado.
 */
const KEY = "lider_core_after_login";
const ALLOWED = /^\/conectar-claude\?/;
const MAX_AGE = 15 * 60_000;

export function rememberAfterLogin(path: string) {
  if (ALLOWED.test(path)) window.sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
}

export function takeAfterLogin(): string | null {
  const raw = window.sessionStorage.getItem(KEY);
  if (!raw) return null;
  window.sessionStorage.removeItem(KEY);
  try {
    const { path, at } = JSON.parse(raw) as { path: string; at: number };
    return ALLOWED.test(path) && Date.now() - at < MAX_AGE ? path : null;
  } catch {
    return null;
  }
}
