import type { TaskProvider } from "./types.js";
import { trelloProvider } from "./trello.js";
import { mondayProvider } from "./monday.js";
import { gleegoProvider } from "./gleego.js";
import { webhookProvider } from "./webhook.js";

/** Ferramenta nova: implemente TaskProvider e acrescente aqui. */
export const PROVIDERS: TaskProvider[] = [trelloProvider, mondayProvider, gleegoProvider, webhookProvider];
export const providerOf = (key: string) => PROVIDERS.find((p) => p.key === key) ?? null;
