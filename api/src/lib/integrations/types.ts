/**
 * Contrato dos conectores de tarefas. Ferramenta nova = um arquivo novo que
 * implementa TaskProvider + uma linha em registry.ts. O resto do sistema não
 * sabe qual ferramenta está do outro lado.
 */
export const TASK_STATUSES = ["open", "in_progress", "blocked", "done", "canceled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type OutTask = {
  id: string;
  title: string;
  description: string | null;
  doneCriteria: string | null;
  status: TaskStatus;
  priority: "low" | "medium" | "high" | "critical";
  dueAt: string | null;
  assignee: { id: string; name: string; email: string } | null;
  delegator: { id: string; name: string } | null;
};

/** Configuração comum. Cada conector usa só o que precisa. */
export type ConnectionConfig = {
  boardId?: string;
  boardName?: string;
  /** Andamento no LíderCORE → id do status/lista lá. */
  statusMap?: Partial<Record<TaskStatus, string>>;
  /** userId no LíderCORE → id da pessoa lá. */
  people?: Record<string, string>;
  /** Colunas usadas (Monday). */
  columns?: { status?: string; date?: string; people?: string };
  cardId?: string;
};

export type Credentials = Record<string, string>;
export type Ctx = { credentials: Credentials; config: ConnectionConfig };
export type Option = { id: string; name: string };
export type BoardDetail = {
  /** column: de qual coluna de status é o rótulo (Monday). */
  statuses: Array<Option & { done?: boolean; column?: string }>;
  people: Array<Option & { email?: string }>;
  columns?: { status: Option[]; date: Option[]; people: Option[] };
};

export type TaskProvider = {
  key: string;
  label: string;
  description: string;
  /** Campos que a pessoa preenche para conectar. */
  fields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string; help?: string }>;
  /** A ferramenta tem quadro e status para escolher. */
  hasBoard: boolean;
  /** O andamento volta para o LíderCORE. "api" = por chamada à API aberta. */
  statusBack: "auto" | "api" | "none";
  /** Confere a credencial. Lança IntegrationError se não servir. */
  test(credentials: Credentials): Promise<{ account: string }>;
  listBoards?(credentials: Credentials): Promise<Option[]>;
  boardDetail?(credentials: Credentials, boardId: string): Promise<BoardDetail>;
  /** Motivo para não poder ligar, ou null. */
  checkConfig(config: ConnectionConfig): string | null;
  create(ctx: Ctx, task: OutTask): Promise<{ externalId: string; url: string | null }>;
  /** statusChanged=false: não mexer no status lá, que pode ter mudado e ainda não ter voltado. */
  update(ctx: Ctx, externalId: string, task: OutTask, statusChanged: boolean): Promise<void>;
  /** A delegação foi excluída no LíderCORE. */
  remove(ctx: Ctx, externalId: string, delegationId: string): Promise<void>;
  /** Status atual das tarefas. Ausente no mapa = não encontrada ou arquivada. */
  fetchStatuses?(ctx: Ctx, externalIds: string[]): Promise<Map<string, string | null>>;
  subscribe?(ctx: Ctx, callbackUrl: string): Promise<string>;
  unsubscribe?(ctx: Ctx, hookId: string): Promise<void>;
  /** Id da tarefa que mudou, lido do aviso recebido. O conteúdo nunca é usado como verdade. */
  changedId?(body: unknown): string | null;
};

export class IntegrationError extends Error {
  /**
   * auth: credencial recusada (para a conexão) · gone: a tarefa não existe
   * mais lá · invalid: repetir não resolve · retry: falha passageira.
   */
  constructor(
    message: string,
    readonly kind: "auth" | "gone" | "invalid" | "retry" = "retry",
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  blocked: "Travada",
  done: "Concluída",
  canceled: "Cancelada",
};

/** Texto que acompanha a tarefa em ferramentas sem campo próprio para isso. */
export function describe(task: OutTask): string {
  return [
    task.description,
    task.doneCriteria ? `Critério de pronto: ${task.doneCriteria}` : null,
    `Responsável: ${task.assignee?.name ?? "a definir"}`,
    task.delegator ? `Delegado por: ${task.delegator.name}` : null,
    "Criado pelo LíderCORE",
  ]
    .filter(Boolean)
    .join("\n\n");
}
