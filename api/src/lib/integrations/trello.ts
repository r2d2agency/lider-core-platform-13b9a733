import { ensureOk, parseJson, request } from "./http.js";
import {
  describe,
  IntegrationError,
  type ConnectionConfig,
  type Credentials,
  type OutTask,
  type TaskProvider,
} from "./types.js";

// O endereço alternativo só vale fora de produção (testes com servidor falso).
const base = () =>
  (process.env.NODE_ENV !== "production" && process.env.TRELLO_API_BASE) || "https://api.trello.com/1";
const TOOL = "O Trello";
const id = encodeURIComponent;

async function call<T>(c: Credentials, method: string, path: string, body?: unknown): Promise<T> {
  const r = ensureOk(
    await request(`${base()}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `OAuth oauth_consumer_key="${c.apiKey}", oauth_token="${c.token}"`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
    TOOL,
  );
  return parseJson<T>(r.text, TOOL);
}

type Card = { id: string; idList: string; closed: boolean; shortUrl?: string };

function cardFields(config: ConnectionConfig, t: OutTask, withStatus = true) {
  const list = withStatus ? config.statusMap?.[t.status] : undefined;
  const member = t.assignee ? config.people?.[t.assignee.id] : undefined;
  return {
    name: t.title,
    desc: describe(t),
    due: t.dueAt,
    idMembers: member ? [member] : [],
    ...(withStatus ? { dueComplete: t.status === "done" } : {}),
    ...(list ? { idList: list } : {}),
  };
}

export const trelloProvider: TaskProvider = {
  key: "trello",
  label: "Trello",
  description: "Cada delegação vira um cartão. Mover de lista atualiza o andamento aqui.",
  fields: [
    {
      key: "apiKey",
      label: "Chave de API",
      help: "Em trello.com/power-ups/admin, crie um Power-Up e gere a chave.",
    },
    { key: "token", label: "Token", secret: true, help: "Informe a chave acima e use o link para gerar o token." },
  ],
  hasBoard: true,
  statusBack: "auto",
  async test(c) {
    if (!/^[A-Za-z0-9]+$/.test(c.apiKey) || !/^[A-Za-z0-9]+$/.test(c.token)) {
      throw new IntegrationError("A chave ou o token do Trello está em formato inválido.", "invalid");
    }
    const me = await call<{ fullName?: string; username: string }>(c, "GET", "/members/me?fields=fullName,username");
    return { account: me.fullName || me.username };
  },
  async listBoards(c) {
    const boards = await call<Array<{ id: string; name: string }>>(c, "GET", "/members/me/boards?filter=open&fields=name");
    return boards.map((b) => ({ id: b.id, name: b.name }));
  },
  async boardDetail(c, boardId) {
    const [lists, members] = await Promise.all([
      call<Array<{ id: string; name: string }>>(c, "GET", `/boards/${id(boardId)}/lists?filter=open&fields=name`),
      call<Array<{ id: string; fullName?: string; username: string }>>(
        c,
        "GET",
        `/boards/${id(boardId)}/members?fields=fullName,username`,
      ),
    ]);
    return {
      statuses: lists.map((l) => ({ id: l.id, name: l.name })),
      people: members.map((m) => ({ id: m.id, name: m.fullName || m.username })),
    };
  },
  checkConfig(c) {
    if (!c.boardId) return "Escolha o quadro.";
    if (!c.statusMap?.open) return "Escolha a lista das delegações abertas.";
    if (!c.statusMap?.done) return "Escolha a lista das delegações concluídas.";
    return null;
  },
  async create({ credentials, config }, task) {
    const body = cardFields(config, task);
    const card = await call<Card>(credentials, "POST", "/cards", { ...body, idList: body.idList ?? config.statusMap!.open });
    return { externalId: card.id, url: card.shortUrl ?? null };
  },
  async update({ credentials, config }, externalId, task, statusChanged) {
    // Cancelada sem lista própria: arquiva o cartão. Reaberta: desarquiva.
    const closed = task.status === "canceled" && !config.statusMap?.canceled;
    await call(credentials, "PUT", `/cards/${id(externalId)}`, {
      ...cardFields(config, task, statusChanged),
      ...(statusChanged ? { closed } : {}),
    });
  },
  async remove({ credentials }, externalId) {
    await call(credentials, "PUT", `/cards/${id(externalId)}`, { closed: true });
  },
  async fetchStatuses({ credentials, config }, ids) {
    const out = new Map<string, string | null>();
    if (ids.length <= 3) {
      for (const cardId of ids) {
        try {
          const c = await call<Card>(credentials, "GET", `/cards/${id(cardId)}?fields=idList,closed`);
          if (!c.closed) out.set(cardId, c.idList);
        } catch (e) {
          if (!(e instanceof IntegrationError && e.kind === "gone")) throw e;
        }
      }
      return out;
    }
    const wanted = new Set(ids);
    const cards = await call<Card[]>(credentials, "GET", `/boards/${id(config.boardId!)}/cards?fields=idList,closed`);
    for (const c of cards) if (wanted.has(c.id) && !c.closed) out.set(c.id, c.idList);
    return out;
  },
  async subscribe({ credentials, config }, callbackURL) {
    const hook = await call<{ id: string }>(credentials, "POST", "/webhooks", {
      idModel: config.boardId,
      callbackURL,
      description: "LíderCORE",
    });
    return hook.id;
  },
  async unsubscribe({ credentials }, hookId) {
    await call(credentials, "DELETE", `/webhooks/${id(hookId)}`);
  },
  changedId(body) {
    const v = (body as { action?: { data?: { card?: { id?: unknown } } } } | null)?.action?.data?.card?.id;
    return typeof v === "string" ? v : null;
  },
};
