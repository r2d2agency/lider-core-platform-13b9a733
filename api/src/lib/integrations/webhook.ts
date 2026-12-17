import { createHmac, randomUUID } from "node:crypto";
import { ensureOk, parsePublicUrl, request } from "./http.js";
import { IntegrationError, type Credentials, type OutTask, type TaskProvider } from "./types.js";

const TOOL = "O endereço informado";

/**
 * Assinatura: cabeçalho X-LiderCore-Signature = "t=<unix>,v1=<hmac>", com
 * hmac = HMAC-SHA256(segredo, `${t}.${corpo}`) em hexadecimal.
 */
async function send(c: Credentials, event: string, data: Record<string, unknown>) {
  const body = JSON.stringify({ id: randomUUID(), event, sentAt: new Date().toISOString(), ...data });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", c.signingSecret).update(`${t}.${body}`).digest("hex");
  ensureOk(
    await request(c.url, {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        "X-LiderCore-Event": event,
        "X-LiderCore-Signature": `t=${t},v1=${sig}`,
      },
    }),
    TOOL,
  );
}

/**
 * Aqui 404/410 é o endereço que sumiu, não a tarefa: trata como falha
 * passageira para não desligar o vínculo de cada delegação.
 */
async function deliver(c: Credentials, event: string, data: Record<string, unknown>) {
  try {
    await send(c, event, data);
  } catch (e) {
    if (e instanceof IntegrationError && e.kind === "gone") throw new IntegrationError("O endereço informado não existe mais.");
    throw e;
  }
}

const eventFor = (t: OutTask) =>
  t.status === "done" ? "task.completed" : t.status === "canceled" ? "task.canceled" : "task.updated";

export const webhookProvider: TaskProvider = {
  key: "webhook",
  label: "Webhook e API",
  description: "Para qualquer outra ferramenta, direto ou por Zapier, Make e n8n.",
  fields: [
    {
      key: "url",
      label: "Endereço que recebe os avisos",
      placeholder: "https://",
      help: "No Zapier, Make ou n8n, é o endereço do gatilho de webhook.",
    },
  ],
  hasBoard: false,
  statusBack: "api",
  async test(c) {
    const host = parsePublicUrl(c.url).host;
    await deliver(c, "connection.test", { message: "Conexão de teste do LíderCORE" });
    return { account: host };
  },
  checkConfig: () => null,
  async create(ctx, task) {
    await deliver(ctx.credentials, "task.created", { task });
    return { externalId: task.id, url: null };
  },
  async update(ctx, _id, task) {
    await deliver(ctx.credentials, eventFor(task), { task });
  },
  async remove(ctx, _id, delegationId) {
    await deliver(ctx.credentials, "task.deleted", { task: { id: delegationId } });
  },
};
