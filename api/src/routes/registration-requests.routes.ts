import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { requireAuth } from "../auth.js";
import bcrypt from "bcryptjs";

export const registrationRequestsRouter = Router();
export const publicRegistrationRequestsRouter = Router();

publicRegistrationRequestsRouter.get("/plans", async (_req, res) => {
  const plans = await prisma.plan.findMany({
    where: { active: true },
    orderBy: [{ target: "asc" }, { priceMonthly: "asc" }],
    select: { id: true, name: true, slug: true, description: true, priceMonthly: true, priceYearly: true, currency: true, features: true, limits: true, target: true },
  });
  res.json(plans);
});

const createSchema = z.object({
  type: z.enum(["corporate", "solo"]),
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  cnpj: z.string().optional(),
  notes: z.string().optional(),
  password: z.string().min(6),
  planId: z.string().uuid().optional(),
});

publicRegistrationRequestsRouter.post("/registration-requests", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const data = parsed.data;
  const exists = await prisma.registrationRequest.findFirst({ where: { email: data.email, status: "pending" } });
  if (exists) return res.status(409).json({ error: "Já existe uma solicitação pendente para este e-mail." });
  const hashed = await bcrypt.hash(data.password, 10);
  if (data.planId) {
    const plan = await prisma.plan.findUnique({ where: { id: data.planId } });
    if (!plan || !plan.active) return res.status(400).json({ error: "Plano inválido ou inativo." });
  }
  const req_ = await prisma.registrationRequest.create({
    data: { ...data, password: hashed },
  });
  res.status(201).json({ id: req_.id, status: req_.status });
});

// admin endpoints
registrationRequestsRouter.use(requireAuth);

registrationRequestsRouter.get("/", async (req, res) => {
  const isSuper = await prisma.userRole.findFirst({ where: { userId: req.userId!, role: "super_admin" } });
  if (!isSuper) return res.status(403).json({ error: "Apenas super admin" });
  const items = await prisma.registrationRequest.findMany({
    orderBy: { createdAt: "desc" },
    include: { plan: { select: { id: true, name: true, target: true } } },
  });
  res.json(items.map((r) => ({ ...r, password: undefined })));
});

const approveSchema = z.object({
  planId: z.string().uuid().optional(),
  includeNr1: z.boolean().default(false),
});

registrationRequestsRouter.post("/:id/approve", async (req, res) => {
  const isSuper = await prisma.userRole.findFirst({ where: { userId: req.userId!, role: "super_admin" } });
  if (!isSuper) return res.status(403).json({ error: "Apenas super admin" });
  const parsed = approveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const r = await prisma.registrationRequest.findUnique({ where: { id: req.params.id } });
  if (!r || r.status !== "pending") return res.status(404).json({ error: "Solicitação não encontrada ou já processada" });
  const planId = parsed.data.planId || r.planId;
  if (!planId) return res.status(400).json({ error: "Selecione um plano para aprovar." });
  const plan = await prisma.plan.findUnique({ where: { id: planId } });
  if (!plan || !plan.active) return res.status(400).json({ error: "Plano inválido ou inativo." });
  if (!r || r.status !== "pending") return res.status(404).json({ error: "Solicitação não encontrada ou já processada" });

  // create user
  const user = await prisma.user.create({
    data: {
      email: r.email,
      passwordHash: r.password!,
      profile: { create: { fullName: r.name } },
    },
  });
  // A empresa é gerida pelo dono (franchise_owner). Líder solo continua
  // como leader no espaço pessoal.
  const adminRole = r.type === "corporate" ? "franchise_owner" : "leader";
  await prisma.userRole.create({ data: { userId: user.id, role: adminRole } });

  let orgId: string | null = null;
  if (r.type === "corporate") {
    const org = await prisma.organization.create({
      data: { name: r.name, slug: r.email.split("@")[0] + "-" + Date.now(), cnpj: r.cnpj ?? undefined, kind: "corporate", memberships: { create: { userId: user.id, role: "franchise_owner" } } },
    });
    orgId = org.id;
  } else {
    const org = await prisma.organization.create({
      data: { name: r.name, slug: "solo-" + user.id.slice(0, 8), kind: "personal", memberships: { create: { userId: user.id, role: "leader" } } },
    });
    orgId = org.id;
  }

  // Plano ativo + assinatura: liberam a criação de acessos e estrutura.
  if (orgId) {
    await prisma.organization.update({
      where: { id: orgId },
      data: { status: "active", plan: plan.target === "individual" ? "essencial" : (plan.slug as never) },
    });
    await prisma.subscription.create({
      data: {
        ownerType: "organization",
        ownerId: orgId,
        planId: plan.id,
        status: "active",
        currentPeriodStart: new Date(),
        provider: "manual",
      },
    });
    await prisma.onboardingItem.createMany({
      data: (["company_created", "users_imported", "leaders_defined", "teams_created", "areas_created", "rituals_configured", "assessments_setup", "ai_configured", "training_completed"] as const).map((key) => ({
        organizationId: orgId!,
        key,
        completed: true,
        completedAt: new Date(),
      })),
      skipDuplicates: true,
    });
    const nr1Enabled = parsed.data.includeNr1 || plan.features.some((f) => f.startsWith("nr1."));
    if (nr1Enabled) {
      await prisma.nR1Activation.upsert({
        where: { organizationId: orgId },
        create: { organizationId: orgId, active: true, activatedBy: req.userId!, source: "plan" },
        update: { active: true },
      });
    }
  }

  await prisma.registrationRequest.update({
    where: { id: r.id },
    data: { status: "approved", reviewedBy: req.userId!, reviewedAt: new Date(), organizationId: orgId, userId: user.id },
  });

  res.json({ ok: true, userId: user.id, organizationId: orgId, planId: plan.id });
});

registrationRequestsRouter.post("/:id/reject", async (req, res) => {
  const isSuper = await prisma.userRole.findFirst({ where: { userId: req.userId!, role: "super_admin" } });
  if (!isSuper) return res.status(403).json({ error: "Apenas super admin" });
  const rej = await prisma.registrationRequest.findUnique({ where: { id: req.params.id } });
  if (!rej || rej.status !== "pending") return res.status(404).json({ error: "Solicitação não encontrada ou já processada" });
  await prisma.registrationRequest.update({ where: { id: rej.id }, data: { status: "rejected", reviewedBy: req.userId!, reviewedAt: new Date() } });
  res.json({ ok: true });
});