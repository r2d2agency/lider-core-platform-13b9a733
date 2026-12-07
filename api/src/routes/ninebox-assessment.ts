import type { Response, Router } from "express";
import { z } from "zod";
import type { PdiGoal } from "@prisma/client";
import { prisma } from "../prisma.js";
import { ensureWorkingPdi, goalToNbStatus, NB_TO_GOAL, pdiEvent, workingPdi } from "../lib/pdi-core.js";

/** Meta do PDI no formato que o painel da 9-Box já usa. */
function goalAsAction(g: PdiGoal) {
  return {
    id: g.id,
    title: g.title,
    origin: g.origin === "nine_box" ? "suggested" : "custom",
    pdiOrigin: g.origin,
    quadrant: g.quadrant,
    dueAt: g.dueAt,
    responsible: g.responsible,
    notes: g.notes ?? g.action,
    status: goalToNbStatus(g.status),
    result: g.result,
    evidence: g.evidence,
    doneAt: g.doneAt,
    createdAt: g.createdAt,
  };
}

/**
 * Nine Box por critérios (especificação Neo Pessoas):
 * eixo vertical = competências / aderência ao cargo, eixo horizontal = potencial.
 * Cada critério recebe nota 1–5 ou "sem evidências" (null, fora da média).
 * Média 1,00–2,49 baixo · 2,50–3,49 médio · 3,50–5,00 alto.
 * Toda avaliação nova é um registro novo — o histórico nunca é sobrescrito.
 *
 * As rotas ficam sob /:orgId/team/:membershipId, então o guard de escopo do
 * teamRouter já garante que o líder só avalia gente da própria equipe.
 */

export const POTENTIAL_CRITERIA = [
  { key: "learning", label: "Capacidade de aprendizagem" },
  { key: "adaptability", label: "Adaptabilidade" },
  { key: "autonomy", label: "Autonomia e iniciativa" },
  { key: "bigger_challenges", label: "Capacidade para desafios maiores" },
];

export const BASE_COMPETENCY_CRITERIA = [
  { key: "technical", label: "Domínio técnico da função" },
  { key: "deliveries", label: "Qualidade e consistência das entregas" },
  { key: "responsibilities", label: "Cumprimento das responsabilidades do cargo" },
  { key: "behaviors", label: "Comportamentos e valores esperados" },
];

/** Mínimo de critérios avaliados para gerar classificação (senão "avaliação incompleta"). */
const MIN_RATIO = 0.75;

export function levelOf(avg: number | null): number | null {
  if (avg == null) return null;
  if (avg < 2.5) return 1;
  if (avg < 3.5) return 2;
  return 3;
}

export function quadrantOf(competencyLevel: number | null, potentialLevel: number | null) {
  if (!competencyLevel || !potentialLevel) return null;
  return `${competencyLevel}${potentialLevel === 3 ? "A" : potentialLevel === 2 ? "B" : "C"}`;
}

function average(scores: Array<{ score: number | null }>, total: number) {
  const valid = scores.map((s) => s.score).filter((s): s is number => typeof s === "number");
  if (!total || valid.length / total < MIN_RATIO) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
}

const scoreItem = z.object({
  key: z.string().min(1).max(80),
  label: z.string().min(1).max(200),
  score: z.number().int().min(1).max(5).nullable(),
});

const assessmentSchema = z.object({
  competencyScores: z.array(scoreItem).min(1).max(20),
  potentialScores: z.array(scoreItem).length(POTENTIAL_CRITERIA.length),
  aspiration: z.enum(["low", "medium", "high", "unknown"]).nullable().optional(),
  evidenceNotes: z.string().max(4000).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  cycleId: z.string().uuid().nullable().optional(),
});

const actionSchema = z.object({
  title: z.string().min(2).max(300),
  origin: z.enum(["suggested", "custom"]).default("custom"),
  dueAt: z.string().datetime().nullable().optional(),
  responsible: z.string().max(200).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  assessmentId: z.string().uuid().nullable().optional(),
  quadrant: z.string().max(4).nullable().optional(),
});

const actionPatch = z.object({
  title: z.string().min(2).max(300).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  responsible: z.string().max(200).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  status: z.enum(["todo", "doing", "done", "canceled"]).optional(),
  result: z.string().max(4000).nullable().optional(),
  evidence: z.string().max(4000).nullable().optional(),
});

function badReq(res: Response, err: unknown) {
  return res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
}

async function competencyCriteria(membershipId: string) {
  const roles = await prisma.roleAssignment.findMany({
    where: { membershipId },
    select: { role: { select: { title: true, competencies: true } } },
  });
  const extra = Array.from(new Set(roles.flatMap((r) => r.role.competencies).map((c) => c.trim()).filter(Boolean)))
    .slice(0, 8)
    .map((c) => ({ key: `role:${c.toLowerCase().slice(0, 60)}`, label: c }));
  return { criteria: [...BASE_COMPETENCY_CRITERIA, ...extra], roles: roles.map((r) => r.role.title) };
}

export function registerNineBoxAssessment(router: Router) {
  // Tudo da Nine Box de uma pessoa: critérios, histórico, plano e evidências do app.
  router.get("/:orgId/team/:membershipId/ninebox", async (req, res) => {
    try {
      const { orgId, membershipId } = req.params;
      const m = await prisma.membership.findFirst({
        where: { id: membershipId, organizationId: orgId },
        select: { id: true, userId: true },
      });
      if (!m) return res.status(404).json({ error: "Not found" });
      const since = new Date(Date.now() - 180 * 86_400_000);
      const current = await workingPdi(orgId, m.userId);
      const [comp, assessments, goals, feedbacks, pdis] = await Promise.all([
        competencyCriteria(membershipId),
        prisma.nineBoxAssessment.findMany({ where: { organizationId: orgId, membershipId }, orderBy: { createdAt: "desc" }, take: 30 }),
        current
          ? prisma.pdiGoal.findMany({ where: { pdiId: current.id }, orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }] })
          : Promise.resolve([] as PdiGoal[]),
        prisma.feedbackRecord.count({ where: { organizationId: orgId, subjectUserId: m.userId, createdAt: { gte: since } } }),
        prisma.pdi.findMany({ where: { organizationId: orgId, subjectUserId: m.userId }, select: { status: true } }),
      ]);
      const assessorIds = Array.from(new Set(assessments.map((a) => a.assessorUserId)));
      const assessors = assessorIds.length
        ? await prisma.user.findMany({ where: { id: { in: assessorIds } }, select: { id: true, email: true, profile: { select: { fullName: true } } } })
        : [];
      const nameOf = new Map(assessors.map((u) => [u.id, u.profile?.fullName ?? u.email]));
      const pdiByStatus: Record<string, number> = {};
      for (const p of pdis) pdiByStatus[p.status] = (pdiByStatus[p.status] ?? 0) + 1;
      res.json({
        criteria: { competency: comp.criteria, potential: POTENTIAL_CRITERIA },
        roles: comp.roles,
        assessments: assessments.map((a) => ({ ...a, assessorName: nameOf.get(a.assessorUserId) ?? null })),
        // As ações do plano são as metas do PDI em uso (uma fonte só).
        actions: goals.map(goalAsAction),
        pdi: current ? { id: current.id, status: current.status } : null,
        evidence: { feedbacks6m: feedbacks, pdis: pdis.length, pdiByStatus },
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  // Nova avaliação: calcula as médias, a faixa e o quadrante, e posiciona na matriz da equipe.
  router.post("/:orgId/team/:membershipId/ninebox/assessments", async (req, res) => {
    try {
      const { orgId, membershipId } = req.params;
      const m = await prisma.membership.findFirst({ where: { id: membershipId, organizationId: orgId }, select: { id: true, userId: true } });
      if (!m) return res.status(404).json({ error: "Not found" });
      const data = assessmentSchema.parse(req.body);
      const keys = new Set(data.potentialScores.map((s) => s.key));
      if (!POTENTIAL_CRITERIA.every((c) => keys.has(c.key))) throw new Error("Critérios de potencial inválidos.");

      const competencyAvg = average(data.competencyScores, data.competencyScores.length);
      const potentialAvg = average(data.potentialScores, POTENTIAL_CRITERIA.length);
      const competencyLevel = levelOf(competencyAvg);
      const potentialLevel = levelOf(potentialAvg);
      const quadrant = quadrantOf(competencyLevel, potentialLevel);

      const created = await prisma.$transaction(async (tx) => {
        const a = await tx.nineBoxAssessment.create({
          data: {
            organizationId: orgId,
            membershipId,
            assessorUserId: req.userId!,
            cycleId: data.cycleId ?? null,
            competencyScores: data.competencyScores,
            potentialScores: data.potentialScores,
            competencyAvg,
            potentialAvg,
            competencyLevel,
            potentialLevel,
            quadrant,
            aspiration: data.aspiration ?? null,
            evidenceNotes: data.evidenceNotes ?? null,
            notes: data.notes ?? null,
          },
        });
        // Só reposiciona a matriz quando a avaliação está completa.
        if (competencyLevel && potentialLevel) {
          await tx.teamMemberProfile.upsert({
            where: { membershipId },
            update: { performanceLevel: competencyLevel, potentialLevel, updatedBy: req.userId! },
            create: {
              organizationId: orgId,
              membershipId,
              autonomyLevel: "n2_acompanho",
              performanceLevel: competencyLevel,
              potentialLevel,
              updatedBy: req.userId!,
            },
          });
        }
        return a;
      });
      res.status(201).json(created);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/:orgId/team/:membershipId/ninebox/actions", async (req, res) => {
    try {
      const { orgId, membershipId } = req.params;
      const m = await prisma.membership.findFirst({ where: { id: membershipId, organizationId: orgId }, select: { id: true, userId: true } });
      if (!m) return res.status(404).json({ error: "Not found" });
      const data = actionSchema.parse(req.body);
      // A ação entra no PDI; sem PDI, nasce um rascunho.
      const { pdi } = await ensureWorkingPdi(orgId, m.userId, req.userId!);
      const due = data.dueAt ? new Date(data.dueAt) : new Date(Date.now() + 60 * 86_400_000);
      const created = await prisma.pdiGoal.create({
        data: {
          pdiId: pdi.id,
          title: data.title,
          action: data.notes ?? data.title,
          dueAt: due,
          origin: data.origin === "suggested" || data.assessmentId ? "nine_box" : "manual",
          originRefId: data.assessmentId ?? null,
          quadrant: data.quadrant ?? null,
          responsible: data.responsible ?? null,
          notes: data.notes ?? null,
          lastUpdateAt: new Date(),
          createdBy: req.userId!,
        },
      });
      await pdiEvent(pdi.id, "goal_added", `Meta adicionada pela 9-Box: ${created.title}`, req.userId!, created.id);
      res.status(201).json(goalAsAction(created));
    } catch (err) {
      badReq(res, err);
    }
  });

  router.patch("/:orgId/team/:membershipId/ninebox/actions/:actionId", async (req, res) => {
    try {
      const { orgId, membershipId, actionId } = req.params;
      const m = await prisma.membership.findFirst({ where: { id: membershipId, organizationId: orgId }, select: { userId: true } });
      if (!m) return res.status(404).json({ error: "Not found" });
      const found = await prisma.pdiGoal.findFirst({ where: { id: actionId, pdi: { organizationId: orgId, subjectUserId: m.userId } } });
      if (!found) return res.status(404).json({ error: "Not found" });
      const data = actionPatch.parse(req.body);
      const status = data.status !== undefined ? NB_TO_GOAL[data.status] : undefined;
      const updated = await prisma.pdiGoal.update({
        where: { id: actionId },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.dueAt !== undefined && data.dueAt ? { dueAt: new Date(data.dueAt) } : {}),
          ...(data.responsible !== undefined ? { responsible: data.responsible } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          ...(data.result !== undefined ? { result: data.result } : {}),
          ...(data.evidence !== undefined ? { evidence: data.evidence } : {}),
          ...(status
            ? {
                status,
                doneAt: status === "concluido" ? found.doneAt ?? new Date() : null,
                ...(status === "concluido" ? { progress: 100 } : {}),
              }
            : {}),
          lastUpdateAt: new Date(),
        },
      });
      if (status && status !== found.status)
        await pdiEvent(found.pdiId, status === "concluido" ? "goal_done" : "goal_status", `${updated.title}: ${status.replace("_", " ")}`, req.userId!, found.id);
      res.json(goalAsAction(updated));
    } catch (err) {
      badReq(res, err);
    }
  });
}
