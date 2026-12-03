import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";

// Endereço escolhido por usuário ou por IA, que o SERVIDOR vai buscar. Sem
// trava, é SSRF: `169.254.169.254` devolve credencial de nuvem e `localhost`
// alcança o banco. Tudo que não for site público em https é recusado antes de
// conectar, e a conexão usa exatamente o IP conferido — o DNS não tem chance de
// trocar o endereço entre a checagem e o download (o `http-seguro` das
// automações deixa essa janela aberta de propósito; aqui ela não pode ficar,
// porque quem escolhe o link é a IA). Mesmas travas do nasa.ex (specs 0088 e
// 0136).

export class EnderecoInseguroError extends Error {}

const bloqueados = new BlockList();
for (const [rede, prefixo] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  bloqueados.addSubnet(rede, prefixo, "ipv4");
}
for (const [rede, prefixo] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  bloqueados.addSubnet(rede, prefixo, "ipv6");
}

const IPV4_MAPEADO = /^::ffff:/i;
const IPV4_MAPEADO_EM_HEX = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;

/** "::ffff:10.0.0.1" e "::ffff:a00:1" são o mesmo IPv4 e caem no mesmo filtro. */
function semMapeamento(endereco: string): string {
  const emHex = endereco.match(IPV4_MAPEADO_EM_HEX);
  if (emHex) {
    const alto = Number.parseInt(emHex[1], 16);
    const baixo = Number.parseInt(emHex[2], 16);
    return [alto >> 8, alto & 255, baixo >> 8, baixo & 255].join(".");
  }
  return endereco.replace(IPV4_MAPEADO, "");
}

export function enderecoEhPublico(endereco: string): boolean {
  const ip = semMapeamento(endereco);
  const familia = isIP(ip);
  if (familia === 0) return false;
  return !bloqueados.check(ip, familia === 4 ? "ipv4" : "ipv6");
}

const SUFIXOS_LOCAIS = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".test",
];

/**
 * Só https (ou http, se permitido), porta padrão, nome de domínio (nunca IP),
 * sem usuário e senha. `http` não abre brecha de SSRF — quem protege a rede é
 * a conferência do IP —, só perde a garantia de que o conteúdo não foi trocado
 * no caminho; por isso fica a critério de quem chama.
 */
export function lerLinkPublico(
  bruto: string,
  opcoes: { permitirHttp?: boolean } = {},
): URL {
  let url: URL;
  try {
    url = new URL(bruto.trim());
  } catch {
    throw new EnderecoInseguroError("link inválido");
  }
  const http = url.protocol === "http:" && opcoes.permitirHttp === true;
  if (url.protocol !== "https:" && !http) {
    throw new EnderecoInseguroError("não é https");
  }
  if (url.port && url.port !== (http ? "80" : "443")) {
    throw new EnderecoInseguroError("porta fora do padrão");
  }
  if (url.username || url.password) {
    throw new EnderecoInseguroError("usuário e senha no link");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) {
    throw new EnderecoInseguroError("IP no lugar do domínio");
  }
  if (
    !host.includes(".") ||
    host === "localhost" ||
    SUFIXOS_LOCAIS.some((sufixo) => host.endsWith(sufixo))
  ) {
    throw new EnderecoInseguroError("domínio local");
  }
  url.hash = "";
  return url;
}

export interface EnderecoResolvido {
  endereco: string;
  familia: 4 | 6;
}

/** Só devolve um IP se TODOS os registros do nome forem públicos. */
export async function resolverEnderecoPublico(
  host: string,
): Promise<EnderecoResolvido> {
  const registros = await lookup(host, { all: true }).catch(() => []);
  if (registros.length === 0) {
    throw new EnderecoInseguroError("o domínio não existe");
  }
  if (registros.some((registro) => !enderecoEhPublico(registro.address))) {
    throw new EnderecoInseguroError("o domínio aponta para endereço interno");
  }
  const escolhido =
    registros.find((registro) => registro.family === 4) ?? registros[0];
  return {
    endereco: escolhido.address,
    familia: escolhido.family === 6 ? 6 : 4,
  };
}

/**
 * `lookup` que devolve sempre o IP já conferido. A conexão continua pelo NOME
 * (o TLS confere o certificado e manda o SNI certo); só a resolução é fixada.
 */
export function lookupFixo(resolvido: EnderecoResolvido): LookupFunction {
  return ((_host: string, opcoes: unknown, retorno: unknown) => {
    const concluir = (typeof opcoes === "function" ? opcoes : retorno) as (
      erro: Error | null,
      endereco: string | { address: string; family: number }[],
      familia?: number,
    ) => void;
    const querTodos =
      typeof opcoes === "object" &&
      opcoes !== null &&
      (opcoes as { all?: boolean }).all === true;
    if (querTodos) {
      concluir(null, [
        { address: resolvido.endereco, family: resolvido.familia },
      ]);
    } else {
      concluir(null, resolvido.endereco, resolvido.familia);
    }
  }) as LookupFunction;
}
