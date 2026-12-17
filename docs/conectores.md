# Conectores de tarefas

Levam as delegações do LíderCORE para a ferramenta de tarefas do cliente e trazem o andamento de volta.

- **Da empresa** (Portal da Empresa → Conexões): dono/RH conecta e todas as delegações vão.
- **Do líder** (app → Conexões): vão só as delegações que ele fez. Dono/RH vê que a conexão existe e pode pausar ou remover.

O LíderCORE manda no título, prazo e responsável. Da ferramenta volta só o andamento.

| Ferramenta | Vai | Volta |
|---|---|---|
| Trello | Cartão na lista ligada a cada andamento | Na hora (aviso) ou em até 15 min |
| Monday | Item com status, prazo e responsável | Na hora (aviso) ou em até 15 min |
| Gleego | Tarefa num card fixo; mudanças viram nota | Não volta: o MCP do Gleego ainda não avisa nem atualiza tarefas |
| Webhook e API | Aviso assinado para qualquer endereço https | Pela API aberta |

## Como funciona

`api/src/lib/integrations/sync.ts` roda a cada 20 s e compara cada delegação com o último estado enviado. Por isso
nenhum ponto do código que grava delegação precisa conhecer os conectores. Falhas ficam em `integration_task_links`,
com novas tentativas cada vez mais espaçadas (até 10). Credencial recusada para a conexão e avisa quem a criou.

## Ferramenta nova

1. Crie `api/src/lib/integrations/<nome>.ts` implementando `TaskProvider` (`types.ts`).
2. Acrescente em `registry.ts`.

A tela monta os campos, o quadro e o mapeamento a partir do que o conector declara. Use sempre `request()` de
`http.ts`: ele recusa endereço interno e traduz os erros para a fila.

## Configuração do servidor

| Variável | Para quê |
|---|---|
| `INTEGRATIONS_KEY` | Chave que cifra as credenciais dos conectores, a chave do provedor de IA e os segredos da Central de Configurações (Asaas, SMTP, WhatsApp). Sem ela, os conectores usam o `JWT_SECRET` e o resto fica em texto puro. Definir depois não perde nada; trocar a que está em uso obriga a reconectar e a salvar as chaves de novo |
| `PUBLIC_API_URL` | Endereço público da API, usado para a ferramenta avisar mudanças |
| `INTEGRATIONS_WORKER=off` | Desliga o sincronizador nesta instância |

## Webhook: o que o LíderCORE envia

`POST` em JSON, com os cabeçalhos `X-LiderCore-Event` e `X-LiderCore-Signature`.

```json
{
  "id": "id-deste-aviso",
  "event": "task.created",
  "sentAt": "2026-12-16T12:00:00.000Z",
  "task": {
    "id": "…", "title": "Fechar relatório", "description": null, "doneCriteria": null,
    "status": "open", "priority": "medium", "dueAt": "2026-12-20T15:00:00.000Z",
    "assignee": { "id": "…", "name": "Bia", "email": "bia@empresa.com" },
    "delegator": { "id": "…", "name": "Ana" }
  }
}
```

Eventos: `connection.test`, `task.created`, `task.updated`, `task.completed`, `task.canceled` e `task.deleted` (só com
o `id`). O mesmo evento pode chegar mais de uma vez: use `task.id` para não duplicar.

**Assinatura:** o cabeçalho vem como `t=<unix>,v1=<hex>`. Confira que `v1` é o HMAC-SHA256 de `<t>.<corpo>` com o
segredo mostrado ao conectar.

## API aberta: como devolver o andamento

Autenticação: `Authorization: Bearer lc_…` (token mostrado ao conectar o webhook). Alcança só as delegações da conexão.

| Chamada | Uso |
|---|---|
| `GET /api/public/v1/tasks?status=open&updatedSince=…&limit=100&offset=0` | Lista |
| `GET /api/public/v1/tasks/:id` | Uma tarefa |
| `PATCH /api/public/v1/tasks/:id` | `{ "status": "done", "comment": "opcional" }` |

Status: `open`, `in_progress`, `blocked`, `done`, `canceled`.
