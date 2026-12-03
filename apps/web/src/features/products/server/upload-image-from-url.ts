import "server-only";

import { v4 as uuidv4 } from "uuid";
import { prefixoDaOrg } from "@/features/uploads/server/posse";
import {
  baixarImagemPublica,
  DownloadRecusadoError,
  EXTENSAO_DA_IMAGEM,
  TIPOS_DE_IMAGEM,
} from "@/lib/baixar-imagem-publica";
import { uploadBufferToR2 } from "@/lib/upload-buffer-to-r2";

const MAX_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

/**
 * Baixa a imagem de uma URL externa (planilha de importação, varredura da web,
 * Astro) e sobe ao R2. Devolve a chave, ou `null` em qualquer falha — quem
 * chama decide a mensagem.
 *
 * A URL vem de fora, e quem busca é o servidor: o download passa pelas travas
 * de SSRF de `baixar-imagem-publica` (IP público conferido e fixado, cada
 * redirecionamento conferido). Aceita `http`: catálogo de fornecedor ainda
 * usa, e a proteção da rede é o IP, não o esquema.
 *
 * A chave nasce sob o prefixo da organização — é o que prova a posse em
 * `/api/s3/delete`; `imports/<uuid>` não era de ninguém.
 *
 * Limites: 5 MB, 10 s, JPG/PNG/WebP/GIF/AVIF pelo conteúdo (SVG nunca).
 */
export async function uploadImageFromUrl(
  url: string,
  organizationId: string,
): Promise<string | null> {
  try {
    const { conteudo, tipo } = await baixarImagemPublica(url, {
      maximoDeBytes: MAX_BYTES,
      tempoMaximoMs: FETCH_TIMEOUT_MS,
      tipos: TIPOS_DE_IMAGEM,
      permitirHttp: true,
    });
    const key = `${prefixoDaOrg(organizationId)}imports/${uuidv4()}.${EXTENSAO_DA_IMAGEM[tipo]}`;
    await uploadBufferToR2(key, conteudo, tipo);
    return key;
  } catch (erro) {
    // Recusa esperada (link interno, não é imagem, grande demais) é só `null`;
    // o resto também, mas fica no log para não sumir em silêncio.
    if (!(erro instanceof DownloadRecusadoError)) {
      console.error("[produtos] falha ao baixar imagem por URL:", erro);
    }
    return null;
  }
}
