import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { hasOneOnOneRhythm, upcomingOneOnOnes } from "../lib/one-on-one-rituals.js";
import { goalLate, goalStalled } from "../lib/pdi-core.js";
import { requireAuth } from "../auth.js";
import { resolveOrgContext } from "../lib/org-access.js";
import { computeScoreForUser } from "./evolution.routes.js";
import { ritualAccess, ownRitualsWhere, visibleRitualsWhere } from "../lib/ritual-scope.js";
import { plural } from "../lib/plural.js";

/**
 * Rotas do "eu logado" — dados agregados para a Home (Briefing do dia),
 * jornada inicial (onboarding pós mentoria Neo) e importação do CORE DNA.
 *
 * O app do líder deve ser DESACOPLADO da metodologia: essas rotas leem
 * jornadas/assessments criados pelo admin Neo e devolvem o mínimo que a Home
 * precisa exibir.
 */
export const meRouter = Router();
meRouter.use(requireAuth);

// GET /me/trajectory — ambientes arquivados do líder ("currículo/evolução").
// Os dados são agregados por userId: o histórico pertence à pessoa, não à org.
meRouter.get("/trajectory", async (req, res) => {
  const userId = req.userId!;
  const archived = await prisma.membership.findMany({
    where: { userId, status: "archived" },
    include: { organization: { select: { id: true, name: true, slug: true, kind: true } } },
    orderBy: { archivedAt: "desc" },
  });
  const orgIds = archived.map((m) => m.organizationId);
  const [profiles, cycles, pdis] = await Promise.all([
    prisma.leaderProfile.findMany({
      where: { userId, organizationId: { in: orgIds } },
      select: { organizationId: true, assessmentAt: true, createdAt: true, updatedAt: true },
    }),
    prisma.cycle.findMany({
      where: { createdBy: userId, organizationId: { in: orgIds } },
      select: { organizationId: true, id: true, name: true, status: true, createdAt: true },
    }).catch(() => []),
    prisma.pdi.findMany({
      where: { subjectUserId: userId, organizationId: { in: orgIds } },
      select: { organizationId: true, id: true, createdAt: true, updatedAt: true },
    }).catch(() => []),
  ]);
  res.json(
    archived.map((m) => ({
      organization: m.organization,
      archivedAt: m.archivedAt,
      role: m.role,
      assessmentAt: profiles.find((p) => p.organizationId === m.organizationId)?.assessmentAt ?? null,
      cycles: cycles.filter((c) => c.organizationId === m.organizationId),
      pdiCount: pdis.filter((p) => p.organizationId === m.organizationId).length,
    })),
  );
});

// GET /me/home/briefing
// Devolve o "o que precisa da minha atenção hoje?".
meRouter.get("/home/briefing", async (req, res) => {
  const userId = req.userId!;
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfWeek = new Date(startOfDay);
  endOfWeek.setDate(endOfWeek.getDate() + 7);

  const [profile, notifications, dna] = await Promise.all([
    prisma.profile.findUnique({
      where: { id: userId },
      select: {
        fullName: true,
        onboardingCompletedAt: true,
        onboardingSteps: true,
        didNeoMentorship: true,
      },
    }),
    prisma.notificationLog
      .findMany({
        where: { userId, channel: "in_app", readAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, title: true, body: true, linkUrl: true, createdAt: true },
      })
      .catch(() => []),
    prisma.leaderDNA
      .findUnique({ where: { userId }, select: { scores: true, strengths: true, improvements: true, updatedAt: true } })
      .catch(() => null),
  ]);

  // Próxima jornada inicial disponível (usada no onboarding pós-mentoria)
  const initialJourney = await prisma.journey
    .findFirst({
      where: { isInitial: true, status: "active" },
      orderBy: { updatedAt: "desc" },
      select: { id: true, slug: true, name: true, description: true },
    })
    .catch(() => null);

  res.json({
    generatedAt: new Date().toISOString(),
    greeting: buildGreeting(profile?.fullName ?? null),
    profile: {
      fullName: profile?.fullName ?? null,
      onboardingCompletedAt: profile?.onboardingCompletedAt ?? null,
      didNeoMentorship: profile?.didNeoMentorship ?? false,
    },
    dna: dna ?? null,
    initialJourney,
    notifications: notifications.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      linkUrl: n.linkUrl,
      createdAt: n.createdAt,
    })),
    windows: {
      today: startOfDay.toISOString(),
      weekEnd: endOfWeek.toISOString(),
    },
  });
});

function buildGreeting(name: string | null): string {
  const first = (name ?? "").trim().split(" ")[0];
  return first ? `Olá, ${first}` : "Olá";
}

// ============================================================
// GET /me/home/attention — "Quem precisa da sua atenção"
// Agrega fatos reais do sistema: liderados sem 1:1, feedbacks pendentes,
// delegações atrasadas e próximos rituais. Mais o CORE Score atual.
// ============================================================
type AttentionItem = {
  id: string;
  title: string;
  reason: string;
  severity: "high" | "medium" | "low";
  kind: "one_on_one" | "feedback" | "delegation" | "ritual" | "onboarding" | "pdi" | "nr1" | "goal_analysis";
  link: string | null;
  linkSearch?: Record<string, string>;
  /** Ações que resolvem o item ali mesmo, no Hoje. */
  actions?: AttentionItemAction[];
};
type AttentionItemAction =
  | { label: string; kind: "pdi_to_one_on_one"; membershipId: string; goalId: string }
  | { label: string; kind: "schedule_one_on_one"; subjectUserId?: string }
  | { label: string; kind: "delegation_done"; delegationId: string }
  | { label: string; kind: "feedback_done"; feedbackId: string };

const DAY = 86_400_000;

meRouter.get("/home/attention", async (req, res) => {
  const userId = req.userId!;
  const now = new Date();
  try {
    const requestedOrgId = typeof req.query.orgId === "string" ? req.query.orgId : null;
    const orgId = await resolveOrgContext(userId, requestedOrgId);
    if (requestedOrgId && !orgId) {
      return res.status(403).json({ error: "Forbidden" });
    }
    if (!orgId) {
      return res.json({ generatedAt: now.toISOString(), items: [], total: 0, coreScore: null });
    }

    const recentOneOnOneSince = new Date(now.getTime() - 30 * DAY);
    const upcomingWindowEnd = new Date(now.getTime() + 14 * DAY);

    const [profile, myMembership, pdis, snapshots, snapshot, directReports, coachedSubjects] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: userId },
        select: { onboardingSteps: true, onboardingCompletedAt: true }
      }),
      prisma.membership.findFirst({
        where: { userId, organizationId: orgId },
        select: { id: true },
      }),
      prisma.pdi.findMany({
        where: {
          organizationId: orgId,
          OR: [{ subjectUserId: userId }, { authorId: userId }],
        },
        select: { id: true, status: true },
      }),
      prisma.pdiSnapshot.findMany({
        where: { organizationId: orgId, subjectUserId: userId },
        select: { id: true, radarSnapshot: true },
        orderBy: { version: "desc" },
        take: 2
      }),
      prisma.leadershipScoreSnapshot.findFirst({
        where: { organizationId: orgId, userId },
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        select: { score: true }
      }),
      prisma.membership.findMany({
        where: { organizationId: orgId, directLeaderId: userId },
        include: { user: { include: { profile: true } } },
        take: 50
      }),
      prisma.oneOnOne.findMany({
        where: { organizationId: orgId, leaderId: userId },
        distinct: ["subjectUserId"],
        select: { subjectUserId: true },
        take: 50,
      })
    ]);

    // Mesma regra de visibilidade da tela de rituais; janela de 7 dias.
    const access = await ritualAccess(userId, orgId);
    const [upcomingOccurrences, activeRituals] = await Promise.all([
      prisma.ritualOccurrence.findMany({
        where: {
          ritual: { organizationId: orgId, AND: [visibleRitualsWhere(access)] },
          scheduledAt: { gte: now, lte: new Date(now.getTime() + 7 * DAY) },
          status: { in: ["scheduled", "in_progress"] },
        },
        take: 5,
      }),
      prisma.ritual.count({ where: { organizationId: orgId, status: "active", AND: [ownRitualsWhere(access)] } }),
    ]);

    const items: AttentionItem[] = [];

    const reportIds = new Set<string>(directReports.map((m) => m.userId));
    for (const row of coachedSubjects) {
      if (row.subjectUserId && row.subjectUserId !== userId) reportIds.add(row.subjectUserId);
    }

    const reportMemberships =
      directReports.length > 0 && directReports.length === reportIds.size
        ? directReports
        : reportIds.size === 0
          ? []
          : await prisma.membership.findMany({
              where: { organizationId: orgId, userId: { in: [...reportIds] } },
              include: { user: { include: { profile: true } } },
              take: 50,
            });

    const recentOneOnOnes = reportIds.size === 0
      ? []
      : await prisma.oneOnOne.findMany({
          where: {
            organizationId: orgId,
            leaderId: userId,
            subjectUserId: { in: [...reportIds] },
            status: { not: "canceled" },
            scheduledAt: { gte: recentOneOnOneSince },
          },
          orderBy: { scheduledAt: "desc" },
          select: { subjectUserId: true, scheduledAt: true, status: true },
        });

    const latestBySubject = new Map<string, (typeof recentOneOnOnes)[number]>();
    for (const row of recentOneOnOnes) {
      if (!latestBySubject.has(row.subjectUserId)) latestBySubject.set(row.subjectUserId, row);
    }

    // 1. Status do Perfil/Onboarding
    if (!profile?.onboardingCompletedAt) {
      const steps = profile?.onboardingSteps && typeof profile.onboardingSteps === "object"
        ? Object.keys(profile.onboardingSteps as Record<string, unknown>)
        : [];
      const totalSteps = 4;
      const pct = Math.round((steps.length / totalSteps) * 100);
      items.push({
        id: "profile-incomplete",
        title: "Meu Perfil",
        reason: `Perfil incompleto — ${pct}% (Limitadores pendentes)`,
        severity: "high",
        kind: "onboarding",
        link: "/app/profile"
      });
    }

    // 2. Status do PDI pessoal (consolidado via PdiSnapshot na Jornada CORE)
    const lastSnapshot = snapshots?.[0];
    const prevSnapshot = snapshots?.[1];
    
    const activePdis = pdis.filter((p) => p.status === "ativo").length;
    const concludedPdis = pdis.filter((p) => p.status === "concluido").length;

    if (pdis.length === 0) {
      items.push({
        id: "pdi-none",
        title: "Meu PDI",
        reason: "PDI não iniciado",
        severity: "high",
        kind: "pdi",
        link: "/app/consciencia/pdi"
      });
    } else if (activePdis === 0 && concludedPdis > 0) {
      items.push({
        id: "pdi-ready-next",
        title: "Próximo ciclo de evolução",
        reason: `Você concluiu ${plural(concludedPdis, "ciclo", "ciclos")}. Já pode gerar um novo PDI.`,
        severity: "low",
        kind: "pdi",
        link: "/app/consciencia/pdi",
      });
    } else if (lastSnapshot && prevSnapshot && lastSnapshot.radarSnapshot && prevSnapshot.radarSnapshot) {
      const cur = lastSnapshot.radarSnapshot as any;
      const old = prevSnapshot.radarSnapshot as any;
      const curTotal = (cur.hard || 0) + (cur.soft || 0) + (cur.heart || 0);
      const oldTotal = (old.hard || 0) + (old.soft || 0) + (old.heart || 0);
      const diff = curTotal - oldTotal;

      if (diff > 0) {
        items.push({
          id: "pdi-evolution",
          title: "Evolução Positiva",
          reason: `Seu Radar de Autogestão subiu ${diff} pontos no último ciclo!`,
          severity: "low",
          kind: "pdi",
          link: "/app/consciencia/pdi"
        });
      }
    }

    // 3. Agenda/Rituais — 1:1 marcado conta como o ritual "1:1 com cada liderado".
    const [nextOnes, oneRhythm] = await Promise.all([
      upcomingOneOnOnes(orgId, userId, now, new Date(now.getTime() + 7 * DAY), 1),
      hasOneOnOneRhythm(orgId, userId),
    ]);
    const ritualsTotal = activeRituals + (oneRhythm ? 1 : 0);
    if (upcomingOccurrences.length === 0 && nextOnes.length === 0) {
      items.push({
        id: "agenda-empty",
        title: "Agenda",
        reason:
          ritualsTotal === 0
            ? "Nenhum ritual com o time ainda. Comece marcando um 1:1 com cada liderado."
            : "Nenhum encontro (ritual ou 1:1) marcado nos próximos 7 dias",
        severity: "medium",
        kind: "ritual",
        link: "/app/consciencia/agenda",
        ...(reportMemberships.length ? { actions: [{ label: "Marcar 1:1", kind: "schedule_one_on_one" as const }] } : {}),
      });
    }

    // 4. Liderados (baseado em 1:1 real)
    for (const member of reportMemberships) {
      const name = member.user?.profile?.fullName || member.user?.email || "Liderado";
      const latest = latestBySubject.get(member.userId);
      if (latest?.scheduledAt && latest.scheduledAt <= upcomingWindowEnd) continue;
      items.push({
        id: `member-${member.id}`,
        title: name,
        reason: latest
          ? `Sem 1:1 futuro agendado desde ${latest.scheduledAt.toLocaleDateString("pt-BR")}`
          : "Sem 1:1 registrado nos últimos 30 dias",
        severity: "medium",
        kind: "one_on_one",
        link: "/app/one-on-ones",
        actions: [{ label: "Marcar 1:1", kind: "schedule_one_on_one", subjectUserId: member.userId }],
      });
    }

    // 4b. PDI dos liderados: revisão vencida, meta atrasada, meta parada há 30 dias.
    if (reportMemberships.length) {
      const byUser = new Map(reportMemberships.map((mm) => [mm.userId, mm]));
      const activePdisOfTeam = await prisma.pdi.findMany({
        where: { organizationId: orgId, status: "ativo", subjectUserId: { in: [...byUser.keys()] } },
        include: { goals: true },
      });
      const today0 = new Date(now);
      today0.setHours(0, 0, 0, 0);
      for (const p of activePdisOfTeam) {
        const mm = byUser.get(p.subjectUserId);
        if (!mm) continue;
        const full = mm.user?.profile?.fullName || mm.user?.email || "Liderado";
        const first = full.split(/[s@]/)[0] || full;
        const link = `/app/team/${mm.id}`;
        const linkSearch = { tab: "metas" };
        if (p.reviewAt && p.reviewAt < today0) {
          const days = Math.max(1, Math.floor((today0.getTime() - p.reviewAt.getTime()) / DAY));
          items.push({ id: `pdi-review-${p.id}`, title: `PDI de ${first}`, reason: `Revisão do PDI vencida há ${plural(days, "dia", "dias")}`, severity: "high", kind: "pdi", link, linkSearch });
        }
        const late = p.goals.find((g) => goalLate(g, now.getTime()));
        if (late)
          items.push({
            id: `pdi-late-${late.id}`,
            title: `PDI de ${first}`,
            reason: `A meta “${late.title}” passou do prazo (${late.dueAt!.toLocaleDateString("pt-BR")}).`,
            severity: "high",
            kind: "pdi",
            link,
            linkSearch,
            actions: [{ label: "Levar para o próximo 1:1", kind: "pdi_to_one_on_one", membershipId: mm.id, goalId: late.id }],
          });
        const stalled = p.goals.find((g) => goalStalled(g, now.getTime()) && g.id !== late?.id);
        if (stalled) {
          const days = Math.floor((now.getTime() - (stalled.lastUpdateAt ?? stalled.createdAt).getTime()) / DAY);
          items.push({
            id: `pdi-stalled-${stalled.id}`,
            title: `PDI de ${first}`,
            reason: `A meta “${stalled.title}” do PDI de ${first} está parada há ${plural(days, "dia", "dias")}.`,
            severity: "medium",
            kind: "pdi",
            link,
            linkSearch,
            actions: [{ label: "Levar para o próximo 1:1", kind: "pdi_to_one_on_one", membershipId: mm.id, goalId: stalled.id }],
          });
        }
      }
    }

    // 4c. Delegações atrasadas e feedbacks com acompanhamento vencido: resolvem no Hoje.
    {
      const today0 = new Date(now);
      today0.setHours(0, 0, 0, 0);
      const [lateDelegations, dueFeedbacks] = await Promise.all([
        prisma.delegation.findMany({
          where: { organizationId: orgId, delegatorId: userId, status: { in: ["open", "in_progress", "blocked"] }, dueAt: { lt: today0 } },
          orderBy: { dueAt: "asc" },
          take: 5,
        }),
        prisma.feedbackRecord.findMany({
          where: { organizationId: orgId, authorId: userId, status: { in: ["registrado", "em_acompanhamento", "reaberto"] }, followUpAt: { lte: now } },
          orderBy: { followUpAt: "asc" },
          take: 5,
        }),
      ]);
      for (const d of lateDelegations) {
        const days = Math.max(1, Math.floor((today0.getTime() - d.dueAt!.getTime()) / DAY));
        items.push({
          id: `delegation-${d.id}`,
          title: d.title,
          reason: `Delegação atrasada há ${plural(days, "dia", "dias")} (prazo ${d.dueAt!.toLocaleDateString("pt-BR")})`,
          severity: "high",
          kind: "delegation",
          link: "/app/organization/delegations",
          actions: [{ label: "Marcar como concluída", kind: "delegation_done", delegationId: d.id }],
        });
      }
      for (const f of dueFeedbacks) {
        items.push({
          id: `feedback-${f.id}`,
          title: `Feedback${f.subjectLabel ? ` para ${f.subjectLabel}` : ""}`,
          reason: `Acompanhamento combinado para ${f.followUpAt!.toLocaleDateString("pt-BR")}: ${f.fact.slice(0, 80)}`,
          severity: "medium",
          kind: "feedback",
          link: "/app/feedbacks",
          actions: [{ label: "Acompanhamento feito", kind: "feedback_done", feedbackId: f.id }],
        });
      }
    }

    // 5. NR-1 — Ações de riscos psicossociais
    const overdueActions = await prisma.nR1Action.findMany({
      where: {
        organizationId: orgId,
        dueDate: { lt: now },
        status: { notIn: ["completed", "cancelled"] },
      },
      select: { id: true, situation: true, dueDate: true, responsibleLabel: true },
      take: 3,
    });
    for (const a of overdueActions) {
      items.push({
        id: `nr1-action-${a.id}`,
        title: a.situation,
        reason: `Ação NR-1 atrasada desde ${a.dueDate!.toLocaleDateString("pt-BR")}${a.responsibleLabel ? ` · Resp: ${a.responsibleLabel}` : ""}`,
        severity: "high",
        kind: "nr1",
        link: "/app/nr1",
      });
    }

    const upcomingChecks = await prisma.nR1Action.findMany({
      where: {
        organizationId: orgId,
        status: "completed",
        nextCheckAt: { gte: now, lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) },
      },
      select: { id: true, situation: true, nextCheckAt: true },
      take: 2,
    });
    for (const a of upcomingChecks) {
      items.push({
        id: `nr1-check-${a.id}`,
        title: a.situation,
        reason: `Verificação NR-1 agendada para ${a.nextCheckAt!.toLocaleDateString("pt-BR")}`,
        severity: "medium",
        kind: "nr1",
        link: "/app/nr1",
      });
    }

    // 6. Análises de metas pendentes de revisão
    const pendingAnalyses = await prisma.leaderGoalAnalysis.findMany({
      where: {
        organizationId: orgId,
        reviewerUserId: userId,
        status: "submitted",
      },
      include: { cycle: { select: { name: true } } },
      orderBy: { submittedAt: "asc" },
      take: 3,
    });
    for (const a of pendingAnalyses) {
      items.push({
        id: `goal-analysis-${a.id}`,
        title: "Análise de metas para revisar",
        reason: `Análise enviada para revisão — Ciclo ${a.cycle?.name ?? ""}`,
        severity: "high",
        kind: "goal_analysis",
        link: `/app/goals/analysis/${a.id}`,
      });
    }

    res.json({
      generatedAt: now.toISOString(),
      // Mais urgente primeiro (ordem estável dentro da mesma urgência).
      items: items
        .map((it, i) => ({ it, i }))
        .sort((a, b) => ({ high: 0, medium: 1, low: 2 })[a.it.severity] - ({ high: 0, medium: 1, low: 2 })[b.it.severity] || a.i - b.i)
        .map((x) => x.it)
        .slice(0, 6),
      total: items.length,
      // Sem foto do mês, calcula na hora (a foto só é gravada quando alguém abre Evolução).
      coreScore:
        snapshot?.score ??
        (await computeScoreForUser(orgId, userId)
          .then((r) => r.score)
          .catch(() => null)),
    });
  } catch (err) {
    console.error("[me] attention error", err);
    res.json({ generatedAt: now.toISOString(), items: [], total: 0, coreScore: null });
  }
});

// GET /me/dna — CORE DNA do usuário logado
meRouter.get("/dna", async (req, res) => {
  const dna = await prisma.leaderDNA.findUnique({ where: { userId: req.userId! } });
  res.json({ dna });
});

// POST /me/dna/import — importa DNA já gerado (usuários que fizeram a mentoria Neo)
const importSchema = z.object({
  scores: z.record(z.number()).optional(),
  strengths: z.array(z.string()).optional(),
  improvements: z.array(z.string()).optional(),
  behavioral: z.record(z.unknown()).optional(),
  emotional: z.record(z.unknown()).optional(),
  technical: z.record(z.unknown()).optional(),
  communication: z.record(z.unknown()).optional(),
  source: z.string().optional(),
});

meRouter.post("/dna/import", async (req, res) => {
  const parsed = importSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const d = parsed.data;
  const dna = await prisma.leaderDNA.upsert({
    where: { userId: req.userId! },
    update: {
      scores: (d.scores ?? undefined) as never,
      strengths: d.strengths ?? undefined,
      improvements: d.improvements ?? undefined,
      behavioral: (d.behavioral ?? undefined) as never,
      emotional: (d.emotional ?? undefined) as never,
      technical: (d.technical ?? undefined) as never,
      communication: (d.communication ?? undefined) as never,
    },
    create: {
      userId: req.userId!,
      scores: (d.scores ?? {}) as never,
      strengths: d.strengths ?? [],
      improvements: d.improvements ?? [],
      behavioral: (d.behavioral ?? {}) as never,
      emotional: (d.emotional ?? {}) as never,
      technical: (d.technical ?? {}) as never,
      communication: (d.communication ?? {}) as never,
    },
  });
  await prisma.leaderDNAEvent.create({
    data: {
      dnaId: dna.id,
      kind: "import",
      payload: parsed.data as never,
      source: d.source ?? "manual",
    },
  });
  res.json({ ok: true, dna });
});

// POST /me/onboarding/neo-mentorship — grava se o usuário já fez a mentoria Neo
meRouter.post("/onboarding/neo-mentorship", async (req, res) => {
  const schema = z.object({ did: z.boolean() });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: "invalid payload" });
  await prisma.profile.upsert({
    where: { id: req.userId! },
    update: { didNeoMentorship: parsed.data.did },
    create: { id: req.userId!, didNeoMentorship: parsed.data.did },
  });
  res.json({ ok: true });
});

// GET /me/journey/initial — jornada inicial publicada + step atual (best-effort)
meRouter.get("/journey/initial", async (_req, res) => {
  const journey = await prisma.journey.findFirst({
    where: { isInitial: true, status: "active" },
    orderBy: { updatedAt: "desc" },
    include: {
      steps: { orderBy: { orderIndex: "asc" } },
    },
  });
  if (!journey) return res.json({ journey: null });
  res.json({ journey });
});
