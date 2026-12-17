import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { IntegrationError } from "./types.js";

/**
 * Saída HTTP dos conectores. O endereço pode ter sido digitado por um usuário,
 * então só aceita https e recusa endereço interno no momento da conexão (a
 * checagem no lookup vale mesmo se o DNS mudar depois). Não segue redirecionamento.
 */
const allowPrivate = () =>
  process.env.INTEGRATIONS_ALLOW_PRIVATE === "true" && process.env.NODE_ENV !== "production";

const blocked = new BlockList();
const PRIVATE_NETS: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
for (const [net, bits] of PRIVATE_NETS) blocked.addSubnet(net, bits, "ipv4");

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return blocked.check(ip, "ipv4");
  // IPv6: só endereços globais (2000::/3), fora os túneis que embutem IPv4.
  const s = ip.toLowerCase();
  return !/^[23][0-9a-f]{3}:/.test(s) || s.startsWith("2002:") || /^2001:(0{1,4})?:/.test(s);
}

const guardedLookup: LookupFunction = (hostname, options, cb) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err, "", 0);
    if (!allowPrivate() && addresses.some((a) => isPrivateAddress(a.address))) {
      return cb(new Error("ENDERECO_INTERNO"), "", 0);
    }
    if (options.all) return (cb as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
};

export function parsePublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new IntegrationError("Endereço inválido. Use o endereço completo, começando com https://", "invalid");
  }
  if (url.protocol !== "https:" && !(allowPrivate() && url.protocol === "http:")) {
    throw new IntegrationError("O endereço precisa começar com https://", "invalid");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivate() && isIP(host) && isPrivateAddress(host)) {
    throw new IntegrationError("Endereço interno não é permitido.", "invalid");
  }
  return url;
}

export type HttpResult = { status: number; headers: http.IncomingHttpHeaders; text: string };
const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 20_000;

export function request(
  rawUrl: string,
  opts: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<HttpResult> {
  const url = parsePublicUrl(rawUrl);
  return new Promise((resolve, reject) => {
    const fail = (message: string, kind: "invalid" | "retry" = "retry") => reject(new IntegrationError(message, kind));
    const req = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: opts.method ?? "GET",
        lookup: guardedLookup,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "User-Agent": "LiderCORE-Integrations/1.0",
          ...(opts.body != null ? { "Content-Length": String(Buffer.byteLength(opts.body)) } : {}),
          ...opts.headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            fail("A ferramenta devolveu uma resposta grande demais.");
            res.destroy();
            return;
          }
          chunks.push(c);
        });
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }),
        );
        res.on("error", () => fail("A conexão com a ferramenta caiu."));
      },
    );
    req.on("error", (e: NodeJS.ErrnoException) => {
      if (e.message === "ENDERECO_INTERNO") return fail("Endereço interno não é permitido.", "invalid");
      if (e.code === "ENOTFOUND") return fail("Endereço não encontrado. Confira se está certo.");
      if (e.name === "AbortError" || e.name === "TimeoutError") return fail("A ferramenta demorou demais para responder.");
      fail("Não foi possível falar com a ferramenta.");
    });
    if (opts.body != null) req.write(opts.body);
    req.end();
  });
}

/** Traduz o status HTTP para o tipo de erro que a fila entende. */
export function ensureOk(r: HttpResult, tool: string): HttpResult {
  if (r.status >= 200 && r.status < 300) return r;
  if (r.status === 401 || r.status === 403) {
    throw new IntegrationError(`${tool} recusou o acesso. Confira a chave e as permissões.`, "auth");
  }
  if (r.status === 404 || r.status === 410) throw new IntegrationError(`${tool} não encontrou o item.`, "gone");
  if (r.status === 429) {
    const s = Number(r.headers["retry-after"]);
    throw new IntegrationError(`${tool} pediu para esperar (limite de chamadas).`, "retry", s > 0 ? s : 60);
  }
  if (r.status >= 500 || r.status === 408 || r.status === 423) {
    throw new IntegrationError(`${tool} está fora do ar (erro ${r.status}).`);
  }
  throw new IntegrationError(`${tool} não aceitou o envio (erro ${r.status}).`, "invalid");
}

export function parseJson<T>(text: string, tool: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new IntegrationError(`${tool} devolveu uma resposta inesperada.`);
  }
}
