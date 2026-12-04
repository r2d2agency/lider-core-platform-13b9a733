import { prisma } from "../prisma.js";

/**
 * O sabotador "Vítima" foi gravado como "Vitimia". Corrige o que já está
 * salvo. Idempotente: só toca linhas que ainda têm a grafia antiga.
 */
export async function fixSaboteurNames() {
  try {
    await prisma.$executeRawUnsafe(
      `UPDATE leader_profiles SET sabotages = array_replace(sabotages, 'Vitimia', 'Vítima') WHERE 'Vitimia' = ANY(sabotages)`,
    );
    for (const [table, column] of [
      ["leader_profiles", "sabotage_scores"],
      ["subordinate_assessments", "sabotage_scores"],
      ["leader_assessment_records", "summary"],
    ] as const) {
      await prisma.$executeRawUnsafe(
        `UPDATE ${table} SET ${column} = replace(${column}::text, '"Vitimia"', '"Vítima"')::jsonb WHERE ${column}::text LIKE '%"Vitimia"%'`,
      );
    }
  } catch (err) {
    console.error("[bootstrap] falha ao corrigir nome do sabotador", err);
  }
}
