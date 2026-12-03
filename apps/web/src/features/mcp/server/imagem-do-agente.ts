import "server-only";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";
import {
  CotaDeUploadExcedidaError,
  reservarCotaDeUpload,
} from "@/features/uploads/server/cota";
import {
  chavePertenceAOrg,
  prefixoDaOrg,
} from "@/features/uploads/server/posse";
import {
  baixarImagemPublica,
  DownloadRecusadoError,
  EXTENSAO_DA_IMAGEM,
  tipoPelosBytes,
} from "@/lib/baixar-imagem-publica";
import { S3 } from "@/lib/s3-client";
import { uploadBufferToR2 } from "@/lib/upload-buffer-to-r2";

// Imagem que chega pelo agente de IA e vira uma chave do R2 DA EMPRESA. Três
// caminhos, porque cada agente consegue um (spec mcp-agentes, igual ao nasa.ex
// spec 0136):
// - os que rodam no computador da pessoa (Claude Code, Codex, Cursor) fazem o
//   PUT no link de `linkDeEnvio` e devolvem a chave;
// - ChatGPT e claude.ai rodam código SEM internet e não fazem PUT: passam um
//   link https público, ou (no ChatGPT) o próprio arquivo da conversa, que
//   chega como `download_url`. O NERP baixa e guarda uma cópia — nunca o link
//   de fora, que pode sumir ou ser temporário (o do ChatGPT é).
// Em todos, o tipo vale pelos primeiros bytes e o tamanho conta na cota
// diária de upload da organização, a mesma da tela.

export class ImagemRecusadaError extends Error {}

const TAMANHO_MAXIMO = 15 * 1024 * 1024;
/** Pasta, dentro do prefixo da org, do que veio por agente. */
const PASTA = "agente";

/**
 * O que o agente pode mandar. GIF (animação) e AVIF ficam de fora: foto de
 * PDV não é nenhum dos dois, e o gerador do PDF já converte WebP.
 */
export const TIPOS_DE_IMAGEM = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type TipoDeImagem = (typeof TIPOS_DE_IMAGEM)[number];

export { tipoPelosBytes };

function hostDoArmazenamento(): string | null {
  const base = process.env.NEXT_PUBLIC_S3_BUCKET_CONSTRUCTOR_URL;
  if (!base) return null;
  return (
    base
      .replace(/^https?:\/\//, "")
      .split("/")[0]
      ?.toLowerCase() || null
  );
}

/** Link do próprio bucket do NERP → a chave, sem baixar de novo. */
export function chaveDoLinkDoArmazenamento(link: string): string | null {
  const host = hostDoArmazenamento();
  if (!host) return null;
  try {
    const url = new URL(link);
    if (url.hostname.toLowerCase() !== host) return null;
    return decodeURIComponent(url.pathname.replace(/^\/+/, "")) || null;
  } catch {
    return null;
  }
}

async function garantirPosse(organizationId: string, chave: string) {
  // Chave de outra empresa colocaria a foto DELA no book (e no PDF) desta.
  if (!(await chavePertenceAOrg(organizationId, chave))) {
    throw new ImagemRecusadaError(
      "Esta imagem não é desta empresa. Envie o arquivo de novo (link de envio, link público ou arquivo da conversa).",
    );
  }
}

async function reservarCota(organizationId: string, bytes: number) {
  try {
    await reservarCotaDeUpload({ organizationId, bytes });
  } catch (erro) {
    if (erro instanceof CotaDeUploadExcedidaError) {
      throw new ImagemRecusadaError(
        "A empresa atingiu o limite diário de envio de arquivos. Tente amanhã.",
      );
    }
    throw erro;
  }
}

/**
 * Link assinado para o agente local subir o arquivo por PUT. A cota é
 * reservada antes de assinar, como na rota da tela: o PUT vai direto ao R2 e
 * o servidor nunca o vê.
 */
export async function linkDeEnvio(input: {
  organizationId: string;
  tipo: TipoDeImagem;
  tamanhoEmBytes: number;
}): Promise<{ url: string; chave: string; expiraEmSegundos: number }> {
  if (input.tamanhoEmBytes > TAMANHO_MAXIMO) {
    throw new ImagemRecusadaError("A imagem passou de 15 MB.");
  }
  await reservarCota(input.organizationId, input.tamanhoEmBytes);
  const chave = `${prefixoDaOrg(input.organizationId)}${PASTA}/${uuidv4()}.${EXTENSAO_DA_IMAGEM[input.tipo]}`;
  const expiraEmSegundos = 600;
  const url = await getSignedUrl(
    S3,
    new PutObjectCommand({
      Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES,
      Key: chave,
      ContentType: input.tipo,
      ContentLength: input.tamanhoEmBytes,
    }),
    { expiresIn: expiraEmSegundos },
  );
  return { url, chave, expiraEmSegundos };
}

async function copiarDeLinkPublico(
  organizationId: string,
  link: string,
): Promise<string> {
  const { conteudo, tipo } = await baixarImagemPublica(link, {
    maximoDeBytes: TAMANHO_MAXIMO,
    tempoMaximoMs: 20_000,
    tipos: TIPOS_DE_IMAGEM,
  }).catch((erro: unknown) => {
    if (erro instanceof DownloadRecusadoError) {
      throw new ImagemRecusadaError(erro.message);
    }
    throw erro;
  });
  await reservarCota(organizationId, conteudo.length);
  const chave = `${prefixoDaOrg(organizationId)}${PASTA}/${uuidv4()}.${EXTENSAO_DA_IMAGEM[tipo]}`;
  // Gravado com o tipo CONFERIDO, nunca o que o outro site declarou.
  await uploadBufferToR2(chave, conteudo, tipo);
  return chave;
}

/**
 * O PUT acontece longe do servidor: antes de usar a chave, confere que o
 * objeto existe e é imagem (o agente pode não ter enviado, ou ter enviado
 * outra coisa com o tipo assinado).
 */
async function conferirObjeto(chave: string): Promise<void> {
  const objeto = await S3.send(
    new GetObjectCommand({
      Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES,
      Key: chave,
      Range: "bytes=0-15",
    }),
  ).catch(() => null);
  const cabeca = objeto?.Body
    ? Buffer.from(await objeto.Body.transformToByteArray())
    : null;
  if (!cabeca) {
    throw new ImagemRecusadaError(
      "O arquivo não chegou ao NERP. Faça o PUT no link de envio antes (ele vale 10 minutos).",
    );
  }
  const tipo = tipoPelosBytes(cabeca);
  if (!tipo || !(TIPOS_DE_IMAGEM as readonly string[]).includes(tipo)) {
    throw new ImagemRecusadaError(
      "O arquivo enviado não é uma imagem JPG, PNG ou WebP.",
    );
  }
}

/**
 * De onde a imagem vier, devolve uma chave do R2 que é desta empresa: a chave
 * do PUT, um link do próprio armazenamento ou a cópia de um link de fora.
 */
export async function chaveDaImagem(input: {
  organizationId: string;
  chave?: string;
  link?: string;
}): Promise<string> {
  if (input.chave) {
    await garantirPosse(input.organizationId, input.chave);
    await conferirObjeto(input.chave);
    return input.chave;
  }
  if (!input.link) {
    throw new ImagemRecusadaError(
      "Mande a imagem: a chave do link de envio, um link https público ou o arquivo da conversa.",
    );
  }
  const doArmazenamento = chaveDoLinkDoArmazenamento(input.link);
  if (doArmazenamento) {
    await garantirPosse(input.organizationId, doArmazenamento);
    return doArmazenamento;
  }
  return copiarDeLinkPublico(input.organizationId, input.link);
}
