import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { requireAuth } from "../auth.js";
import bcrypt from "bcryptjs";

export const registrationRequestsRouter = Router();
export const publicRegistrationRequestsRouter = Router();

/** Senha mínima para qualquer acesso criado pela plataforma. */
export const MIN_PASSWORD = 8;

const normEmail = (e: string) => e.trim().toLowerCase();

publicRegistrationRequestsRouter.get("/plans", async (_req, res) => {
  const plans = await prisma.plan.findMany({
    where: { active: true },
    orderBy: [{ target: "asc" }, { priceMonthly: "asc" }],
    select: { id: true, name: true, slug: true, description: true, priceMonthly: true, priceYearly: true, currency: true, features: true, limits: true, target: true },
  });
  res.json(plans);
});

const createSchema = z
  .object({
    type: z.enum(["corporate", "solo"]),
    name: z.string().trim().min(1, "Informe o nome"),
    contactName: z.string().trim().optional(),
    email: z.string().trim().email("E-mail inválido"),
    phone: z.string().optional(),
    whatsapp: z.string().optional(),
    cnpj: z.string().optional(),
    notes: z.string().optional(),
    password: z.string().min(MIN_PASSWORD, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres`),
    planId: z.string().uuid().optional(),
  })
  .refine((d) => d.type !== "corporate" || !!d.contactName, {
    message: "Informe o nome do responsável pelo acesso",
    path: ["contactName"],
  });

publicRegistrationRequestsRouter.post("/registration-requests", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? "Dados inválidos";
    return res.status(400).json({ error: first });
  }
  const data = { ...parsed.data, email: normEmail(parsed.data.email) };

  const exists = await prisma.registrationRequest.findFirst({ where: { email: data.email, status: "pending" } });
  if (exists) return res.status(409).json({ error: "Já existe uma solicitação pendente para este e-mail." });
  const userExists = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } });
  if (userExists) {
    return res.status(409).json({ error: "Este e-mail já tem conta na plataforma. Entre com ele ou use outro e-mail." });
  }
  if (data.planId) {
    const plan = await prisma.plan.findUnique({ where: { id: data.planId } });
    if (!plan || !plan.active) return res.status(400).json({ error: "Plano inválido ou inativo." });
  }
  const created = await prisma.registrationRequest.create({
    data: { ...data, contactName: data.contactName || null, password: await bcrypt.hash(data.password, 10) },
  });
  res.status(201).json({ id: created.id, status: created.status });
});

// ============================================================
// Admin
// ============================================================
registrationRequestsRouter.use(requireAuth);

async function isSuperAdmin(userId: string) {
  return !!(await prisma.userRole.findFirst({ where: { userId, role: "super_admin" } }));
}

registrationRequestsRouter.get("/", async (req, res) => {
  if (!(await isSuperAdmin(req.userId!))) return res.status(403).json({ error: "Apenas super admin" });
  const items = await prisma.registrationRequest.findMany({
    orderBy: { createdAt: "desc" },
    include: { plan: { select: { id: true, name: true, target: true } } },
  });
  res.json(items.map(({ password, ...r }) => ({ ...r, hasPassword: !!password })));
});

// Gestão da solicitação antes da aprovação: corrigir dados e/ou definir a senha.
const updateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  contactName: z.string().trim().optional().nullable(),
  email: z.string().trim().email("E-mail inválido").optional(),
  phone: z.string().optional().nullable(),
  whatsapp: z.string().optional().nullable(),
  cnpj: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  password: z.string().min(MIN_PASSWORD, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres`).optional(),
  planId: z.string().uuid().optional().nullable(),
});

registrationRequestsRouter.patch("/:id", async (req, res) => {
  if (!(await isSuperAdmin(req.userId!))) return res.status(403).json({ error: "Apenas super admin" });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" });
  const r = await prisma.registrationRequest.findUnique({ where: { id: req.params.id } });
  if (!r || r.status !== "pending") return res.status(404).json({ error: "Solicitação não encontrada ou já processada" });

  const { password, email, ...rest } = parsed.data;
  const data: Record<string, unknown> = { ...rest };
  if (email) {
    const e = normEmail(email);
    if (e !== r.email) {
      const dup = await prisma.registrationRequest.findFirst({ where: { email: e, status: "pending", id: { not: r.id } } });
      if (dup) return res.status(409).json({ error: "Outra solicitação pendente já usa este e-mail." });
    }
    data.email = e;
  }
  if (password) data.password = await bcrypt.hash(password, 10);
  const updated = await prisma.registrationRequest.update({ where: { id: r.id }, data });
  const { password: _pw, ...safe } = updated;
  res.json({ ...safe, hasPassword: !!updated.password });
});

const approveSchema = z.object({
  planId: z.string().uuid().optional(),
  includeNr1: z.boolean().default(false),
});

registrationRequestsRouter.post("/:id/approve", async (req, res) => {
  if (!(await isSuperAdmin(req.userId!))) return res.status(403).json({ error: "Apenas super admin" });
  const parsed = approveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const r = await prisma.registrationRequest.findUnique({ where: { id: req.params.id } });
  if (!r || r.status !== "pending") return res.status(404).json({ error: "Solicitação não encontrada ou já processada" });
  const planId = parsed.data.planId || r.planId;
  if (!planId) return res.status(400).json({ error: "Selecione um plano para aprovar." });
  const plan = await prisma.plan.findUnique({ where: { id: planId } });
  if (!plan || !plan.active) return res.status(400).json({ error: "Plano inválido ou inativo." });

  const email = normEmail(r.email);
  const ownerName = (r.type === "corporate" ? r.contactName : r.name) || r.name;

  // Se o e-mail já tiver conta (ex.: criada pelo admin depois da solicitação),
  // vincula essa conta como dono em vez de falhar por e-mail duplicado.
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    if (!r.password) {
      return res.status(400).json({ error: "A solicitação não tem senha definida. Defina uma senha antes de aprovar." });
    }
    user = await prisma.user.create({
      data: { email, passwordHash: r.password, profile: { create: { fullName: ownerName } } },
    });
  }

  // A empresa é gerida pelo dono (franchise_owner). Líder solo continua
  // como leader no espaço pessoal.
  const adminRole = r.type === "corporate" ? "franchise_owner" : "leader";
  await prisma.userRole.upsert({
    where: { userId_role: { userId: user.id, role: adminRole } },
    create: { userId: user.id, role: adminRole },
    update: {},
  });

  const org =
    r.type === "corporate"
      ? await prisma.organization.create({
          data: {
            name: r.name,
            slug: `${email.split("@")[0].replace(/[^a-z0-9-]/g, "-")}-${Date.now()}`,
            cnpj: r.cnpj ?? undefined,
            email,
            phone: r.phone ?? undefined,
            whatsapp: r.whatsapp ?? undefined,
            kind: "corporate",
            memberships: { create: { userId: user.id, role: "franchise_owner" } },
          },
        })
      : await prisma.organization.create({
          data: {
            name: r.name,
            slug: "solo-" + user.id.slice(0, 8) + "-" + Date.now().toString(36),
            kind: "personal",
            memberships: { create: { userId: user.id, role: "leader" } },
          },
        });
  const orgId = org.id;

  // Plano ativo + assinatura: liberam a criação de acessos e estrutura.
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
      organizationId: orgId,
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

  await prisma.registrationRequest.update({
    where: { id: r.id },
    data: { status: "approved", reviewedBy: req.userId!, reviewedAt: new Date(), organizationId: orgId, userId: user.id },
  });

  res.json({ ok: true, userId: user.id, organizationId: orgId, planId: plan.id, login: email });
});

registrationRequestsRouter.post("/:id/reject", async (req, res) => {
  if (!(await isSuperAdmin(req.userId!))) return res.status(403).json({ error: "Apenas super admin" });
  const rej = await prisma.registrationRequest.findUnique({ where: { id: req.params.id } });
  if (!rej || rej.status !== "pending") return res.status(404).json({ error: "Solicitação não encontrada ou já processada" });
  await prisma.registrationRequest.update({ where: { id: rej.id }, data: { status: "rejected", reviewedBy: req.userId!, reviewedAt: new Date() } });
  res.json({ ok: true });
});
