import "server-only";
import { call, ORPCError } from "@orpc/server";
import { z } from "zod";
import { listApprovalGroups } from "@/app/router/promotor/approval-groups";
import { listPhotosForApproval } from "@/app/router/promotor/for-approval";
import { reviewPromotorPhotosBulk } from "@/app/router/promotor/review-photos-bulk";
import { listStore } from "@/app/router/store/list";
import { constructUrl } from "@/hooks/use-construct-url";
import prisma from "@/lib/db";
import type { AgenteAutenticado } from "../autenticar";
import {
  chaveDaImagem,
  ImagemRecusadaError,
  linkDeEnvio,
  TIPOS_DE_IMAGEM,
} from "../imagem-do-agente";
import { contextoDoAgente, ferramenta, linkDoNerp } from "./ferramenta";

// Ferramentas que servem a mais de um módulo: a fila de aprovação das fotos
// dos promotores (Book de PDV e Promotores) e o envio de imagem (book,
// fornecedor, foto de PDV). O servidor registra cada nome uma vez só, então
// o mesmo objeto pode entrar em vários módulos.

export const STATUS_DO_ITEM = {
  APPROVED: "aprovada",
  REJECTED: "reprovada",
  PENDING: "pendente",
} as const;

export const DECISAO = {
  aprovada: "APPROVED",
  reprovada: "REJECTED",
  pendente: "PENDING",
} as const;

const STATUS_DA_FILA = {
  pendentes: "PENDING",
  aprovadas: "APPROVED",
  reprovadas: "REJECTED",
  todas: "ALL",
} as const;

/** O mês inteiro em UTC, o mesmo recorte do book automático. */
export function mesEmUtc(mes: number, ano: number) {
  const de = new Date(Date.UTC(ano, mes - 1, 1));
  const ate = new Date(Date.UTC(ano, mes, 1) - 1);
  return { from: de.toISOString(), to: ate.toISOString() };
}

const periodo = {
  mes: z.number().int().min(1).max(12).optional(),
  ano: z.number().int().min(2000).max(2100).optional(),
};

// Fila de aprovação das fotos dos promotores — a aba "Aprovação" da tela de
// books. É a ENTRADA do book automático: ele só usa foto aprovada.
export const fotosParaAprovar = ferramenta({
  nome: "fotos_para_aprovar",
  titulo: "Fotos dos promotores para aprovar",
  descricao:
    "Fila de aprovação das fotos de PDV enviadas pelos promotores (aba Aprovação da tela de books), filtrada por indústria, mês, loja e promotor. Traz alertas que pedem olho humano: sem selo, fora da loja, possível reuso de foto antiga, enviada por IA. Mostra até 120 fotos por vez, mais os totais. Use antes do book automático para ver o que ainda está pendente.",
  tipo: "leitura",
  entrada: {
    industriaId: z
      .string()
      .optional()
      .describe("Id da indústria (veja listar_industrias)."),
    ...periodo,
    lojaId: z.string().optional(),
    promotor: z
      .string()
      .optional()
      .describe("Nome do promotor, como aparece nas fotos."),
    status: z
      .enum(["pendentes", "aprovadas", "reprovadas", "todas"])
      .default("pendentes"),
  },
  executar: async (entrada, agente) => {
    const recorte =
      entrada.mes && entrada.ano ? mesEmUtc(entrada.mes, entrada.ano) : {};
    const fila = await call(
      listPhotosForApproval,
      {
        status: STATUS_DA_FILA[entrada.status],
        supplierId: entrada.industriaId,
        storeId: entrada.lojaId,
        promoterName: entrada.promotor,
        ...recorte,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      totais: {
        pendentes: fila.counts.pending,
        aprovadas: fila.counts.approved,
        reprovadas: fila.counts.rejected,
      },
      mostrando: fila.photos.length,
      fotos: fila.photos.map((foto) => ({
        id: foto.id,
        loja: foto.storeName,
        industria: foto.supplierName,
        promotor: foto.promoterName,
        tiradaEm: foto.capturedAt,
        tipoDeMidia: foto.mediaType?.name ?? null,
        status: STATUS_DO_ITEM[foto.approvalStatus],
        observacao: foto.approvalNote,
        alertas: [
          ...(foto.viaAgente
            ? ["enviada por IA (só a pessoa aprova, na tela)"]
            : []),
          ...(foto.sealMissing ? ["sem selo"] : []),
          ...(foto.offSite ? ["fora da loja"] : []),
          ...(foto.possibleReuse ? ["possível reuso de foto antiga"] : []),
        ],
        imagem: foto.photoKey ? constructUrl(foto.photoKey) || null : null,
      })),
      telaDeAprovacao: linkDoNerp("/books?aba=approval"),
    };
  },
});

const DIMENSAO = {
  loja: "store",
  promotor: "promoter",
  industria: "supplier",
  tipo_de_midia: "media",
} as const;

export const resumoDaAprovacao = ferramenta({
  nome: "resumo_da_aprovacao",
  titulo: "Resumo da fila de aprovação",
  descricao:
    'Quantas fotos de PDV dos promotores existem por loja, por promotor, por indústria ou por tipo de mídia: total, pendentes, sem selo e a última captura. Responde "quem mais mandou foto no mês?", "qual loja está sem foto aprovada?" ou "quanto falta aprovar da indústria X?" sem listar foto por foto.',
  tipo: "leitura",
  entrada: {
    agruparPor: z
      .enum(["loja", "promotor", "industria", "tipo_de_midia"])
      .default("loja"),
    status: z
      .enum(["pendentes", "aprovadas", "reprovadas", "todas"])
      .default("todas"),
    lojaId: z.string().optional(),
    ...periodo,
  },
  executar: async (entrada, agente) => {
    const recorte =
      entrada.mes && entrada.ano ? mesEmUtc(entrada.mes, entrada.ano) : {};
    const { groups } = await call(
      listApprovalGroups,
      {
        groupBy: DIMENSAO[entrada.agruparPor],
        status: STATUS_DA_FILA[entrada.status],
        storeId: entrada.lojaId,
        ...recorte,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      agrupadoPor: entrada.agruparPor,
      grupos: groups.map((grupo) => ({
        id: grupo.id,
        nome: grupo.name,
        fotos: grupo.total,
        pendentes: grupo.pending,
        semSelo: grupo.sealMissing,
        ultimaCaptura: grupo.lastCapturedAt,
      })),
    };
  },
});

export const aprovarFotosDosPromotores = ferramenta({
  nome: "aprovar_fotos_dos_promotores",
  titulo: "Aprovar ou reprovar fotos dos promotores",
  descricao:
    "Aprova, reprova ou volta para pendente várias fotos da fila dos promotores de uma vez (ids de fotos_para_aprovar). Só foto aprovada entra no book automático, e books já montados e não enviados se atualizam sozinhos. Reprovar pede o motivo. Foto enviada por IA não é aprovada por aqui: a pessoa aprova na tela. Antes, liste ao usuário quais fotos e por quê — principalmente as com alerta — e espere a confirmação.",
  tipo: "idempotente",
  entrada: {
    fotoIds: z.array(z.string().min(1)).min(1).max(500),
    decisao: z.enum(["aprovada", "reprovada", "pendente"]),
    motivo: z
      .string()
      .max(500)
      .optional()
      .describe("Obrigatório para reprovar: o promotor lê este texto."),
  },
  executar: async (entrada, agente) => {
    // O promotor recebe a reprovação: sem motivo ele não sabe o que refazer.
    if (entrada.decisao === "reprovada" && !entrada.motivo?.trim()) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Para reprovar, diga o motivo: o promotor lê este texto.",
      });
    }
    const { count } = await call(
      reviewPromotorPhotosBulk,
      {
        photoIds: entrada.fotoIds,
        status: DECISAO[entrada.decisao],
        note: entrada.motivo ?? null,
      },
      { context: contextoDoAgente(agente) },
    );
    // Id de outra empresa, fora da fila ou foto enviada por IA (aprovação) é
    // ignorado pela procedure. Sem dizer qual foi qual, o agente só vê um
    // número e não sabe o que contar à pessoa.
    const ignoradas = entrada.fotoIds.length - count;
    if (ignoradas === 0) return { alteradas: count, ignoradas: 0 };
    const daIa =
      entrada.decisao === "aprovada"
        ? await prisma.pdvPhoto.findMany({
            where: {
              id: { in: entrada.fotoIds },
              organizationId: agente.organizationId,
              source: "AGENTE_IA",
            },
            select: { id: true },
          })
        : [];
    const motivos: string[] = [];
    if (daIa.length > 0) {
      motivos.push(
        `${daIa.length} foi(ram) enviada(s) por IA: só uma pessoa aprova, na tela de aprovação.`,
      );
    }
    if (ignoradas > daIa.length) {
      motivos.push(
        `${ignoradas - daIa.length} não está(ão) na fila dos promotores desta empresa (id errado, de outra empresa ou foto que não é de promotor).`,
      );
    }
    return {
      alteradas: count,
      ignoradas,
      porQue: motivos,
      fotosDaIa: daIa.map((foto) => foto.id),
      telaDeAprovacao: linkDoNerp("/books?aba=approval"),
    };
  },
});

// Imagem do agente (ver `imagem-do-agente.ts`): agente local sobe por PUT;
// ChatGPT e claude.ai passam link público ou o arquivo da conversa, que o NERP
// baixa com as travas de rede e guarda uma cópia.
export function recusada(erro: unknown): never {
  if (erro instanceof ImagemRecusadaError) {
    throw new ORPCError("BAD_REQUEST", { message: erro.message });
  }
  throw erro;
}

/** As três fontes de uma imagem do agente, para a entrada de uma ferramenta. */
export const FONTE_DA_IMAGEM = {
  imagemUrl: z
    .string()
    .url()
    .optional()
    .describe("Link https público da imagem (site, banco de imagens)."),
  arquivo: z
    .object({
      download_url: z.string().url(),
      file_id: z.string().optional(),
      mime_type: z.string().optional(),
      file_name: z.string().optional(),
    })
    .optional()
    .describe("Arquivo da conversa (ChatGPT). O NERP baixa pelo download_url."),
  chave: z
    .string()
    .min(1)
    .optional()
    .describe("Chave devolvida por pedir_link_de_envio, depois do PUT."),
};

/** Faz o ChatGPT mandar o arquivo da conversa no campo `arquivo`. */
export const META_DO_ARQUIVO = { "openai/fileParams": ["arquivo"] };

interface FonteDaImagem {
  imagemUrl?: string;
  arquivo?: { download_url: string };
  chave?: string;
}

/**
 * Recusa pedido sem fonte ou com mais de uma. Chame antes de qualquer outra
 * consulta: é erro do pedido, não deve custar banco nem download.
 */
export function exigirUmaFonte(fonte: FonteDaImagem): void {
  const fontes = [fonte.imagemUrl, fonte.arquivo, fonte.chave].filter(Boolean);
  if (fontes.length !== 1) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Passe exatamente uma fonte: imagemUrl, arquivo ou chave.",
    });
  }
}

/** Exatamente uma fonte → uma chave do R2 desta empresa. */
export async function chaveDaFonte(
  fonte: FonteDaImagem,
  agente: AgenteAutenticado,
): Promise<string> {
  exigirUmaFonte(fonte);
  return chaveDaImagem({
    organizationId: agente.organizationId,
    chave: fonte.chave,
    link: fonte.imagemUrl ?? fonte.arquivo?.download_url,
  }).catch(recusada);
}

export const pedirLinkDeEnvio = ferramenta({
  nome: "pedir_link_de_envio",
  titulo: "Link para enviar uma imagem",
  descricao:
    "Só para agentes que rodam no computador da pessoa e conseguem fazer um PUT HTTP (Claude Code, Codex, Cursor). Devolve um link assinado (10 minutos): envie o arquivo com PUT e o cabeçalho Content-Type indicado, e depois passe a `chave` para a ferramenta que recebe a imagem (colocar_foto_na_pagina, definir_imagem_do_fornecedor, definir_foto_do_produto, enviar_foto_de_pdv). No ChatGPT ou no claude.ai, NÃO use isto: passe o link ou o arquivo direto nessas ferramentas.",
  tipo: "escrita",
  entrada: {
    tipo: z.enum(TIPOS_DE_IMAGEM).describe("Tipo do arquivo."),
    tamanhoEmBytes: z
      .number()
      .int()
      .min(1)
      .max(15 * 1024 * 1024)
      .describe("Tamanho exato do arquivo; o PUT precisa bater com ele."),
  },
  executar: async (entrada, agente) => {
    const envio = await linkDeEnvio({
      organizationId: agente.organizationId,
      tipo: entrada.tipo,
      tamanhoEmBytes: entrada.tamanhoEmBytes,
    }).catch(recusada);
    return {
      url: envio.url,
      metodo: "PUT",
      cabecalhos: { "Content-Type": entrada.tipo },
      chave: envio.chave,
      expiraEmSegundos: envio.expiraEmSegundos,
      depois:
        "Passe esta chave à ferramenta que recebe a imagem, no campo `chave`.",
    };
  },
});

// Lojas: os ids que Promotores (vínculos) e Lojas e Mapas pedem.
export const listarLojas = ferramenta({
  nome: "listar_lojas",
  titulo: "Listar lojas",
  descricao:
    "Lojas (clientes/PDVs) da empresa: nome, código, cidade, gerente, se está ativa e quantas fotos de PDV tem. Busca por nome ou código. Paginado. Use para achar o id de uma loja.",
  tipo: "leitura",
  entrada: {
    busca: z.string().optional(),
    pagina: z.number().int().min(1).default(1),
    porPagina: z.number().int().min(1).max(100).default(50),
  },
  executar: async (entrada, agente) => {
    const lista = await call(
      listStore,
      {
        search: entrada.busca,
        page: entrada.pagina,
        pageSize: entrada.porPagina,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      total: lista.totalCount,
      pagina: lista.page,
      paginas: lista.totalPages,
      lojas: lista.stores.map((loja) => ({
        id: loja.id,
        nome: loja.name,
        codigo: loja.code,
        cidade: loja.city,
        uf: loja.state,
        gerente: loja.managerName,
        ativa: loja.isActive,
        fotosDePdv: loja.pdvPhotosCount,
      })),
    };
  },
});

// Datas para o agente: ele fala em dia e hora de Fortaleza; o banco guarda o
// instante. Fortaleza não tem horário de verão, então o dia de trabalho é
// UTC−3 o ano todo (o mesmo fuso dos crons do Inngest).
const FUSO = "-03:00";
const DESLOCAMENTO_MS = 3 * 60 * 60 * 1000;

export const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
export const HORA = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24h)");

export function hojeNoFuso(): string {
  return new Date(Date.now() - DESLOCAMENTO_MS).toISOString().slice(0, 10);
}

/** "2026-12-01" + "08:30" (Fortaleza) → instante ISO em UTC. */
export function instanteNoFuso(dia: string, hora: string): string {
  return new Date(
    `${dia}T${hora.length === 5 ? `${hora}:00` : hora}${FUSO}`,
  ).toISOString();
}

/** Instante ISO → dia e hora em Fortaleza, para mostrar à pessoa. */
export function noFuso(instante: string): { dia: string; hora: string } {
  const local = new Date(
    new Date(instante).getTime() - DESLOCAMENTO_MS,
  ).toISOString();
  return { dia: local.slice(0, 10), hora: local.slice(11, 16) };
}
