import type { Request, Response, Router } from "express";
import { z } from "zod";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { prisma } from "../prisma.js";
import { env } from "../env.js";
import { extractDocumentText } from "../lib/ai-gateway.js";

/**
 * BASE DOCUMENTAL
 *
 * Três espaços:
 * - company: central única da empresa (POPs, políticas, procedimentos). Todos
 *   da empresa leem; só dono/RH (ou o próprio líder, em espaço pessoal) gerem.
 * - area: documentos de uma área. Quem é da área lê; o líder da área sobe.
 * - mine: arquivos do próprio líder.
 *
 * Arquivos ficam fora da pasta pública (/uploads/docs-private) e só saem por
 * rota autenticada. O espaço é limitado pelo plano (max_storage_mb), por líder
 * (doc_storage_settings) e por arquivo (maxFileMb). O texto extraído alimenta
 * a busca e o conhecimento da IA do líder.
 */

export const DOCS_DIR = () => path.join(env.UPLOADS_DIR, "docs-private");
const MB = 1024 * 1024;

const ALLOWED_EXT = new Set([
  "pdf", "doc", "docx", "odt", "rtf", "txt", "md",
  "xls", "xlsx", "ods", "csv",
  "ppt", "pptx", "odp",
  "png", "jpg", "jpeg", "gif", "webp",
  "mp4", "mov", "webm", "m4v",
  "mp3", "m4a", "wav", "ogg",
  "zip",
]);
const INLINE_EXT = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp", "mp4", "webm", "mp3", "m4a", "wav", "ogg", "txt"]);
const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation", rtf: "application/rtf", zip: "application/zip",
};
const extOf = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

const KINDS = ["policy", "procedure", "flow", "material", "video", "pdf", "link", "other"] as const;
type Kind = (typeof KINDS)[number];
function guessKind(ext: string): Kind {
  if (["mp4", "mov", "webm", "m4v"].includes(ext)) return "video";
  if (ext === "pdf") return "pdf";
  return "material";
}

// ------------------------------------------------------------------
// Acesso
// ------------------------------------------------------------------
type Access = {
  userId: string;
  corporate: boolean;
  canManage: boolean;
  /** Áreas que a pessoa lê */
  readAreas: Set<string>;
  /** Áreas em que a pessoa pode subir arquivos */
  writeAreas: Set<string>;
};

async function loadAccess(userId: string, orgId: string): Promise<Access> {
  const [org, superRole, me] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId }, select: { kind: true } }),
    prisma.userRole.findFirst({ where: { userId, role: { in: ["super_admin", "neo_admin"] } } }),
    prisma.membership.findFirst({
      where: { userId, organizationId: orgId, status: "active" },
      select: { id: true, role: true, areaId: true },
    }),
  ]);
  const corporate = org?.kind === "corporate";
  const exec = !!superRole || (!!me && ["hr_admin", "franchise_owner"].includes(me.role));
  const canManage = !corporate || exec;
  if (canManage) {
    const all = await prisma.area.findMany({ where: { organizationId: orgId }, select: { id: true } });
    const ids = new Set(all.map((a) => a.id));
    return { userId, corporate, canManage, readAreas: ids, writeAreas: ids };
  }
  const [managed, teams] = await Promise.all([
    prisma.area.findMany({ where: { organizationId: orgId, managerUserId: userId }, select: { id: true } }),
    prisma.team.findMany({
      where: { organizationId: orgId, OR: [{ responsibleUserId: userId }, ...(me ? [{ leaderMembershipId: me.id }] : [])] },
      select: { areaId: true },
    }),
  ]);
  const writeAreas = new Set<string>([
    ...managed.map((a) => a.id),
    ...teams.map((t) => t.areaId).filter((x): x is string => !!x),
  ]);
  if (me?.areaId && me.role === "leader") writeAreas.add(me.areaId);
  const readAreas = new Set(writeAreas);
  if (me?.areaId) readAreas.add(me.areaId);
  return { userId, corporate, canManage, readAreas, writeAreas };
}

function canRead(a: Access, d: { space: string; scopeId: string | null; uploadedBy: string | null }) {
  if (d.space === "company") return true;
  if (d.space === "area") return !!d.scopeId && a.readAreas.has(d.scopeId);
  return d.uploadedBy === a.userId;
}
function canWrite(a: Access, space: string, areaId: string | null | undefined) {
  if (space === "company") return a.canManage;
  if (space === "area") return !!areaId && a.writeAreas.has(areaId);
  return space === "mine";
}
/** Apagar/editar: quem subiu, ou quem gere o espaço. */
function canEdit(a: Access, d: { space: string; scopeId: string | null; uploadedBy: string | null }) {
  if (d.uploadedBy === a.userId) return true;
  if (d.space === "company") return a.canManage;
  if (d.space === "area") return a.canManage;
  return false;
}

/** Filtro Prisma com tudo o que a pessoa pode ler. */
function readableWhere(orgId: string, a: Access) {
  return {
    organizationId: orgId,
    OR: [
      { space: "company" },
      { space: "area", scopeId: { in: [...a.readAreas] } },
      { space: "mine", uploadedBy: a.userId },
    ],
  };
}

// ------------------------------------------------------------------
// Cotas
// ------------------------------------------------------------------
async function quotaFor(orgId: string, userId: string) {
  const [setting, sub, orgUsed, userUsed] = await Promise.all([
    prisma.docStorageSetting.findUnique({ where: { organizationId: orgId } }),
    prisma.subscription.findFirst({
      where: { ownerType: "organization", ownerId: orgId, status: { in: ["trial", "active"] } },
      orderBy: { createdAt: "desc" },
      include: { plan: { select: { limits: true } } },
    }),
    prisma.orgDocument.aggregate({ where: { organizationId: orgId, fileKey: { not: null } }, _sum: { size: true } }),
    prisma.orgDocument.aggregate({ where: { organizationId: orgId, uploadedBy: userId, fileKey: { not: null } }, _sum: { size: true } }),
  ]);
  const limits = (sub?.plan.limits ?? {}) as Record<string, unknown>;
  const planMb = limits.max_storage_mb == null || limits.max_storage_mb === "" ? null : Number(limits.max_storage_mb);
  const overrides = (setting?.overrides ?? {}) as Record<string, number>;
  const userMb = overrides[userId] ?? setting?.perLeaderMb ?? null;
  return {
    maxFileMb: setting?.maxFileMb ?? 50,
    orgLimitBytes: planMb != null && Number.isFinite(planMb) ? planMb * MB : null,
    orgUsedBytes: orgUsed._sum.size ?? 0,
    userLimitBytes: userMb != null ? userMb * MB : null,
    userUsedBytes: userUsed._sum.size ?? 0,
  };
}

// ------------------------------------------------------------------
// Texto para busca e IA
// ------------------------------------------------------------------
async function extractAndStore(docId: string, filePath: string, fileName: string, ext: string, size: number) {
  try {
    let text = "";
    if (["txt", "md", "csv"].includes(ext)) {
      text = fs.readFileSync(filePath, "utf8").slice(0, 20000);
    } else if (["pdf", "docx", "png", "jpg", "jpeg", "webp"].includes(ext) && size <= 10 * MB) {
      text = await extractDocumentText({
        filename: fileName,
        mimeType: MIME_BY_EXT[ext] ?? "application/octet-stream",
        base64: fs.readFileSync(filePath).toString("base64"),
        instruction:
          "Extraia em texto corrido, em português do Brasil, o conteúdo deste documento (passos, regras, responsáveis, prazos). Não invente nada. Responda apenas com o conteúdo.",
      });
    }
    if (text.trim()) await prisma.orgDocument.update({ where: { id: docId }, data: { contentText: text.trim().slice(0, 20000) } });
  } catch (err) {
    console.error("[docs] falha ao extrair texto", docId, err);
  }
}

/**
 * Trechos da base documental relevantes para a pergunta, para a IA do líder.
 * Sem pergunta, devolve só o índice (títulos) do que ele pode consultar.
 */
export async function documentKnowledge(userId: string, orgId: string, query?: string) {
  const a = await loadAccess(userId, orgId);
  const docs = await prisma.orgDocument.findMany({
    where: readableWhere(orgId, a),
    select: { title: true, kind: true, space: true, description: true, contentText: true, tags: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  if (!docs.length) return null;
  const words = (query ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const scored = docs
    .map((d) => {
      const hay = norm(`${d.title} ${d.description ?? ""} ${d.tags.join(" ")} ${d.contentText ?? ""}`);
      const title = norm(d.title);
      const score = words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0) + (title.includes(w) ? 2 : 0), 0);
      return { d, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, 4);
  return {
    index: docs.slice(0, 60).map((d) => d.title),
    relevant: scored.map(({ d }) => ({
      title: d.title,
      description: d.description,
      excerpt: (d.contentText ?? "").slice(0, 3000),
    })),
  };
}

// ------------------------------------------------------------------
// Schemas
// ------------------------------------------------------------------
const spaceEnum = z.enum(["company", "area", "mine"]);
const linkSchema = z.object({
  title: z.string().min(1).max(200),
  kind: z.enum(KINDS).default("link"),
  url: z.string().url(),
  description: z.string().max(4000).optional().nullable(),
  tags: z.array(z.string().max(40)).max(20).default([]),
  space: spaceEnum.default("company"),
  areaId: z.string().uuid().optional().nullable(),
  folderId: z.string().uuid().optional().nullable(),
});
const patchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  kind: z.enum(KINDS).optional(),
  description: z.string().max(4000).optional().nullable(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  folderId: z.string().uuid().optional().nullable(),
});
const folderSchema = z.object({
  name: z.string().min(1).max(120),
  parentId: z.string().uuid().optional().nullable(),
  space: spaceEnum.default("company"),
  areaId: z.string().uuid().optional().nullable(),
});
const storageSchema = z.object({
  perLeaderMb: z.number().int().min(1).max(1_000_000).nullable(),
  maxFileMb: z.number().int().min(1).max(2000),
  overrides: z.record(z.string().uuid(), z.number().int().min(0).max(1_000_000)).default({}),
});

function badReq(res: Response, err: unknown) {
  return res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
}

async function folderOk(orgId: string, folderId: string | null | undefined, space: string, areaId: string | null, userId: string) {
  if (!folderId) return true;
  const f = await prisma.docFolder.findFirst({ where: { id: folderId, organizationId: orgId } });
  if (!f || f.space !== space) return false;
  if (space === "area" && f.areaId !== areaId) return false;
  if (space === "mine" && f.ownerUserId !== userId) return false;
  return true;
}

const serialize = (d: { fileKey: string | null; contentText?: string | null } & Record<string, unknown>) => {
  const { fileKey, contentText, ...rest } = d;
  return { ...rest, hasFile: !!fileKey, hasText: !!contentText };
};

// ------------------------------------------------------------------
// Rotas
// ------------------------------------------------------------------
export function registerDocumentRoutes(router: Router) {
  // Visão geral: espaços que a pessoa vê, onde pode subir e quanto espaço usou.
  router.get("/:orgId/docs/overview", async (req, res) => {
    try {
      const { orgId } = req.params;
      const a = await loadAccess(req.userId!, orgId);
      const areas = await prisma.area.findMany({
        where: { organizationId: orgId, id: { in: [...a.readAreas] } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
      res.json({
        corporate: a.corporate,
        canManage: a.canManage,
        areas: areas.map((x) => ({ ...x, canWrite: a.writeAreas.has(x.id) })),
        quota: await quotaFor(orgId, req.userId!),
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  // Lista uma pasta de um espaço, ou busca em tudo o que a pessoa pode ler (q).
  router.get("/:orgId/documents", async (req, res) => {
    try {
      const { orgId } = req.params;
      const a = await loadAccess(req.userId!, orgId);
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (q) {
        const docs = await prisma.orgDocument.findMany({
          where: {
            AND: [
              readableWhere(orgId, a),
              {
                OR: [
                  { title: { contains: q, mode: "insensitive" } },
                  { description: { contains: q, mode: "insensitive" } },
                  { fileName: { contains: q, mode: "insensitive" } },
                  { contentText: { contains: q, mode: "insensitive" } },
                  { tags: { has: q.toLowerCase() } },
                ],
              },
            ],
          },
          orderBy: { updatedAt: "desc" },
          take: 100,
        });
        return res.json({ folders: [], docs: docs.map((d) => ({ ...serialize(d), canEdit: canEdit(a, d) })), path: [] });
      }
      const space = spaceEnum.parse(req.query.space ?? "company");
      const areaId = typeof req.query.areaId === "string" && req.query.areaId ? req.query.areaId : null;
      const folderId = typeof req.query.folderId === "string" && req.query.folderId ? req.query.folderId : null;
      if (space === "area" && (!areaId || !a.readAreas.has(areaId))) return res.status(403).json({ error: "Sem acesso a esta área." });
      const docWhere =
        space === "company"
          ? { organizationId: orgId, space }
          : space === "area"
            ? { organizationId: orgId, space, scopeId: areaId }
            : { organizationId: orgId, space, uploadedBy: req.userId! };
      const folderWhere =
        space === "company"
          ? { organizationId: orgId, space }
          : space === "area"
            ? { organizationId: orgId, space, areaId }
            : { organizationId: orgId, space, ownerUserId: req.userId! };
      const [folders, docs, allFolders] = await Promise.all([
        prisma.docFolder.findMany({ where: { ...folderWhere, parentId: folderId }, orderBy: { name: "asc" } }),
        prisma.orgDocument.findMany({ where: { ...docWhere, folderId }, orderBy: { title: "asc" } }),
        folderId ? prisma.docFolder.findMany({ where: folderWhere, select: { id: true, name: true, parentId: true } }) : [],
      ]);
      // Caminho (breadcrumb) até a pasta atual.
      const byId = new Map(allFolders.map((f) => [f.id, f]));
      const trail: Array<{ id: string; name: string }> = [];
      let cur = folderId ? byId.get(folderId) : undefined;
      while (cur && trail.length < 20) {
        trail.unshift({ id: cur.id, name: cur.name });
        cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      }
      const counts = folders.length
        ? await prisma.orgDocument.groupBy({ by: ["folderId"], where: { folderId: { in: folders.map((f) => f.id) } }, _count: { _all: true } })
        : [];
      const countBy = new Map(counts.map((c) => [c.folderId, c._count._all]));
      res.json({
        folders: folders.map((f) => ({ ...f, count: countBy.get(f.id) ?? 0 })),
        docs: docs.map((d) => ({ ...serialize(d), canEdit: canEdit(a, d) })),
        path: trail,
        canWrite: canWrite(a, space, areaId),
      });
    } catch (err) {
      badReq(res, err);
    }
  });

  router.post("/:orgId/documents", async (req, res) => {
    try {
      const { orgId } = req.params;
      const data = linkSchema.parse(req.body);
      const a = await loadAccess(req.userId!, orgId);
      const areaId = data.space === "area" ? data.areaId ?? null : null;
      if (!canWrite(a, data.space, areaId)) return res.status(403).json({ error: "Você não pode adicionar neste espaço." });
      if (!(await folderOk(orgId, data.folderId, data.space, areaId, req.userId!))) return res.status(400).json({ error: "Pasta inválida." });
      const d = await prisma.orgDocument.create({
        data: {
          organizationId: orgId,
          title: data.title,
          kind: data.kind,
          url: data.url,
          description: data.description ?? null,
          tags: data.tags.map((t) => t.toLowerCase()),
          space: data.space,
          scope: data.space === "area" ? "area" : "org",
          scopeId: areaId,
          folderId: data.folderId ?? null,
          uploadedBy: req.userId!,
        },
      });
      res.status(201).json(serialize(d));
    } catch (err) {
      badReq(res, err);
    }
  });

  // Upload de arquivo (botão ou arrastar). Respeita o tamanho máximo e as cotas.
  router.post("/:orgId/documents/upload", async (req: Request, res: Response) => {
    const { orgId } = req.params;
    let quota: Awaited<ReturnType<typeof quotaFor>>;
    try {
      quota = await quotaFor(orgId, req.userId!);
    } catch (err) {
      return badReq(res, err);
    }
    const tmpDir = path.join(DOCS_DIR(), orgId);
    fs.mkdirSync(tmpDir, { recursive: true });
    const upload = multer({
      storage: multer.diskStorage({
        destination: tmpDir,
        filename: (_r, file, cb) => cb(null, `${randomUUID()}.${extOf(file.originalname) || "bin"}`),
      }),
      limits: { fileSize: quota.maxFileMb * MB, files: 1 },
      fileFilter: (_r, file, cb) => {
        if (!ALLOWED_EXT.has(extOf(file.originalname))) return cb(new Error("Formato não aceito. Use documentos do Office, PDF, imagens, vídeo, áudio, texto ou ZIP."));
        cb(null, true);
      },
    }).single("file");

    upload(req, res, async (err: unknown) => {
      const file = req.file;
      const drop = () => {
        if (file?.path) fs.promises.unlink(file.path).catch(() => null);
      };
      if (err) {
        const code = (err as { code?: string }).code;
        return res
          .status(code === "LIMIT_FILE_SIZE" ? 413 : 400)
          .json({ error: code === "LIMIT_FILE_SIZE" ? `Arquivo maior que o limite de ${quota.maxFileMb} MB.` : (err as Error).message });
      }
      if (!file) return res.status(400).json({ error: "Arquivo ausente." });
      try {
        const body = z
          .object({
            space: spaceEnum.default("company"),
            areaId: z.string().uuid().optional().nullable().or(z.literal("")),
            folderId: z.string().uuid().optional().nullable().or(z.literal("")),
            title: z.string().max(200).optional(),
            description: z.string().max(4000).optional(),
            kind: z.enum(KINDS).optional(),
          })
          .parse(req.body ?? {});
        const a = await loadAccess(req.userId!, orgId);
        const areaId = body.space === "area" ? body.areaId || null : null;
        const folderId = body.folderId || null;
        if (!canWrite(a, body.space, areaId)) {
          drop();
          return res.status(403).json({ error: "Você não pode subir arquivos neste espaço." });
        }
        if (!(await folderOk(orgId, folderId, body.space, areaId, req.userId!))) {
          drop();
          return res.status(400).json({ error: "Pasta inválida." });
        }
        if (quota.orgLimitBytes != null && quota.orgUsedBytes + file.size > quota.orgLimitBytes) {
          drop();
          return res.status(413).json({ error: "O espaço do plano da empresa acabou. Libere arquivos ou fale com o administrador." });
        }
        if (!a.canManage && quota.userLimitBytes != null && quota.userUsedBytes + file.size > quota.userLimitBytes) {
          drop();
          return res.status(413).json({
            error: `Seu espaço acabou (${Math.round(quota.userLimitBytes / MB)} MB). Apague arquivos antigos ou peça mais espaço ao RH.`,
          });
        }
        const ext = extOf(file.originalname);
        // multer entrega o nome em latin1; volta para UTF-8 (acentos).
        const originalName = Buffer.from(file.originalname, "latin1").toString("utf8");
        const d = await prisma.orgDocument.create({
          data: {
            organizationId: orgId,
            title: body.title?.trim() || originalName.replace(/\.[^.]+$/, ""),
            kind: body.kind ?? guessKind(ext),
            mime: MIME_BY_EXT[ext] ?? file.mimetype,
            size: file.size,
            description: body.description?.trim() || null,
            space: body.space,
            scope: body.space === "area" ? "area" : "org",
            scopeId: areaId,
            folderId,
            fileName: originalName,
            fileKey: path.basename(file.path),
            uploadedBy: req.userId!,
          },
        });
        void extractAndStore(d.id, file.path, originalName, ext, file.size);
        res.status(201).json(serialize(d));
      } catch (e) {
        drop();
        badReq(res, e);
      }
    });
  });

  // Abre/baixa o arquivo (só quem pode ler).
  router.get("/:orgId/documents/:id/file", async (req, res) => {
    const { orgId, id } = req.params;
    const d = await prisma.orgDocument.findFirst({ where: { id, organizationId: orgId } });
    if (!d || !d.fileKey) return res.status(404).json({ error: "Arquivo não encontrado." });
    const a = await loadAccess(req.userId!, orgId);
    if (!canRead(a, d)) return res.status(403).json({ error: "Sem acesso a este arquivo." });
    const file = path.join(DOCS_DIR(), orgId, path.basename(d.fileKey));
    if (!fs.existsSync(file)) return res.status(404).json({ error: "Arquivo não encontrado." });
    const ext = extOf(d.fileKey);
    const safeName = (d.fileName ?? d.title).replace(/[^\w.\- ]+/g, "_");
    res.setHeader("Content-Type", MIME_BY_EXT[ext] ?? "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'");
    res.setHeader("Content-Disposition", `${INLINE_EXT.has(ext) ? "inline" : "attachment"}; filename="${safeName}"`);
    fs.createReadStream(file).pipe(res);
  });

  router.patch("/:orgId/documents/:id", async (req, res) => {
    try {
      const { orgId, id } = req.params;
      const d = await prisma.orgDocument.findFirst({ where: { id, organizationId: orgId } });
      if (!d) return res.status(404).json({ error: "Documento não encontrado." });
      const a = await loadAccess(req.userId!, orgId);
      if (!canEdit(a, d)) return res.status(403).json({ error: "Você não pode editar este documento." });
      const data = patchSchema.parse(req.body);
      if (data.folderId !== undefined && !(await folderOk(orgId, data.folderId, d.space, d.scopeId, d.uploadedBy ?? req.userId!))) {
        return res.status(400).json({ error: "Pasta inválida." });
      }
      const u = await prisma.orgDocument.update({
        where: { id },
        data: { ...data, ...(data.tags ? { tags: data.tags.map((t) => t.toLowerCase()) } : {}) },
      });
      res.json(serialize(u));
    } catch (err) {
      badReq(res, err);
    }
  });

  router.delete("/:orgId/documents/:id", async (req, res) => {
    const { orgId, id } = req.params;
    const d = await prisma.orgDocument.findFirst({ where: { id, organizationId: orgId } });
    if (!d) return res.status(404).json({ error: "Documento não encontrado." });
    const a = await loadAccess(req.userId!, orgId);
    if (!canEdit(a, d)) return res.status(403).json({ error: "Você não pode apagar este documento." });
    await prisma.orgDocument.delete({ where: { id } });
    if (d.fileKey) fs.promises.unlink(path.join(DOCS_DIR(), orgId, path.basename(d.fileKey))).catch(() => null);
    res.status(204).end();
  });

  // Pastas
  router.post("/:orgId/doc-folders", async (req, res) => {
    try {
      const { orgId } = req.params;
      const data = folderSchema.parse(req.body);
      const a = await loadAccess(req.userId!, orgId);
      const areaId = data.space === "area" ? data.areaId ?? null : null;
      if (!canWrite(a, data.space, areaId)) return res.status(403).json({ error: "Você não pode criar pastas neste espaço." });
      if (!(await folderOk(orgId, data.parentId, data.space, areaId, req.userId!))) return res.status(400).json({ error: "Pasta inválida." });
      const f = await prisma.docFolder.create({
        data: {
          organizationId: orgId,
          name: data.name.trim(),
          parentId: data.parentId ?? null,
          space: data.space,
          areaId,
          ownerUserId: data.space === "mine" ? req.userId! : null,
          createdBy: req.userId!,
        },
      });
      res.status(201).json(f);
    } catch (err) {
      badReq(res, err);
    }
  });

  router.patch("/:orgId/doc-folders/:id", async (req, res) => {
    try {
      const { orgId, id } = req.params;
      const f = await prisma.docFolder.findFirst({ where: { id, organizationId: orgId } });
      if (!f) return res.status(404).json({ error: "Pasta não encontrada." });
      const a = await loadAccess(req.userId!, orgId);
      if (!canWrite(a, f.space, f.areaId) || (f.space === "mine" && f.ownerUserId !== req.userId)) return res.status(403).json({ error: "Sem permissão." });
      const { name } = z.object({ name: z.string().min(1).max(120) }).parse(req.body);
      res.json(await prisma.docFolder.update({ where: { id }, data: { name: name.trim() } }));
    } catch (err) {
      badReq(res, err);
    }
  });

  router.delete("/:orgId/doc-folders/:id", async (req, res) => {
    const { orgId, id } = req.params;
    const f = await prisma.docFolder.findFirst({ where: { id, organizationId: orgId } });
    if (!f) return res.status(404).json({ error: "Pasta não encontrada." });
    const a = await loadAccess(req.userId!, orgId);
    if (!canWrite(a, f.space, f.areaId) || (f.space === "mine" && f.ownerUserId !== req.userId)) return res.status(403).json({ error: "Sem permissão." });
    const [docs, subs] = await Promise.all([
      prisma.orgDocument.count({ where: { folderId: id } }),
      prisma.docFolder.count({ where: { parentId: id } }),
    ]);
    if (docs || subs) return res.status(400).json({ error: "A pasta não está vazia. Mova ou apague o que está dentro." });
    await prisma.docFolder.delete({ where: { id } });
    res.status(204).end();
  });

  // Cotas de espaço (dono/RH): por líder, por arquivo e uso de cada um.
  router.get("/:orgId/docs/storage", async (req, res) => {
    const { orgId } = req.params;
    const a = await loadAccess(req.userId!, orgId);
    if (!a.canManage) return res.status(403).json({ error: "Forbidden" });
    const [setting, quota, usage, leaders] = await Promise.all([
      prisma.docStorageSetting.findUnique({ where: { organizationId: orgId } }),
      quotaFor(orgId, req.userId!),
      prisma.orgDocument.groupBy({ by: ["uploadedBy"], where: { organizationId: orgId, fileKey: { not: null } }, _sum: { size: true }, _count: { _all: true } }),
      prisma.membership.findMany({
        where: { organizationId: orgId, status: "active", role: { in: ["leader", "hr_admin", "franchise_owner"] } },
        select: { userId: true, role: true, user: { select: { email: true, profile: { select: { fullName: true } } } } },
      }),
    ]);
    const used = new Map(usage.map((u) => [u.uploadedBy, { bytes: u._sum.size ?? 0, files: u._count._all }]));
    res.json({
      perLeaderMb: setting?.perLeaderMb ?? null,
      maxFileMb: setting?.maxFileMb ?? 50,
      overrides: (setting?.overrides ?? {}) as Record<string, number>,
      orgLimitBytes: quota.orgLimitBytes,
      orgUsedBytes: quota.orgUsedBytes,
      people: leaders.map((l) => ({
        userId: l.userId,
        role: l.role,
        name: l.user.profile?.fullName ?? l.user.email,
        usedBytes: used.get(l.userId)?.bytes ?? 0,
        files: used.get(l.userId)?.files ?? 0,
      })),
    });
  });

  router.put("/:orgId/docs/storage", async (req, res) => {
    try {
      const { orgId } = req.params;
      const a = await loadAccess(req.userId!, orgId);
      if (!a.canManage) return res.status(403).json({ error: "Forbidden" });
      const data = storageSchema.parse(req.body);
      const s = await prisma.docStorageSetting.upsert({
        where: { organizationId: orgId },
        update: { ...data, updatedBy: req.userId! },
        create: { organizationId: orgId, ...data, updatedBy: req.userId! },
      });
      res.json(s);
    } catch (err) {
      badReq(res, err);
    }
  });
}
