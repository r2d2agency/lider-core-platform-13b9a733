import type { Request, Response, Router } from "express";
import type { Pdi, PdiGoal, PdiGoalStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { directTeam } from "../lib/direct-team.js";
import { notifyInApp } from "../lib/notifications.js";
import { completeChat } from "../lib/ai-gateway.js";
import { CADENCES, goalLate, goalStalled, nextReviewDate, pdiAgendaText, pdiEvent, pdiSummary, workingPdi } from "../lib/pdi-core.js";

/**
 * PDI na ficha do liderado (Minha equipe › Metas e PDI).
 * Rotas sob /:orgId/team/:membershipId, então o guard do teamRouter já
 * restringe o líder corporativo à própria equipe direta.
 *
 * Quem edita: o líder (autor do PDI ou líder direto atual: na empresa o PDI
 * fica com o liderado e o novo líder herda). Dono/RH veem tudo. O próprio
 * liderado vê o seu em Evolução › PDIs.
 */

const MAX_ACTIVE_GOALS_HINT = 3;

function badReq(res: Response, err: unknown) {
  return res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
}

async function isExec(userId: string, orgId: string) {
  const sup = await prisma.userRole.findFirst({ where: { userId, role: { in: ["super_admin", "neo_admin"] } } });
  if (sup) return true;
  const m = await prisma.membership.findFirst({ where: { userId, organizationId: orgId, role: { in: ["hr_admin", "franchise_owner"] } } });
  return !!m;
}

type Ctx = {
  orgId: string;
  membershipId: string;
  subjectUserId: string;
  firstName: string;
  canEdit: boolean;
  canSee: boolean;
};

async function ctxOf(req: Request, res: Response): Promise<Ctx | null> {
  const { orgId, membershipId } = req.params as { orgId: string; membershipId: string };
  const m = await prisma.membership.findFirst({
    where: { id: membershipId, organizationId: orgId },
    select: { userId: true, user: { select: { email: true, profile: { select: { fullName: true } } } } },
  });
  if (!m) {
    res.status(404).json({ error: "Not found" });
    return null;
  }
  const me = req.userId!;
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { kind: true } });
  const corporate = org?.kind === "corporate";
  let canEdit = me !== m.userId;
  if (canEdit && corporate) canEdit = (await directTeam(me, orgId)).has(membershipId);
  // Autor de PDI deste liderado continua editando o que escreveu.
  if (!canEdit && me !== m.userId) {
    canEdit = !!(await prisma.pdi.findFirst({
      where: { organizationId: orgId, subjectUserId: m.userId, authorId: me, status: { in: ["ativo", "rascunho"] } },
      select: { id: true },
    }));
  }
  const canSee = canEdit || me === m.userId || (await isExec(me, orgId));
  const full = m.user.profile?.fullName ?? m.user.email;
  return { orgId, membershipId, subjectUserId: m.userId, firstName: full.split(/[\s@]/)[0] || full, canEdit, canSee };
}

function deny(res: Response) {
  return res.status(403).json({ error: "Só o líder da pessoa edita o PDI." });
}

async function pdiOfCtx(c: Ctx, pdiId: string) {
  return prisma.pdi.findFirst({ where: { id: pdiId, organizationId: c.orgId, subjectUserId: c.subjectUserId } });
}
async function goalOfCtx(c: Ctx, goalId: string) {
  return prisma.pdiGoal.findFirst({
    where: { id: goalId, pdi: { organizationId: c.orgId, subjectUserId: c.subjectUserId } },
    include: { pdi: true },
  });
}

/** Na ativação e no PDI ativo: só uma meta sem ação ou prazo bloqueia. */
function missingBasics(goals: PdiGoal[]) {
  return goals.filter((g) => g.status !== "cancelado" && (!g.action?.trim() || !g.dueAt));
}

export function registerMemberPdi(router: Router) {
  // Tudo do PDI de uma pessoa: estado, metas, revisões, histórico.
  router.get("/:orgId/team/:membershipId/pdi", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      const [current, others, profile, nextOne, lastNineBox] = await Promise.all([
        workingPdi(c.orgId, c.subjectUserId),
        prisma.pdi.findMany({
          where: { organizationId: c.orgId, subjectUserId: c.subjectUserId, status: { notIn: ["ativo", "rascunho"] } },
          orderBy: [{ completedAt: "desc" }, { updatedAt: "desc" }],
          take: 10,
        }),
        prisma.teamMemberProfile.findUnique({ where: { membershipId: c.membershipId }, select: { roleTitle: true, developPoints: true } }),
        prisma.oneOnOne.findFirst({
          where: { organizationId: c.orgId, subjectUserId: c.subjectUserId, status: "scheduled", scheduledAt: { gte: new Date() } },
          orderBy: { scheduledAt: "asc" },
          select: { id: true, scheduledAt: true },
        }),
        prisma.nineBoxAssessment.findFirst({
          where: { organizationId: c.orgId, membershipId: c.membershipId },
          orderBy: { createdAt: "desc" },
          select: { id: true, quadrant: true, createdAt: true },
        }),
      ]);
      const full = current
        ? await prisma.pdi.findUnique({
            where: { id: current.id },
            include: {
              goals: { include: { evidences: { orderBy: { createdAt: "desc" } } }, orderBy: [{ createdAt: "asc" }] },
              reviews: { orderBy: { reviewedAt: "desc" }, take: 10 },
              events: { orderBy: { createdAt: "desc" }, take: 30 },
            },
          })
        : null;
      const author = full
        ? await prisma.user.findUnique({ where: { id: full.authorId }, select: { email: true, profile: { select: { fullName: true } } } })
        : null;
      const teamGoalIds = Array.from(new Set((full?.goals ?? []).map((g) => g.teamGoalId).filter((x): x is string => !!x)));
      const teamGoals = teamGoalIds.length
        ? await prisma.cycleGoal.findMany({ where: { id: { in: teamGoalIds } }, select: { id: true, title: true } })
        : [];
      const tgTitle = new Map(teamGoals.map((g) => [g.id, g.title]));
      const now = Date.now();
      const show = c.canSee;
      const lastCompleted = others.find((p) => p.status === "concluido") ?? null;

      res.json({
        canEdit: c.canEdit,
        canSee: c.canSee,
        maxGoalsHint: MAX_ACTIVE_GOALS_HINT,
        member: {
          userId: c.subjectUserId,
          firstName: c.firstName,
          roleTitle: profile?.roleTitle ?? null,
          developPoints: profile?.developPoints ?? [],
          profileComplete: !!profile?.roleTitle?.trim() && (profile?.developPoints?.length ?? 0) > 0,
        },
        summary: pdiSummary(full),
        nextOneOnOne: nextOne,
        lastNineBox,
        lastCompleted: lastCompleted
          ? { id: lastCompleted.id, title: show ? lastCompleted.title : null, completedAt: lastCompleted.completedAt ?? lastCompleted.updatedAt }
          : null,
        history: others.map((p) => ({
          id: p.id,
          title: show ? p.title : null,
          status: p.status,
          createdAt: p.createdAt,
          completedAt: p.completedAt,
        })),
        current: full
          ? {
              id: full.id,
              title: show ? full.title : null,
              focus: show ? full.focus : null,
              summary: show ? full.summary : null,
              status: full.status,
              reviewCadence: full.reviewCadence ?? "mensal",
              reviewAt: full.reviewAt,
              activatedAt: full.activatedAt,
              createdAt: full.createdAt,
              authorName: author?.profile?.fullName ?? author?.email ?? null,
              goals: full.goals.map((g) => ({
                id: g.id,
                title: show ? g.title : null,
                focusArea: show ? g.focusArea : null,
                action: show ? g.action : null,
                expectedEvidence: show ? g.expectedEvidence : null,
                evidence: show ? g.evidence : null,
                result: show ? g.result : null,
                dueAt: g.dueAt,
                status: g.status,
                progress: g.status === "concluido" ? 100 : g.progress,
                origin: g.origin,
                originRefId: g.originRefId,
                quadrant: g.quadrant,
                teamGoalId: g.teamGoalId,
                teamGoalTitle: g.teamGoalId ? tgTitle.get(g.teamGoalId) ?? null : null,
                lastUpdateAt: g.lastUpdateAt ?? g.createdAt,
                createdAt: g.createdAt,
                late: goalLate(g, now),
                stalled: goalStalled(g, now),
                evidences: show ? g.evidences.map((e) => ({ id: e.id, description: e.description, fileUrl: e.fileUrl, createdAt: e.createdAt })) : [],
              })),
              reviews: show ? full.reviews.map((r) => ({ id: r.id, notes: r.notes, reviewedAt: r.reviewedAt, oneOnOneId: r.oneOnOneId })) : [],
              events: full.events.map((e) => ({ id: e.id, kind: e.kind, text: show ? e.text : e.kind, createdAt: e.createdAt })),
            }
          : null,
      });
    } catch (err) {
      console.error("[member-pdi] get", err);
      badReq(res, err);
    }
  });

  // Pontos de partida do assistente: 9-Box, perfil, feedbacks, modelo do cargo.
  router.get("/:orgId/team/:membershipId/pdi/suggestions", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const since = new Date(Date.now() - 120 * 86_400_000);
      const [profile, nb, feedbacks, roles, current] = await Promise.all([
        prisma.teamMemberProfile.findUnique({ where: { membershipId: c.membershipId }, select: { roleTitle: true, developPoints: true } }),
        prisma.nineBoxAssessment.findFirst({
          where: { organizationId: c.orgId, membershipId: c.membershipId },
          orderBy: { createdAt: "desc" },
          select: { id: true, quadrant: true },
        }),
        prisma.feedbackRecord.findMany({
          where: {
            organizationId: c.orgId,
            subjectUserId: c.subjectUserId,
            authorId: req.userId!,
            createdAt: { gte: since },
            type: { notIn: ["positivo", "reconhecimento"] },
          },
          orderBy: { createdAt: "desc" },
          take: 6,
          select: { id: true, expectation: true, agreement: true, createdAt: true, type: true },
        }),
        prisma.roleAssignment.findMany({
          where: { membershipId: c.membershipId },
          select: { role: { select: { id: true, title: true, pdiTemplate: true } } },
        }),
        workingPdi(c.orgId, c.subjectUserId),
      ]);
      const openNineBox = current
        ? await prisma.pdiGoal.findMany({
            where: { pdiId: current.id, origin: "nine_box", status: { notIn: ["concluido", "cancelado"] } },
            select: { id: true, title: true, action: true, dueAt: true, quadrant: true },
          })
        : [];
      type TplItem = { title: string; focusArea?: string; action?: string; expectedEvidence?: string; dueInDays?: number };
      res.json({
        quadrant: nb?.quadrant ?? null,
        assessmentId: nb?.id ?? null,
        nineBoxGoals: openNineBox,
        profile: (profile?.developPoints ?? []).map((p) => ({ title: `Desenvolver ${p.charAt(0).toLowerCase()}${p.slice(1)}`, focusArea: p })),
        feedback: feedbacks.map((f) => ({
          refId: f.id,
          title: f.expectation.slice(0, 160),
          action: f.agreement ?? "",
          createdAt: f.createdAt,
        })),
        roles: roles
          .map((r) => ({
            id: r.role.id,
            title: r.role.title,
            items: (Array.isArray(r.role.pdiTemplate) ? (r.role.pdiTemplate as unknown as TplItem[]) : []).filter((i) => i && i.title),
          }))
          .filter((r) => r.items.length),
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  // IA: rascunho de metas a partir da 9-Box, do perfil e dos feedbacks.
  router.post("/:orgId/team/:membershipId/pdi/ai-suggestions", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const [profile, nb, feedbacks] = await Promise.all([
        prisma.teamMemberProfile.findUnique({
          where: { membershipId: c.membershipId },
          select: { roleTitle: true, developPoints: true, strengths: true, expectedDeliverables: true },
        }),
        prisma.nineBoxAssessment.findFirst({
          where: { organizationId: c.orgId, membershipId: c.membershipId },
          orderBy: { createdAt: "desc" },
          select: { quadrant: true, competencyScores: true, potentialScores: true },
        }),
        prisma.feedbackRecord.findMany({
          where: { organizationId: c.orgId, subjectUserId: c.subjectUserId, authorId: req.userId! },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { type: true, fact: true, expectation: true },
        }),
      ]);
      const ctx = [
        `Cargo: ${profile?.roleTitle ?? "não informado"}`,
        `Entregas esperadas: ${(profile?.expectedDeliverables ?? []).join("; ") || "—"}`,
        `Pontos fortes: ${(profile?.strengths ?? []).join("; ") || "—"}`,
        `O que precisa desenvolver: ${(profile?.developPoints ?? []).join("; ") || "—"}`,
        `Quadrante 9-Box: ${nb?.quadrant ?? "sem avaliação"}`,
        nb ? `Notas 9-Box: ${JSON.stringify({ competencia: nb.competencyScores, potencial: nb.potentialScores }).slice(0, 1500)}` : "",
        `Feedbacks recentes: ${feedbacks.map((f) => `[${f.type}] fato: ${f.fact} · esperado: ${f.expectation}`).join(" | ").slice(0, 2000) || "—"}`,
      ]
        .filter(Boolean)
        .join("\n");
      const text = await completeChat({
        temperature: 0.4,
        messages: [
          {
            role: "system",
            content:
              "Você ajuda líderes a montar PDIs práticos. Responda só com JSON válido, sem texto fora dele, no formato " +
              '{"goals":[{"title":"...","focusArea":"...","action":"...","expectedEvidence":"...","dueInDays":60}]}. ' +
              "No máximo 3 metas. Cada ação é concreta e observável, em português do Brasil, frases curtas. dueInDays entre 30 e 120.",
          },
          { role: "user", content: `Sugira metas de desenvolvimento para ${c.firstName}.\n${ctx}` },
        ],
      });
      const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
      const parsed = z
        .object({
          goals: z
            .array(
              z.object({
                title: z.string().min(2).max(200),
                focusArea: z.string().max(200).optional().nullable(),
                action: z.string().max(600).optional().nullable(),
                expectedEvidence: z.string().max(600).optional().nullable(),
                dueInDays: z.number().int().min(7).max(365).optional().nullable(),
              }),
            )
            .max(5),
        })
        .safeParse(JSON.parse(json || "{}"));
      if (!parsed.success) return res.status(502).json({ error: "A IA não devolveu sugestões válidas. Tente de novo." });
      res.json({ goals: parsed.data.goals.slice(0, 3) });
    } catch (err) {
      console.error("[member-pdi] ai", err);
      res.status(502).json({ error: "Não foi possível gerar sugestões agora." });
    }
  });

  const goalInput = z.object({
    title: z.string().trim().min(2, "Dê um título à meta.").max(300),
    focusArea: z.string().max(200).optional().nullable(),
    action: z.string().trim().min(2, "Toda meta precisa de uma ação.").max(2000),
    dueAt: z.string().datetime({ message: "Toda meta precisa de um prazo." }),
    expectedEvidence: z.string().max(2000).optional().nullable(),
    teamGoalId: z.string().uuid().optional().nullable(),
    origin: z.enum(["nine_box", "perfil", "feedback", "manual", "modelo_cargo", "ia"]).default("manual"),
    originRefId: z.string().uuid().optional().nullable(),
    quadrant: z.string().max(4).optional().nullable(),
  });

  const createSchema = z.object({
    title: z.string().trim().min(3).max(200).optional(),
    focus: z.string().max(500).optional().nullable(),
    reviewCadence: z.enum(CADENCES as [string, ...string[]]).default("mensal"),
    reviewAt: z.string().datetime().optional().nullable(),
    goals: z.array(goalInput).max(12).default([]),
    /** Metas que já estão no rascunho (ex.: vindas da 9-Box) e ficam. */
    keepGoalIds: z.array(z.string().uuid()).optional(),
    activate: z.boolean().default(false),
  });

  async function activate(c: Ctx, pdi: Pdi, actorId: string, cadence: string, reviewAt?: string | null) {
    const other = await prisma.pdi.findFirst({
      where: { organizationId: c.orgId, subjectUserId: c.subjectUserId, status: "ativo", id: { not: pdi.id } },
      select: { id: true },
    });
    if (other) throw new Error(`${c.firstName} já tem um PDI ativo. Conclua ou arquive o atual antes.`);
    const goals = await prisma.pdiGoal.findMany({ where: { pdiId: pdi.id } });
    if (!goals.filter((g) => g.status !== "cancelado").length) throw new Error("Adicione pelo menos uma meta antes de ativar.");
    const missing = missingBasics(goals);
    if (missing.length) throw new Error(`Defina ação e prazo em: ${missing.map((g) => g.title).join(", ")}.`);
    const when = reviewAt ? new Date(reviewAt) : nextReviewDate(cadence);
    const updated = await prisma.pdi.update({
      where: { id: pdi.id },
      data: { status: "ativo", activatedAt: new Date(), reviewCadence: cadence, reviewAt: when, startAt: new Date() },
    });
    await pdiEvent(pdi.id, "activated", `PDI ativado · revisão ${cadence} · próxima em ${when.toLocaleDateString("pt-BR")}`, actorId);
    if (c.subjectUserId !== actorId) {
      void notifyInApp({
        userId: c.subjectUserId,
        organizationId: c.orgId,
        title: "Seu PDI foi ativado",
        body: `${updated.title} · próxima revisão em ${when.toLocaleDateString("pt-BR")}`,
        linkUrl: "/app/pdis",
      }).catch(() => null);
    }
    return updated;
  }

  // Assistente: cria (ou completa) o rascunho e, se pedido, já ativa.
  router.post("/:orgId/team/:membershipId/pdi", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const data = createSchema.parse(req.body);
      let pdi = await workingPdi(c.orgId, c.subjectUserId);
      if (pdi && pdi.status === "ativo") throw new Error(`${c.firstName} já tem um PDI ativo. Edite as metas na aba.`);
      if (!pdi) {
        pdi = await prisma.pdi.create({
          data: {
            organizationId: c.orgId,
            subjectUserId: c.subjectUserId,
            authorId: req.userId!,
            title: data.title ?? `PDI de ${c.firstName}`,
            focus: data.focus ?? null,
            status: "rascunho",
            reviewCadence: data.reviewCadence,
            reviewAt: data.reviewAt ? new Date(data.reviewAt) : null,
          },
        });
        await pdiEvent(pdi.id, "created", "PDI criado como rascunho", req.userId!);
      } else {
        pdi = await prisma.pdi.update({
          where: { id: pdi.id },
          data: {
            ...(data.title ? { title: data.title } : {}),
            ...(data.focus !== undefined ? { focus: data.focus } : {}),
            reviewCadence: data.reviewCadence,
            ...(data.reviewAt !== undefined ? { reviewAt: data.reviewAt ? new Date(data.reviewAt) : null } : {}),
          },
        });
      }
      // Rascunho: metas que o líder desmarcou saem.
      if (data.keepGoalIds) {
        const drop = await prisma.pdiGoal.findMany({
          where: { pdiId: pdi.id, id: { notIn: data.keepGoalIds } },
          select: { id: true, title: true },
        });
        if (drop.length) await prisma.pdiGoal.deleteMany({ where: { id: { in: drop.map((d) => d.id) } } });
      }
      for (const g of data.goals) {
        const created = await prisma.pdiGoal.create({
          data: {
            pdiId: pdi.id,
            title: g.title,
            focusArea: g.focusArea ?? null,
            action: g.action,
            dueAt: new Date(g.dueAt),
            expectedEvidence: g.expectedEvidence ?? null,
            teamGoalId: g.teamGoalId ?? null,
            origin: g.origin,
            originRefId: g.originRefId ?? null,
            quadrant: g.quadrant ?? null,
            lastUpdateAt: new Date(),
            createdBy: req.userId!,
          },
        });
        await pdiEvent(pdi.id, "goal_added", `Meta adicionada: ${created.title}`, req.userId!, created.id);
      }
      if (data.activate) pdi = await activate(c, pdi, req.userId!, data.reviewCadence, data.reviewAt);
      res.status(201).json({ id: pdi.id, status: pdi.status, reviewAt: pdi.reviewAt });
    } catch (err) {
      badReq(res, err);
    }
  });

  router.patch("/:orgId/team/:membershipId/pdi/:pdiId", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const pdi = await pdiOfCtx(c, req.params.pdiId);
      if (!pdi) return res.status(404).json({ error: "Not found" });
      const data = z
        .object({
          title: z.string().trim().min(3).max(200).optional(),
          focus: z.string().max(500).optional().nullable(),
          summary: z.string().max(4000).optional().nullable(),
          reviewCadence: z.enum(CADENCES as [string, ...string[]]).optional(),
          reviewAt: z.string().datetime().optional().nullable(),
        })
        .parse(req.body);
      const updated = await prisma.pdi.update({
        where: { id: pdi.id },
        data: {
          ...(data.title ? { title: data.title } : {}),
          ...(data.focus !== undefined ? { focus: data.focus } : {}),
          ...(data.summary !== undefined ? { summary: data.summary } : {}),
          ...(data.reviewCadence ? { reviewCadence: data.reviewCadence } : {}),
          ...(data.reviewAt !== undefined ? { reviewAt: data.reviewAt ? new Date(data.reviewAt) : null } : {}),
        },
      });
      res.json(updated);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/:orgId/team/:membershipId/pdi/:pdiId/activate", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const pdi = await pdiOfCtx(c, req.params.pdiId);
      if (!pdi) return res.status(404).json({ error: "Not found" });
      if (pdi.status === "ativo") return res.json(pdi);
      const data = z
        .object({ reviewCadence: z.enum(CADENCES as [string, ...string[]]).optional(), reviewAt: z.string().datetime().optional().nullable() })
        .parse(req.body ?? {});
      const updated = await activate(c, pdi, req.userId!, data.reviewCadence ?? pdi.reviewCadence ?? "mensal", data.reviewAt);
      res.json(updated);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/:orgId/team/:membershipId/pdi/:pdiId/:action(complete|archive)", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const pdi = await pdiOfCtx(c, req.params.pdiId);
      if (!pdi) return res.status(404).json({ error: "Not found" });
      const complete = req.params.action === "complete";
      const summary = z.object({ summary: z.string().max(4000).optional().nullable() }).parse(req.body ?? {}).summary;
      const updated = await prisma.pdi.update({
        where: { id: pdi.id },
        data: {
          status: complete ? "concluido" : "arquivado",
          ...(complete ? { completedAt: new Date() } : {}),
          ...(summary ? { summary } : {}),
        },
      });
      await pdiEvent(pdi.id, complete ? "completed" : "archived", complete ? "PDI concluído" : "PDI arquivado", req.userId!);
      res.json(updated);
    } catch (err) {
      badReq(res, err);
    }
  });

  // Nova meta num PDI existente (rascunho ou ativo).
  router.post("/:orgId/team/:membershipId/pdi/:pdiId/goals", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const pdi = await pdiOfCtx(c, req.params.pdiId);
      if (!pdi) return res.status(404).json({ error: "Not found" });
      const g = goalInput.parse(req.body);
      const created = await prisma.pdiGoal.create({
        data: {
          pdiId: pdi.id,
          title: g.title,
          focusArea: g.focusArea ?? null,
          action: g.action,
          dueAt: new Date(g.dueAt),
          expectedEvidence: g.expectedEvidence ?? null,
          teamGoalId: g.teamGoalId ?? null,
          origin: g.origin,
          originRefId: g.originRefId ?? null,
          quadrant: g.quadrant ?? null,
          lastUpdateAt: new Date(),
          createdBy: req.userId!,
        },
      });
      await pdiEvent(pdi.id, "goal_added", `Meta adicionada: ${created.title}`, req.userId!, created.id);
      res.status(201).json(created);
    } catch (err) {
      badReq(res, err);
    }
  });

  const goalPatch = z.object({
    title: z.string().trim().min(2).max(300).optional(),
    focusArea: z.string().max(200).optional().nullable(),
    action: z.string().trim().min(2, "Toda meta precisa de uma ação.").max(2000).optional(),
    dueAt: z.string().datetime().optional(),
    expectedEvidence: z.string().max(2000).optional().nullable(),
    teamGoalId: z.string().uuid().optional().nullable(),
    progress: z.number().int().min(0).max(100).optional(),
    status: z.enum(["a_fazer", "em_andamento", "concluido", "bloqueado", "cancelado"]).optional(),
    notes: z.string().max(4000).optional().nullable(),
    result: z.string().max(4000).optional().nullable(),
  });

  router.patch("/:orgId/team/:membershipId/pdi/goals/:goalId", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const goal = await goalOfCtx(c, req.params.goalId);
      if (!goal) return res.status(404).json({ error: "Not found" });
      const d = goalPatch.parse(req.body);
      let status: PdiGoalStatus | undefined = d.status;
      let progress = d.progress;
      if (status === "concluido") progress = 100;
      else if (progress === 100 && !status) status = "concluido";
      else if (progress !== undefined && progress > 0 && !status && goal.status === "a_fazer") status = "em_andamento";
      if (status && status !== "concluido" && goal.status === "concluido" && progress === undefined) progress = Math.min(goal.progress, 90);
      const updated = await prisma.pdiGoal.update({
        where: { id: goal.id },
        data: {
          ...(d.title ? { title: d.title } : {}),
          ...(d.focusArea !== undefined ? { focusArea: d.focusArea } : {}),
          ...(d.action ? { action: d.action } : {}),
          ...(d.dueAt ? { dueAt: new Date(d.dueAt) } : {}),
          ...(d.expectedEvidence !== undefined ? { expectedEvidence: d.expectedEvidence } : {}),
          ...(d.teamGoalId !== undefined ? { teamGoalId: d.teamGoalId } : {}),
          ...(d.notes !== undefined ? { notes: d.notes } : {}),
          ...(d.result !== undefined ? { result: d.result } : {}),
          ...(progress !== undefined ? { progress } : {}),
          ...(status ? { status, doneAt: status === "concluido" ? goal.doneAt ?? new Date() : null } : {}),
          ...(progress !== undefined || status ? { lastUpdateAt: new Date() } : {}),
        },
      });
      if (status && status !== goal.status) {
        await pdiEvent(
          goal.pdiId,
          status === "concluido" ? "goal_done" : "goal_status",
          status === "concluido" ? `Meta concluída: ${updated.title}` : `${updated.title}: ${status.replace("_", " ")}`,
          req.userId!,
          goal.id,
        );
      } else if (progress !== undefined && progress !== goal.progress) {
        await pdiEvent(goal.pdiId, "progress", `${updated.title}: andamento ${goal.progress}% → ${progress}%`, req.userId!, goal.id);
      }
      res.json(updated);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.delete("/:orgId/team/:membershipId/pdi/goals/:goalId", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const goal = await goalOfCtx(c, req.params.goalId);
      if (!goal) return res.status(404).json({ error: "Not found" });
      await prisma.pdiGoal.delete({ where: { id: goal.id } });
      await pdiEvent(goal.pdiId, "goal_removed", `Meta removida: ${goal.title}`, req.userId!);
      res.status(204).end();
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/:orgId/team/:membershipId/pdi/goals/:goalId/evidence", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const goal = await goalOfCtx(c, req.params.goalId);
      if (!goal) return res.status(404).json({ error: "Not found" });
      const d = z
        .object({ description: z.string().trim().min(2, "Descreva a evidência.").max(2000), fileUrl: z.string().url().max(1000).optional().nullable() })
        .parse(req.body);
      const ev = await prisma.pdiGoalEvidence.create({
        data: { goalId: goal.id, description: d.description, fileUrl: d.fileUrl ?? null, createdBy: req.userId! },
      });
      await prisma.pdiGoal.update({ where: { id: goal.id }, data: { lastUpdateAt: new Date() } });
      await pdiEvent(goal.pdiId, "evidence", `Evidência em “${goal.title}”: ${d.description}`, req.userId!, goal.id);
      res.status(201).json(ev);
    } catch (err) {
      badReq(res, err);
    }
  });

  // Leva uma meta (ou o PDI todo) para a pauta do próximo 1:1 agendado.
  router.post("/:orgId/team/:membershipId/pdi/to-next-one-on-one", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const { goalId } = z.object({ goalId: z.string().uuid().optional().nullable() }).parse(req.body ?? {});
      const next = await prisma.oneOnOne.findFirst({
        where: { organizationId: c.orgId, subjectUserId: c.subjectUserId, status: "scheduled", scheduledAt: { gte: new Date() } },
        orderBy: { scheduledAt: "asc" },
        include: { items: { select: { content: true, orderIndex: true } } },
      });
      if (!next) return res.status(409).json({ error: `Nenhum 1:1 agendado com ${c.firstName}. Agende um primeiro.`, code: "no_one_on_one" });
      let content: string | null = null;
      if (goalId) {
        const g = await goalOfCtx(c, goalId);
        if (!g) return res.status(404).json({ error: "Not found" });
        content = `PDI: conversar sobre a meta “${g.title}”${g.dueAt ? ` (prazo ${g.dueAt.toLocaleDateString("pt-BR")})` : ""} e atualizar o andamento`;
      } else {
        content = await pdiAgendaText(c.orgId, c.subjectUserId, next.scheduledAt);
      }
      if (!content) return res.status(400).json({ error: "Nada do PDI para levar ao 1:1." });
      if (!next.items.some((i) => i.content === content)) {
        await prisma.oneOnOneItem.create({
          data: { oneOnOneId: next.id, kind: "development", content, orderIndex: Math.max(0, ...next.items.map((i) => i.orderIndex)) + 1 },
        });
      }
      res.json({ oneOnOneId: next.id, scheduledAt: next.scheduledAt });
    } catch (err) {
      badReq(res, err);
    }
  });

  // Revisão do PDI (no 1:1 ou fora dele): recalcula a próxima data pela cadência.
  router.post("/:orgId/team/:membershipId/pdi/:pdiId/reviews", async (req, res) => {
    try {
      const c = await ctxOf(req, res);
      if (!c) return;
      if (!c.canEdit) return deny(res);
      const pdi = await pdiOfCtx(c, req.params.pdiId);
      if (!pdi) return res.status(404).json({ error: "Not found" });
      const d = z
        .object({ notes: z.string().max(4000).optional().nullable(), oneOnOneId: z.string().uuid().optional().nullable() })
        .parse(req.body ?? {});
      const next = nextReviewDate(pdi.reviewCadence);
      const r = await prisma.pdiReview.create({
        data: { pdiId: pdi.id, notes: d.notes ?? null, oneOnOneId: d.oneOnOneId ?? null, reviewedBy: req.userId! },
      });
      await prisma.pdi.update({ where: { id: pdi.id }, data: { reviewAt: next } });
      await pdiEvent(pdi.id, "review", `PDI revisado${d.oneOnOneId ? " no 1:1" : ""} · próxima revisão em ${next.toLocaleDateString("pt-BR")}`, req.userId!);
      res.status(201).json({ ...r, nextReviewAt: next });
    } catch (err) {
      badReq(res, err);
    }
  });
}
