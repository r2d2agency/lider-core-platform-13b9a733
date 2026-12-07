import type { PdiGoalStatus, PdiStatus } from "@prisma/client";
import { prisma } from "../prisma.js";
import { plural } from "./plural.js";

/**
 * Núcleo do PDI: uma só fonte para metas de desenvolvimento.
 * As ações da 9-Box viram metas do PDI (origem nine_box); o cartão do topo,
 * a aba Metas e PDI e o cartão da 9-Box contam a partir daqui.
 */

const DAY = 86_400_000;
export const STALL_DAYS = 30;

export type Cadence = "quinzenal" | "mensal" | "trimestral";
export const CADENCES: Cadence[] = ["quinzenal", "mensal", "trimestral"];

export function nextReviewDate(cadence: string | null | undefined, from = new Date()) {
  const d = new Date(from);
  if (cadence === "quinzenal") d.setDate(d.getDate() + 14);
  else if (cadence === "trimestral") d.setMonth(d.getMonth() + 3);
  else d.setMonth(d.getMonth() + 1);
  return d;
}

type GoalLike = {
  status: PdiGoalStatus;
  progress: number;
  dueAt: Date | null;
  lastUpdateAt: Date | null;
  createdAt: Date;
};

export const goalClosed = (s: PdiGoalStatus) => s === "concluido" || s === "cancelado";
export const goalProgress = (g: Pick<GoalLike, "status" | "progress">) => (g.status === "concluido" ? 100 : Math.max(0, Math.min(100, g.progress)));
export const goalLate = (g: GoalLike, now = Date.now()) => !goalClosed(g.status) && !!g.dueAt && g.dueAt.getTime() < startOfDay(now);
export const goalStalled = (g: GoalLike, now = Date.now()) =>
  !goalClosed(g.status) && (g.lastUpdateAt ?? g.createdAt).getTime() < now - STALL_DAYS * DAY;

function startOfDay(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Números do PDI, os mesmos em todo lugar. */
export function pdiSummary(pdi: { status: PdiStatus; reviewAt: Date | null; completedAt: Date | null; goals: GoalLike[] } | null) {
  if (!pdi) return null;
  const now = Date.now();
  const goals = pdi.goals.filter((g) => g.status !== "cancelado");
  const open = goals.filter((g) => !goalClosed(g.status));
  const done = goals.filter((g) => g.status === "concluido").length;
  const late = goals.filter((g) => goalLate(g, now)).length;
  const stalled = goals.filter((g) => goalStalled(g, now)).length;
  // Progresso = média do andamento das metas (canceladas fora).
  const pct = goals.length ? Math.round(goals.reduce((a, g) => a + goalProgress(g), 0) / goals.length) : 0;
  const reviewOverdueDays =
    pdi.status === "ativo" && pdi.reviewAt && pdi.reviewAt.getTime() < startOfDay(now)
      ? Math.max(1, Math.floor((startOfDay(now) - pdi.reviewAt.getTime()) / DAY))
      : 0;
  return { status: pdi.status, total: goals.length, open: open.length, done, late, stalled, pct, reviewAt: pdi.reviewAt, reviewOverdueDays, completedAt: pdi.completedAt };
}

export async function pdiEvent(pdiId: string, kind: string, text: string, actorId: string | null, goalId?: string | null) {
  await prisma.pdiEvent.create({ data: { pdiId, kind, text: text.slice(0, 500), actorId, goalId: goalId ?? null } }).catch(() => null);
}

/** PDI em uso: o ativo; se não houver, o rascunho mais recente. */
export async function workingPdi(orgId: string, subjectUserId: string) {
  return (
    (await prisma.pdi.findFirst({ where: { organizationId: orgId, subjectUserId, status: "ativo" }, orderBy: { updatedAt: "desc" } })) ??
    (await prisma.pdi.findFirst({ where: { organizationId: orgId, subjectUserId, status: "rascunho" }, orderBy: { updatedAt: "desc" } }))
  );
}

async function firstName(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, profile: { select: { fullName: true } } } });
  return (u?.profile?.fullName ?? u?.email ?? "").split(/[\s@]/)[0] || "liderado";
}

/** PDI em uso ou, se não houver, um rascunho novo. */
export async function ensureWorkingPdi(orgId: string, subjectUserId: string, actorId: string) {
  const found = await workingPdi(orgId, subjectUserId);
  if (found) return { pdi: found, created: false };
  const pdi = await prisma.pdi.create({
    data: {
      organizationId: orgId,
      subjectUserId,
      authorId: actorId,
      title: `PDI de ${await firstName(subjectUserId)}`,
      status: "rascunho",
      reviewCadence: "mensal",
    },
  });
  await pdiEvent(pdi.id, "created", "PDI criado como rascunho", actorId);
  return { pdi, created: true };
}

// ---------- 9-Box ↔ PDI ----------
export const NB_TO_GOAL: Record<string, PdiGoalStatus> = { todo: "a_fazer", doing: "em_andamento", done: "concluido", canceled: "cancelado" };
export function goalToNbStatus(s: PdiGoalStatus): "todo" | "doing" | "done" | "canceled" {
  if (s === "concluido") return "done";
  if (s === "cancelado") return "canceled";
  if (s === "em_andamento" || s === "bloqueado") return "doing";
  return "todo";
}

/** Migra uma vez as ações antigas da 9-Box para metas do PDI (mesmo id: idempotente). */
export async function migrateNineBoxActions() {
  try {
    const actions = await prisma.nineBoxAction.findMany({ orderBy: { createdAt: "asc" } });
    if (!actions.length) return;
    const existing = new Set(
      (await prisma.pdiGoal.findMany({ where: { id: { in: actions.map((a) => a.id) } }, select: { id: true } })).map((g) => g.id),
    );
    const todo = actions.filter((a) => !existing.has(a.id));
    if (!todo.length) return;
    const members = await prisma.membership.findMany({
      where: { id: { in: Array.from(new Set(todo.map((a) => a.membershipId))) } },
      select: { id: true, userId: true, directLeaderId: true },
    });
    const byId = new Map(members.map((m) => [m.id, m]));
    let n = 0;
    for (const a of todo) {
      const m = byId.get(a.membershipId);
      if (!m) continue;
      const actor = a.createdBy ?? m.directLeaderId ?? m.userId;
      const { pdi } = await ensureWorkingPdi(a.organizationId, m.userId, actor);
      const status = NB_TO_GOAL[a.status] ?? "a_fazer";
      await prisma.pdiGoal.create({
        data: {
          id: a.id,
          pdiId: pdi.id,
          title: a.title,
          action: a.notes ?? a.title,
          dueAt: a.dueAt,
          status,
          progress: status === "concluido" ? 100 : status === "em_andamento" ? 30 : 0,
          evidence: a.evidence,
          origin: "nine_box",
          originRefId: a.assessmentId,
          quadrant: a.quadrant,
          responsible: a.responsible,
          notes: a.notes,
          result: a.result,
          doneAt: a.doneAt,
          lastUpdateAt: a.updatedAt,
          createdBy: a.createdBy,
          createdAt: a.createdAt,
        },
      });
      n++;
    }
    if (n) console.log(`[pdi] ${plural(n, "ação da 9-Box migrada", "ações da 9-Box migradas")} para o PDI`);
  } catch (err) {
    console.error("[pdi] falha ao migrar ações da 9-Box", err);
  }
}

/** Texto do item "Revisar PDI" da pauta do 1:1: metas atrasadas e as que vencem logo. */
export async function pdiAgendaText(orgId: string, subjectUserId: string, until: Date) {
  const pdi = await prisma.pdi.findFirst({
    where: { organizationId: orgId, subjectUserId, status: "ativo" },
    include: { goals: true },
  });
  if (!pdi) return null;
  const now = Date.now();
  const open = pdi.goals.filter((g) => !goalClosed(g.status));
  if (!open.length) return null;
  const late = open.filter((g) => goalLate(g, now));
  const soon = open.filter((g) => !goalLate(g, now) && g.dueAt && g.dueAt.getTime() <= until.getTime() + 14 * DAY);
  const stalled = open.filter((g) => goalStalled(g, now) && !late.includes(g));
  const parts = ["Revisar PDI"];
  if (late.length) parts.push(`atrasadas: ${late.map((g) => g.title).join("; ")}`);
  if (soon.length) parts.push(`vencem em breve: ${soon.map((g) => `${g.title} (${g.dueAt!.toLocaleDateString("pt-BR")})`).join("; ")}`);
  if (stalled.length) parts.push(`sem atualização há 30+ dias: ${stalled.map((g) => g.title).join("; ")}`);
  if (parts.length === 1) {
    const doing = open.filter((g) => g.status === "em_andamento").length;
    const notStarted = open.filter((g) => g.status === "a_fazer").length;
    const blocked = open.length - doing - notStarted;
    // Só os status que têm meta. Com 1 meta só, o status vai sem número: "1 meta aberta (em andamento)".
    const bits = [
      doing ? (open.length === 1 ? "em andamento" : `${doing} em andamento`) : "",
      notStarted ? (open.length === 1 ? "não iniciada" : plural(notStarted, "não iniciada", "não iniciadas")) : "",
      blocked ? (open.length === 1 ? "bloqueada" : plural(blocked, "bloqueada", "bloqueadas")) : "",
    ].filter(Boolean);
    parts.push(`${plural(open.length, "meta aberta", "metas abertas")} (${bits.join(", ")})`);
  }
  return parts.join(" · ").slice(0, 1000);
}
