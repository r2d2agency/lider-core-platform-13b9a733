import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { env } from "../env.js";

/**
 * Cifra segredos de terceiros antes de gravar no banco (AES-256-GCM).
 * A chave vem de INTEGRATIONS_KEY; sem ela, é derivada do JWT_SECRET. Definir
 * INTEGRATIONS_KEY depois não perde nada: o que foi cifrado antes continua
 * legível pelo JWT_SECRET. Trocar a chave em uso invalida o que ela cifrou.
 */
const derive = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "lidercore", "integrations-v1", 32));
export const hasOwnKey = !!process.env.INTEGRATIONS_KEY;
const keys = [...(process.env.INTEGRATIONS_KEY ? [derive(process.env.INTEGRATIONS_KEY)] : []), derive(env.JWT_SECRET)];
const key = keys[0];

export const isSealed = (value: string) => /^v1\.[\w-]{16}\.[\w-]{22}\.[\w-]+$/.test(value);

export function seal(value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}

export function unseal<T>(sealed: string): T {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Credencial em formato desconhecido");
  for (const k of keys) {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"), { authTagLength: 16 });
    d.setAuthTag(Buffer.from(tag, "base64url"));
    let text: string;
    try {
      text = Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
    } catch {
      continue; // cifrado com a outra chave
    }
    return JSON.parse(text) as T;
  }
  throw new Error("Credencial cifrada com outra chave");
}

export const randomToken = (prefix = "") => prefix + randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
