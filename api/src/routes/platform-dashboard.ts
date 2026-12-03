import type { Router } from "express";
import { prisma } from "../prisma.js";

const DAY = 86_400_000;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Painel do admin da plataforma: crescimento, receita, uso real do app,
 * consumo de IA e saúde de cada empresa — tudo numa chamada.
 */
export function registerPlatformDashboard(router: Router) {
  router.get("/dashboard", async (_req, res) => {
    const now = Date.now();
    const since12m = new Date();
    since12m.setDate(1);
    since12m.setHours(0, 0, 0, 0);
    since12m.setMonth(since12m.getMonth() - 11);
    const since30d = new Date(now - 30 * DAY);

    const [orgs, users, subs, requests, ai, nr1, licenses] = await Promise.all([
      prisma.organization.findMany({
        select: { id: true, name: true, kind: true, status: true, plan: true, createdAt: true, logoUrl: true },
      }),
      prisma.user.findMany({
        select: { id: true, createdAt: true, profile: { select: { lastSeenAt: true, lastLoginAt: true } } },
      }),
      prisma.subscription.findMany({
        select: { ownerType: true, ownerId: true, status: true, plan: { select: { id: true, name: true, priceMonthly: true } } },
      }),
      prisma.registrationRequest.findMany({
        select: { id: true, name: true, email: true, type: true, status: true, createdAt: true, reviewedAt: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.aIUsage.findMany({
        where: { createdAt: { gte: since30d } },
        select: { organizationId: true, promptTokens: true, completionTokens: true, costCents: true, createdAt: true },
      }),
      prisma.nR1Activation.count({ where: { active: true } }),
      prisma.license.count({ where: { status: "active" } }),
    ]);

    // ---------- Uso (última atividade de cada pessoa) ----------
    const lastSeen = (u: (typeof users)[number]) => u.profile?.lastSeenAt ?? u.profile?.lastLoginAt ?? null;
    const buckets = { online: 0, today: 0, d7: 0, d30: 0, d90: 0, older: 0, never: 0 };
    for (const u of users) {
      const ls = lastSeen(u);
      if (!ls) {
        buckets.never++;
        continue;
      }
      const age = now - ls.getTime();
      if (age <= 15 * 60 * 1000) buckets.online++;
      if (age <= DAY) buckets.today++;
      else if (age <= 7 * DAY) buckets.d7++;
      else if (age <= 30 * DAY) buckets.d30++;
      else if (age <= 90 * DAY) buckets.d90++;
      else buckets.older++;
    }
    const active7d = users.filter((u) => {
      const ls = lastSeen(u);
      return ls && now - ls.getTime() <= 7 * DAY;
    }).length;
    const active30d = users.filter((u) => {
      const ls = lastSeen(u);
      return ls && now - ls.getTime() <= 30 * DAY;
    }).length;

    // ---------- Crescimento mensal ----------
    const months = new Map<string, { month: string; companies: number; solo: number; users: number }>();
    for (let i = 0; i < 12; i++) {
      const d = new Date(since12m);
      d.setMonth(d.getMonth() + i);
      months.set(monthKey(d), { month: monthKey(d), companies: 0, solo: 0, users: 0 });
    }
    for (const o of orgs) {
      const m = months.get(monthKey(o.createdAt));
      if (m) o.kind === "corporate" ? m.companies++ : m.solo++;
    }
    for (const u of users) {
      const m = months.get(monthKey(u.createdAt));
      if (m) m.users++;
    }

    // ---------- Receita ----------
    const paying = subs.filter((s) => s.status === "active" || s.status === "trial");
    const mrrCents = subs.filter((s) => s.status === "active").reduce((a, s) => a + (s.plan?.priceMonthly ?? 0), 0);
    const trialPipelineCents = subs.filter((s) => s.status === "trial").reduce((a, s) => a + (s.plan?.priceMonthly ?? 0), 0);
    const byPlan = new Map<string, { plan: string; count: number; mrrCents: number }>();
    for (const s of paying) {
      const key = s.plan?.name ?? "Sem plano";
      const cur = byPlan.get(key) ?? { plan: key, count: 0, mrrCents: 0 };
      cur.count++;
      if (s.status === "active") cur.mrrCents += s.plan?.priceMonthly ?? 0;
      byPlan.set(key, cur);
    }
    const subsByStatus: Record<string, number> = { trial: 0, active: 0, past_due: 0, canceled: 0 };
    for (const s of subs) subsByStatus[s.status] = (subsByStatus[s.status] ?? 0) + 1;

    // ---------- IA diária ----------
    const aiDays = new Map<string, { day: string; tokens: number; costCents: number }>();
    for (let i = 29; i >= 0; i--) {
      const k = dayKey(new Date(now - i * DAY));
      aiDays.set(k, { day: k, tokens: 0, costCents: 0 });
    }
    const aiByOrg = new Map<string, number>();
    let aiTokens = 0;
    let aiCost = 0;
    for (const r of ai) {
      const t = r.promptTokens + r.completionTokens;
      aiTokens += t;
      aiCost += r.costCents;
      const d = aiDays.get(dayKey(r.createdAt));
      if (d) {
        d.tokens += t;
        d.costCents += r.costCents;
      }
      if (r.organizationId) aiByOrg.set(r.organizationId, (aiByOrg.get(r.organizationId) ?? 0) + t);
    }

    // ---------- Saúde por empresa ----------
    const corporate = orgs.filter((o) => o.kind === "corporate");
    const memberships = await prisma.membership.findMany({
      where: { organizationId: { in: corporate.map((o) => o.id) }, status: "active" },
      select: {
        organizationId: true,
        role: true,
        user: { select: { email: true, profile: { select: { fullName: true, lastSeenAt: true, lastLoginAt: true } } } },
      },
    });
    const subByOrg = new Map(
      subs.filter((s) => s.ownerType === "organization" && s.status !== "canceled").map((s) => [s.ownerId, s]),
    );
    const health = corporate.map((o) => {
      const ms = memberships.filter((m) => m.organizationId === o.id);
      const leaders = ms.filter((m) => m.role === "leader");
      const seen = (m: (typeof ms)[number]) => m.user.profile?.lastSeenAt ?? m.user.profile?.lastLoginAt ?? null;
      const leadersActive7d = leaders.filter((m) => {
        const s = seen(m);
        return s && now - s.getTime() <= 7 * DAY;
      }).length;
      const last = ms.reduce<Date | null>((acc, m) => {
        const s = seen(m);
        return s && (!acc || s > acc) ? s : acc;
      }, null);
      const owner = ms.find((m) => m.role === "franchise_owner") ?? ms.find((m) => m.role === "hr_admin");
      const sub = subByOrg.get(o.id);
      const daysIdle = last ? Math.floor((now - last.getTime()) / DAY) : null;
      const adoption = leaders.length ? leadersActive7d / leaders.length : 0;
      // Nota de 0 a 100: adoção dos líderes, recência, ter líderes e assinatura em dia.
      let score = 0;
      score += Math.round(adoption * 45);
      score += daysIdle == null ? 0 : daysIdle <= 2 ? 25 : daysIdle <= 7 ? 18 : daysIdle <= 30 ? 8 : 0;
      score += leaders.length > 0 ? 15 : 0;
      score += sub?.status === "active" ? 15 : sub?.status === "trial" ? 10 : sub?.status === "past_due" ? 0 : 5;
      const flags: string[] = [];
      if (ms.length === 0 || !last) flags.push("Nunca usou");
      else if (daysIdle != null && daysIdle > 14) flags.push(`Parada há ${daysIdle} dias`);
      if (leaders.length === 0) flags.push("Sem líderes");
      else if (adoption < 0.4) flags.push("Baixa adoção");
      if (sub?.status === "past_due") flags.push("Pagamento atrasado");
      if (!sub) flags.push("Sem assinatura");
      if (o.status === "trial" && now - o.createdAt.getTime() > 30 * DAY) flags.push("Teste há mais de 30 dias");
      return {
        id: o.id,
        name: o.name,
        logoUrl: o.logoUrl,
        status: o.status,
        plan: sub?.plan?.name ?? o.plan,
        subscriptionStatus: sub?.status ?? null,
        mrrCents: sub?.status === "active" ? sub.plan?.priceMonthly ?? 0 : 0,
        createdAt: o.createdAt,
        members: ms.length,
        leaders: leaders.length,
        leadersActive7d,
        adoption: Math.round(adoption * 100),
        lastActivityAt: last,
        daysIdle,
        aiTokens30d: aiByOrg.get(o.id) ?? 0,
        owner: owner ? owner.user.profile?.fullName ?? owner.user.email : null,
        score: Math.min(100, score),
        flags,
      };
    });

    const orgByStatus: Record<string, number> = { trial: 0, active: 0, suspended: 0, canceled: 0 };
    for (const o of corporate) orgByStatus[o.status] = (orgByStatus[o.status] ?? 0) + 1;

    res.json({
      generatedAt: new Date().toISOString(),
      totals: {
        companies: corporate.length,
        solo: orgs.length - corporate.length,
        users: users.length,
        newUsers30d: users.filter((u) => now - u.createdAt.getTime() <= 30 * DAY).length,
        newCompanies30d: corporate.filter((o) => now - o.createdAt.getTime() <= 30 * DAY).length,
        online: buckets.online,
        active7d,
        active30d,
        neverAccessed: buckets.never,
        pendingRequests: requests.filter((r) => r.status === "pending").length,
        mrrCents,
        arrCents: mrrCents * 12,
        trialPipelineCents,
        payingCompanies: subs.filter((s) => s.status === "active" && s.ownerType === "organization").length,
        pastDue: subsByStatus.past_due ?? 0,
        activeLicenses: licenses,
        nr1Active: nr1,
        aiTokens30d: aiTokens,
        aiCostCents30d: aiCost,
        atRisk: health.filter((h) => h.score < 40).length,
      },
      orgByStatus,
      subsByStatus,
      activity: buckets,
      growth: Array.from(months.values()),
      revenueByPlan: Array.from(byPlan.values()).sort((a, b) => b.mrrCents - a.mrrCents || b.count - a.count),
      aiDaily: Array.from(aiDays.values()),
      health: health.sort((a, b) => a.score - b.score),
      pendingRequests: requests.filter((r) => r.status === "pending").slice(0, 6),
      recentCompanies: corporate
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 6)
        .map((o) => ({ id: o.id, name: o.name, status: o.status, createdAt: o.createdAt })),
    });
  });
}
