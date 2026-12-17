import type { SettingCategory } from "@prisma/client";
import { prisma } from "../prisma.js";
import { hasOwnKey, isSealed, seal, unseal } from "./secret-box.js";

/**
 * Chaves da plataforma no banco: provedor de IA (AISettings) e os campos
 * marcados como segredo na Central de Configurações (PlatformSetting). Só são
 * cifradas quando INTEGRATIONS_KEY está definida: cifrar com o JWT_SECRET faria
 * cobrança, e-mail e IA pararem na troca dele.
 */
export const sealSecret = (value: string) => (hasOwnKey ? seal(value) : value);

/** Lança erro se a chave que cifrou não é mais a do servidor. */
export const openSecret = (stored: string) => (isSealed(stored) ? unseal<string>(stored) : stored);

export function isUnreadable(stored: string | null): boolean {
  if (!stored) return false;
  try {
    openSecret(stored);
    return false;
  } catch {
    return true;
  }
}

export function openAiKey(stored: string): string {
  try {
    return openSecret(stored);
  } catch {
    throw new Error("A chave de IA salva não pode mais ser lida, porque a INTEGRATIONS_KEY mudou. Salve a chave de novo em Admin → Provedor de IA.");
  }
}

/**
 * Valor global de uma configuração, já decifrado. Leia sempre por aqui. Um
 * segredo que não dá mais para ler conta como não configurado.
 */
export async function getPlatformSetting(category: SettingCategory, key: string): Promise<string | null> {
  const s = await prisma.platformSetting.findFirst({
    where: { scope: "global", scopeId: null, category, key },
  });
  if (!s?.value) return s?.value ?? null;
  try {
    return s.secret ? openSecret(s.value) : s.value;
  } catch {
    console.error(`[seguranca] ${category}.${key} não pode mais ser lida, porque a INTEGRATIONS_KEY mudou. Salve de novo em Admin → Configurações.`);
    return null;
  }
}

/** Cifra, ao iniciar, o que ainda está em texto puro. */
export async function sealStoredSecrets() {
  try {
    const [ai, settings] = await Promise.all([
      prisma.aISettings.findMany({ where: { apiKey: { not: null } }, select: { id: true, apiKey: true } }),
      prisma.platformSetting.findMany({ where: { secret: true, value: { not: null } }, select: { id: true, value: true } }),
    ]);
    const plainAi = ai.filter((r) => r.apiKey?.trim() && !isSealed(r.apiKey));
    const plainSettings = settings.filter((r) => r.value && !isSealed(r.value));
    const total = plainAi.length + plainSettings.length;
    if (!total) return;
    if (!hasOwnKey) {
      console.warn(
        `[seguranca] ${total === 1 ? "1 chave está" : `${total} chaves estão`} em texto puro no banco. Defina INTEGRATIONS_KEY para cifrar.`,
      );
      return;
    }
    // A condição no valor evita desfazer uma chave salva na tela neste meio-tempo.
    for (const r of plainAi) {
      await prisma.aISettings.updateMany({ where: { id: r.id, apiKey: r.apiKey }, data: { apiKey: seal(r.apiKey!.trim()) } });
    }
    for (const r of plainSettings) {
      await prisma.platformSetting.updateMany({ where: { id: r.id, value: r.value }, data: { value: seal(r.value) } });
    }
    console.log(`[seguranca] ${total === 1 ? "1 chave cifrada" : `${total} chaves cifradas`} no banco`);
  } catch (err) {
    console.error("[seguranca] falha ao cifrar as chaves", err);
  }
}
