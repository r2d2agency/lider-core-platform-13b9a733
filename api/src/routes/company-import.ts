// Importação da estrutura e das pessoas da empresa por planilha (CSV),
// feita pelo dono/RH no Portal da Empresa.
//
// Uma linha por pessoa. Linhas sem e-mail criam só a estrutura.
// Colunas (cabeçalho em português, sem diferenciar maiúsculas/acentos):
//   filial, area, equipe, nome, email, cargo, papel, lider_direto, senha, telefone, whatsapp
// papel: dono | rh | lider | colaborador (padrão: colaborador)
// lider_direto: e-mail do líder direto (pode estar em qualquer linha da planilha)
import type { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma.js";
import { parseCsv } from "../lib/csv.js";

type Role = "franchise_owner" | "hr_admin" | "leader" | "collaborator";

const MAX_ROWS = 2000;
const MIN_PASSWORD = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const strip = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

const HEADER_ALIASES: Record<string, string> = {
  filial: "filial",
  unidade: "filial",
  branch: "filial",
  area: "area",
  setor: "area",
  departamento: "area",
  equipe: "equipe",
  time: "equipe",
  team: "equipe",
  nome: "nome",
  nome_completo: "nome",
  name: "nome",
  email: "email",
  "e-mail": "email",
  e_mail: "email",
  cargo: "cargo",
  funcao: "cargo",
  papel: "papel",
  perfil: "papel",
  acesso: "papel",
  lider_direto: "lider_direto",
  "lider direto": "lider_direto",
  gestor: "lider_direto",
  gestor_direto: "lider_direto",
  email_lider: "lider_direto",
  senha: "senha",
  password: "senha",
  telefone: "telefone",
  whatsapp: "whatsapp",
};

const ROLE_ALIASES: Record<string, Role> = {
  dono: "franchise_owner",
  proprietario: "franchise_owner",
  owner: "franchise_owner",
  rh: "hr_admin",
  "rh/admin": "hr_admin",
  admin: "hr_admin",
  lider: "leader",
  gestor: "leader",
  leader: "leader",
  colaborador: "collaborator",
  liderado: "collaborator",
  collaborator: "collaborator",
};

const LIMIT_KEY: Partial<Record<Role, string>> = {
  hr_admin: "max_hr_admins",
  leader: "max_leaders",
  collaborator: "max_collaborators",
};

type Row = {
  line: number;
  filial: string;
  area: string;
  equipe: string;
  nome: string;
  email: string;
  cargo: string;
  papel: Role | null;
  papelInvalido: boolean;
  liderDireto: string;
  senha: string;
  telefone: string;
  whatsapp: string;
};

type RowResult = { line: number; ok: boolean; action?: string; message?: string; warning?: string };

function normalizeRows(csv: string): Row[] {
  return parseCsv(csv).map((raw, i) => {
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      const key = HEADER_ALIASES[strip(k).replace(/\s+/g, "_")] ?? HEADER_ALIASES[strip(k)];
      if (key) r[key] = (v ?? "").trim();
    }
    const papelRaw = strip(r.papel ?? "");
    return {
      line: i + 2,
      filial: r.filial ?? "",
      area: r.area ?? "",
      equipe: r.equipe ?? "",
      nome: r.nome ?? "",
      email: (r.email ?? "").toLowerCase(),
      cargo: r.cargo ?? "",
      papel: papelRaw ? (ROLE_ALIASES[papelRaw] ?? null) : null,
      papelInvalido: !!papelRaw && !ROLE_ALIASES[papelRaw],
      liderDireto: (r.lider_direto ?? "").toLowerCase(),
      senha: r.senha ?? "",
      telefone: r.telefone ?? "",
      whatsapp: r.whatsapp ?? "",
    };
  });
}

export function registerCompanyImport(
  router: Router,
  canManage: (userId: string, orgId: string) => Promise<boolean>,
) {
  router.post("/:id/import", async (req, res) => {
    const orgId = req.params.id;
    if (!(await canManage(req.userId!, orgId))) {
      return res.status(403).json({ error: "Apenas o dono/RH da empresa importa dados" });
    }
    const { csv, dryRun = true, defaultPassword } = req.body as {
      csv?: string;
      dryRun?: boolean;
      defaultPassword?: string;
    };
    if (!csv || !csv.trim()) return res.status(400).json({ error: "Envie a planilha em CSV." });
    if (defaultPassword && defaultPassword.length < MIN_PASSWORD) {
      return res.status(400).json({ error: `A senha padrão precisa ter pelo menos ${MIN_PASSWORD} caracteres.` });
    }

    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { id: true, status: true } });
    if (!org) return res.status(404).json({ error: "Empresa não encontrada" });
    if (!dryRun && (org.status === "suspended" || org.status === "canceled")) {
      return res.status(402).json({ error: "Assinatura inativa. Ative o plano para importar pessoas." });
    }

    const rows = normalizeRows(csv);
    if (rows.length === 0) return res.status(400).json({ error: "A planilha está vazia ou sem cabeçalho." });
    if (rows.length > MAX_ROWS) return res.status(400).json({ error: `Máximo de ${MAX_ROWS} linhas por importação.` });

    // ---------- Estado atual ----------
    const [branches, areas, teams, memberships] = await Promise.all([
      prisma.branch.findMany({ where: { organizationId: orgId }, select: { id: true, name: true, code: true } }),
      prisma.area.findMany({ where: { organizationId: orgId }, select: { id: true, name: true, branchId: true } }),
      prisma.team.findMany({
        where: { organizationId: orgId },
        select: { id: true, name: true, areaId: true, responsibleUserId: true },
      }),
      prisma.membership.findMany({
        where: { organizationId: orgId },
        select: { id: true, role: true, status: true, user: { select: { id: true, email: true } } },
      }),
    ]);
    const emails = [...new Set(rows.map((r) => r.email).filter(Boolean))];
    const existingUsers = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true, email: true },
    });
    const userByEmail = new Map(existingUsers.map((u) => [u.email.toLowerCase(), u.id]));
    const memberByEmail = new Map(memberships.map((m) => [m.user.email.toLowerCase(), m]));

    const branchKey = (name: string) => strip(name);
    const areaKey = (branchId: string | null, name: string) => `${branchId ?? "-"}|${strip(name)}`;
    const teamKey = (areaId: string, name: string) => `${areaId}|${strip(name)}`;
    const branchMap = new Map<string, string>();
    for (const b of branches) {
      branchMap.set(branchKey(b.name), b.id);
      if (b.code) branchMap.set(branchKey(b.code), b.id);
    }
    const areaMap = new Map(areas.map((a) => [areaKey(a.branchId, a.name), a.id]));
    const areaByName = new Map<string, string>();
    for (const a of areas) if (!areaByName.has(strip(a.name))) areaByName.set(strip(a.name), a.id);
    const teamMap = new Map(teams.map((t) => [teamKey(t.areaId, t.name), t.id]));
    const teamResponsible = new Map(teams.map((t) => [t.id, t.responsibleUserId]));
    // Cargos da Estrutura (OrgRole), por título sem acento/caixa.
    const orgRoles = await prisma.orgRole.findMany({ where: { organizationId: orgId }, select: { id: true, title: true } });
    const roleMap = new Map(orgRoles.map((r) => [strip(r.title), r.id]));

    // ---------- Validação ----------
    const results: RowResult[] = [];
    const seenEmails = new Set<string>();
    const fileEmails = new Set(emails);
    const valid: Row[] = [];
    for (const r of rows) {
      const err = (message: string) => results.push({ line: r.line, ok: false, message });
      if (!r.email && !r.area && !r.filial) {
        err("Linha sem e-mail e sem estrutura (filial/área).");
        continue;
      }
      if (r.equipe && !r.area) {
        err("Equipe informada sem área — toda equipe pertence a uma área.");
        continue;
      }
      if (r.papelInvalido) {
        err("Papel inválido. Use: dono, rh, lider ou colaborador.");
        continue;
      }
      if (r.email) {
        if (!EMAIL_RE.test(r.email)) {
          err(`E-mail inválido: ${r.email}`);
          continue;
        }
        if (seenEmails.has(r.email)) {
          err(`E-mail repetido na planilha: ${r.email}`);
          continue;
        }
        seenEmails.add(r.email);
        if (!userByEmail.has(r.email)) {
          if (!r.nome) {
            err("Pessoa nova precisa de nome.");
            continue;
          }
          const pwd = r.senha || defaultPassword || "";
          if (pwd.length < MIN_PASSWORD) {
            err(
              r.senha
                ? `Senha com menos de ${MIN_PASSWORD} caracteres.`
                : "Pessoa nova sem senha: preencha a coluna senha ou defina uma senha padrão.",
            );
            continue;
          }
        }
        if (r.liderDireto && !fileEmails.has(r.liderDireto) && !memberByEmail.has(r.liderDireto)) {
          err(`Líder direto ${r.liderDireto} não está na planilha nem na empresa.`);
          continue;
        }
        if (r.liderDireto === r.email) {
          err("A pessoa não pode ser líder direto dela mesma.");
          continue;
        }
      }
      valid.push(r);
    }

    // ---------- Pessoas e limites do plano ----------
    let newPeople = 0;
    let updatedPeople = 0;
    const addByRole: Record<Role, number> = { franchise_owner: 0, hr_admin: 0, leader: 0, collaborator: 0 };
    for (const r of valid) {
      if (!r.email) continue;
      const m = memberByEmail.get(r.email);
      const role: Role = m && m.status === "active" ? (m.role as Role) : (r.papel ?? "collaborator");
      if (!userByEmail.has(r.email)) newPeople++;
      else updatedPeople++;
      if (!m || m.status !== "active") addByRole[role]++;
    }

    const sub = await prisma.subscription.findFirst({
      where: { ownerType: "organization", ownerId: orgId, status: { in: ["trial", "active"] } },
      orderBy: { createdAt: "desc" },
      include: { plan: true },
    });
    const limits = (sub?.plan.limits ?? {}) as Record<string, unknown>;
    const limitErrors: string[] = [];
    for (const role of Object.keys(addByRole) as Role[]) {
      const key = LIMIT_KEY[role];
      if (!key || !addByRole[role] || limits[key] == null || limits[key] === "") continue;
      const max = Number(limits[key]);
      if (!Number.isFinite(max)) continue;
      const current = memberships.filter((m) => m.status === "active" && m.role === role).length;
      if (current + addByRole[role] > max) {
        const label = role === "leader" ? "líderes" : role === "hr_admin" ? "RH" : "colaboradores";
        limitErrors.push(`Limite do plano para ${label}: ${max}. Hoje: ${current}, a planilha adiciona ${addByRole[role]}.`);
      }
    }
    if (!dryRun && limitErrors.length) return res.status(402).json({ error: limitErrors.join(" ") });

    // ---------- Estrutura ----------
    // Na prévia as mesmas funções rodam sem gravar (ids provisórios), então
    // as contagens da prévia batem com o que a gravação faz.
    const created = { branches: 0, areas: 0, teams: 0, roles: 0 };
    let tmp = 0;
    const ensureBranch = async (name: string) => {
      const k = branchKey(name);
      const found = branchMap.get(k);
      if (found) return found;
      created.branches++;
      const id = dryRun
        ? `new-${++tmp}`
        : (await prisma.branch.create({ data: { organizationId: orgId, name, active: true } })).id;
      branchMap.set(k, id);
      return id;
    };
    const ensureArea = async (branchId: string | null, name: string) => {
      const exact = areaMap.get(areaKey(branchId, name));
      if (exact) return exact;
      if (!branchId && areaByName.has(strip(name))) return areaByName.get(strip(name))!;
      created.areas++;
      const id = dryRun
        ? `new-${++tmp}`
        : (await prisma.area.create({ data: { organizationId: orgId, branchId, name, active: true } })).id;
      areaMap.set(areaKey(branchId, name), id);
      if (!areaByName.has(strip(name))) areaByName.set(strip(name), id);
      return id;
    };
    const ensureTeam = async (areaId: string, name: string) => {
      const found = teamMap.get(teamKey(areaId, name));
      if (found) return found;
      created.teams++;
      const id = dryRun
        ? `new-${++tmp}`
        : (await prisma.team.create({ data: { organizationId: orgId, areaId, name, active: true } })).id;
      teamMap.set(teamKey(areaId, name), id);
      teamResponsible.set(id, null);
      return id;
    };

    const ensureRole = async (title: string, isLeader: boolean) => {
      const k = strip(title);
      const found = roleMap.get(k);
      if (found) return found;
      created.roles++;
      const id = dryRun
        ? `new-${++tmp}`
        : (
            await prisma.orgRole.create({
              data: { organizationId: orgId, title: title.trim(), isLeader, createdBy: req.userId! },
            })
          ).id;
      roleMap.set(k, id);
      return id;
    };

    const summary = () => ({
      rows: rows.length,
      valid: valid.length,
      invalid: rows.length - valid.length,
      newBranches: created.branches,
      newAreas: created.areas,
      newTeams: created.teams,
      newRoles: created.roles,
      newPeople,
      updatedPeople,
      limitErrors,
    });

    if (dryRun) {
      for (const r of valid) {
        const branchId = r.filial ? await ensureBranch(r.filial) : null;
        const areaId = r.area ? await ensureArea(branchId, r.area) : null;
        if (r.equipe && areaId) await ensureTeam(areaId, r.equipe);
        if (r.cargo) await ensureRole(r.cargo, r.papel === "leader");
        results.push({
          line: r.line,
          ok: true,
          action: !r.email ? "Estrutura" : userByEmail.has(r.email) ? "Pessoa existente: vincula/atualiza" : "Pessoa nova",
        });
      }
      results.sort((a, b) => a.line - b.line);
      return res.json({ dryRun: true, summary: summary(), rows: results });
    }

    // ---------- Gravação ----------
    const placed = new Map<string, { userId: string; membershipId: string; role: Role; teamId: string | null }>();
    for (const r of valid) {
      try {
        const branchId = r.filial ? await ensureBranch(r.filial) : null;
        const areaId = r.area ? await ensureArea(branchId, r.area) : null;
        const teamId = r.equipe && areaId ? await ensureTeam(areaId, r.equipe) : null;
        if (!r.email) {
          results.push({ line: r.line, ok: true, action: "Estrutura" });
          continue;
        }

        let userId = userByEmail.get(r.email);
        let created = false;
        if (!userId) {
          const u = await prisma.user.create({
            data: {
              email: r.email,
              passwordHash: await bcrypt.hash(r.senha || defaultPassword!, 10),
              profile: {
                create: {
                  fullName: r.nome,
                  jobTitle: r.cargo || null,
                  phone: r.telefone || null,
                  whatsapp: r.whatsapp || null,
                },
              },
            },
          });
          userId = u.id;
          userByEmail.set(r.email, userId);
          created = true;
        } else {
          // Conta existente: completa o perfil sem sobrescrever com vazio e sem trocar a senha.
          await prisma.profile.upsert({
            where: { id: userId },
            update: {
              ...(r.nome ? { fullName: r.nome } : {}),
              ...(r.cargo ? { jobTitle: r.cargo } : {}),
              ...(r.telefone ? { phone: r.telefone } : {}),
              ...(r.whatsapp ? { whatsapp: r.whatsapp } : {}),
            },
            create: { id: userId, fullName: r.nome || r.email, jobTitle: r.cargo || null },
          });
        }

        const prev = memberByEmail.get(r.email);
        // Nunca rebaixa um dono pela planilha; sem papel informado, mantém o atual.
        const role: Role =
          prev?.status === "active" && (prev.role === "franchise_owner" || !r.papel)
            ? (prev.role as Role)
            : (r.papel ?? "collaborator");
        const m = await prisma.membership.upsert({
          where: { userId_organizationId: { userId, organizationId: orgId } },
          update: { role, status: "active", archivedAt: null, transferredTo: null, branchId, areaId, teamId },
          create: { userId, organizationId: orgId, role, status: "active", branchId, areaId, teamId },
        });
        if (role !== "collaborator") {
          await prisma.userRole.upsert({
            where: { userId_role: { userId, role } },
            create: { userId, role },
            update: {},
          });
        }
        placed.set(r.email, { userId, membershipId: m.id, role, teamId });
        // Cargo da planilha vira o cargo da pessoa na Estrutura (substitui o anterior).
        if (r.cargo) {
          const roleId = await ensureRole(r.cargo, role === "leader");
          await prisma.roleAssignment.deleteMany({ where: { membershipId: m.id, roleId: { not: roleId } } });
          await prisma.roleAssignment.upsert({
            where: { roleId_membershipId: { roleId, membershipId: m.id } },
            create: { roleId, membershipId: m.id },
            update: {},
          });
        }
        const warning =
          prev?.role === "franchise_owner" && r.papel && r.papel !== "franchise_owner"
            ? "Dono mantido como dono (a planilha não rebaixa o dono)."
            : undefined;
        results.push({
          line: r.line,
          ok: true,
          action: created ? "Pessoa criada" : "Pessoa vinculada/atualizada",
          ...(warning ? { warning } : {}),
        });
      } catch (e) {
        results.push({ line: r.line, ok: false, message: e instanceof Error ? e.message : String(e) });
      }
    }

    // 2ª passada: líder direto e líder da equipe (a ordem das linhas não importa).
    for (const r of valid) {
      const me = r.email ? placed.get(r.email) : undefined;
      if (!me) continue;
      if (r.liderDireto) {
        const leaderId = placed.get(r.liderDireto)?.userId ?? memberByEmail.get(r.liderDireto)?.user.id;
        if (leaderId) {
          await prisma.membership.update({ where: { id: me.membershipId }, data: { directLeaderId: leaderId } });
        }
      }
      if (me.role === "leader" && me.teamId && !teamResponsible.get(me.teamId)) {
        await prisma.team.update({
          where: { id: me.teamId },
          data: { responsibleUserId: me.userId, leaderMembershipId: me.membershipId },
        });
        teamResponsible.set(me.teamId, me.userId);
      }
    }

    results.sort((a, b) => a.line - b.line);
    res.json({ dryRun: false, summary: summary(), rows: results });
  });
}
