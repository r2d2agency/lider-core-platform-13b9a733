import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { env } from "../env.js";

/**
 * Cifra segredos de terceiros antes de gravar no banco (AES-256-GCM).
 * A chave vem de INTEGRATIONS_KEY; sem ela, é derivada do JWT_SECRET. Trocar a
 * chave invalida as credenciais salvas: é preciso reconectar.
 */
const key = Buffer.from(
  hkdfSync("sha256", process.env.INTEGRATIONS_KEY || env.JWT_SECRET, "lidercore", "integrations-v1", 32),
);

export function seal(value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}

export function unseal<T>(sealed: string): T {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Credencial em formato desconhecido");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8")) as T;
}

export const randomToken = (prefix = "") => prefix + randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
