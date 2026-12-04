import "server-only";
import { call, ORPCError } from "@orpc/server";
import { z } from "zod";
import { bookApprovalInsights } from "@/app/router/book/approval-insights";
import { autoGenerateBook } from "@/app/router/book/auto-generate";
import { autoGeneratePreview } from "@/app/router/book/auto-generate-preview";
import { createBook } from "@/app/router/book/create";
import { bookDashboard } from "@/app/router/book/dashboard";
import { generateBookPdf } from "@/app/router/book/generate";
import { getBook } from "@/app/router/book/get";
import { listBook } from "@/app/router/book/list";
import { moveBooks } from "@/app/router/book/move";
import { reviewBookItem } from "@/app/router/book/review-item";
import { sendBook } from "@/app/router/book/send-book";
import { toggleBookStar } from "@/app/router/book/toggle-star";
import { updateBook } from "@/app/router/book/update";
import { uploadSlotPhoto } from "@/app/router/book/upload-slot-photo";
import { createBookFolder } from "@/app/router/book-folder/create";
import { listBookFolders } from "@/app/router/book-folder/list";
import { listSupplier } from "@/app/router/supplier/list";
import { constructUrl } from "@/hooks/use-construct-url";
import prisma from "@/lib/db";
import {
  aprovarFotosDosPromotores,
  chaveDaFonte,
  exigirUmaFonte,
  DECISAO,
  FONTE_DA_IMAGEM,
  fotosParaAprovar,
  META_DO_ARQUIVO,
  pedirLinkDeEnvio,
  resumoDaAprovacao,
  STATUS_DO_ITEM,
} from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";

// Módulo "Book de PDV": o book reúne as fotos de PDV de uma indústria num
// período (1 página = 1 loja), passa pela aprovação das fotos e vira PDF para
// enviar à indústria. Primeira leva: ler + criar/editar; excluir fica de fora.

/**
 * Quantos espaços de foto a página tem, pelo desenho dela. `null` quando a
 * página não tem desenho próprio (segue o padrão do book).
 */
function espacosDaPagina(layout: unknown): number | null {
  if (!Array.isArray(layout)) return null;
  return layout.filter(
    (elemento) =>
      typeof elemento === "object" &&
      elemento !== null &&
      (elemento as { type?: unknown }).type === "photoSlot",
  ).length;
}

/** Arquivo do PDF para a pessoa baixar — só quando pronto, como na tela. */
function linkDoPdf(status: string, pdfKey: string | null): string | null {
  if (status !== "READY" || !pdfKey) return null;
  return constructUrl(pdfKey) || null;
}

const idDoBook = z.string().min(1).describe("Id do book (veja listar_books).");

const listarBooks = ferramenta({
  nome: "listar_books",
  titulo: "Listar books de PDV",
  descricao:
    "Lista os books da empresa, do mais novo ao mais antigo: nome, período (mês/ano), indústria, status do PDF, pasta, lojas, total de fotos e quantas estão aprovadas/reprovadas, e se já foi enviado. Filtre por texto (nome, indústria ou loja), período, indústria ou pasta.",
  tipo: "leitura",
  entrada: {
    busca: z
      .string()
      .optional()
      .describe("Trecho do nome do book, da indústria ou de uma loja."),
    mes: z.number().int().min(1).max(12).optional(),
    ano: z.number().int().min(2000).max(2100).optional(),
    industria: z.string().optional().describe("Trecho do nome da indústria."),
    pastaId: z
      .string()
      .nullable()
      .optional()
      .describe("Só os books desta pasta; null = fora de qualquer pasta."),
    limite: z.number().int().min(1).max(200).default(50),
  },
  executar: async (entrada, agente) => {
    const { books } = await call(
      listBook,
      {},
      {
        context: contextoDoAgente(agente),
      },
    );
    const contem = (texto: string | null | undefined, trecho: string) =>
      (texto ?? "").toLocaleLowerCase("pt-BR").includes(trecho);
    const busca = entrada.busca?.trim().toLocaleLowerCase("pt-BR");
    const industria = entrada.industria?.trim().toLocaleLowerCase("pt-BR");

    const filtrados = books.filter(
      (book) =>
        (!busca ||
          contem(book.name, busca) ||
          contem(book.supplierName, busca) ||
          book.storeNames.some((loja) => contem(loja, busca))) &&
        (!industria || contem(book.supplierName, industria)) &&
        (entrada.mes === undefined || book.periodMonth === entrada.mes) &&
        (entrada.ano === undefined || book.periodYear === entrada.ano) &&
        (entrada.pastaId === undefined || book.folderId === entrada.pastaId),
    );
    return {
      total: filtrados.length,
      books: filtrados.slice(0, entrada.limite).map((book) => ({
        id: book.id,
        nome: book.name,
        periodo: { mes: book.periodMonth, ano: book.periodYear },
        industria: book.supplierName,
        statusDoPdf: book.status,
        pdfGeradoEm: book.generatedAt,
        pdf: linkDoPdf(book.status, book.pdfKey),
        enviadoEm: book.sentAt,
        pastaId: book.folderId,
        favorito: book.starred,
        lojas: book.storeNames,
        fotos: book.itemsCount,
        aprovadas: book.approvedCount,
        reprovadas: book.rejectedCount,
        link: linkDoNerp(`/books/${book.id}`),
      })),
    };
  },
});

const abrirBook = ferramenta({
  nome: "abrir_book",
  titulo: "Abrir um book",
  descricao:
    "Detalha um book: período, indústria, status do PDF (e se está desatualizado em relação às edições), se foi enviado, e as páginas — cada uma é uma loja, com as fotos (id do item, seção/tipo de mídia, status de aprovação e observação). Diz também se você pode aprovar fotos neste book.",
  tipo: "leitura",
  entrada: { id: idDoBook },
  executar: async ({ id }, agente) => {
    const book = await call(
      getBook,
      { id },
      {
        context: contextoDoAgente(agente),
      },
    );
    return {
      id: book.id,
      nome: book.name,
      periodo: { mes: book.periodMonth, ano: book.periodYear },
      industria: book.supplierName,
      industriaId: book.supplierId,
      statusDoPdf: book.status,
      pdfGeradoEm: book.generatedAt,
      pdf: linkDoPdf(book.status, book.pdfKey),
      pdfDesatualizado: book.pdfDesatualizado,
      enviadoEm: book.sentAt,
      enviadoPor: book.sentByName,
      mostraNumeroDasFotos: book.showPhotoNumbers,
      voceAprovaFotos: book.canApprove,
      paginas: book.pages.map((pagina) => ({
        id: pagina.id,
        ordem: pagina.order,
        extra: pagina.isExtra,
        loja: pagina.storeName,
        gerente: pagina.storeManagerName,
        cidade: pagina.storeCity,
        uf: pagina.storeState,
        espacosDeFoto: espacosDaPagina(pagina.pageLayout),
        fotos: pagina.items.map((item) => ({
          itemId: item.id,
          espaco: item.slotIndex,
          imagem: item.photoKey ? constructUrl(item.photoKey) || null : null,
          status: STATUS_DO_ITEM[item.approvalStatus],
          observacao: item.approvalNote,
          revisadoPor: item.reviewedByName,
          revisadoEm: item.reviewedAt,
          quantidadeDeImagens: item.allPhotos.length,
        })),
      })),
      link: linkDoNerp(`/books/${book.id}`),
    };
  },
});

const painelDosBooks = ferramenta({
  nome: "painel_books",
  titulo: "Painel dos books",
  descricao:
    "Números gerais do módulo: books com todas as fotos aprovadas e com foto ainda por aprovar, books enviados, indústrias atendidas e fotos dos promotores pendentes, aprovadas e reprovadas. (Book com PDF gerado é outra conta: veja painel_das_lojas.)",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const painel = await call(
      bookDashboard,
      {},
      { context: contextoDoAgente(agente) },
    );
    // A tela chama de "completo" o book com páginas e todas as fotos
    // aprovadas — não o que tem PDF. O nome diz isso, para o agente não
    // confundir com os "books com PDF" do painel de lojas.
    return {
      books: {
        comTodasAsFotosAprovadas: painel.booksComplete,
        comFotoPorAprovarOuVazios: painel.booksIncomplete,
        enviados: painel.booksSent,
      },
      industrias: painel.suppliers,
      fotosDosPromotores: {
        pendentes: painel.photosPending,
        aprovadas: painel.photosApproved,
        reprovadas: painel.photosRejected,
      },
      tela: linkDoNerp("/books"),
    };
  },
});

const aprovacaoDasFotos = ferramenta({
  nome: "aprovacao_das_fotos",
  titulo: "Indicadores de aprovação das fotos",
  descricao:
    "Indicadores das fotos de PDV JÁ APROVADAS, no geral ou de uma indústria: quantas há por tipo de mídia, os promotores que mais tiveram foto aprovada e quem não teve nenhuma. Pendentes e reprovadas não entram aqui: para elas, resumo_da_aprovacao ou fotos_para_aprovar.",
  tipo: "leitura",
  entrada: {
    industriaId: z
      .string()
      .optional()
      .describe("Id da indústria (veja listar_industrias)."),
  },
  executar: async ({ industriaId }, agente) => {
    const indicadores = await call(
      bookApprovalInsights,
      { supplierId: industriaId },
      { context: contextoDoAgente(agente) },
    );
    return {
      soFotosAprovadas: true,
      porTipoDeMidia: indicadores.mediaDistribution.map((tipo) => ({
        tipoDeMidia: tipo.name,
        codigo: tipo.code,
        fotos: tipo.count,
      })),
      promotoresComMaisFotos: indicadores.promoterRanking.map((promotor) => ({
        promotor: promotor.name,
        fotos: promotor.count,
      })),
      promotoresSemFotoAprovada: indicadores.promotersWithoutPhotos.names,
      promotoresNoCarimbo: indicadores.promotersWithoutPhotos.total,
    };
  },
});

const listarPastas = ferramenta({
  nome: "listar_pastas_de_books",
  titulo: "Listar pastas de books",
  descricao:
    "As pastas em que os books estão organizados (lista achatada: cada pasta traz o id da pasta-mãe, null na raiz).",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const { folders } = await call(
      listBookFolders,
      {},
      {
        context: contextoDoAgente(agente),
      },
    );
    return {
      pastas: folders.map((pasta) => ({
        id: pasta.id,
        nome: pasta.name,
        pastaMaeId: pasta.parentId,
        cor: pasta.color,
      })),
    };
  },
});

const listarIndustrias = ferramenta({
  nome: "listar_industrias",
  titulo: "Listar indústrias",
  descricao:
    "Indústrias (fornecedores) cadastradas, para escolher a do book: id, nome e nome fantasia. Filtre por trecho do nome.",
  tipo: "leitura",
  entrada: {
    busca: z.string().optional(),
    pagina: z.number().int().min(1).default(1),
  },
  executar: async ({ busca, pagina }, agente) => {
    const resultado = await call(
      listSupplier,
      { search: busca, page: pagina, pageSize: 50 },
      { context: contextoDoAgente(agente) },
    );
    return {
      industrias: resultado.suppliers.map((industria) => ({
        id: industria.id,
        nome: industria.name,
        nomeFantasia: industria.tradeName,
        ativa: industria.isActive,
      })),
      pagina: resultado.page,
      totalDePaginas: resultado.totalPages,
    };
  },
});

const criarBook = ferramenta({
  nome: "criar_book",
  titulo: "Criar book",
  descricao:
    "Cria um book vazio para um período (e, de preferência, uma indústria). As fotos entram pela tela do book. Confirme nome, período e indústria com o usuário antes.",
  tipo: "escrita",
  entrada: {
    nome: z
      .string()
      .min(1)
      .describe("Nome do book, ex.: 'Nestlé — Maio/2026'."),
    mes: z.number().int().min(1).max(12),
    ano: z.number().int().min(2000).max(2100),
    industriaId: z
      .string()
      .optional()
      .describe("Id da indústria (veja listar_industrias)."),
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      createBook,
      {
        name: entrada.nome,
        periodMonth: entrada.mes,
        periodYear: entrada.ano,
        supplierId: entrada.industriaId,
      },
      { context: contextoDoAgente(agente) },
    );
    return { id, link: linkDoNerp(`/books/${id}`) };
  },
});

// "Gerar automático" da tela, em dois passos como o assistente: planejar (não
// grava) e gerar. A montagem — fotos aprovadas por loja e orientação, páginas
// no padrão da indústria, capa e final — é a MESMA procedure do botão.
const periodoDoAutomatico = {
  industriaId: z
    .string()
    .min(1)
    .describe("Id da indústria do book (veja listar_industrias)."),
  industriaDasFotosId: z
    .string()
    .optional()
    .describe(
      "Só quando as fotos foram lançadas em OUTRA indústria (ex.: a distribuidora). Omita no caso comum.",
    ),
  mes: z.number().int().min(1).max(12),
  ano: z.number().int().min(2000).max(2100),
};

const planejarBookAutomatico = ferramenta({
  nome: "planejar_book_automatico",
  titulo: "Planejar book automático",
  descricao:
    "Primeiro passo do 'Gerar automático': para uma indústria e um mês, diz quantas fotos APROVADAS há, por loja (horizontais e verticais), quantas páginas sairão e se falta algum padrão de página da indústria (capa, página final ou um tamanho de foto). Não grava nada. Use sempre antes de gerar_book_automatico e mostre o plano ao usuário.",
  tipo: "leitura",
  entrada: periodoDoAutomatico,
  executar: async (entrada, agente) => {
    const plano = await call(
      autoGeneratePreview,
      {
        supplierId: entrada.industriaId,
        photoSupplierId: entrada.industriaDasFotosId,
        periodMonth: entrada.mes,
        periodYear: entrada.ano,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      industria: plano.supplierName,
      periodo: { mes: plano.periodMonth, ano: plano.periodYear },
      lojas: plano.totalStores,
      fotosAprovadas: plano.totalPhotos,
      paginas: plano.totalPages,
      podeGerar: plano.isComplete && plano.totalPhotos > 0,
      padroesFaltando: plano.missingRequired,
      ...(plano.missingRequired.length > 0
        ? { configurarPadroes: linkDoNerp("/padroes") }
        : {}),
      porLoja: plano.stores.map((loja) => ({
        lojaId: loja.storeId,
        loja: loja.storeName,
        cidade: loja.city,
        uf: loja.state,
        fotos: loja.photosCount,
        horizontais: loja.landscapeCount,
        verticais: loja.portraitCount,
        paginas: loja.pagesPlanned.length,
      })),
    };
  },
});

const gerarBookAutomatico = ferramenta({
  nome: "gerar_book_automatico",
  titulo: "Gerar book automático",
  descricao:
    "Monta um book completo, igual ao botão 'Gerar automático': uma página por loja e orientação (até 2 fotos horizontais ou 4 verticais por página), no padrão da indústria, com capa e página final. Usa só fotos aprovadas do mês. Falha se faltar padrão — rode planejar_book_automatico antes, mostre o plano e espere a confirmação do usuário. Depois, ofereça gerar_pdf_do_book.",
  tipo: "escrita",
  entrada: {
    nome: z
      .string()
      .min(1)
      .describe("Nome do book, ex.: 'Nestlé — Maio/2026'."),
    ...periodoDoAutomatico,
    lojaIds: z
      .array(z.string().min(1))
      .optional()
      .describe(
        "Só estas lojas (lojaId do plano). Omita para todas as lojas com foto aprovada.",
      ),
  },
  executar: async (entrada, agente) => {
    const gerado = await call(
      autoGenerateBook,
      {
        name: entrada.nome,
        supplierId: entrada.industriaId,
        photoSupplierId: entrada.industriaDasFotosId,
        periodMonth: entrada.mes,
        periodYear: entrada.ano,
        storeIds: entrada.lojaIds,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      id: gerado.bookId,
      lojas: gerado.storesCount,
      paginas: gerado.pagesCount,
      fotos: gerado.photosCount,
      link: linkDoNerp(`/books/${gerado.bookId}`),
    };
  },
});

const editarBook = ferramenta({
  nome: "editar_book",
  titulo: "Editar dados do book",
  descricao:
    "Altera nome, período, indústria ou se o PDF numera as fotos. Só os campos enviados mudam. Depois de editar, o PDF fica desatualizado até gerar de novo.",
  tipo: "idempotente",
  entrada: {
    id: idDoBook,
    nome: z.string().min(1).optional(),
    mes: z.number().int().min(1).max(12).optional(),
    ano: z.number().int().min(2000).max(2100).optional(),
    industriaId: z.string().optional(),
    mostrarNumeroDasFotos: z.boolean().optional(),
  },
  executar: async (entrada, agente) => {
    await call(
      updateBook,
      {
        id: entrada.id,
        name: entrada.nome,
        periodMonth: entrada.mes,
        periodYear: entrada.ano,
        supplierId: entrada.industriaId,
        showPhotoNumbers: entrada.mostrarNumeroDasFotos,
      },
      { context: contextoDoAgente(agente) },
    );
    return { id: entrada.id, link: linkDoNerp(`/books/${entrada.id}`) };
  },
});

const revisarFoto = ferramenta({
  nome: "revisar_foto",
  titulo: "Aprovar ou reprovar uma foto",
  descricao:
    "Muda o status de aprovação de uma foto do book (itemId em abrir_book): aprovada, reprovada (diga o motivo na observação) ou de volta a pendente. Exige a permissão de aprovar books. Mostre ao usuário o que vai mudar e peça confirmação.",
  tipo: "idempotente",
  entrada: {
    itemId: z.string().min(1),
    status: z.enum(["aprovada", "reprovada", "pendente"]),
    observacao: z
      .string()
      .max(500)
      .optional()
      .describe("Motivo, principalmente ao reprovar."),
  },
  executar: async ({ itemId, status, observacao }, agente) => {
    await call(
      reviewBookItem,
      { itemId, status: DECISAO[status], note: observacao ?? null },
      { context: contextoDoAgente(agente) },
    );
    return { itemId, status };
  },
});

const gerarPdf = ferramenta({
  nome: "gerar_pdf_do_book",
  titulo: "Gerar o PDF do book",
  descricao:
    "Gera (ou regera) o PDF do book. Normalmente roda em segundo plano: a resposta vem como GENERATING; consulte abrir_book depois para ver quando ficar READY.",
  tipo: "idempotente",
  entrada: { id: idDoBook },
  executar: async ({ id }, agente) => {
    const resultado = await call(
      generateBookPdf,
      { id },
      {
        context: contextoDoAgente(agente),
      },
    );
    return { id, ...resultado, link: linkDoNerp(`/books/${id}`) };
  },
});

const marcarEnviado = ferramenta({
  nome: "marcar_book_enviado",
  titulo: "Marcar book como enviado",
  descricao:
    "Registra que o book foi enviado à indústria (ou desfaz, com desfazer=true). Não envia nada por e-mail: só marca. Confirme com o usuário.",
  tipo: "idempotente",
  entrada: {
    id: idDoBook,
    desfazer: z.boolean().default(false),
  },
  executar: async ({ id, desfazer }, agente) =>
    call(
      sendBook,
      { id, undo: desfazer },
      { context: contextoDoAgente(agente) },
    ),
});

const moverBooks = ferramenta({
  nome: "mover_books",
  titulo: "Mover books para uma pasta",
  descricao:
    "Move um ou mais books para uma pasta (pastaId de listar_pastas_de_books) ou para a raiz (pastaId null).",
  tipo: "idempotente",
  entrada: {
    bookIds: z.array(z.string().min(1)).min(1).max(200),
    pastaId: z.string().nullable(),
  },
  executar: async ({ bookIds, pastaId }, agente) => {
    const { moved } = await call(
      moveBooks,
      { bookIds, folderId: pastaId },
      { context: contextoDoAgente(agente) },
    );
    return { movidos: moved.length };
  },
});

const criarPasta = ferramenta({
  nome: "criar_pasta_de_books",
  titulo: "Criar pasta de books",
  descricao:
    "Cria uma pasta para organizar books, na raiz ou dentro de outra pasta.",
  tipo: "escrita",
  entrada: {
    nome: z.string().min(1),
    pastaMaeId: z.string().nullable().default(null),
  },
  executar: async ({ nome, pastaMaeId }, agente) =>
    call(
      createBookFolder,
      { name: nome, parentId: pastaMaeId },
      { context: contextoDoAgente(agente) },
    ),
});

const favoritarBook = ferramenta({
  nome: "favoritar_book",
  titulo: "Favoritar book",
  descricao: "Marca ou desmarca a estrela do book (é só sua, não da equipe).",
  tipo: "idempotente",
  entrada: { id: idDoBook, favorito: z.boolean() },
  executar: async ({ id, favorito }, agente) => {
    await call(
      toggleBookStar,
      { bookId: id, starred: favorito },
      { context: contextoDoAgente(agente) },
    );
    return { id, favorito };
  },
});

const colocarFotoNaPagina = ferramenta({
  nome: "colocar_foto_na_pagina",
  titulo: "Colocar uma imagem numa página do book",
  descricao:
    "Põe uma imagem (enviada pelo usuário ou gerada por você) num espaço de foto de uma página do book, trocando a que estiver lá. Passe UMA fonte: `imagemUrl` (link https público, de um site ou banco de imagens), `arquivo` (a imagem desta conversa, no ChatGPT) ou `chave` (de pedir_link_de_envio). Link de fora é baixado e guardado pelo NERP: JPG, PNG ou WebP, até 15 MB. Os espaços da página e o que ocupa cada um vêm em abrir_book (espacosDeFoto, fotos[].espaco). A página deixa de ser remontada sozinha pelo automático. Mostre ao usuário qual página e espaço vai mudar e espere a confirmação.",
  tipo: "escrita",
  entrada: {
    paginaId: z.string().min(1).describe("Id da página (abrir_book)."),
    espaco: z
      .number()
      .int()
      .min(0)
      .max(3)
      .describe("Espaço de foto da página, a partir de 0."),
    ...FONTE_DA_IMAGEM,
  },
  meta: META_DO_ARQUIVO,
  executar: async (entrada, agente) => {
    exigirUmaFonte(entrada);
    // A página é conferida ANTES de baixar: id errado ou de outra empresa
    // não deve custar download nem cota.
    const pagina = await prisma.bookPage.findFirst({
      where: {
        id: entrada.paginaId,
        book: { organizationId: agente.organizationId },
      },
      select: { id: true },
    });
    if (!pagina) {
      throw new ORPCError("NOT_FOUND", { message: "Página não encontrada" });
    }
    const chave = await chaveDaFonte(entrada, agente);
    const { itemId } = await call(
      uploadSlotPhoto,
      {
        bookPageId: entrada.paginaId,
        slotIndex: entrada.espaco,
        photoKey: chave,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      itemId,
      paginaId: entrada.paginaId,
      espaco: entrada.espaco,
      imagem: constructUrl(chave) || null,
      depois: "O PDF ficou desatualizado: ofereça gerar_pdf_do_book.",
    };
  },
});

export const MODULO_BOOKS: ModuloDoMcp = {
  id: "books",
  pagina: "books",
  instrucoes: `Módulo "Book de PDV": o book junta as fotos de PDV de uma indústria num período (mês/ano); cada página é uma loja. As fotos passam por aprovação (aprovada/reprovada/pendente) e o book vira um PDF que se envia à indústria.
- Para achar um book, use listar_books (filtros de texto, período, indústria, pasta); para ver páginas e fotos, abrir_book.
- Para MONTAR um book completo (o "Gerar automático" da tela): listar_industrias → planejar_book_automatico (mostre lojas, fotos, páginas e o que falta) → confirmação → gerar_book_automatico → gerar_pdf_do_book. criar_book só cria um book vazio; prefira o automático quando a pessoa quer o book do mês.
- Imagem para uma página (enviada pelo usuário ou gerada por você): colocar_foto_na_pagina. No ChatGPT e no claude.ai passe o link https ou o arquivo da conversa; só agentes locais usam pedir_link_de_envio + PUT.
- Antes de planejar, veja em fotos_para_aprovar se há fotos pendentes da indústria no mês: só as aprovadas entram. Aprovar fotos é decisão da pessoa; aponte as que têm alerta (sem selo, fora da loja, reuso).
- O automático usa só fotos de PDV APROVADAS do mês. Se faltar padrão de página da indústria, ele não gera: diga quais faltam e mande o link de Padrões (criar padrão é na tela).
- Antes de gerar_book_automatico, criar_book, editar_book, revisar_foto ou marcar_book_enviado: mostre o que vai mudar e espere o usuário confirmar.
- Reprovar uma foto pede o motivo na observação.
- Depois de mudanças, o PDF fica desatualizado: ofereça gerar_pdf_do_book. Ele roda em segundo plano: confira depois com abrir_book; quando o status for READY, o campo "pdf" traz o arquivo para entregar à pessoa.
- Não é possível excluir books, páginas ou fotos por aqui: oriente o usuário a fazer pela tela (link no resultado).`,
  ferramentas: [
    listarBooks,
    abrirBook,
    painelDosBooks,
    aprovacaoDasFotos,
    listarPastas,
    listarIndustrias,
    fotosParaAprovar,
    resumoDaAprovacao,
    aprovarFotosDosPromotores,
    planejarBookAutomatico,
    gerarBookAutomatico,
    criarBook,
    editarBook,
    colocarFotoNaPagina,
    pedirLinkDeEnvio,
    revisarFoto,
    gerarPdf,
    marcarEnviado,
    moverBooks,
    criarPasta,
    favoritarBook,
  ],
};
