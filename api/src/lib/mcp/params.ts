/**
 * Parâmetros das ferramentas: um só lugar gera o JSON Schema que o Claude lê e
 * valida o que chega.
 */
type Kind = "text" | "id" | "date" | "datetime" | "int" | "number" | "bool" | "enum";
export type Param = {
  kind: Kind;
  about: string;
  required?: boolean;
  min?: number;
  max?: number;
  options?: readonly string[];
};
export type Params = Record<string, Param>;

/** Erro que o Claude pode ler e explicar à pessoa. */
export class ToolError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function baseSchema(p: Param): Record<string, unknown> {
  if (p.kind === "int") return { type: "integer", minimum: p.min, maximum: p.max };
  if (p.kind === "number") return { type: "number" };
  if (p.kind === "bool") return { type: "boolean" };
  if (p.kind === "enum") return { type: "string", enum: p.options };
  if (p.kind === "text") return { type: "string", maxLength: p.max ?? 2000 };
  return { type: "string" };
}

export function toJsonSchema(params: Params) {
  const properties: Record<string, unknown> = {};
  for (const [name, p] of Object.entries(params)) {
    const hint = p.kind === "date" ? " (AAAA-MM-DD)" : p.kind === "datetime" ? " (AAAA-MM-DD HH:MM, horário de Brasília)" : "";
    properties[name] = { ...baseSchema(p), description: p.about + hint };
  }
  return {
    type: "object",
    properties,
    required: Object.entries(params)
      .filter(([, p]) => p.required)
      .map(([k]) => k),
    additionalProperties: false,
  };
}

/** Data/hora no fuso do servidor (tz.ts). Só o dia = fim daquele dia. */
function parseWhen(v: string, withTime: boolean): string | null {
  const m = (withTime ? /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/ : /^(\d{4})-(\d{2})-(\d{2})$/).exec(v);
  if (!m) return null;
  const [y, mo, d, h = 23, mi = 59] = m.slice(1).map(Number);
  const when = new Date(y, mo - 1, d, h, mi);
  const real = when.getFullYear() === y && when.getMonth() === mo - 1 && when.getDate() === d && h < 24 && mi < 60;
  return real ? when.toISOString() : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Args = Record<string, any>;

function readOne(name: string, p: Param, v: unknown) {
  const bad = (why: string) => new ToolError(`${name}: ${why}`);
  if (p.kind === "bool") {
    if (typeof v !== "boolean") throw bad("use verdadeiro ou falso.");
    return v;
  }
  if (p.kind === "int" || p.kind === "number") {
    if (typeof v !== "number" || !Number.isFinite(v) || (p.kind === "int" && !Number.isInteger(v))) throw bad("precisa ser um número.");
    if ((p.min != null && v < p.min) || (p.max != null && v > p.max)) throw bad(`use de ${p.min} a ${p.max}.`);
    return v;
  }
  if (typeof v !== "string") throw bad("precisa ser um texto.");
  const text = v.trim();
  if (p.kind === "enum") {
    if (!p.options!.includes(text)) throw bad(`use um destes: ${p.options!.join(", ")}.`);
    return text;
  }
  if (p.kind === "id") {
    if (!UUID.test(text)) throw bad("não é um id válido. Use o id devolvido pelas ferramentas de consulta.");
    return text.toLowerCase();
  }
  if (p.kind === "text") {
    if (text.length < (p.min ?? 1)) throw bad("está curto demais.");
    if (text.length > (p.max ?? 2000)) throw bad(`passou do limite de ${p.max ?? 2000} caracteres.`);
    return text;
  }
  const iso = parseWhen(text, p.kind === "datetime");
  if (!iso) throw bad(p.kind === "date" ? "use uma data no formato AAAA-MM-DD." : "use data e hora no formato AAAA-MM-DD HH:MM.");
  return iso;
}

export function readArgs(params: Params, input: unknown): Args {
  const raw = input ?? {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new ToolError("Os argumentos precisam ser um objeto.");
  const given = raw as Record<string, unknown>;
  const extra = Object.keys(given).find((k) => !Object.prototype.hasOwnProperty.call(params, k));
  if (extra) throw new ToolError(`Argumento desconhecido: ${extra.slice(0, 60)}.`);
  const out: Args = {};
  for (const [name, p] of Object.entries(params)) {
    const v = given[name];
    if (v === undefined || v === null || v === "") {
      if (p.required) throw new ToolError(`Falta informar ${name}.`);
      continue;
    }
    out[name] = readOne(name, p, v);
  }
  return out;
}
