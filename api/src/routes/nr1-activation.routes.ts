import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { requireAuth } from "../auth.js";
import { assertOrgAccess, isOrgExec } from "../lib/org-access.js";
import { isSuperUser } from "../lib/org-access.js";

export const nr1ActivationRouter = Router();
nr1ActivationRouter.use(requireAuth);

// Status do add-on para o ambiente atual (solo ou corporativo).
nr1ActivationRouter.get("/:orgId/nr1-activation", async (req, res) => {
  if (!(await assertOrgAccess(req.userId!, req.params.orgId)))
    return res.status(403).json({ error: "Forbidden" });
  const activation = await prisma.nR1Activation.findUnique({
    where: { organizationId: req.params.orgId },
  });
  res.json({
    active: !!activation?.active,
    activatedAt: activation?.activatedAt ?? null,
    source: activation?.source ?? null,
  });
});

const activationSchema = z.object({ active: z.boolean() });

// Líder solo ativa no próprio espaço. Na empresa, dono ou RH ativam, mas só
// o dono (ou o admin da plataforma) pode desativar: desligar a NR-1 tira o
// canal de denúncia do ar e o acesso do comitê aos casos.
nr1ActivationRouter.put("/:orgId/nr1-activation", async (req, res) => {
  const orgId = req.params.orgId;
  if (!(await assertOrgAccess(req.userId!, orgId)))
    return res.status(403).json({ error: "Forbidden" });
  const parsed = activationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { kind: true },
  });
  if (!org) return res.status(404).json({ error: "Organização não encontrada" });
  const isSoloOwner = org.kind === "personal";
  if (!isSoloOwner && !(await isSuperUser(req.userId!))) {
    if (parsed.data.active) {
      if (!(await isOrgExec(req.userId!, orgId)))
        return res.status(403).json({ error: "Somente o dono ou o RH podem ativar a NR-1 na empresa." });
    } else {
      const owner = await prisma.membership.findFirst({
        where: { userId: req.userId!, organizationId: orgId, status: "active", role: "franchise_owner" },
        select: { id: true },
      });
      if (!owner) return res.status(403).json({ error: "Somente o dono da empresa pode desativar a NR-1." });
    }
  }

  const activation = await prisma.nR1Activation.upsert({
    where: { organizationId: orgId },
    create: {
      organizationId: orgId,
      active: parsed.data.active,
      activatedBy: req.userId!,
      source: isSoloOwner ? "solo" : "organization",
    },
    update: { active: parsed.data.active },
  });
  res.json({ active: activation.active, activatedAt: activation.activatedAt, source: activation.source });
});
