import "server-only";
import { request as requestHttp, type IncomingMessage } from "node:http";
import { request as requestHttps } from "node:https";
import {
  EnderecoInseguroError,
  lerLinkPublico,
  lookupFixo,
  resolverEnderecoPublico,
} from "./endereco-publico-seguro";

// Baixa uma IMAGEM de um link que veio de fora (usuário, planilha, IA) sem
// abrir SSRF: as travas de `endereco-publico-seguro` valem para o primeiro
// pedido e para cada redirecionamento, o corpo é cortado no limite durante o
// download e o tipo vale pelos primeiros bytes — nunca pelo Content-Type do
// site. Usado pelo MCP (imagem do agente) e pela importação de produtos.

export class DownloadRecusadoError extends Error {}

export const TIPOS_DE_IMAGEM = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;
export type TipoDeImagem = (typeof TIPOS_DE_IMAGEM)[number];

export const EXTENSAO_DA_IMAGEM: Record<TipoDeImagem, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/**
 * O tipo pelo conteúdo. SVG fica de fora de propósito: é um documento que
 * executa script quando aberto pela URL do bucket (ver `/api/s3/upload`).
 */
export function tipoPelosBytes(cabeca: Buffer): TipoDeImagem | null {
  if (
    cabeca.length >= 3 &&
    cabeca[0] === 0xff &&
    cabeca[1] === 0xd8 &&
    cabeca[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    cabeca.length >= 8 &&
    cabeca
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    cabeca.length >= 12 &&
    cabeca.toString("ascii", 0, 4) === "RIFF" &&
    cabeca.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (
    cabeca.length >= 6 &&
    /^GIF8[79]a$/.test(cabeca.toString("ascii", 0, 6))
  ) {
    return "image/gif";
  }
  if (
    cabeca.length >= 12 &&
    cabeca.toString("ascii", 4, 8) === "ftyp" &&
    /^avi[fs]$/.test(cabeca.toString("ascii", 8, 12))
  ) {
    return "image/avif";
  }
  return null;
}

export interface OpcoesDoDownload {
  maximoDeBytes: number;
  tempoMaximoMs: number;
  /** Tipos aceitos; os demais são recusados mesmo sendo imagem. */
  tipos: readonly TipoDeImagem[];
  permitirHttp?: boolean;
}

const MAXIMO_DE_REDIRECIONAMENTOS = 3;

function abrir(url: URL, tempoMaximoMs: number): Promise<IncomingMessage> {
  return resolverEnderecoPublico(url.hostname).then(
    (resolvido) =>
      new Promise((resolve, reject) => {
        const https = url.protocol === "https:";
        const saida = (https ? requestHttps : requestHttp)(
          {
            protocol: url.protocol,
            hostname: url.hostname,
            port: https ? 443 : 80,
            path: `${url.pathname}${url.search}`,
            method: "GET",
            lookup: lookupFixo(resolvido),
            timeout: tempoMaximoMs,
            // Nada que identifique a empresa, a pessoa ou o NERP sai daqui.
            headers: {
              accept: "image/*",
              "accept-encoding": "identity",
              "user-agent": "Mozilla/5.0 (compatible; MediaFetcher/1.0)",
            },
          },
          resolve,
        );
        saida.on("timeout", () =>
          saida.destroy(
            new DownloadRecusadoError("O site demorou demais para responder."),
          ),
        );
        saida.on("error", reject);
        saida.end();
      }),
  );
}

async function abrirComRedirecionamentos(
  link: string,
  opcoes: OpcoesDoDownload,
): Promise<IncomingMessage> {
  const ler = (bruto: string) =>
    lerLinkPublico(bruto, { permitirHttp: opcoes.permitirHttp });
  let url = ler(link);
  for (let salto = 0; salto <= MAXIMO_DE_REDIRECIONAMENTOS; salto += 1) {
    const resposta = await abrir(url, opcoes.tempoMaximoMs);
    const status = resposta.statusCode ?? 0;
    if (status >= 300 && status < 400) {
      resposta.resume();
      const destino = resposta.headers.location;
      if (!destino) {
        throw new DownloadRecusadoError(
          "O site redirecionou sem dizer para onde.",
        );
      }
      // Cada salto é um link novo: um 302 para endereço interno cai aqui.
      url = ler(new URL(destino, url).toString());
      continue;
    }
    if (status !== 200) {
      resposta.resume();
      throw new DownloadRecusadoError(
        status === 403 || status === 404 || status === 410
          ? "O link não está mais disponível (expirou ou foi apagado). Gere ou envie a imagem de novo."
          : `O site respondeu ${status} ao baixar a imagem.`,
      );
    }
    return resposta;
  }
  throw new DownloadRecusadoError("O link redirecionou vezes demais.");
}

function lerAteOLimite(
  resposta: IncomingMessage,
  opcoes: OpcoesDoDownload,
): Promise<Buffer> {
  const prazo = Date.now() + opcoes.tempoMaximoMs;
  const megas = Math.round(opcoes.maximoDeBytes / 1024 / 1024);
  return new Promise((resolve, reject) => {
    const pedacos: Buffer[] = [];
    let total = 0;
    resposta.on("data", (pedaco: Buffer) => {
      total += pedaco.length;
      if (total > opcoes.maximoDeBytes) {
        resposta.destroy();
        reject(new DownloadRecusadoError(`A imagem passou de ${megas} MB.`));
        return;
      }
      if (Date.now() > prazo) {
        resposta.destroy();
        reject(new DownloadRecusadoError("O download demorou demais."));
        return;
      }
      pedacos.push(pedaco);
    });
    resposta.once("end", () => resolve(Buffer.concat(pedacos)));
    resposta.once("error", reject);
  });
}

export async function baixarImagemPublica(
  link: string,
  opcoes: OpcoesDoDownload,
): Promise<{ conteudo: Buffer; tipo: TipoDeImagem }> {
  let resposta: IncomingMessage;
  try {
    resposta = await abrirComRedirecionamentos(link, opcoes);
  } catch (erro) {
    if (erro instanceof EnderecoInseguroError) {
      throw new DownloadRecusadoError(
        opcoes.permitirHttp
          ? "O link precisa ser público e de um site (não um endereço interno ou IP)."
          : "O link precisa ser público, em https e de um site (não um endereço interno ou IP).",
      );
    }
    throw erro;
  }
  let conteudo: Buffer;
  try {
    conteudo = await lerAteOLimite(resposta, opcoes);
  } finally {
    resposta.destroy();
  }
  const tipo = tipoPelosBytes(conteudo);
  if (!tipo || !opcoes.tipos.includes(tipo)) {
    throw new DownloadRecusadoError(
      `O arquivo não é uma imagem aceita (${opcoes.tipos
        .map((aceito) => EXTENSAO_DA_IMAGEM[aceito].toUpperCase())
        .join(", ")}).`,
    );
  }
  return { conteudo, tipo };
}
