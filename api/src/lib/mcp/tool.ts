import jwt from "jsonwebtoken";
import { env } from "../../env.js";
import { prisma } from "../../prisma.js";
import { ToolError, type Args, type Params } from "./params.js";

export type Scope = "leader" | "company";
export type ToolContext = {
  userId: string;
  orgId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app: (method: "GET" | "POST" | "PATCH", path: string, body?: unknown) => Promise<any>;
};
export type Tool = {
  name: string;
  title: string;
  description: string;
  params: Params;
  /** Altera dados ou avisa alguém: só existe em acesso com permissão de alterar. */
  write?: boolean;
  run: (args: Args, ctx: ToolContext) => Promise<unknown>;
};

/**
 * As ferramentas usam as rotas do próprio app, com a identidade da pessoa.
 * Assim valem as mesmas permissões, avisos e registros das telas, sem uma
 * segunda cópia das regras aqui.
 */
export function contextFor(userId: string, orgId: string): ToolContext {
  return {
    userId,
    orgId,
    async app(method, path, body) {
      const token = jwt.sign({ sub: userId, email: "" }, env.JWT_SECRET, { expiresIn: "1m" });
      const res = await fetch(`http://127.0.0.1:${env.PORT}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      const data = res.status === 204 ? null : await res.json().catch(() => null);
      if (res.ok) return data;
      if (res.status >= 500) throw new Error(`${method} ${path} respondeu ${res.status}`);
      const raw = (data as { error?: unknown } | null)?.error;
      const msg = typeof raw === "string" && !/^(Forbidden|Not found|\[)/.test(raw) ? raw : null;
      if (msg) throw new ToolError(msg);
      if (res.status === 403) throw new ToolError("Você não tem permissão para isso.");
      if (res.status === 404) throw new ToolError("Não encontrado, ou fora do seu acesso.");
      throw new ToolError("O LíderCORE recusou: confira os dados informados.");
    },
  };
}

type When = string | Date | null | undefined;
const pad = (n: number) => String(n).padStart(2, "0");
export const day = (v: When) => {
  if (!v) return null;
  const d = new Date(v);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const stamp = (v: When) => {
  if (!v) return null;
  const d = new Date(v);
  return `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const clip = (v: string | null | undefined, max = 600) => (!v ? null : v.length > max ? `${v.slice(0, max)}…` : v);
export const pct = (v: number | null | undefined) => (v == null ? null : Math.round(v * 100));

/** Corta listas longas e diz quantos itens existem no total. */
export function page<T>(rows: T[], max = 50) {
  return { total: rows.length, ...(rows.length > max ? { mostrando: max } : {}), itens: rows.slice(0, max) };
}

export async function namesOf(ids: Array<string | null | undefined>) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  if (!list.length) return new Map<string, string>();
  const users = await prisma.user.findMany({
    where: { id: { in: list } },
    select: { id: true, email: true, profile: { select: { fullName: true } } },
  });
  return new Map(users.map((u) => [u.id, u.profile?.fullName || u.email]));
}

export const ANDAMENTO: Record<string, string> = {
  open: "aberta",
  in_progress: "em andamento",
  blocked: "travada",
  done: "concluída",
  canceled: "cancelada",
};
export const ANDAMENTO_IN: Record<string, string> = {
  aberta: "open",
  em_andamento: "in_progress",
  travada: "blocked",
  concluida: "done",
  cancelada: "canceled",
};
export const FAROL: Record<string, string> = {
  done: "batida",
  green: "verde",
  yellow: "amarelo",
  red: "vermelho",
  no_data: "sem dados",
};
export const ACEITE: Record<string, string> = {
  pending: "aguardando aceite",
  accepted: "aceita",
  questioned: "questionada",
};
