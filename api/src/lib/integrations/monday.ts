import { ensureOk, request } from "./http.js";
import {
  describe,
  IntegrationError,
  type ConnectionConfig,
  type Credentials,
  type OutTask,
  type TaskProvider,
} from "./types.js";

const base = () =>
  (process.env.NODE_ENV !== "production" && process.env.MONDAY_API_BASE) || "https://api.monday.com/v2";
const VERSION = "2026-10";
const TOOL = "O Monday";

type GqlError = { message?: string; extensions?: { code?: string; status_code?: number; retry_in_seconds?: number } };

async function gql<T>(c: Credentials, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const r = await request(base(), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: c.token, "API-Version": VERSION },
    body: JSON.stringify({ query, variables }),
  });
  // Erro de regra vem com HTTP 200 e a lista "errors".
  let body: { data?: T | null; errors?: GqlError[] } | null = null;
  try {
    body = JSON.parse(r.text);
  } catch {
    // Sem JSON: o status HTTP decide logo abaixo.
  }
  const err = body?.errors?.[0];
  if (err) {
    const code = err.extensions?.code ?? "";
    const wait = err.extensions?.retry_in_seconds;
    if (r.status === 401 || /unauthori[sz]ed|permission|notauthenticated/i.test(code)) {
      throw new IntegrationError("O Monday recusou o acesso. Confira o token e as permissões no quadro.", "auth");
    }
    if (r.status === 429 || wait || /limit|exhausted|concurrency|complexity/i.test(code)) {
      throw new IntegrationError(
        "O Monday pediu para esperar (limite de chamadas).",
        "retry",
        wait ?? (/daily/i.test(code) ? 3600 : 60),
      );
    }
    if (/ResourceNotFound|InvalidItemId|ItemNotFound/i.test(code)) {
      throw new IntegrationError("O Monday não encontrou o item.", "gone");
    }
    if ((err.extensions?.status_code ?? r.status) >= 500) throw new IntegrationError("O Monday está fora do ar.");
    throw new IntegrationError(`O Monday não aceitou o envio: ${(err.message ?? code).slice(0, 200)}`, "invalid");
  }
  ensureOk(r, TOOL);
  if (!body?.data) throw new IntegrationError("O Monday devolveu uma resposta inesperada.");
  return body.data;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Dia do prazo no fuso do app (ver tz.ts). */
function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function columnValues(config: ConnectionConfig, t: OutTask, withStatus = true) {
  const col = config.columns ?? {};
  const values: Record<string, unknown> = {};
  const label = config.statusMap?.[t.status];
  if (withStatus && col.status && label) values[col.status] = { index: Number(label) };
  if (col.date) values[col.date] = t.dueAt ? { date: localDay(t.dueAt) } : null;
  if (col.people) {
    const person = t.assignee ? Number(config.people?.[t.assignee.id]) : NaN;
    values[col.people] = Number.isFinite(person) ? { personsAndTeams: [{ id: person, kind: "person" }] } : null;
  }
  return values;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
const archive = (c: Credentials, itemId: string) =>
  gql(c, "mutation ($id: ID!) { archive_item(item_id: $id) { id } }", { id: itemId });

type Label = { id: number; label: string; is_done?: boolean; is_deactivated?: boolean };
function labelsOf(settings: unknown): Label[] {
  const s = (typeof settings === "string" ? JSON.parse(settings) : settings) as {
    labels?: Label[];
    settings?: { labels?: Label[] };
  } | null;
  const labels = s?.labels ?? s?.settings?.labels;
  return Array.isArray(labels) ? labels.filter((l) => l.label && !l.is_deactivated) : [];
}

export const mondayProvider: TaskProvider = {
  key: "monday",
  label: "Monday",
  description: "Cada delegação vira um item do quadro. Mudar o status atualiza o andamento aqui.",
  fields: [
    {
      key: "token",
      label: "Token de API",
      secret: true,
      help: "No Monday, clique na sua foto, depois em Developers e em API token.",
    },
  ],
  hasBoard: true,
  statusBack: "auto",
  async test(c) {
    const d = await gql<{ me: { name: string; account: { name: string } } }>(c, "query { me { name account { name } } }");
    return { account: `${d.me.account.name} · ${d.me.name}` };
  },
  async listBoards(c) {
    const d = await gql<{ boards: Array<{ id: string; name: string; type: string }> }>(
      c,
      "query { boards(limit: 200, state: active) { id name type } }",
    );
    return d.boards.filter((b) => b.type === "board").map((b) => ({ id: String(b.id), name: b.name }));
  },
  async boardDetail(c, boardId) {
    const d = await gql<{
      boards: Array<{ columns: Array<{ id: string; title: string; type: string; settings: unknown }> }>;
      users: Array<{ id: string; name: string; email: string }>;
    }>(
      c,
      "query ($ids: [ID!]) { boards(ids: $ids) { columns { id title type settings } } users(limit: 500) { id name email } }",
      { ids: [boardId] },
    );
    const board = d.boards[0];
    if (!board) throw new IntegrationError("Quadro não encontrado no Monday.", "invalid");
    const of = (type: string) => board.columns.filter((x) => x.type === type).map((x) => ({ id: x.id, name: x.title }));
    return {
      statuses: board.columns
        .filter((x) => x.type === "status")
        .flatMap((x) => labelsOf(x.settings).map((l) => ({ id: String(l.id), name: l.label, done: l.is_done, column: x.id }))),
      people: d.users.map((u) => ({ id: String(u.id), name: u.name, email: u.email })),
      columns: { status: of("status"), date: of("date"), people: of("people") },
    };
  },
  checkConfig(c) {
    if (!c.boardId) return "Escolha o quadro.";
    if (!c.columns?.status) return "Escolha a coluna de status.";
    if (!c.statusMap?.open) return "Escolha o status das delegações abertas.";
    if (!c.statusMap?.done) return "Escolha o status das delegações concluídas.";
    return null;
  },
  async create({ credentials, config }, task) {
    const d = await gql<{ create_item: { id: string; url?: string } }>(
      credentials,
      "mutation ($board: ID!, $name: String!, $values: JSON) { create_item(board_id: $board, item_name: $name, column_values: $values) { id url } }",
      { board: config.boardId, name: task.title.slice(0, 255), values: JSON.stringify(columnValues(config, task)) },
    );
    const itemId = String(d.create_item.id);
    // A descrição entra como atualização do item. Se falhar, o item já vale.
    await gql(credentials, "mutation ($id: ID!, $body: String!) { create_update(item_id: $id, body: $body) { id } }", {
      id: itemId,
      body: escapeHtml(describe(task)),
    }).catch(() => null);
    return { externalId: itemId, url: d.create_item.url ?? null };
  },
  async update({ credentials, config }, externalId, task, statusChanged) {
    if (statusChanged && task.status === "canceled" && !config.statusMap?.canceled) {
      await archive(credentials, externalId);
      return;
    }
    await gql(
      credentials,
      "mutation ($board: ID!, $item: ID, $values: JSON!) { change_multiple_column_values(board_id: $board, item_id: $item, column_values: $values) { id } }",
      {
        board: config.boardId,
        item: externalId,
        values: JSON.stringify({ name: task.title.slice(0, 255), ...columnValues(config, task, statusChanged) }),
      },
    );
  },
  async remove({ credentials }, externalId) {
    await archive(credentials, externalId);
  },
  async fetchStatuses({ credentials, config }, ids) {
    const out = new Map<string, string | null>();
    for (let i = 0; i < ids.length; i += 100) {
      const d = await gql<{
        items: Array<{ id: string; state: string; column_values: Array<{ index?: number | null }> }>;
      }>(
        credentials,
        "query ($ids: [ID!], $cols: [String!]) { items(ids: $ids, limit: 100) { id state column_values(ids: $cols) { ... on StatusValue { index } } } }",
        { ids: ids.slice(i, i + 100), cols: [config.columns!.status] },
      );
      for (const it of d.items) {
        if (it.state !== "active") continue;
        const index = it.column_values[0]?.index;
        out.set(String(it.id), index == null ? null : String(index));
      }
    }
    return out;
  },
  async subscribe({ credentials, config }, url) {
    const d = await gql<{ create_webhook: { id: string } }>(
      credentials,
      "mutation ($board: ID!, $url: String!, $config: JSON) { create_webhook(board_id: $board, url: $url, event: change_specific_column_value, config: $config) { id } }",
      { board: config.boardId, url, config: JSON.stringify({ columnId: config.columns!.status }) },
    );
    return String(d.create_webhook.id);
  },
  async unsubscribe({ credentials }, hookId) {
    await gql(credentials, "mutation ($id: ID!) { delete_webhook(id: $id) { id } }", { id: hookId });
  },
  changedId(body) {
    const v = (body as { event?: { pulseId?: unknown } } | null)?.event?.pulseId;
    return typeof v === "number" || typeof v === "string" ? String(v) : null;
  },
};
