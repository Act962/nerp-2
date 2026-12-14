import "server-only";
import { call } from "@orpc/server";
import { z } from "zod";
import { createPriceList } from "@/app/router/precos/create";
import { deleteCategoryDiscount } from "@/app/router/precos/delete-category-discount";
import { deleteProductPrice } from "@/app/router/precos/delete-product-price";
import { listPriceLists } from "@/app/router/precos/list";
import { listCategoryDiscounts } from "@/app/router/precos/list-category-discounts";
import { listProductPrices } from "@/app/router/precos/list-product-prices";
import { resolveManyPricesProcedure } from "@/app/router/precos/resolve-many";
import { setCategoryDiscount } from "@/app/router/precos/set-category-discount";
import { setProductPrice } from "@/app/router/precos/set-product-price";
import { updatePriceList } from "@/app/router/precos/update";
import { PaymentMethod } from "@/generated/prisma/enums";
import { DIA, instanteNoFuso, noFuso } from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";
import { idDoProduto, listarCategorias, listarProdutos } from "./produtos";

// Módulo "Tabelas de preço": tabelas (atacado, cartão, cliente especial...),
// o preço de cada produto numa tabela (fixo ou % de desconto, por quantidade
// mínima) e o desconto por categoria com vigência. Excluir TABELA fica na
// tela (solta clientes e vendas ligados a ela); tirar uma regra de dentro da
// tabela é edição comum e o agente faz.

const FORMA = {
  dinheiro: PaymentMethod.DINHEIRO,
  pix: PaymentMethod.PIX,
  debito: PaymentMethod.DEBITO,
  credito: PaymentMethod.CREDITO,
  boleto: PaymentMethod.BOLETO,
  transferencia: PaymentMethod.TRANSFERENCIA,
  outros: PaymentMethod.OUTROS,
} as const;
type Forma = keyof typeof FORMA;
const FORMAS = Object.keys(FORMA) as [Forma, ...Forma[]];
const formaLida = (metodo: PaymentMethod) => metodo.toLowerCase();

const idDaTabela = z
  .string()
  .min(1)
  .describe("Id da tabela de preço (veja listar_tabelas_de_preco).");

const formasDePagamento = z
  .array(z.enum(FORMAS))
  .optional()
  .describe(
    "Formas de pagamento que aplicam esta tabela no PDV. Uma forma só vale para UMA tabela: colocá-la aqui a tira de outra.",
  );

const listarTabelasDePreco = ferramenta({
  nome: "listar_tabelas_de_preco",
  titulo: "Listar tabelas de preço",
  descricao:
    "As tabelas de preço da empresa: nome, se é a padrão, se está ativa, as formas de pagamento que a aplicam no PDV e quantos preços de produto tem.",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const tabelas = await call(listPriceLists, undefined, {
      context: contextoDoAgente(agente),
    });
    return {
      tabelas: tabelas.map((tabela) => ({
        id: tabela.id,
        nome: tabela.name,
        descricao: tabela.description,
        padrao: tabela.isDefault,
        ativa: tabela.isActive,
        formasDePagamento: tabela.paymentMethods.map(formaLida),
        precosDeProduto: tabela.productPriceCount,
      })),
      tela: linkDoNerp("/precos"),
    };
  },
});

const criarTabelaDePreco = ferramenta({
  nome: "criar_tabela_de_preco",
  titulo: "Criar tabela de preço",
  descricao:
    "Cria uma tabela de preço. `padrao: true` a torna a padrão da empresa (tira a marca da anterior). Mostre e espere a confirmação.",
  tipo: "escrita",
  entrada: {
    nome: z.string().min(1),
    descricao: z.string().optional(),
    padrao: z.boolean().optional(),
    ativa: z.boolean().optional(),
    formasDePagamento,
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      createPriceList,
      {
        name: entrada.nome,
        description: entrada.descricao,
        isDefault: entrada.padrao,
        isActive: entrada.ativa,
        paymentMethods: entrada.formasDePagamento?.map((forma) => FORMA[forma]),
      },
      { context: contextoDoAgente(agente) },
    );
    return { id };
  },
});

const editarTabelaDePreco = ferramenta({
  nome: "editar_tabela_de_preco",
  titulo: "Editar tabela de preço",
  descricao:
    "Altera nome, descrição, se é a padrão, se está ativa ou as formas de pagamento de uma tabela. Só os campos enviados mudam; `formasDePagamento` substitui a lista. Para deixar de ser padrão, marque outra como padrão.",
  tipo: "idempotente",
  entrada: {
    id: idDaTabela,
    nome: z.string().min(1).optional(),
    descricao: z.string().nullable().optional(),
    padrao: z.boolean().optional(),
    ativa: z.boolean().optional(),
    formasDePagamento,
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      updatePriceList,
      {
        id: entrada.id,
        name: entrada.nome,
        description: entrada.descricao,
        isDefault: entrada.padrao,
        isActive: entrada.ativa,
        paymentMethods: entrada.formasDePagamento?.map((forma) => FORMA[forma]),
      },
      { context: contextoDoAgente(agente) },
    );
    return { id };
  },
});

const precosDaTabela = ferramenta({
  nome: "precos_da_tabela",
  titulo: "Preços de produto nas tabelas",
  descricao:
    "Os preços especiais por produto: numa tabela (`tabelaId`), de um produto em todas as tabelas (`produtoId`), ou os dois. Cada regra é preço fixo ou % de desconto sobre o preço de venda, a partir de uma quantidade mínima.",
  tipo: "leitura",
  entrada: {
    tabelaId: idDaTabela.optional(),
    produtoId: idDoProduto.optional(),
  },
  executar: async (entrada, agente) => {
    const regras = await call(
      listProductPrices,
      { priceListId: entrada.tabelaId, productId: entrada.produtoId },
      { context: contextoDoAgente(agente) },
    );
    return {
      regras: regras.map((regra) => ({
        id: regra.id,
        tabela: { id: regra.priceListId, nome: regra.priceListName },
        produto: { id: regra.productId, nome: regra.productName },
        precoDeVenda: regra.productSalePrice,
        aPartirDe: regra.minQuantity,
        ...(regra.pricingMode === "FIXED"
          ? { precoFixo: regra.unitPrice }
          : { descontoPercentual: regra.percentDiscount }),
      })),
    };
  },
});

const definirPrecoNaTabela = ferramenta({
  nome: "definir_preco_na_tabela",
  titulo: "Definir preço de produto na tabela",
  descricao:
    "Grava o preço de um produto numa tabela, a partir de uma quantidade mínima (1 = sempre; 12 = atacado a partir de 12 un.). Passe `precoFixo` OU `descontoPercentual`. Se já houver regra para a mesma tabela, produto e quantidade, ela é substituída.",
  tipo: "idempotente",
  entrada: {
    tabelaId: idDaTabela,
    produtoId: idDoProduto,
    aPartirDe: z.number().int().min(1).default(1),
    precoFixo: z.number().positive().optional(),
    descontoPercentual: z.number().gt(0).max(100).optional(),
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      setProductPrice,
      {
        priceListId: entrada.tabelaId,
        productId: entrada.produtoId,
        minQuantity: entrada.aPartirDe,
        unitPrice: entrada.precoFixo,
        percentDiscount: entrada.descontoPercentual,
      },
      { context: contextoDoAgente(agente) },
    );
    return { id };
  },
});

const removerPrecoDaTabela = ferramenta({
  nome: "remover_preco_da_tabela",
  titulo: "Tirar preço de produto da tabela",
  descricao:
    "Apaga uma regra de preço de produto (o `id` de precos_da_tabela). O produto volta ao preço normal nessa tabela. Confirme antes.",
  tipo: "idempotente",
  entrada: { id: z.string().min(1).describe("Id da regra.") },
  executar: async ({ id }, agente) => {
    await call(
      deleteProductPrice,
      { id },
      { context: contextoDoAgente(agente) },
    );
    return { removida: id };
  },
});

const descontosPorCategoria = ferramenta({
  nome: "descontos_por_categoria",
  titulo: "Descontos por categoria",
  descricao:
    "Os descontos percentuais por categoria de uma tabela, com a vigência (dias no fuso da empresa).",
  tipo: "leitura",
  entrada: { tabelaId: idDaTabela },
  executar: async ({ tabelaId }, agente) => {
    const { discounts } = await call(
      listCategoryDiscounts,
      { priceListId: tabelaId },
      { context: contextoDoAgente(agente) },
    );
    return {
      descontos: discounts.map((desconto) => ({
        id: desconto.id,
        categoria: { id: desconto.categoryId, nome: desconto.categoryName },
        percentual: desconto.percentDiscount,
        de: desconto.startsAt ? noFuso(desconto.startsAt).dia : null,
        ate: noFuso(desconto.endsAt).dia,
        ativo: desconto.isActive,
      })),
    };
  },
});

const definirDescontoDaCategoria = ferramenta({
  nome: "definir_desconto_da_categoria",
  titulo: "Desconto por categoria",
  descricao:
    "Dá um desconto percentual a uma categoria inteira numa tabela, com data de fim obrigatória (dias AAAA-MM-DD, fuso da empresa; vale até o fim do dia). Uma regra por tabela e categoria: chamar de novo substitui.",
  tipo: "idempotente",
  entrada: {
    tabelaId: idDaTabela,
    categoriaId: z.string().min(1).describe("Id da categoria."),
    percentual: z.number().gt(0).max(100),
    de: DIA.optional().describe("Vazio = a partir de agora."),
    ate: DIA,
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      setCategoryDiscount,
      {
        priceListId: entrada.tabelaId,
        categoryId: entrada.categoriaId,
        percentDiscount: entrada.percentual,
        startsAt: entrada.de ? instanteNoFuso(entrada.de, "00:00") : null,
        endsAt: instanteNoFuso(entrada.ate, "23:59:59.999"),
      },
      { context: contextoDoAgente(agente) },
    );
    return { id };
  },
});

const removerDescontoDaCategoria = ferramenta({
  nome: "remover_desconto_da_categoria",
  titulo: "Tirar desconto da categoria",
  descricao:
    "Apaga um desconto por categoria (o `id` de descontos_por_categoria). Confirme antes.",
  tipo: "idempotente",
  entrada: { id: z.string().min(1).describe("Id do desconto.") },
  executar: async ({ id }, agente) => {
    await call(
      deleteCategoryDiscount,
      { id },
      { context: contextoDoAgente(agente) },
    );
    return { removido: id };
  },
});

const simularPreco = ferramenta({
  nome: "simular_preco",
  titulo: "Simular preço no PDV",
  descricao:
    "Calcula o preço que o PDV cobraria agora, com a mesma regra da venda: tabela (a do cliente, a informada ou a da forma de pagamento), faixa por quantidade, desconto do produto e da categoria. Diz de onde veio cada preço.",
  tipo: "leitura",
  entrada: {
    itens: z
      .array(
        z.object({
          produtoId: idDoProduto,
          quantidade: z.number().positive().default(1),
        }),
      )
      .min(1)
      .max(50),
    tabelaId: idDaTabela.optional(),
    clienteId: z.string().optional(),
    formaDePagamento: z.enum(FORMAS).optional(),
  },
  executar: async (entrada, agente) => {
    const resultado = await call(
      resolveManyPricesProcedure,
      {
        items: entrada.itens.map((item) => ({
          productId: item.produtoId,
          quantity: item.quantidade,
        })),
        priceListId: entrada.tabelaId,
        customerId: entrada.clienteId,
        paymentMethod: entrada.formaDePagamento
          ? FORMA[entrada.formaDePagamento]
          : undefined,
      },
      { context: contextoDoAgente(agente) },
    );
    const ORIGEM = {
      "tier-fixed": "preço fixo da tabela",
      "tier-percent": "desconto da tabela",
      "product-discount": "desconto do produto",
      "category-discount": "desconto da categoria",
      "list-discount": "desconto da tabela inteira",
      product: "preço de venda",
    } as const;
    return {
      tabelaId: resultado.priceListId,
      itens: resultado.lines.map((linha) => ({
        produtoId: linha.productId,
        quantidade: linha.quantity,
        precoUnitario: linha.unitPrice,
        descontoAplicado: linha.appliedDiscountPercent,
        origem: ORIGEM[linha.resolvedFrom],
      })),
    };
  },
});

export const MODULO_PRECOS: ModuloDoMcp = {
  id: "precos",
  pagina: "precos",
  instrucoes: `Módulo "Tabelas de preço": tabelas, preço por produto em cada tabela e desconto por categoria.
- listar_tabelas_de_preco; regras em precos_da_tabela e descontos_por_categoria.
- definir_preco_na_tabela: preço fixo OU % de desconto, a partir de uma quantidade (atacado). definir_desconto_da_categoria sempre tem data de fim.
- simular_preco mostra o que o PDV cobraria, com a origem do preço: use para conferir depois de mudar.
- Antes de gravar ou remover: mostre o que vai mudar e espere a confirmação. Excluir uma tabela inteira não é feito por aqui: mande o link da tela.`,
  ferramentas: [
    listarTabelasDePreco,
    criarTabelaDePreco,
    editarTabelaDePreco,
    precosDaTabela,
    definirPrecoNaTabela,
    removerPrecoDaTabela,
    descontosPorCategoria,
    definirDescontoDaCategoria,
    removerDescontoDaCategoria,
    simularPreco,
    listarProdutos,
    listarCategorias,
  ],
};
