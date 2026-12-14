import "server-only";
import { createHash } from "node:crypto";
import { call, ORPCError } from "@orpc/server";
import { z } from "zod";
import { createCategory } from "@/app/router/category/create";
import { listAllCategories } from "@/app/router/category/list-all";
import { updateCategory } from "@/app/router/category/update";
import { bulkAdjustProductPrice } from "@/app/router/products/bulk-adjust-price";
import { bulkUpdateProducts } from "@/app/router/products/bulk-update";
import { createProduct } from "@/app/router/products/create";
import { findProductByCode } from "@/app/router/products/find-by-code";
import { productGapsSummary } from "@/app/router/products/gaps-summary";
import { getProduct } from "@/app/router/products/get";
import { listProducts } from "@/app/router/products/list";
import { setProductThumbnail } from "@/app/router/products/set-thumbnail";
import { updateProduct } from "@/app/router/products/update";
import { whereDaSelecao } from "@/features/products/server/selecao-em-massa";
import { Prisma } from "@/generated/prisma/client";
import { ProductUnit } from "@/generated/prisma/enums";
import { constructUrl } from "@/hooks/use-construct-url";
import prisma from "@/lib/db";
import type { AgenteAutenticado } from "../autenticar";
import {
  chaveDaFonte,
  DIA,
  exigirUmaFonte,
  FONTE_DA_IMAGEM,
  instanteNoFuso,
  META_DO_ARQUIVO,
  noFuso,
  pedirLinkDeEnvio,
} from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";

// Módulo "Produtos": o cadastro de produtos (preço, promoção, foto, categoria,
// fiscal) e a árvore de categorias. Ler, criar e editar; excluir fica na tela
// (o produto carrega vendas, estoque e catálogos). Desativar é o caminho do
// agente: some do PDV e do catálogo e o histórico fica.

const UNIDADES = Object.values(ProductUnit) as [ProductUnit, ...ProductUnit[]];

const LACUNA = {
  sem_categoria: "category",
  sem_estoque: "stock",
  sem_preco: "price",
  sem_sku: "sku",
  sem_codigo_de_barras: "barcode",
  sem_imagem: "image",
} as const;

const ORDEM = {
  nome: "name-asc",
  nome_desc: "name-desc",
  menor_preco: "price-asc",
  maior_preco: "price-desc",
  mais_recentes: "recent",
  maior_estoque: "stock-desc",
  menor_estoque: "stock-asc",
} as const;

export const idDoProduto = z
  .string()
  .min(1)
  .describe(
    "Id do produto (veja listar_produtos ou achar_produto_por_codigo).",
  );

function imagem(chave: string | null | undefined): string | null {
  return chave ? constructUrl(chave) || null : null;
}

async function exigirCategoria(
  categoriaId: string | null | undefined,
  agente: AgenteAutenticado,
): Promise<void> {
  if (!categoriaId) return;
  const categoria = await prisma.category.findFirst({
    where: { id: categoriaId, organizationId: agente.organizationId },
    select: { id: true },
  });
  if (!categoria) {
    throw new ORPCError("NOT_FOUND", {
      message: "Categoria não encontrada (veja listar_categorias).",
    });
  }
}

// `products.create`/`update` gravam o fornecedor sem conferir a empresa; o
// agente confere antes, para não ligar produto a fornecedor de outra org.
async function exigirFornecedor(
  fornecedorId: string | null | undefined,
  agente: AgenteAutenticado,
): Promise<void> {
  if (!fornecedorId) return;
  const fornecedor = await prisma.supplier.findFirst({
    where: { id: fornecedorId, organizationId: agente.organizationId },
    select: { id: true },
  });
  if (!fornecedor) {
    throw new ORPCError("NOT_FOUND", {
      message: "Fornecedor não encontrado (veja listar_fornecedores).",
    });
  }
}

const FISCAL = z
  .object({
    ncm: z.string().optional(),
    cest: z.string().optional(),
    cfop: z.string().optional(),
    origem: z.string().optional().describe("Origem da mercadoria (0 a 8)."),
    cstIcms: z.string().optional(),
    cstPis: z.string().optional(),
    cstCofins: z.string().optional(),
    aliqIcms: z.number().min(0).max(100).optional(),
    aliqPis: z.number().min(0).max(100).optional(),
    aliqCofins: z.number().min(0).max(100).optional(),
    cClassTrib: z.string().optional(),
  })
  .optional()
  .describe("Cadastro fiscal (NFC-e/NF-e). Só os campos enviados mudam.");

const dadosDoProduto = {
  descricao: z.string().optional(),
  categoriaId: z.string().optional().describe("Id da categoria."),
  fornecedorId: z.string().optional().describe("Id do fornecedor (indústria)."),
  sku: z.string().optional().describe("Código interno."),
  codigoDeBarras: z.string().optional().describe("EAN/GTIN."),
  unidade: z.enum(UNIDADES).optional(),
  precoDeCusto: z.number().min(0).optional(),
  precoDeVenda: z.number().min(0).optional(),
  precoPromocional: z
    .number()
    .min(0)
    .optional()
    .describe("Preço de oferta fixo, no lugar do preço de venda."),
  estoqueMinimo: z.number().min(0).optional(),
  estoqueMaximo: z.number().min(0).optional(),
  controlaEstoque: z.boolean().optional(),
  destaque: z.boolean().optional(),
  ativo: z.boolean().optional(),
  fiscal: FISCAL,
};

export const listarProdutos = ferramenta({
  nome: "listar_produtos",
  titulo: "Listar produtos",
  descricao:
    "Lista os produtos da empresa: nome, SKU, código de barras, categoria, preço de venda, promocional e custo, estoque atual e mínimo, unidade, se está ativo e se tem foto. Busca por nome, SKU ou código de barras; filtra por categoria (slug, veja listar_categorias), só ativos, com promoção ou por lacuna de cadastro (ex.: sem_imagem). Paginado por cursor: passe `proximaPagina` para continuar.",
  tipo: "leitura",
  entrada: {
    busca: z.string().optional(),
    categorias: z
      .array(z.string())
      .optional()
      .describe("Slugs de categoria (listar_categorias)."),
    faltando: z
      .enum(Object.keys(LACUNA) as [keyof typeof LACUNA])
      .optional()
      .describe("Só os produtos com esta lacuna de cadastro."),
    soAtivos: z.boolean().optional(),
    comPromocao: z.boolean().optional(),
    precoMinimo: z.number().min(0).optional(),
    precoMaximo: z.number().min(0).optional(),
    ordem: z.enum(Object.keys(ORDEM) as [keyof typeof ORDEM]).default("nome"),
    porPagina: z.number().int().min(1).max(100).default(50),
    proximaPagina: z.string().optional(),
  },
  executar: async (entrada, agente) => {
    const lista = await call(
      listProducts,
      {
        search: entrada.busca,
        category: entrada.categorias,
        missing: entrada.faltando ? LACUNA[entrada.faltando] : undefined,
        filters: {
          onlyActive: entrada.soAtivos,
          withPromotion: entrada.comPromocao,
          minPrice: entrada.precoMinimo,
          maxPrice: entrada.precoMaximo,
        },
        sort: ORDEM[entrada.ordem],
        limit: entrada.porPagina,
        cursor: entrada.proximaPagina,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      total: lista.totalCount,
      proximaPagina: lista.nextCursor,
      produtos: lista.products.map((produto) => ({
        id: produto.id,
        nome: produto.name,
        sku: produto.sku || null,
        codigoDeBarras: produto.barcode || null,
        categoria: produto.category || null,
        precoDeVenda: produto.salePrice,
        precoPromocional: produto.promotionalPrice,
        precoDeCusto: produto.costPrice,
        estoque: produto.currentStock,
        estoqueMinimo: produto.minStock,
        unidade: produto.unit,
        controlaEstoque: produto.trackStock,
        ativo: produto.isActive,
        temFoto: Boolean(produto.image),
      })),
      tela: linkDoNerp("/produtos"),
    };
  },
});

export const acharProdutoPorCodigo = ferramenta({
  nome: "achar_produto_por_codigo",
  titulo: "Achar produto pelo código",
  descricao:
    "Busca exata pelo código de barras (EAN) ou pelo SKU. Devolve o produto ou `produto: null`.",
  tipo: "leitura",
  entrada: { codigo: z.string().min(1) },
  executar: async ({ codigo }, agente) => {
    const { product } = await call(
      findProductByCode,
      { code: codigo },
      { context: contextoDoAgente(agente) },
    );
    return {
      produto: product
        ? {
            id: product.id,
            nome: product.name,
            sku: product.sku,
            codigoDeBarras: product.barcode,
            precoDeVenda: product.salePrice,
            precoDeCusto: product.costPrice,
            estoque: product.currentStock,
            controlaEstoque: product.trackStock,
            unidade: product.unit,
          }
        : null,
    };
  },
});

export const listarCategorias = ferramenta({
  nome: "listar_categorias",
  titulo: "Listar categorias",
  descricao:
    "A árvore de categorias de produto: id, nome, slug (o que listar_produtos usa para filtrar), nível e categoria pai.",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const { categories } = await call(listAllCategories, undefined, {
      context: contextoDoAgente(agente),
    });
    const nomes = new Map(categories.map((c) => [c.id, c.name]));
    return {
      categorias: categories.map((categoria) => ({
        id: categoria.id,
        nome: categoria.name,
        slug: categoria.slug,
        nivel: categoria.level,
        pai: categoria.parentId
          ? { id: categoria.parentId, nome: nomes.get(categoria.parentId) }
          : null,
      })),
      tela: linkDoNerp("/produtos/categorias"),
    };
  },
});

const painelDosProdutos = ferramenta({
  nome: "painel_dos_produtos",
  titulo: "Painel do cadastro de produtos",
  descricao:
    "Quantos produtos a empresa tem e quantos estão sem categoria, sem estoque, sem preço, sem SKU, sem código de barras e sem imagem — os mesmos números dos cards da tela. Use listar_produtos com `faltando` para ver cada grupo.",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const resumo = await call(productGapsSummary, undefined, {
      context: contextoDoAgente(agente),
    });
    return {
      total: resumo.total,
      semCategoria: resumo.category,
      semEstoque: resumo.stock,
      semPreco: resumo.price,
      semSku: resumo.sku,
      semCodigoDeBarras: resumo.barcode,
      semImagem: resumo.image,
      tela: linkDoNerp("/produtos"),
    };
  },
});

const abrirProduto = ferramenta({
  nome: "abrir_produto",
  titulo: "Abrir produto",
  descricao:
    "Cadastro completo de um produto: preços, desconto com vigência, estoque e limites, fotos, dimensões, fiscal, espelho do ERP e as 10 últimas movimentações de estoque.",
  tipo: "leitura",
  entrada: { id: idDoProduto },
  executar: async ({ id }, agente) => {
    const { product: p, stockMovements } = await call(
      getProduct,
      { id },
      { context: contextoDoAgente(agente) },
    );
    return {
      id: p.id,
      nome: p.name,
      descricao: p.description,
      sku: p.sku,
      codigoDeBarras: p.barcode,
      categoria: p.categoryId ? { id: p.categoryId, nome: p.category } : null,
      fornecedorId: p.supplierId,
      unidade: p.unit,
      precoDeVenda: p.salePrice,
      precoDeCusto: p.costPrice,
      precoPromocional: p.promotionalPrice,
      desconto: p.discountPercent
        ? {
            percentual: p.discountPercent,
            de: p.discountStartsAt ? noFuso(p.discountStartsAt).dia : null,
            ate: p.discountEndsAt ? noFuso(p.discountEndsAt).dia : null,
          }
        : null,
      estoque: p.currentStock,
      estoqueMinimo: p.minStock,
      estoqueMaximo: p.maxStock,
      controlaEstoque: p.trackStock,
      ativo: p.isActive,
      destaque: p.isFeatured,
      foto: imagem(p.thumbnail),
      galeria: p.images.map((chave) => imagem(chave)).filter(Boolean),
      pesoKg: p.weight,
      dimensoesCm: {
        comprimento: p.length,
        largura: p.width,
        altura: p.height,
      },
      fiscal: {
        ncm: p.ncm,
        cest: p.cest,
        cfop: p.cfop,
        origem: p.origem,
        cstIcms: p.cstIcms,
        cstPis: p.cstPis,
        cstCofins: p.cstCofins,
        aliqIcms: p.aliqIcms,
        aliqPis: p.aliqPis,
        aliqCofins: p.aliqCofins,
        cClassTrib: p.cClassTrib,
      },
      erp: p.erpCode
        ? {
            codigo: p.erpCode,
            ativo: p.erpActive,
            sincronizadoEm: p.erpSyncedAt,
          }
        : null,
      ultimasMovimentacoes: [...stockMovements]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 10)
        .map((movimento) => ({
          tipo: movimento.type.toLowerCase(),
          quantidade: movimento.quantity,
          quando: movimento.createdAt,
          observacao: movimento.notes,
          por: movimento.createdBy.name,
        })),
      tela: linkDoNerp(`/produtos/${p.id}`),
    };
  },
});

function fiscalParaProcedure(fiscal: z.infer<typeof FISCAL>) {
  return fiscal
    ? {
        ncm: fiscal.ncm,
        cest: fiscal.cest,
        cfop: fiscal.cfop,
        origem: fiscal.origem,
        cstIcms: fiscal.cstIcms,
        cstPis: fiscal.cstPis,
        cstCofins: fiscal.cstCofins,
        aliqIcms: fiscal.aliqIcms,
        aliqPis: fiscal.aliqPis,
        aliqCofins: fiscal.aliqCofins,
        cClassTrib: fiscal.cClassTrib,
      }
    : {};
}

const criarProduto = ferramenta({
  nome: "criar_produto",
  titulo: "Cadastrar produto",
  descricao:
    'Cadastra um produto. Se o código de barras ou o SKU já existir na empresa, não cria outro: devolve o existente. `estoqueInicial` entra como movimentação de entrada. Para uma lista (ex.: planilha colada), mostre-a inteira, espere o "sim" e chame uma vez por produto. A foto vem depois, em definir_foto_do_produto.',
  tipo: "escrita",
  entrada: {
    nome: z.string().min(1),
    ...dadosDoProduto,
    precoDeVenda: z.number().min(0),
    estoqueInicial: z.number().min(0).optional(),
  },
  executar: async (entrada, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    // Código de barras contra código de barras e SKU contra SKU: o
    // `findProductByCode` do PDV casa um com o outro, e um SKU interno igual ao
    // EAN de outro produto não é duplicata.
    const codigoDeBarras = entrada.codigoDeBarras?.trim();
    const sku = entrada.sku?.trim();
    const codigos = [
      ...(codigoDeBarras ? [{ barcode: codigoDeBarras }] : []),
      ...(sku ? [{ sku }] : []),
    ];
    if (codigos.length > 0) {
      const existente = await prisma.product.findFirst({
        where: { organizationId: agente.organizationId, OR: codigos },
        select: { id: true, name: true, barcode: true, sku: true },
      });
      if (existente) {
        const codigo =
          codigoDeBarras && existente.barcode === codigoDeBarras
            ? codigoDeBarras
            : sku;
        return {
          criado: false,
          id: existente.id,
          nome: existente.name,
          aviso: `Já existe um produto com o código ${codigo}; nada foi criado.`,
        };
      }
    }
    await exigirCategoria(entrada.categoriaId, agente);
    await exigirFornecedor(entrada.fornecedorId, agente);
    const criado = await call(
      createProduct,
      {
        name: entrada.nome,
        description: entrada.descricao,
        categoryId: entrada.categoriaId,
        supplierId: entrada.fornecedorId,
        sku: entrada.sku,
        barcode: entrada.codigoDeBarras,
        unit: entrada.unidade ?? ProductUnit.UN,
        costPrice: entrada.precoDeCusto ?? 0,
        salePrice: entrada.precoDeVenda,
        promotionalPrice: entrada.precoPromocional,
        currentStock: entrada.estoqueInicial ?? 0,
        minStock: entrada.estoqueMinimo ?? 0,
        maxStock: entrada.estoqueMaximo,
        trackStock: entrada.controlaEstoque ?? true,
        isFeatured: entrada.destaque ?? false,
        isActive: entrada.ativo ?? true,
        allowNegative: false,
        showOnCatalog: true,
        images: [],
        ...fiscalParaProcedure(entrada.fiscal),
      },
      contexto,
    );
    return {
      criado: true,
      id: criado.id,
      nome: criado.name,
      tela: linkDoNerp(`/produtos/${criado.id}`),
    };
  },
});

const editarProduto = ferramenta({
  nome: "editar_produto",
  titulo: "Editar produto",
  descricao:
    "Altera o cadastro de um produto. Só os campos enviados mudam. `categoriaId: null` tira a categoria, `fornecedorId: null` tira o fornecedor. `desconto` liga um desconto percentual com vigência (dias AAAA-MM-DD, no fuso da empresa; `ate` é obrigatório) e `desconto: null` o desliga. Estoque NÃO muda aqui: use as ferramentas do Estoque. Mostre o antes e o depois e espere a confirmação.",
  tipo: "idempotente",
  entrada: {
    id: idDoProduto,
    nome: z.string().min(1).optional(),
    ...dadosDoProduto,
    categoriaId: z.string().nullable().optional(),
    fornecedorId: z.string().nullable().optional(),
    desconto: z
      .object({
        percentual: z.number().gt(0).max(100),
        de: DIA.optional().describe("Vazio = a partir de hoje."),
        ate: DIA,
      })
      .nullable()
      .optional(),
  },
  executar: async (entrada, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    // Lê o atual e manda tudo: o agente sempre parte do cadastro que mostrou à
    // pessoa, e a categoria (`""` = tirar) precisa do valor gravado.
    const { product: atual } = await call(
      getProduct,
      { id: entrada.id },
      contexto,
    );
    await exigirCategoria(entrada.categoriaId, agente);
    await exigirFornecedor(entrada.fornecedorId, agente);
    const desconto =
      entrada.desconto === null
        ? {
            discountPercent: null,
            discountStartsAt: null,
            discountEndsAt: null,
          }
        : entrada.desconto
          ? {
              discountPercent: entrada.desconto.percentual,
              discountStartsAt: entrada.desconto.de
                ? instanteNoFuso(entrada.desconto.de, "00:00")
                : null,
              discountEndsAt: instanteNoFuso(
                entrada.desconto.ate,
                "23:59:59.999",
              ),
            }
          : {};
    const { id, name } = await call(
      updateProduct,
      {
        id: atual.id,
        name: entrada.nome ?? atual.name,
        description: entrada.descricao,
        categoryId:
          entrada.categoriaId === null
            ? ""
            : (entrada.categoriaId ?? atual.categoryId ?? ""),
        supplierId:
          entrada.fornecedorId === undefined ? undefined : entrada.fornecedorId,
        sku: entrada.sku,
        barcode: entrada.codigoDeBarras,
        unit: entrada.unidade ?? atual.unit,
        costPrice: entrada.precoDeCusto,
        salePrice: entrada.precoDeVenda,
        promotionalPrice: entrada.precoPromocional,
        ...desconto,
        minStock: entrada.estoqueMinimo ?? atual.minStock,
        maxStock: entrada.estoqueMaximo ?? atual.maxStock ?? undefined,
        thumbnail: atual.thumbnail,
        isActive: entrada.ativo ?? atual.isActive,
        isFeatured: entrada.destaque ?? atual.isFeatured,
        trackStock: entrada.controlaEstoque ?? atual.trackStock,
        allowNegative: false,
        ...fiscalParaProcedure(entrada.fiscal),
      },
      contexto,
    );
    return { id, nome: name, tela: linkDoNerp(`/produtos/${id}`) };
  },
});

const definirFotoDoProduto = ferramenta({
  nome: "definir_foto_do_produto",
  titulo: "Trocar a foto do produto",
  descricao:
    "Define a foto principal do produto (a que aparece no PDV, no catálogo e nos books); a anterior continua na galeria. Passe UMA fonte: `imagemUrl` (link https público), `arquivo` (a imagem desta conversa, no ChatGPT) ou `chave` (de pedir_link_de_envio). JPG, PNG ou WebP, até 15 MB.",
  tipo: "idempotente",
  entrada: { id: idDoProduto, ...FONTE_DA_IMAGEM },
  meta: META_DO_ARQUIVO,
  executar: async (entrada, agente) => {
    exigirUmaFonte(entrada);
    const contexto = { context: contextoDoAgente(agente) };
    // Confere o produto ANTES de baixar: id errado não custa download nem cota.
    await call(getProduct, { id: entrada.id }, contexto);
    const chave = await chaveDaFonte(entrada, agente);
    const { id, thumbnail } = await call(
      setProductThumbnail,
      { productId: entrada.id, key: chave },
      contexto,
    );
    return { id, foto: imagem(thumbnail) };
  },
});

const SELECAO = {
  produtoIds: z
    .array(z.string())
    .max(500)
    .optional()
    .describe("Os produtos escolhidos. Ou use `todos` com os filtros."),
  todos: z
    .boolean()
    .optional()
    .describe("Todos os produtos que casam com `categorias` e `busca`."),
  categorias: z.array(z.string()).optional().describe("Slugs de categoria."),
  busca: z.string().optional(),
};

type Selecao = {
  produtoIds?: string[];
  todos?: boolean;
  categorias?: string[];
  busca?: string;
};

function selecaoDoAgente(selecao: Selecao) {
  if (!selecao.todos && !selecao.produtoIds?.length) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Informe produtoIds ou todos: true.",
    });
  }
  return {
    productIds: selecao.todos ? undefined : selecao.produtoIds,
    all: selecao.todos,
    filter: { categorySlugs: selecao.categorias, search: selecao.busca },
  };
}

const REAJUSTE = {
  ...SELECAO,
  base: z
    .enum(["venda", "custo"])
    .describe(
      "venda: preço de venda atual ± percentual. custo: venda = custo + percentual (margem); produto sem custo fica de fora.",
    ),
  percentual: z
    .number()
    .min(-90)
    .max(1000)
    .refine((valor) => valor !== 0, "Informe o percentual"),
};

async function previaDoReajuste(
  entrada: Selecao & { base: "venda" | "custo"; percentual: number },
  agente: AgenteAutenticado,
) {
  const where = whereDaSelecao(agente.organizationId, selecaoDoAgente(entrada));
  const alvo =
    entrada.base === "custo"
      ? { AND: [where, { costPrice: { gt: 0 } }] }
      : where;
  // O mesmo fator da procedure; o banco arredonda o numeric(10,2) com meia
  // casa para longe do zero, sobre o valor exato — daí Decimal, e não float.
  const fator = 1 + entrada.percentual / 100;
  const [alvos, semCusto] = await Promise.all([
    prisma.product.findMany({
      where: alvo,
      orderBy: { name: "asc" },
      select: { id: true, name: true, salePrice: true, costPrice: true },
    }),
    entrada.base === "custo"
      ? prisma.product.count({
          where: { AND: [where, { costPrice: { lte: 0 } }] },
        })
      : Promise.resolve(0),
  ]);
  const ids = alvos.map((produto) => produto.id);
  return {
    ids,
    produtos: ids.length,
    semCusto,
    // Impressão de QUAIS produtos entram e de QUANTO mudam: o reajuste confere
    // que é a mesma seleção e o mesmo percentual que a pessoa viu na prévia.
    impressao: createHash("sha256")
      .update(
        `${entrada.base}|${entrada.percentual}|${[...ids].sort().join(",")}`,
      )
      .digest("hex")
      .slice(0, 16),
    exemplos: alvos.slice(0, 5).map((produto) => ({
      nome: produto.name,
      antes: Number(produto.salePrice),
      depois: new Prisma.Decimal(
        entrada.base === "custo" ? produto.costPrice : produto.salePrice,
      )
        .mul(fator)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        .toNumber(),
    })),
  };
}

const preverReajusteDePreco = ferramenta({
  nome: "prever_reajuste_de_preco",
  titulo: "Prévia do reajuste de preço",
  descricao:
    "Simula um reajuste de preço em massa SEM gravar: quantos produtos entram, quantos ficam de fora por não ter custo, e exemplos de antes/depois. Devolve `impressao`, que reajustar_precos exige. Sempre chame isto e mostre ao usuário antes de reajustar_precos.",
  tipo: "leitura",
  entrada: REAJUSTE,
  executar: async (entrada, agente) => {
    const { ids: _ids, ...previa } = await previaDoReajuste(entrada, agente);
    return previa;
  },
});

const reajustarPrecos = ferramenta({
  nome: "reajustar_precos",
  titulo: "Reajustar preços em massa",
  descricao:
    'Aplica o reajuste de preço de venda em vários produtos de uma vez. Só depois de prever_reajuste_de_preco e do "sim" do usuário, com os MESMOS parâmetros. `impressao` é a da prévia: se a seleção mudou desde então (produto entrou ou saiu) ou a base ou o percentual não são os da prévia, nada é gravado.',
  tipo: "escrita",
  entrada: {
    ...REAJUSTE,
    impressao: z
      .string()
      .min(1)
      .describe("A `impressao` devolvida pela prévia."),
  },
  executar: async (entrada, agente) => {
    const { ids, semCusto, impressao } = await previaDoReajuste(
      entrada,
      agente,
    );
    if (impressao !== entrada.impressao) {
      throw new ORPCError("BAD_REQUEST", {
        // A impressão não diz o que mudou: outros produtos, outra base ou
        // outro percentual dão o mesmo resultado.
        message:
          "Este reajuste não confere com a prévia: os produtos selecionados mudaram desde então, ou a base ou o percentual não são os da prévia. Nada foi gravado. Refaça a prévia, mostre ao usuário e confirme de novo.",
      });
    }
    if (ids.length === 0) return { reajustados: 0, semCusto };
    // Aplica nos ids conferidos, não no filtro: o que mudar entre a conferência
    // e a gravação não entra.
    const { updated } = await call(
      bulkAdjustProductPrice,
      { productIds: ids, base: entrada.base, percentual: entrada.percentual },
      { context: contextoDoAgente(agente) },
    );
    return { reajustados: updated, semCusto };
  },
});

const ativarOuDesativarProdutos = ferramenta({
  nome: "ativar_ou_desativar_produtos",
  titulo: "Ativar ou desativar produtos",
  descricao:
    'Liga ou desliga vários produtos de uma vez: `ativo` (produto inativo some do PDV e das buscas; o histórico fica) e/ou `noCatalogoOnline`. É o jeito de "tirar" um produto: excluir não é feito por aqui. Mostre a lista e espere a confirmação.',
  tipo: "idempotente",
  entrada: {
    produtoIds: z.array(z.string()).min(1).max(500),
    ativo: z.boolean().optional(),
    noCatalogoOnline: z.boolean().optional(),
  },
  executar: async (entrada, agente) => {
    if (entrada.ativo === undefined && entrada.noCatalogoOnline === undefined) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Informe ativo e/ou noCatalogoOnline.",
      });
    }
    const produtoIds = [...new Set(entrada.produtoIds)];
    const { updated } = await call(
      bulkUpdateProducts,
      {
        productIds: produtoIds,
        patch: {
          isActive: entrada.ativo,
          showInCatalog: entrada.noCatalogoOnline,
        },
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      alterados: updated,
      ignorados: produtoIds.length - updated,
    };
  },
});

function slugDe(nome: string): string {
  return nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

const criarCategoria = ferramenta({
  nome: "criar_categoria",
  titulo: "Criar categoria",
  descricao:
    "Cria uma categoria de produto, na raiz ou dentro de outra (`paiId`). Se já existir uma com o mesmo nome no mesmo lugar, devolve a existente.",
  tipo: "escrita",
  entrada: {
    nome: z.string().min(1),
    descricao: z.string().optional(),
    paiId: z.string().optional().describe("Id da categoria pai."),
  },
  executar: async (entrada, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    const { categories } = await call(listAllCategories, undefined, contexto);
    const nome = entrada.nome.trim();
    const existente = categories.find(
      (categoria) =>
        categoria.name.toLowerCase() === nome.toLowerCase() &&
        (categoria.parentId ?? undefined) === entrada.paiId,
    );
    if (existente) {
      return { criada: false, id: existente.id, slug: existente.slug };
    }
    const base = slugDe(nome) || "categoria";
    const usados = new Set(categories.map((categoria) => categoria.slug));
    let slug = base;
    for (let n = 2; usados.has(slug); n++) slug = `${base}-${n}`;
    await call(
      createCategory,
      {
        name: nome,
        slug,
        description: entrada.descricao,
        parentId: entrada.paiId,
      },
      contexto,
    );
    const criada = await prisma.category.findFirst({
      where: { organizationId: agente.organizationId, slug },
      select: { id: true },
    });
    return { criada: true, id: criada?.id ?? null, slug };
  },
});

const editarCategoria = ferramenta({
  nome: "editar_categoria",
  titulo: "Editar categoria",
  descricao:
    "Renomeia uma categoria ou a move de lugar (`paiId`; `null` leva para a raiz). O slug fica o mesmo, para não quebrar filtros e links. Excluir categoria fica na tela.",
  tipo: "idempotente",
  entrada: {
    id: z.string().min(1),
    nome: z.string().min(1).optional(),
    descricao: z.string().optional(),
    paiId: z.string().nullable().optional(),
  },
  executar: async (entrada, agente) => {
    const { categoryName } = await call(
      updateCategory,
      {
        id: entrada.id,
        name: entrada.nome,
        description: entrada.descricao,
        parentId: entrada.paiId,
      },
      { context: contextoDoAgente(agente) },
    );
    return { id: entrada.id, nome: categoryName };
  },
});

export const MODULO_PRODUTOS: ModuloDoMcp = {
  id: "produtos",
  pagina: "produtos",
  instrucoes: `Módulo "Produtos": o cadastro de produtos (preço, promoção, foto, categoria, fiscal) e as categorias.
- Ache com listar_produtos ou achar_produto_por_codigo; detalhes em abrir_produto. painel_dos_produtos mostra as lacunas de cadastro (sem foto, sem SKU...).
- criar_produto não duplica código de barras nem SKU. Para uma lista, mostre-a inteira, espere o "sim" e cadastre um por um.
- editar_produto muda só o que for enviado; estoque não muda por ele (use o módulo Estoque). Desconto percentual sempre com data de fim.
- Reajuste em massa: prever_reajuste_de_preco, mostre a prévia, espere o "sim", depois reajustar_precos com os mesmos parâmetros e a impressao da prévia.
- Antes de qualquer gravação: mostre o que vai mudar e espere a confirmação.
- Excluir produto ou categoria não é feito por aqui: desative (ativar_ou_desativar_produtos) ou mande o link da tela.`,
  ferramentas: [
    painelDosProdutos,
    listarProdutos,
    acharProdutoPorCodigo,
    abrirProduto,
    criarProduto,
    editarProduto,
    definirFotoDoProduto,
    preverReajusteDePreco,
    reajustarPrecos,
    ativarOuDesativarProdutos,
    listarCategorias,
    criarCategoria,
    editarCategoria,
    pedirLinkDeEnvio,
  ],
};
