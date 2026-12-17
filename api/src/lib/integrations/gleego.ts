import { ensureOk, parseJson, parsePublicUrl, request } from "./http.js";
import { describe, IntegrationError, STATUS_LABEL, type Credentials, type TaskProvider } from "./types.js";

/**
 * Gleego pelo MCP dele. Hoje só há "criar_tarefa" (exige card e prazo) e
 * "adicionar_nota": a tarefa vai, mudanças viram nota no card e o andamento
 * não volta. Quando o Gleego expuser atualização e aviso de tarefa, basta
 * completar update/fetchStatuses aqui.
 */
const TOOL = "O Gleego";
const PROTOCOL = "2025-06-18";
type Rpc = { id?: number; result?: unknown; error?: { message?: string } };

async function rpc(c: Credentials, session: string | null, method: string, params: unknown, id?: number) {
  let r;
  try {
    r = ensureOk(
      await request(c.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${c.token}`,
          ...(method !== "initialize" ? { "MCP-Protocol-Version": PROTOCOL } : {}),
          ...(session ? { "Mcp-Session-Id": session } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", method, params, ...(id ? { id } : {}) }),
      }),
      TOOL,
    );
  } catch (e) {
    // 404 aqui é o endereço do MCP, não uma tarefa.
    if (e instanceof IntegrationError && e.kind === "gone") throw new IntegrationError("Endereço do MCP do Gleego não encontrado.");
    throw e;
  }
  const sid = r.headers["mcp-session-id"];
  const next = typeof sid === "string" ? sid : session;
  if (!id) return { session: next, result: null };
  const messages: Rpc[] = String(r.headers["content-type"] ?? "").includes("text/event-stream")
    ? r.text
        .split(/\r?\n\r?\n/)
        .map((ev) =>
          ev
            .split(/\r?\n/)
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("\n"),
        )
        .filter(Boolean)
        .map((d) => parseJson<Rpc>(d, TOOL))
    : [parseJson<Rpc>(r.text, TOOL)];
  const msg = messages.find((m) => m.id === id);
  if (!msg) throw new IntegrationError("O Gleego não respondeu ao pedido.");
  if (msg.error) {
    throw new IntegrationError(`O Gleego não aceitou: ${String(msg.error.message ?? "erro").slice(0, 200)}`, "invalid");
  }
  return { session: next, result: msg.result };
}

async function openSession(c: Credentials) {
  const { session } = await rpc(
    c,
    null,
    "initialize",
    { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "lidercore", version: "1.0.0" } },
    1,
  );
  await rpc(c, session, "notifications/initialized", {});
  return session;
}

async function callTool(c: Credentials, name: string, args: Record<string, unknown>) {
  const session = await openSession(c);
  const { result } = await rpc(c, session, "tools/call", { name, arguments: args }, 2);
  const res = (result ?? {}) as { isError?: boolean; content?: Array<{ text?: string }> };
  if (res.isError) {
    const text = (res.content ?? []).map((p) => p.text ?? "").join(" ");
    throw new IntegrationError(`O Gleego não aceitou: ${text.slice(0, 200)}`, "invalid");
  }
}

/** "AAAA-MM-DD HH:mm" no horário de Brasília, como o Gleego pede. */
function brasilia(iso: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

export const gleegoProvider: TaskProvider = {
  key: "gleego",
  label: "Gleego",
  description: "Cada delegação com prazo vira uma tarefa num card do Gleego. O andamento ainda não volta para cá.",
  fields: [
    { key: "url", label: "Endereço do MCP", placeholder: "https://…/api/mcp" },
    {
      key: "token",
      label: "Token",
      secret: true,
      help: "Gerado no Gleego. As tarefas saem em nome do dono do token.",
    },
  ],
  hasBoard: false,
  statusBack: "none",
  async test(c) {
    const host = parsePublicUrl(c.url).host;
    const session = await openSession(c);
    const { result } = await rpc(c, session, "tools/list", {}, 2);
    const tools = (result as { tools?: Array<{ name: string }> } | null)?.tools ?? [];
    if (!tools.some((t) => t.name === "criar_tarefa")) {
      throw new IntegrationError("Este token do Gleego não permite criar tarefas.", "invalid");
    }
    return { account: host };
  },
  checkConfig: (c) => (c.cardId ? null : "Informe o id do card do Gleego que vai receber as tarefas."),
  async create({ credentials, config }, task) {
    if (!task.dueAt) {
      throw new IntegrationError("O Gleego exige prazo. Defina o prazo da delegação para ela ser enviada.", "invalid");
    }
    await callTool(credentials, "criar_tarefa", {
      card_id: config.cardId,
      titulo: task.title,
      vencimento: brasilia(task.dueAt),
      descricao: describe(task),
      prioridade: task.priority === "critical" ? "high" : task.priority,
      tipo: "task",
    });
    return { externalId: `gleego:${task.id}`, url: null };
  },
  async update({ credentials, config }, _id, task) {
    const due = task.dueAt ? `, prazo ${brasilia(task.dueAt)}` : "";
    await callTool(credentials, "adicionar_nota", {
      card_id: config.cardId,
      texto: `LíderCORE: a delegação “${task.title}” mudou. Andamento: ${STATUS_LABEL[task.status]}${due}, responsável ${task.assignee?.name ?? "a definir"}.`,
    });
  },
  // Não há como apagar a tarefa pelo MCP; a nota avisa quem cuida do card.
  async remove({ credentials, config }, _id, delegationId) {
    await callTool(credentials, "adicionar_nota", {
      card_id: config.cardId,
      texto: `LíderCORE: uma delegação enviada para este card foi excluída (ref. ${delegationId.slice(0, 8)}).`,
    });
  },
};
