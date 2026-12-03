import type { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { notifyInApp } from "../lib/notifications.js";

/**
 * Pulsos publicados pela Neo (admin da plataforma).
 * Alcance: todas as empresas (organizationId null), uma empresa, ou um líder
 * específico dela (targetUserId). O líder vê o modelo em Pulsos do time e
 * envia para os liderados como qualquer outro.
 */

const question = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1).max(60),
    type: z.literal("scale"),
    label: z.string().min(2).max(300),
    minLabel: z.string().max(60).optional(),
    maxLabel: z.string().max(60).optional(),
    required: z.boolean().optional(),
  }),
  z.object({
    id: z.string().min(1).max(60),
    type: z.literal("text"),
    label: z.string().min(2).max(300),
    placeholder: z.string().max(200).optional(),
    required: z.boolean().optional(),
  }),
  z.object({
    id: z.string().min(1).max(60),
    type: z.literal("choice"),
    label: z.string().min(2).max(300),
    options: z.array(z.string().min(1).max(120)).min(2).max(12),
    multi: z.boolean().optional(),
    required: z.boolean().optional(),
  }),
]);

const templateSchema = z.object({
  kind: z.enum(["feedback", "climate", "custom"]).default("custom"),
  title: z.string().min(2).max(200),
  intro: z.string().max(1000).optional().nullable(),
  questions: z.array(question).min(1).max(30),
  organizationId: z.string().uuid().nullable(),
  targetUserId: z.string().uuid().nullable().optional(),
});

export function registerAdminPulses(router: Router) {
  router.get("/pulse-templates", async (_req, res) => {
    const list = await prisma.pulseTemplate.findMany({
      where: { source: "neo" },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { sends: true } } },
    });
    const orgIds = Array.from(new Set(list.map((t) => t.organizationId).filter((x): x is string => !!x)));
    const userIds = Array.from(new Set(list.map((t) => t.targetUserId).filter((x): x is string => !!x)));
    const [orgs, users] = await Promise.all([
      orgIds.length ? prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true } }) : [],
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, profile: { select: { fullName: true } } } }) : [],
    ]);
    const orgName = new Map(orgs.map((o) => [o.id, o.name]));
    const userName = new Map(users.map((u) => [u.id, u.profile?.fullName ?? u.email]));
    res.json(
      list.map((t) => ({
        ...t,
        organizationName: t.organizationId ? orgName.get(t.organizationId) ?? null : null,
        targetUserName: t.targetUserId ? userName.get(t.targetUserId) ?? null : null,
      })),
    );
  });

  // Empresas e líderes para escolher o alcance.
  router.get("/pulse-templates/targets", async (req, res) => {
    const orgId = typeof req.query.organizationId === "string" ? req.query.organizationId : null;
    if (!orgId) {
      const orgs = await prisma.organization.findMany({
        where: { status: { notIn: ["canceled"] } },
        select: { id: true, name: true, kind: true },
        orderBy: { name: "asc" },
        take: 1000,
      });
      return res.json({ organizations: orgs, leaders: [] });
    }
    const leaders = await prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", role: { in: ["leader", "hr_admin", "franchise_owner"] } },
      select: { userId: true, role: true, user: { select: { email: true, profile: { select: { fullName: true } } } } },
    });
    res.json({
      organizations: [],
      leaders: leaders.map((l) => ({ userId: l.userId, role: l.role, name: l.user.profile?.fullName ?? l.user.email })),
    });
  });

  router.post("/pulse-templates", async (req, res) => {
    try {
      const d = templateSchema.parse(req.body);
      if (d.targetUserId) {
        if (!d.organizationId) return res.status(400).json({ error: "Escolha a empresa do líder." });
        const m = await prisma.membership.findFirst({ where: { organizationId: d.organizationId, userId: d.targetUserId, status: "active" } });
        if (!m) return res.status(400).json({ error: "Este líder não está nessa empresa." });
      }
      const t = await prisma.pulseTemplate.create({
        data: {
          organizationId: d.organizationId,
          targetUserId: d.targetUserId ?? null,
          kind: d.kind,
          title: d.title,
          intro: d.intro ?? null,
          questions: d.questions as unknown as object,
          isSystem: false,
          source: "neo",
          createdById: req.userId!,
        },
      });

      // Avisa quem recebeu: o líder escolhido, ou os líderes da empresa.
      if (d.organizationId) {
        const targets = d.targetUserId
          ? [d.targetUserId]
          : (
              await prisma.membership.findMany({
                where: { organizationId: d.organizationId, status: "active", role: "leader" },
                select: { userId: true },
                take: 300,
              })
            ).map((m) => m.userId);
        for (const userId of targets) {
          await notifyInApp({
            userId,
            organizationId: d.organizationId,
            title: "Novo pulso disponível",
            body: `A Neo liberou o pulso "${d.title}" para você enviar ao seu time.`,
            linkUrl: "/app/pulses",
          }).catch(() => null);
        }
      }
      res.status(201).json(t);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.put("/pulse-templates/:id", async (req, res) => {
    try {
      const t = await prisma.pulseTemplate.findFirst({ where: { id: req.params.id, source: "neo" } });
      if (!t) return res.status(404).json({ error: "Não encontrado" });
      const d = templateSchema.parse(req.body);
      const u = await prisma.pulseTemplate.update({
        where: { id: t.id },
        data: {
          organizationId: d.organizationId,
          targetUserId: d.targetUserId ?? null,
          kind: d.kind,
          title: d.title,
          intro: d.intro ?? null,
          questions: d.questions as unknown as object,
        },
      });
      res.json(u);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.delete("/pulse-templates/:id", async (req, res) => {
    const t = await prisma.pulseTemplate.findFirst({ where: { id: req.params.id, source: "neo" }, include: { _count: { select: { sends: true } } } });
    if (!t) return res.status(404).json({ error: "Não encontrado" });
    if (t._count.sends > 0) return res.status(400).json({ error: "Este pulso já foi enviado e tem respostas. Não é possível apagar." });
    await prisma.pulseTemplate.delete({ where: { id: t.id } });
    res.status(204).end();
  });
}
