import { plural } from "../lib/plural.js";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomBytes, randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma.js";
import { env } from "../env.js";
import { requireAuth } from "../auth.js";
import { notifyInApp } from "../lib/notifications.js";
import { isNr1Active } from "../lib/nr1-access.js";
import {
  COMMITTEE_ELIGIBLE_ORG_ROLES,
  COMMITTEE_ROLES,
  caseCoordinators,
  caseLink,
  canSeeCase,
  committeeAccess,
  matchCommitteeNames,
  type CommitteeAccess,
} from "../lib/nr1-committee.js";

/**
 * NR-1 · Canal de denúncia e gestão de casos.
 *
 * Princípios:
 * - Anônimo por padrão. Nada do denunciante é coletado (nem IP). Ele acompanha
 *   o caso com protocolo + chave, mostrada uma única vez.
 * - Só o comitê vê o conteúdo, e membro citado como envolvido fica impedido.
 * - Admin da plataforma não recebe avisos de denúncias das empresas.
 */

export const CASE_STATUSES = [
  "received",
  "triage",
  "investigating",
  "waiting_info",
  "concluded",
  "archived",
] as const;
type CaseStatus = (typeof CASE_STATUSES)[number];
const OPEN_STATUSES: CaseStatus[] = ["received", "triage", "investigating", "waiting_info"];

export const STATUS_LABEL: Record<CaseStatus, string> = {
  received: "Recebida",
  triage: "Em triagem",
  investigating: "Em apuração",
  waiting_info: "Aguardando informações",
  concluded: "Concluída",
  archived: "Arquivada",
};
const OUTCOMES = ["substantiated", "partially_substantiated", "unsubstantiated", "insufficient_evidence"] as const;
const OUTCOME_LABEL: Record<(typeof OUTCOMES)[number], string> = {
  substantiated: "Procedente",
  partially_substantiated: "Parcialmente procedente",
  unsubstantiated: "Improcedente",
  insufficient_evidence: "Sem elementos suficientes",
};
const SEVERITIES = ["low", "medium", "high", "critical"] as const;

export const COMPLAINT_CATEGORIES = [
  "Assédio moral",
  "Assédio sexual",
  "Discriminação",
  "Violência ou ameaça",
  "Sobrecarga de trabalho",
  "Conflito com liderança",
  "Segurança psicológica",
  "Conduta antiética",
  "Outro",
];

const DAY = 86_400_000;

function badReq(res: Response, err: unknown) {
  if (err instanceof z.ZodError) return res.status(400).json({ error: "Dados inválidos.", details: err.flatten() });
  return res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
}

/** Converte os status antigos (open/in_review/resolved) para o fluxo novo. */
async function normalizeLegacy(orgId: string) {
  await prisma.$transaction([
    prisma.nR1Complaint.updateMany({ where: { organizationId: orgId, status: "open" }, data: { status: "received" } }),
    prisma.nR1Complaint.updateMany({ where: { organizationId: orgId, status: "in_review" }, data: { status: "investigating" } }),
    prisma.nR1Complaint.updateMany({ where: { organizationId: orgId, status: "resolved" }, data: { status: "concluded" } }),
  ]);
}

async function getGroup(orgId: string) {
  return prisma.nR1TriageGroup.findUnique({ where: { organizationId: orgId } });
}

async function namesOf(userIds: Array<string | null | undefined>) {
  const ids = Array.from(new Set(userIds.filter((x): x is string => !!x)));
  if (ids.length === 0) return new Map<string, string>();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, email: true, profile: { select: { fullName: true } } },
  });
  return new Map(users.map((u) => [u.id, u.profile?.fullName ?? u.email]));
}

// ------------------------------------------------------------------
// Protocolo e chave
// ------------------------------------------------------------------
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I
function code(n: number) {
  let s = "";
  for (let i = 0; i < n; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}
async function newProtocol() {
  for (let i = 0; i < 8; i++) {
    const p = `NR1-${code(4)}-${code(4)}`;
    const exists = await prisma.nR1Complaint.findFirst({ where: { protocol: p }, select: { id: true } });
    if (!exists) return p;
  }
  throw new Error("Não foi possível gerar o protocolo. Tente novamente.");
}
const normProtocol = (p: string) => p.trim().toUpperCase().replace(/\s+/g, "");
const normKey = (k: string) => k.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

// ------------------------------------------------------------------
// Anexos (guardados fora da pasta pública /uploads)
// ------------------------------------------------------------------
export const NR1_PRIVATE_DIR = () => path.join(env.UPLOADS_DIR, "nr1-private");
const ATTACH_MIME = new Map<string, (b: Buffer) => boolean>([
  ["application/pdf", (b) => b.subarray(0, 5).toString("latin1") === "%PDF-"],
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/jpeg", (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))],
  ["image/webp", (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"],
  [
    "text/plain",
    (b) => {
      for (const byte of b.subarray(0, 4096)) {
        if (byte === 0 || byte < 9 || (byte > 13 && byte < 32)) return false;
      }
      return true;
    },
  ],
  ["audio/mpeg", (b) => b.subarray(0, 3).toString("latin1") === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)],
  ["audio/mp4", (b) => b.subarray(4, 8).toString("latin1") === "ftyp"],
  ["audio/x-m4a", (b) => b.subarray(4, 8).toString("latin1") === "ftyp"],
  ["video/mp4", (b) => b.subarray(4, 8).toString("latin1") === "ftyp"],
]);
const MAX_ATTACHMENTS = 10;

const attachUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ATTACH_MIME.has(file.mimetype)) return cb(new Error("Formato não suportado. Use PDF, imagem, áudio, vídeo MP4 ou TXT."));
    cb(null, true);
  },
});

/**
 * Remove metadados EXIF/XMP de JPEG (segmentos APP1), que podem conter GPS,
 * modelo do celular e nome do autor — dados que identificariam o denunciante.
 */
function stripJpegMetadata(buf: Buffer) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // estrutura inesperada: mantém o original
    const marker = buf[i + 1];
    if (marker === 0xda) {
      parts.push(buf.subarray(i));
      return Buffer.concat(parts);
    }
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.subarray(i, i + 2 + len);
    const isApp1 = marker === 0xe1;
    const isComment = marker === 0xfe;
    if (!isApp1 && !isComment) parts.push(seg);
    i += 2 + len;
  }
  return buf;
}

type Attachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  by: "reporter" | "committee";
  userId?: string | null;
  at: string;
  file: string;
};

async function saveAttachment(
  orgId: string,
  file: Express.Multer.File,
  by: Attachment["by"],
  userId: string | null,
): Promise<Attachment> {
  const check = ATTACH_MIME.get(file.mimetype);
  if (!check || !check(file.buffer)) throw new Error("O conteúdo do arquivo não corresponde ao formato informado.");
  const data = file.mimetype === "image/jpeg" ? stripJpegMetadata(file.buffer) : file.buffer;
  const dir = path.join(NR1_PRIVATE_DIR(), orgId);
  fs.mkdirSync(dir, { recursive: true });
  const id = randomBytes(12).toString("hex");
  const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 8) || ".bin";
  const name = `${id}${ext}`;
  fs.writeFileSync(path.join(dir, name), data);
  return {
    id,
    // O nome original pode identificar quem enviou ("foto_joao.jpg"): guardamos genérico.
    name: by === "reporter" ? `anexo-${id.slice(0, 6)}${ext}` : file.originalname.slice(0, 120),
    mime: file.mimetype,
    size: data.length,
    by,
    userId,
    at: new Date().toISOString(),
    file: name,
  };
}

// ------------------------------------------------------------------
// Rate limit simples para o fluxo público
// ------------------------------------------------------------------
const hits = new Map<string, { count: number; resetAt: number }>();
function limited(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const e = hits.get(key);
  if (!e || e.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  e.count += 1;
  return e.count > limit;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, e] of hits) if (e.resetAt <= now) hits.delete(k);
}, 10 * 60 * 1000).unref?.();
const ipOf = (req: Request) => req.ip || req.socket?.remoteAddress || "unknown";

// ------------------------------------------------------------------
// Histórico
// ------------------------------------------------------------------
type HistoryEntry = {
  at: string;
  by: string | null;
  kind: "created" | "status" | "assign" | "severity" | "impediment" | "accused" | "due" | "attachment" | "action" | "note";
  public?: boolean;
  label: string;
  reason?: string | null;
};
function pushHistory(existing: unknown, entries: HistoryEntry[]) {
  const arr = Array.isArray(existing) ? (existing as HistoryEntry[]) : [];
  return [...arr, ...entries] as unknown as Prisma.InputJsonValue;
}

// ------------------------------------------------------------------
// Serialização
// ------------------------------------------------------------------
type ComplaintRow = Awaited<ReturnType<typeof prisma.nR1Complaint.findFirst>> & {};

function caseSummary(c: NonNullable<ComplaintRow>, names: Map<string, string>, structure: Map<string, string>) {
  const now = Date.now();
  const open = (OPEN_STATUSES as string[]).includes(c.status);
  const ackOverdue = c.status === "received" && !c.receivedAt && !!c.ackDueAt && c.ackDueAt.getTime() < now;
  const overdue = open && !!c.dueAt && c.dueAt.getTime() < now;
  return {
    id: c.id,
    protocol: c.protocol,
    category: c.category,
    status: c.status,
    severity: c.severity,
    urgent: c.urgent,
    identified: c.identified,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    receivedAt: c.receivedAt,
    concludedAt: c.concludedAt,
    ackDueAt: c.ackDueAt,
    dueAt: c.dueAt,
    ackOverdue,
    overdue,
    assigneeUserId: c.assigneeUserId,
    assigneeName: c.assigneeUserId ? names.get(c.assigneeUserId) ?? null : null,
    branch: c.branchId ? structure.get(c.branchId) ?? null : null,
    area: c.areaId ? structure.get(c.areaId) ?? null : null,
    excerpt: c.message.slice(0, 180),
    lastReporterActivityAt: c.lastReporterActivityAt,
    outcome: c.outcome,
  };
}

async function structureNames(orgId: string) {
  const [branches, areas] = await Promise.all([
    prisma.branch.findMany({ where: { organizationId: orgId }, select: { id: true, name: true } }),
    prisma.area.findMany({ where: { organizationId: orgId }, select: { id: true, name: true } }),
  ]);
  return new Map([...branches, ...areas].map((x) => [x.id, x.name]));
}

// ==================================================================
// Rotas autenticadas (comitê)
// ==================================================================
export const nr1CaseRouter = Router();
nr1CaseRouter.use("/:orgId/nr1-committee", requireAuth);
nr1CaseRouter.use("/:orgId/nr1-cases", requireAuth);
nr1CaseRouter.use("/:orgId/nr1-report", requireAuth);

/** Resolve o acesso ao comitê. 402 se o módulo não está ativo, 403 se não é do comitê. */
async function gate(req: Request, res: Response, opts: { allowNone?: boolean } = {}) {
  const orgId = req.params.orgId;
  if (!(await isNr1Active(orgId))) {
    res.status(402).json({ error: "Módulo NR-1 não ativado para esta organização." });
    return null;
  }
  const access = await committeeAccess(req.userId!, orgId);
  if (!access && !opts.allowNone) {
    res.status(403).json({ error: "Acesso restrito ao comitê NR-1." });
    return null;
  }
  return access ?? ({ role: "observer", exec: false, platform: false } as CommitteeAccess);
}

/** Papel da pessoa no comitê (para menus). Nunca 403. */
nr1CaseRouter.get("/:orgId/nr1-committee/me", async (req, res) => {
  const orgId = req.params.orgId;
  const active = await isNr1Active(orgId);
  const [access, ownerMembership] = await Promise.all([
    committeeAccess(req.userId!, orgId),
    prisma.membership.findFirst({
      where: { userId: req.userId!, organizationId: orgId, status: "active", role: "franchise_owner" },
      select: { id: true },
    }),
  ]);
  // Só o dono (ou admin da plataforma) pode desligar o módulo.
  const owner = !!ownerMembership || !!access?.platform;
  if (!active) return res.json({ active: false, role: null, exec: access?.exec ?? false, owner });
  res.json({ active: true, role: access?.role ?? null, exec: access?.exec ?? false, owner });
});

nr1CaseRouter.get("/:orgId/nr1-committee", async (req, res) => {
  const access = await gate(req, res);
  if (!access) return;
  const orgId = req.params.orgId;
  const [group, memberships] = await Promise.all([
    prisma.nR1TriageGroup.findUnique({ where: { organizationId: orgId }, include: { members: true } }),
    prisma.membership.findMany({
      where: { organizationId: orgId, status: "active", role: { in: [...COMMITTEE_ELIGIBLE_ORG_ROLES] } },
      select: {
        userId: true,
        role: true,
        user: { select: { email: true, profile: { select: { fullName: true, jobTitle: true } } } },
        area: { select: { name: true } },
        team: { select: { name: true } },
      },
    }),
  ]);
  const byUser = new Map(memberships.map((m) => [m.userId, m]));
  const people = memberships.map((m) => ({
    userId: m.userId,
    name: m.user.profile?.fullName ?? m.user.email,
    email: m.user.email,
    jobTitle: m.user.profile?.jobTitle ?? null,
    orgRole: m.role,
    area: m.area?.name ?? m.team?.name ?? null,
  }));
  const members = (group?.members ?? []).map((gm) => {
    const m = byUser.get(gm.userId);
    return {
      userId: gm.userId,
      role: gm.role,
      name: m ? m.user.profile?.fullName ?? m.user.email : "Pessoa sem acesso ativo",
      email: m?.user.email ?? null,
      orgRole: m?.role ?? null,
      inactive: !m,
    };
  });
  // Dono e RH entram sempre como coordenadores natos.
  const native = people.filter((p) => p.orgRole === "franchise_owner" || p.orgRole === "hr_admin");
  res.json({
    name: group?.name ?? "Comitê de ética",
    ackDays: group?.ackDays ?? 3,
    concludeDays: group?.concludeDays ?? 30,
    native,
    members: members.filter((m) => !native.some((n) => n.userId === m.userId)),
    candidates: access.exec ? people : [],
    me: access,
  });
});

const committeeSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  ackDays: z.number().int().min(1).max(30).optional(),
  concludeDays: z.number().int().min(5).max(180).optional(),
  members: z
    .array(z.object({ userId: z.string().uuid(), role: z.enum(COMMITTEE_ROLES) }))
    .max(50)
    .optional(),
});

nr1CaseRouter.put("/:orgId/nr1-committee", async (req, res) => {
  const access = await gate(req, res);
  if (!access) return;
  if (!access.exec) return res.status(403).json({ error: "Só o dono ou o RH configuram o comitê." });
  try {
    const data = committeeSchema.parse(req.body);
    const orgId = req.params.orgId;
    if (data.members?.length) {
      const valid = await prisma.membership.findMany({
        where: {
          organizationId: orgId,
          status: "active",
          role: { in: [...COMMITTEE_ELIGIBLE_ORG_ROLES] },
          userId: { in: data.members.map((m) => m.userId) },
        },
        select: { userId: true },
      });
      const ok = new Set(valid.map((v) => v.userId));
      const bad = data.members.filter((m) => !ok.has(m.userId));
      if (bad.length) return res.status(400).json({ error: "Há pessoas que não são dono, RH ou líder ativo desta empresa." });
    }
    const group = await prisma.nR1TriageGroup.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        name: data.name ?? "Comitê de ética",
        ackDays: data.ackDays ?? 3,
        concludeDays: data.concludeDays ?? 30,
        createdBy: req.userId!,
      },
      update: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.ackDays ? { ackDays: data.ackDays } : {}),
        ...(data.concludeDays ? { concludeDays: data.concludeDays } : {}),
      },
    });
    if (data.members) {
      await prisma.$transaction([
        prisma.nR1TriageMember.deleteMany({ where: { groupId: group.id } }),
        prisma.nR1TriageMember.createMany({
          data: data.members.map((m) => ({ groupId: group.id, userId: m.userId, role: m.role })),
          skipDuplicates: true,
        }),
      ]);
      const added = data.members.filter((m) => m.userId !== req.userId);
      await Promise.all(
        added.map((m) =>
          notifyInApp({
            userId: m.userId,
            organizationId: orgId,
            title: "Você faz parte do comitê NR-1",
            body: "Você foi incluído no comitê que acompanha riscos psicossociais e o canal de denúncias da empresa.",
            linkUrl: "/app/comite-nr1",
          }).catch(() => null),
        ),
      );
    }
    res.json({ ok: true });
  } catch (err) {
    badReq(res, err);
  }
});

// ------------------------------------------------------------------
// Casos
// ------------------------------------------------------------------
nr1CaseRouter.get("/:orgId/nr1-cases", async (req, res) => {
  const access = await gate(req, res);
  if (!access) return;
  const orgId = req.params.orgId;
  if (access.role === "observer") return res.status(403).json({ error: "Observadores não veem o conteúdo das denúncias." });
  await normalizeLegacy(orgId);
  const where: Prisma.NR1ComplaintWhereInput = {
    organizationId: orgId,
    NOT: { impededUserIds: { has: req.userId! } },
    ...(access.role === "investigator" ? { assigneeUserId: req.userId! } : {}),
  };
  const rows = await prisma.nR1Complaint.findMany({ where, orderBy: { createdAt: "desc" }, take: 500 });
  const [names, structure] = await Promise.all([
    namesOf(rows.map((r) => r.assigneeUserId)),
    structureNames(orgId),
  ]);
  const unread = await prisma.nR1ComplaintMessage.groupBy({
    by: ["complaintId"],
    where: { complaintId: { in: rows.map((r) => r.id) }, author: "reporter" },
    _max: { createdAt: true },
  });
  const lastReporter = new Map(unread.map((u) => [u.complaintId, u._max.createdAt]));
  res.json(
    rows.map((r) => ({
      ...caseSummary(r, names, structure),
      lastReporterMessageAt: lastReporter.get(r.id) ?? null,
    })),
  );
});

/** Números do painel — sem conteúdo; observador também vê. */
nr1CaseRouter.get("/:orgId/nr1-cases/stats", async (req, res) => {
  const access = await gate(req, res);
  if (!access) return;
  const orgId = req.params.orgId;
  await normalizeLegacy(orgId);
  const rows = await prisma.nR1Complaint.findMany({
    where: { organizationId: orgId },
    select: {
      status: true,
      category: true,
      areaId: true,
      branchId: true,
      urgent: true,
      severity: true,
      outcome: true,
      createdAt: true,
      receivedAt: true,
      concludedAt: true,
      ackDueAt: true,
      dueAt: true,
    },
  });
  const structure = await structureNames(orgId);
  const now = Date.now();
  const byStatus: Record<string, number> = Object.fromEntries(CASE_STATUSES.map((s) => [s, 0]));
  const byCategory = new Map<string, number>();
  const byArea = new Map<string, number>();
  const byOutcome = new Map<string, number>();
  const months = new Map<string, { received: number; concluded: number }>();
  for (let i = 11; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    months.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, { received: 0, concluded: 0 });
  }
  let ackSum = 0;
  let ackN = 0;
  let closeSum = 0;
  let closeN = 0;
  let open = 0;
  let overdue = 0;
  let ackOverdue = 0;
  let urgentOpen = 0;
  let last30 = 0;
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    const isOpen = (OPEN_STATUSES as string[]).includes(r.status);
    if (isOpen) open++;
    if (isOpen && r.dueAt && r.dueAt.getTime() < now) overdue++;
    if (r.status === "received" && !r.receivedAt && r.ackDueAt && r.ackDueAt.getTime() < now) ackOverdue++;
    if (isOpen && r.urgent) urgentOpen++;
    if (now - r.createdAt.getTime() <= 30 * DAY) last30++;
    const cat = r.category || "Sem categoria";
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + 1);
    const place = (r.areaId && structure.get(r.areaId)) || (r.branchId && structure.get(r.branchId)) || "Não informado";
    byArea.set(place, (byArea.get(place) ?? 0) + 1);
    if (r.outcome) byOutcome.set(r.outcome, (byOutcome.get(r.outcome) ?? 0) + 1);
    if (r.receivedAt) {
      ackSum += (r.receivedAt.getTime() - r.createdAt.getTime()) / DAY;
      ackN++;
    }
    if (r.concludedAt) {
      closeSum += (r.concludedAt.getTime() - r.createdAt.getTime()) / DAY;
      closeN++;
    }
    const k = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const m1 = months.get(k(r.createdAt));
    if (m1) m1.received++;
    if (r.concludedAt) {
      const m2 = months.get(k(r.concludedAt));
      if (m2) m2.concluded++;
    }
  }
  const sorted = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  res.json({
    total: rows.length,
    open,
    overdue,
    ackOverdue,
    urgentOpen,
    last30,
    avgDaysToAck: ackN ? Math.round((ackSum / ackN) * 10) / 10 : null,
    avgDaysToConclude: closeN ? Math.round((closeSum / closeN) * 10) / 10 : null,
    byStatus,
    byCategory: sorted(byCategory),
    byArea: sorted(byArea),
    byOutcome: Array.from(byOutcome.entries()).map(([k, value]) => ({
      label: OUTCOME_LABEL[k as keyof typeof OUTCOME_LABEL] ?? k,
      value,
    })),
    monthly: Array.from(months.entries()).map(([month, v]) => ({ month, ...v })),
  });
});

async function loadCase(req: Request, res: Response) {
  const access = await gate(req, res);
  if (!access) return null;
  const c = await prisma.nR1Complaint.findFirst({ where: { id: req.params.id, organizationId: req.params.orgId } });
  if (!c || !canSeeCase(access, req.userId!, c)) {
    res.status(404).json({ error: "Caso não encontrado ou fora do seu acesso." });
    return null;
  }
  return { access, c };
}

nr1CaseRouter.get("/:orgId/nr1-cases/:id", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { c } = loaded;
  const orgId = req.params.orgId;
  const messages = await prisma.nR1ComplaintMessage.findMany({
    where: { complaintId: c.id },
    orderBy: { createdAt: "asc" },
  });
  const history = (Array.isArray(c.history) ? c.history : []) as unknown as HistoryEntry[];
  const names = await namesOf([
    c.assigneeUserId,
    ...messages.map((m) => m.userId),
    ...history.map((h) => h.by),
    ...c.impededUserIds,
  ]);
  const structure = await structureNames(orgId);
  const attachments = (Array.isArray(c.attachments) ? c.attachments : []) as unknown as Attachment[];
  res.json({
    ...caseSummary(c, names, structure),
    message: c.message,
    occurredAt: c.occurredAt,
    occurredPeriod: c.occurredPeriod,
    ongoing: c.ongoing,
    branchId: c.branchId,
    areaId: c.areaId,
    locationType: c.locationType,
    locationDetail: c.locationDetail,
    accused: c.accused,
    affected: c.affected,
    affectedDetail: c.affectedDetail,
    hasWitnesses: c.hasWitnesses,
    witnesses: c.witnesses,
    reportedBefore: c.reportedBefore,
    reportedBeforeDetail: c.reportedBeforeDetail,
    reporterName: c.identified ? c.reporterName : null,
    reporterContact: c.identified ? c.reporterContact : null,
    conclusion: c.conclusion,
    impeded: c.impededUserIds.map((id) => ({ userId: id, name: names.get(id) ?? "—" })),
    attachments: attachments.map(({ file: _f, ...a }) => ({
      ...a,
      byName: a.userId ? names.get(a.userId) ?? null : null,
    })),
    history: history.map((h) => ({ ...h, byName: h.by ? names.get(h.by) ?? null : null })),
    messages: messages.map((m) => ({
      id: m.id,
      author: m.author,
      internal: m.internal,
      body: m.body,
      createdAt: m.createdAt,
      byName: m.userId ? names.get(m.userId) ?? null : null,
    })),
    myRole: loaded.access.role,
  });
});

const patchSchema = z.object({
  status: z.enum(CASE_STATUSES).optional(),
  reason: z.string().max(1000).optional().nullable(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  severity: z.enum(SEVERITIES).nullable().optional(),
  outcome: z.enum(OUTCOMES).nullable().optional(),
  conclusion: z.string().max(8000).nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  category: z.string().max(80).nullable().optional(),
});

nr1CaseRouter.patch("/:orgId/nr1-cases/:id", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { access, c } = loaded;
  const orgId = req.params.orgId;
  try {
    const data = patchSchema.parse(req.body);
    const coordinator = access.role === "coordinator";
    if (!coordinator) {
      if (data.assigneeUserId !== undefined || data.dueAt !== undefined || data.outcome !== undefined)
        return res.status(403).json({ error: "Só coordenadores redistribuem, mudam prazo ou registram o parecer." });
      if (data.status && ["concluded", "archived"].includes(data.status))
        return res.status(403).json({ error: "Só coordenadores encerram casos." });
    }
    const entries: HistoryEntry[] = [];
    const update: Prisma.NR1ComplaintUpdateInput = {};
    const at = new Date().toISOString();
    const by = req.userId!;

    if (data.status && data.status !== c.status) {
      if (data.status === "concluded") {
        const outcome = data.outcome ?? c.outcome;
        const conclusion = data.conclusion ?? c.conclusion;
        if (!outcome || !conclusion?.trim())
          return res.status(400).json({ error: "Para concluir, registre o parecer (resultado e conclusão)." });
        update.concludedAt = new Date();
      }
      if (data.status === "archived" && !data.reason?.trim())
        return res.status(400).json({ error: "Informe o motivo do arquivamento." });
      if (!c.receivedAt && data.status !== "received") update.receivedAt = new Date();
      if (["received", "triage", "investigating", "waiting_info"].includes(data.status)) update.concludedAt = null;
      update.status = data.status;
      entries.push({
        at,
        by,
        kind: "status",
        public: true,
        label: `Status: ${STATUS_LABEL[c.status as CaseStatus] ?? c.status} → ${STATUS_LABEL[data.status]}`,
        reason: data.reason ?? null,
      });
    }
    if (data.assigneeUserId !== undefined && data.assigneeUserId !== c.assigneeUserId) {
      if (data.assigneeUserId) {
        const a = await committeeAccess(data.assigneeUserId, orgId);
        if (!a || a.role === "observer")
          return res.status(400).json({ error: "O responsável precisa ser coordenador ou apurador do comitê." });
        if (c.impededUserIds.includes(data.assigneeUserId))
          return res.status(400).json({ error: "Essa pessoa está impedida neste caso." });
      }
      update.assigneeUserId = data.assigneeUserId;
      const n = await namesOf([data.assigneeUserId]);
      entries.push({ at, by, kind: "assign", label: data.assigneeUserId ? `Responsável: ${n.get(data.assigneeUserId)}` : "Responsável removido" });
      if (data.assigneeUserId && data.assigneeUserId !== by) {
        const isExec = (await committeeAccess(data.assigneeUserId, orgId))?.exec ?? false;
        await notifyInApp({
          userId: data.assigneeUserId,
          organizationId: orgId,
          title: `Caso ${c.protocol ?? ""} atribuído a você`.trim(),
          body: "Você é o responsável pela apuração deste caso NR-1.",
          linkUrl: caseLink(isExec, c.id),
        }).catch(() => null);
      }
    }
    if (data.severity !== undefined && data.severity !== c.severity) {
      update.severity = data.severity;
      entries.push({ at, by, kind: "severity", label: `Gravidade: ${data.severity ?? "não definida"}` });
    }
    if (data.category !== undefined && data.category !== c.category) {
      update.category = data.category;
      entries.push({ at, by, kind: "note", label: `Categoria reclassificada: ${data.category ?? "—"}` });
    }
    if (data.dueAt !== undefined) {
      update.dueAt = data.dueAt ? new Date(data.dueAt) : null;
      entries.push({ at, by, kind: "due", label: `Prazo: ${data.dueAt ? new Date(data.dueAt).toLocaleDateString("pt-BR") : "sem prazo"}`, reason: data.reason ?? null });
    }
    if (data.outcome !== undefined) update.outcome = data.outcome;
    if (data.conclusion !== undefined) update.conclusion = data.conclusion;
    if (data.outcome !== undefined && data.outcome !== c.outcome && data.outcome)
      entries.push({ at, by, kind: "note", label: `Parecer: ${OUTCOME_LABEL[data.outcome]}` });

    update.history = pushHistory(c.history, entries);
    const saved = await prisma.nR1Complaint.update({ where: { id: c.id }, data: update });
    res.json({ ok: true, status: saved.status });
  } catch (err) {
    badReq(res, err);
  }
});

/** Confirma o recebimento (primeiro passo do SLA). */
nr1CaseRouter.post("/:orgId/nr1-cases/:id/acknowledge", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { c } = loaded;
  if (c.receivedAt) return res.json({ ok: true });
  await prisma.nR1Complaint.update({
    where: { id: c.id },
    data: {
      receivedAt: new Date(),
      status: c.status === "received" ? "triage" : c.status,
      history: pushHistory(c.history, [
        { at: new Date().toISOString(), by: req.userId!, kind: "status", public: true, label: "Recebimento confirmado pelo comitê · Em triagem" },
      ]),
    },
  });
  res.json({ ok: true });
});

const messageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  internal: z.boolean().default(false),
  waitForReply: z.boolean().optional(),
});

nr1CaseRouter.post("/:orgId/nr1-cases/:id/messages", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { c } = loaded;
  try {
    const data = messageSchema.parse(req.body);
    await prisma.nR1ComplaintMessage.create({
      data: { complaintId: c.id, author: "committee", userId: req.userId!, body: data.body, internal: data.internal },
    });
    const entries: HistoryEntry[] = [];
    const update: Prisma.NR1ComplaintUpdateInput = {};
    if (!data.internal && !c.receivedAt) {
      update.receivedAt = new Date();
    }
    if (!data.internal && data.waitForReply && c.status !== "waiting_info") {
      update.status = "waiting_info";
      entries.push({
        at: new Date().toISOString(),
        by: req.userId!,
        kind: "status",
        public: true,
        label: `Status: ${STATUS_LABEL[c.status as CaseStatus] ?? c.status} → ${STATUS_LABEL.waiting_info}`,
      });
    }
    if (entries.length) update.history = pushHistory(c.history, entries);
    if (Object.keys(update).length) await prisma.nR1Complaint.update({ where: { id: c.id }, data: update });
    res.status(201).json({ ok: true });
  } catch (err) {
    badReq(res, err);
  }
});

const impedimentSchema = z.object({ userId: z.string().uuid(), impeded: z.boolean(), reason: z.string().max(500).optional() });

nr1CaseRouter.post("/:orgId/nr1-cases/:id/impediments", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { access, c } = loaded;
  if (access.role !== "coordinator") return res.status(403).json({ error: "Só coordenadores registram impedimentos." });
  try {
    const data = impedimentSchema.parse(req.body);
    const set = new Set(c.impededUserIds);
    if (data.impeded) set.add(data.userId);
    else set.delete(data.userId);
    const n = await namesOf([data.userId]);
    await prisma.nR1Complaint.update({
      where: { id: c.id },
      data: {
        impededUserIds: Array.from(set),
        ...(data.impeded && c.assigneeUserId === data.userId ? { assigneeUserId: null } : {}),
        history: pushHistory(c.history, [
          {
            at: new Date().toISOString(),
            by: req.userId!,
            kind: "impediment",
            label: `${data.impeded ? "Impedido" : "Impedimento retirado"}: ${n.get(data.userId) ?? "—"}`,
            reason: data.reason ?? null,
          },
        ]),
      },
    });
    res.json({ ok: true });
  } catch (err) {
    badReq(res, err);
  }
});

const accusedSchema = z.object({
  accused: z
    .array(
      z.object({
        name: z.string().max(160).default(""),
        role: z.string().max(160).optional().nullable(),
        relation: z.string().max(80).optional().nullable(),
        userId: z.string().uuid().optional().nullable(),
      }),
    )
    .max(20),
});

/** Coordenador vincula os envolvidos a pessoas da empresa; membros do comitê citados ficam impedidos. */
nr1CaseRouter.put("/:orgId/nr1-cases/:id/accused", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { access, c } = loaded;
  if (access.role !== "coordinator") return res.status(403).json({ error: "Só coordenadores editam os envolvidos." });
  try {
    const { accused } = accusedSchema.parse(req.body);
    const orgId = req.params.orgId;
    const linked = accused.map((a) => a.userId).filter((x): x is string => !!x);
    if (linked.length) {
      const ok = await prisma.membership.findMany({
        where: { organizationId: orgId, userId: { in: linked } },
        select: { userId: true },
      });
      if (ok.length !== new Set(linked).size) return res.status(400).json({ error: "Pessoa vinculada não pertence à empresa." });
    }
    const impeded = new Set(c.impededUserIds);
    const newly: string[] = [];
    for (const uid of linked) {
      if ((await committeeAccess(uid, orgId)) && !impeded.has(uid)) {
        impeded.add(uid);
        newly.push(uid);
      }
    }
    const names = await namesOf(newly);
    await prisma.nR1Complaint.update({
      where: { id: c.id },
      data: {
        accused: accused as unknown as Prisma.InputJsonValue,
        impededUserIds: Array.from(impeded),
        ...(c.assigneeUserId && impeded.has(c.assigneeUserId) ? { assigneeUserId: null } : {}),
        history: pushHistory(c.history, [
          { at: new Date().toISOString(), by: req.userId!, kind: "accused", label: "Envolvidos atualizados" },
          ...newly.map((uid) => ({
            at: new Date().toISOString(),
            by: req.userId!,
            kind: "impediment" as const,
            label: `Impedido automaticamente (citado como envolvido): ${names.get(uid) ?? "—"}`,
          })),
        ]),
      },
    });
    res.json({ ok: true, impeded: newly.length });
  } catch (err) {
    badReq(res, err);
  }
});

nr1CaseRouter.post("/:orgId/nr1-cases/:id/attachments", (req, res) => {
  attachUpload.single("file")(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    const loaded = await loadCase(req, res);
    if (!loaded) return;
    const { c } = loaded;
    if (!req.file) return res.status(400).json({ error: "Arquivo ausente." });
    try {
      const list = (Array.isArray(c.attachments) ? c.attachments : []) as unknown as Attachment[];
      if (list.length >= MAX_ATTACHMENTS * 2) return res.status(400).json({ error: "Limite de anexos atingido." });
      const item = await saveAttachment(req.params.orgId, req.file, "committee", req.userId!);
      await prisma.nR1Complaint.update({
        where: { id: c.id },
        data: {
          attachments: [...list, item] as unknown as Prisma.InputJsonValue,
          history: pushHistory(c.history, [
            { at: item.at, by: req.userId!, kind: "attachment", label: `Anexo do comitê: ${item.name}` },
          ]),
        },
      });
      res.status(201).json({ ok: true });
    } catch (e) {
      badReq(res, e);
    }
  });
});

nr1CaseRouter.get("/:orgId/nr1-cases/:id/attachments/:fileId", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const list = (Array.isArray(loaded.c.attachments) ? loaded.c.attachments : []) as unknown as Attachment[];
  const item = list.find((a) => a.id === req.params.fileId);
  if (!item) return res.status(404).json({ error: "Anexo não encontrado." });
  const file = path.join(NR1_PRIVATE_DIR(), req.params.orgId, path.basename(item.file));
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Arquivo não encontrado." });
  res.setHeader("Content-Type", item.mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Disposition", `attachment; filename="${item.name.replace(/[^\w.\- ]+/g, "_")}"`);
  fs.createReadStream(file).pipe(res);
});

const actionFromCaseSchema = z.object({
  situation: z.string().min(2).max(500),
  description: z.string().min(2).max(5000),
  dueDate: z.string().datetime().optional().nullable(),
  responsibleUserId: z.string().uuid().optional().nullable(),
  teamId: z.string().uuid().optional().nullable(),
});

/**
 * Transforma o aprendizado do caso em ação do plano de riscos (GRO). O texto
 * da ação é escrito pelo comitê — nunca copiamos o relato, que é sigiloso.
 */
nr1CaseRouter.post("/:orgId/nr1-cases/:id/action", async (req, res) => {
  const loaded = await loadCase(req, res);
  if (!loaded) return;
  const { access, c } = loaded;
  if (access.role !== "coordinator") return res.status(403).json({ error: "Só coordenadores criam ações a partir de casos." });
  try {
    const data = actionFromCaseSchema.parse(req.body);
    const orgId = req.params.orgId;
    if (data.responsibleUserId) {
      const m = await prisma.membership.findFirst({ where: { organizationId: orgId, userId: data.responsibleUserId }, select: { id: true } });
      if (!m) return res.status(400).json({ error: "Responsável não pertence à empresa." });
    }
    if (data.teamId) {
      const t = await prisma.team.findFirst({ where: { id: data.teamId, organizationId: orgId }, select: { id: true } });
      if (!t) return res.status(400).json({ error: "Equipe não pertence à empresa." });
    }
    const action = await prisma.nR1Action.create({
      data: {
        organizationId: orgId,
        origin: "other",
        situation: data.situation,
        description: data.description,
        responsibleUserId: data.responsibleUserId ?? null,
        teamId: data.teamId ?? null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        sourceRef: `Canal de denúncia · ${c.protocol ?? c.id.slice(0, 8)}`,
        createdBy: req.userId!,
        updatedBy: req.userId!,
      } as Prisma.NR1ActionUncheckedCreateInput,
    });
    await prisma.nR1Complaint.update({
      where: { id: c.id },
      data: {
        history: pushHistory(c.history, [
          { at: new Date().toISOString(), by: req.userId!, kind: "action", label: `Ação criada no plano de riscos: ${data.situation}` },
        ]),
      },
    });
    res.status(201).json({ ok: true, actionId: action.id });
  } catch (err) {
    badReq(res, err);
  }
});

// ------------------------------------------------------------------
// Relatório consolidado (sem conteúdo de denúncias)
// ------------------------------------------------------------------
nr1CaseRouter.get("/:orgId/nr1-report", async (req, res) => {
  const access = await gate(req, res);
  if (!access) return;
  const orgId = req.params.orgId;
  const [org, group, surveys, actions, activation, complaints] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId }, select: { name: true, legalName: true, cnpj: true } }),
    prisma.nR1TriageGroup.findUnique({ where: { organizationId: orgId }, include: { members: true } }),
    prisma.nR1Survey.findMany({
      where: { organizationId: orgId },
      select: { id: true, title: true, status: true, createdAt: true, _count: { select: { responses: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.nR1Action.findMany({
      where: { organizationId: orgId },
      select: { situation: true, status: true, dueDate: true, origin: true, factorId: true, outcome: true, sufficiency: true, responsibleLabel: true, responsibleUserId: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.nR1Activation.findUnique({ where: { organizationId: orgId } }),
    prisma.nR1Complaint.findMany({
      where: { organizationId: orgId },
      select: { status: true, category: true, createdAt: true, receivedAt: true, concludedAt: true, outcome: true },
    }),
  ]);
  const committeeNames = await namesOf([...(group?.members ?? []).map((m) => m.userId), ...actions.map((a) => a.responsibleUserId)]);
  const execs = await prisma.membership.findMany({
    where: { organizationId: orgId, status: "active", role: { in: ["franchise_owner", "hr_admin"] } },
    select: { role: true, user: { select: { email: true, profile: { select: { fullName: true } } } } },
  });
  const countBy = <T,>(arr: T[], key: (t: T) => string) => {
    const m = new Map<string, number>();
    for (const x of arr) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
    return Array.from(m.entries()).map(([label, value]) => ({ label, value }));
  };
  const acked = complaints.filter((c) => c.receivedAt);
  const closed = complaints.filter((c) => c.concludedAt);
  res.json({
    generatedAt: new Date().toISOString(),
    organization: org,
    activatedAt: activation?.activatedAt ?? null,
    committee: {
      name: group?.name ?? "Comitê de ética",
      ackDays: group?.ackDays ?? 3,
      concludeDays: group?.concludeDays ?? 30,
      members: [
        ...execs.map((e) => ({ name: e.user.profile?.fullName ?? e.user.email, role: e.role === "franchise_owner" ? "Dono (coordenador nato)" : "RH (coordenador nato)" })),
        ...(group?.members ?? []).map((m) => ({ name: committeeNames.get(m.userId) ?? "—", role: m.role })),
      ],
    },
    surveys: surveys.map((s) => ({ title: s.title, status: s.status, createdAt: s.createdAt, responses: s._count.responses })),
    actions: actions.map((a) => ({
      situation: a.situation,
      status: a.status,
      dueDate: a.dueDate,
      origin: a.origin,
      factorId: a.factorId,
      outcome: a.outcome,
      sufficiency: a.sufficiency,
      responsible: a.responsibleLabel ?? (a.responsibleUserId ? committeeNames.get(a.responsibleUserId) ?? null : null),
    })),
    complaints: {
      total: complaints.length,
      byStatus: countBy(complaints, (c) => STATUS_LABEL[c.status as CaseStatus] ?? c.status),
      byCategory: countBy(complaints, (c) => c.category || "Sem categoria"),
      byOutcome: countBy(closed.filter((c) => c.outcome), (c) => OUTCOME_LABEL[c.outcome as keyof typeof OUTCOME_LABEL] ?? String(c.outcome)),
      avgDaysToAck: acked.length
        ? Math.round((acked.reduce((s, c) => s + (c.receivedAt!.getTime() - c.createdAt.getTime()) / DAY, 0) / acked.length) * 10) / 10
        : null,
      avgDaysToConclude: closed.length
        ? Math.round((closed.reduce((s, c) => s + (c.concludedAt!.getTime() - c.createdAt.getTime()) / DAY, 0) / closed.length) * 10) / 10
        : null,
    },
  });
});

// ==================================================================
// Rotas públicas (sem login)
// ==================================================================
const complaintSchema = z.object({
  category: z.string().max(80).optional().nullable(),
  message: z.string().trim().min(10).max(8000),
  occurredAt: z.string().max(40).optional().nullable(),
  occurredPeriod: z.string().max(160).optional().nullable(),
  ongoing: z.boolean().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  areaId: z.string().uuid().optional().nullable(),
  locationType: z.enum(["presencial", "remoto", "evento", "viagem", "outro"]).optional().nullable(),
  locationDetail: z.string().max(300).optional().nullable(),
  accused: z
    .array(
      z.object({
        name: z.string().max(160).default(""),
        role: z.string().max(160).optional().nullable(),
        relation: z.string().max(80).optional().nullable(),
      }),
    )
    .max(10)
    .default([]),
  affected: z.enum(["self", "other", "group"]).optional().nullable(),
  affectedDetail: z.string().max(300).optional().nullable(),
  hasWitnesses: z.boolean().optional().nullable(),
  witnesses: z.string().max(1000).optional().nullable(),
  reportedBefore: z.boolean().optional().nullable(),
  reportedBeforeDetail: z.string().max(1000).optional().nullable(),
  urgent: z.boolean().default(false),
  identified: z.boolean().default(false),
  reporterName: z.string().max(160).optional().nullable(),
  reporterContact: z.string().max(160).optional().nullable(),
});

const DUMMY_HASH = bcrypt.hashSync("nr1-dummy-key", 10);
const trackSchema = z.object({ protocol: z.string().min(6).max(40), key: z.string().min(6).max(40) });

async function findTracked(protocol: string, key: string) {
  const c = await prisma.nR1Complaint.findFirst({ where: { protocol: normProtocol(protocol) } });
  // Sempre roda o compare para não revelar, pelo tempo de resposta, se o protocolo existe.
  const hash = c?.accessKeyHash ?? DUMMY_HASH;
  const ok = await bcrypt.compare(normKey(key), hash);
  if (!c || !ok || !c.accessKeyHash) return null;
  if (!(await isNr1Active(c.organizationId))) return null;
  return c;
}

async function publicView(c: NonNullable<Awaited<ReturnType<typeof findTracked>>>) {
  const [messages, org, group] = await Promise.all([
    prisma.nR1ComplaintMessage.findMany({
      where: { complaintId: c.id, internal: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, author: true, body: true, createdAt: true },
    }),
    prisma.organization.findUnique({ where: { id: c.organizationId }, select: { name: true, tradeName: true } }),
    getGroup(c.organizationId),
  ]);
  const history = ((Array.isArray(c.history) ? c.history : []) as unknown as HistoryEntry[])
    .filter((h) => h.public)
    .map((h) => ({ at: h.at, label: h.label.replace(/^Status: .* → /, ""), reason: h.kind === "status" && c.status === "archived" ? h.reason ?? null : null }));
  const attachments = ((Array.isArray(c.attachments) ? c.attachments : []) as unknown as Attachment[])
    .filter((a) => a.by === "reporter")
    .map((a) => ({ id: a.id, name: a.name, size: a.size, at: a.at }));
  return {
    protocol: c.protocol,
    organization: org?.tradeName ?? org?.name ?? "Empresa",
    committee: group?.name ?? "Comitê de ética",
    status: c.status,
    statusLabel: STATUS_LABEL[c.status as CaseStatus] ?? c.status,
    category: c.category,
    createdAt: c.createdAt,
    receivedAt: c.receivedAt,
    concludedAt: c.concludedAt,
    outcome: c.status === "concluded" && c.outcome ? OUTCOME_LABEL[c.outcome as keyof typeof OUTCOME_LABEL] : null,
    timeline: history,
    messages,
    attachments,
  };
}

async function notifyCaseEvent(orgId: string, caseId: string, impeded: string[], assignee: string | null, title: string, body: string) {
  const coordinators = await caseCoordinators(orgId);
  const recipients = new Map(coordinators.map((c) => [c.userId, c.exec]));
  if (assignee && !recipients.has(assignee)) {
    const a = await committeeAccess(assignee, orgId);
    recipients.set(assignee, a?.exec ?? false);
  }
  await Promise.all(
    Array.from(recipients.entries())
      .filter(([uid]) => !impeded.includes(uid))
      .map(([userId, exec]) =>
        notifyInApp({ userId, organizationId: orgId, title, body, linkUrl: caseLink(exec, caseId) }).catch(() => null),
      ),
  );
}

export function registerPublicComplaintRoutes(router: Router) {
  /** Dados do formulário: nome da empresa e estrutura para o campo "onde". */
  router.get("/nr1/complaint/:token", async (req, res) => {
    try {
      const channel = await prisma.nR1ComplaintChannel.findUnique({ where: { token: req.params.token } });
      if (!channel || !(await isNr1Active(channel.organizationId)))
        return res.status(404).json({ error: "Canal não encontrado." });
      const orgId = channel.organizationId;
      const [org, branches, areas, group] = await Promise.all([
        prisma.organization.findUnique({ where: { id: orgId }, select: { name: true, tradeName: true } }),
        prisma.branch.findMany({ where: { organizationId: orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.area.findMany({ where: { organizationId: orgId }, select: { id: true, name: true, branchId: true }, orderBy: { name: "asc" } }),
        getGroup(orgId),
      ]);
      res.json({
        ok: true,
        organization: org?.tradeName ?? org?.name ?? "Empresa",
        committee: group?.name ?? "Comitê de ética",
        ackDays: group?.ackDays ?? 3,
        branches,
        areas,
        categories: COMPLAINT_CATEGORIES,
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/nr1/complaint/:token", async (req, res) => {
    try {
      if (limited(`complaint:${req.params.token}:${ipOf(req)}`, 5, 60 * 60 * 1000))
        return res.status(429).json({ error: "Muitas denúncias enviadas. Aguarde alguns minutos e tente novamente." });
      const channel = await prisma.nR1ComplaintChannel.findUnique({ where: { token: req.params.token } });
      if (!channel || !(await isNr1Active(channel.organizationId)))
        return res.status(404).json({ error: "Canal não encontrado." });
      const orgId = channel.organizationId;
      const data = complaintSchema.parse(req.body);

      // Estrutura informada precisa ser desta empresa.
      const [branch, area] = await Promise.all([
        data.branchId ? prisma.branch.findFirst({ where: { id: data.branchId, organizationId: orgId }, select: { id: true } }) : null,
        data.areaId ? prisma.area.findFirst({ where: { id: data.areaId, organizationId: orgId }, select: { id: true } }) : null,
      ]);
      const occurred = data.occurredAt ? new Date(data.occurredAt) : null;
      const occurredAt = occurred && !Number.isNaN(occurred.getTime()) && occurred.getTime() <= Date.now() + DAY ? occurred : null;

      const group = await getGroup(orgId);
      const ackDays = data.urgent ? 1 : group?.ackDays ?? 3;
      const concludeDays = group?.concludeDays ?? 30;
      const now = new Date();
      const accused = data.accused.filter((a) => a.name.trim() || a.role?.trim());

      // Impedimento automático: membro do comitê citado pelo nome não vê o caso.
      const members = await prisma.nR1TriageMember.findMany({ where: { group: { organizationId: orgId } }, select: { userId: true } });
      const execs = await prisma.membership.findMany({
        where: { organizationId: orgId, status: "active", role: { in: ["franchise_owner", "hr_admin"] } },
        select: { userId: true },
      });
      const committeeIds = Array.from(new Set([...members, ...execs].map((m) => m.userId)));
      const committeeNames = await namesOf(committeeIds);
      const impeded = matchCommitteeNames(
        accused.map((a) => a.name),
        committeeIds.map((id) => ({ userId: id, name: committeeNames.get(id) ?? "" })),
      );
      // Nunca deixar o caso sem ninguém para tratar: se todos ficariam impedidos,
      // mantém o impedimento só dos não-donos e sinaliza no histórico.
      const allImpeded = committeeIds.length > 0 && committeeIds.every((id) => impeded.includes(id));

      const protocol = await newProtocol();
      const key = `${code(4)}-${code(4)}-${code(4)}`;
      const created = await prisma.nR1Complaint.create({
        data: {
          organizationId: orgId,
          protocol,
          accessKeyHash: await bcrypt.hash(normKey(key), 10),
          status: "received",
          message: data.message,
          category: data.category ?? null,
          occurredAt,
          occurredPeriod: data.occurredPeriod ?? null,
          ongoing: data.ongoing ?? null,
          branchId: branch?.id ?? null,
          areaId: area?.id ?? null,
          locationType: data.locationType ?? null,
          locationDetail: data.locationDetail ?? null,
          accused: accused as unknown as Prisma.InputJsonValue,
          affected: data.affected ?? null,
          affectedDetail: data.affectedDetail ?? null,
          hasWitnesses: data.hasWitnesses ?? null,
          witnesses: data.hasWitnesses ? data.witnesses ?? null : null,
          reportedBefore: data.reportedBefore ?? null,
          reportedBeforeDetail: data.reportedBefore ? data.reportedBeforeDetail ?? null : null,
          urgent: data.urgent,
          identified: data.identified,
          reporterName: data.identified ? data.reporterName ?? null : null,
          reporterContact: data.identified ? data.reporterContact ?? null : null,
          ackDueAt: new Date(now.getTime() + ackDays * DAY),
          dueAt: new Date(now.getTime() + concludeDays * DAY),
          impededUserIds: allImpeded ? [] : impeded,
          lastReporterActivityAt: now,
          history: [
            { at: now.toISOString(), by: null, kind: "created", public: true, label: "Denúncia registrada" },
            ...(impeded.length && !allImpeded
              ? [{ at: now.toISOString(), by: null, kind: "impediment", label: `${plural(impeded.length, "membro do comitê impedido", "membros do comitê impedidos")} automaticamente por terem sido citados` }]
              : []),
            ...(allImpeded
              ? [{ at: now.toISOString(), by: null, kind: "impediment", label: "Atenção: todo o comitê foi citado — avaliar apuração externa" }]
              : []),
          ] as unknown as Prisma.InputJsonValue,
        },
      });

      await notifyCaseEvent(
        orgId,
        created.id,
        created.impededUserIds,
        null,
        data.urgent ? "Denúncia URGENTE recebida (NR-1)" : "Nova denúncia recebida (NR-1)",
        `Protocolo ${protocol}${data.category ? ` · ${data.category}` : ""}. Confirme o recebimento em até ${plural(ackDays, "dia", "dias")}.`,
      ).catch((err) => console.error("[nr1] aviso de denúncia falhou", err));

      res.status(201).json({ ok: true, protocol, key, ackDays });
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/nr1/track", async (req, res) => {
    try {
      if (limited(`track:${ipOf(req)}`, 20, 15 * 60 * 1000))
        return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
      const data = trackSchema.parse(req.body);
      const c = await findTracked(data.protocol, data.key);
      if (!c) return res.status(404).json({ error: "Protocolo ou chave inválidos." });
      res.json(await publicView(c));
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/nr1/track/message", async (req, res) => {
    try {
      if (limited(`track-msg:${ipOf(req)}`, 20, 60 * 60 * 1000))
        return res.status(429).json({ error: "Muitas mensagens. Aguarde alguns minutos." });
      const data = trackSchema.extend({ body: z.string().trim().min(1).max(4000) }).parse(req.body);
      const c = await findTracked(data.protocol, data.key);
      if (!c) return res.status(404).json({ error: "Protocolo ou chave inválidos." });
      if (c.status === "archived") return res.status(400).json({ error: "Este caso foi arquivado." });
      await prisma.nR1ComplaintMessage.create({ data: { complaintId: c.id, author: "reporter", body: data.body } });
      const backToWork = c.status === "waiting_info";
      await prisma.nR1Complaint.update({
        where: { id: c.id },
        data: {
          lastReporterActivityAt: new Date(),
          ...(backToWork
            ? {
                status: "investigating",
                history: pushHistory(c.history, [
                  { at: new Date().toISOString(), by: null, kind: "status", public: true, label: `Status: ${STATUS_LABEL.waiting_info} → ${STATUS_LABEL.investigating}`, reason: "Denunciante respondeu" },
                ]),
              }
            : {}),
        },
      });
      await notifyCaseEvent(c.organizationId, c.id, c.impededUserIds, c.assigneeUserId, `Nova mensagem no caso ${c.protocol}`, "O denunciante enviou uma mensagem pelo canal de acompanhamento.").catch(() => null);
      const fresh = await prisma.nR1Complaint.findUnique({ where: { id: c.id } });
      res.status(201).json(await publicView(fresh!));
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/nr1/track/attachment", (req, res) => {
    if (limited(`track-file:${ipOf(req)}`, 15, 60 * 60 * 1000))
      return res.status(429).json({ error: "Muitos arquivos enviados. Aguarde alguns minutos." });
    attachUpload.single("file")(req, res, async (err) => {
      if (err) return res.status(400).json({ error: err.message });
      try {
        const data = trackSchema.parse(req.body);
        const c = await findTracked(data.protocol, data.key);
        if (!c) return res.status(404).json({ error: "Protocolo ou chave inválidos." });
        if (!req.file) return res.status(400).json({ error: "Arquivo ausente." });
        if (c.status === "archived" || c.status === "concluded")
          return res.status(400).json({ error: "Este caso já foi encerrado." });
        const list = (Array.isArray(c.attachments) ? c.attachments : []) as unknown as Attachment[];
        if (list.filter((a) => a.by === "reporter").length >= MAX_ATTACHMENTS)
          return res.status(400).json({ error: `Limite de ${MAX_ATTACHMENTS} anexos por denúncia.` });
        const item = await saveAttachment(c.organizationId, req.file, "reporter", null);
        await prisma.nR1Complaint.update({
          where: { id: c.id },
          data: {
            attachments: [...list, item] as unknown as Prisma.InputJsonValue,
            lastReporterActivityAt: new Date(),
            history: pushHistory(c.history, [{ at: item.at, by: null, kind: "attachment", label: "Denunciante enviou um anexo" }]),
          },
        });
        res.status(201).json({ ok: true, id: item.id, name: item.name });
      } catch (e) {
        badReq(res, e);
      }
    });
  });
}
