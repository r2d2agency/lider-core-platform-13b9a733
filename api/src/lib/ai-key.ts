import { prisma } from "../prisma.js";
import { hasOwnKey, isSealed, seal, unseal } from "./secret-box.js";

/**
 * Chave do provedor de IA no banco. Só é cifrada quando INTEGRATIONS_KEY está
 * definida: cifrar com o JWT_SECRET faria a IA parar na troca dele.
 */
export const sealAiKey = (key: string) => (hasOwnKey ? seal(key) : key);

export function openAiKey(stored: string): string {
  if (!isSealed(stored)) return stored;
  try {
    return unseal<string>(stored);
  } catch {
    throw new Error("A chave de IA salva não pode mais ser lida, porque a INTEGRATIONS_KEY mudou. Salve a chave de novo em Admin → Provedor de IA.");
  }
}

/** Cifra, ao iniciar, as chaves que ainda estão em texto puro. */
export async function sealStoredAiKeys() {
  try {
    const rows = await prisma.aISettings.findMany({ where: { apiKey: { not: null } }, select: { id: true, apiKey: true } });
    const plain = rows.filter((r) => r.apiKey?.trim() && !isSealed(r.apiKey));
    if (!plain.length) return;
    if (!hasOwnKey) {
      console.warn("[seguranca] a chave de IA está em texto puro no banco. Defina INTEGRATIONS_KEY para cifrá-la.");
      return;
    }
    for (const r of plain) {
      // A condição evita desfazer uma chave salva na tela neste meio-tempo.
      await prisma.aISettings.updateMany({ where: { id: r.id, apiKey: r.apiKey }, data: { apiKey: seal(r.apiKey!.trim()) } });
    }
    console.log(`[seguranca] ${plain.length === 1 ? "chave de IA cifrada" : `${plain.length} chaves de IA cifradas`} no banco`);
  } catch (err) {
    console.error("[seguranca] falha ao cifrar a chave de IA", err);
  }
}
