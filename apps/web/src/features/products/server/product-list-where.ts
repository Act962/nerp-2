// Filtro da tela de Produtos num lugar só: a lista e a ação em massa "todos os filtrados" usam o mesmo `where`.
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import {
  productFilterSchema,
  productFilterWhere,
} from "@/app/router/promotional-catalog/_product-filters";
import { MISSING_FIELDS, missingWhere } from "../lib/missing-filters";
import {
  PRODUCT_CATALOG_FILTERS,
  PRODUCT_IMAGE_FILTERS,
  PRODUCT_STATUS_FILTERS,
  PRODUCT_STOCK_FILTERS,
  type ProductSortKey,
} from "../lib/product-list-options";

export const productListFilterShape = {
  category: z.array(z.string()).optional(),
  name: z.string().optional(),
  sku: z.string().optional(),
  // Busca única (PDV): casa nome OU sku OU código de barras.
  search: z.string().optional(),
  // Em centavos, como a tela manda.
  minValue: z.string().optional(),
  maxValue: z.string().optional(),
  dateInit: z.date().optional(),
  dateEnd: z.date().optional(),
  // Lacuna de cadastro vinda dos cards do painel. Mesma definição que a
  // contagem usa, para o número do card bater com a lista.
  missing: z.enum(MISSING_FIELDS).optional(),
  // Filtros do diálogo do Catálogo Promocional. SEM default: um "só ativos" no
  // servidor esconderia inativos da tela de Produtos, que usa esta mesma procedure.
  filters: productFilterSchema,
  stock: z.enum(PRODUCT_STOCK_FILTERS).optional(),
  status: z.enum(PRODUCT_STATUS_FILTERS).optional(),
  image: z.enum(PRODUCT_IMAGE_FILTERS).optional(),
  withPromotion: z.boolean().optional(),
  catalog: z.enum(PRODUCT_CATALOG_FILTERS).optional(),
  // Tem estoque nesta filial do ERP (CODFILIAL), mesmo que não seja a filial mostrada na coluna.
  branchCode: z.string().optional(),
};

export const productListFilterSchema = z.object(productListFilterShape);
export type ProductListFilter = z.infer<typeof productListFilterSchema>;

function stockWhere(
  stock: ProductListFilter["stock"],
): Prisma.ProductWhereInput | null {
  switch (stock) {
    case "with":
      return { currentStock: { gt: 0 } };
    case "without":
      return missingWhere("stock");
    // Mesma regra do selo "Estoque baixo" da tabela: tem saldo, mas menos que o mínimo.
    case "below-min":
      return { currentStock: { gt: 0, lt: prisma.product.fields.minStock } };
    default:
      return null;
  }
}

function imageWhere(
  image: ProductListFilter["image"],
): Prisma.ProductWhereInput | null {
  if (image === "without") return missingWhere("image");
  if (image === "with") return { NOT: missingWhere("image") };
  return null;
}

function toPriceFromPennies(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const pennies = Number(value);
  return Number.isFinite(pennies) ? pennies / 100 : undefined;
}

/** Cada filtro entra no `AND`: dois filtros no mesmo campo (preço mínimo e máximo, busca e lacuna) não se sobrescrevem. */
export function productListWhere(
  organizationId: string,
  filter: ProductListFilter,
): Prisma.ProductWhereInput {
  const conditions: Prisma.ProductWhereInput[] = [
    productFilterWhere(filter.filters),
  ];

  if (filter.missing) conditions.push(missingWhere(filter.missing));
  if (filter.category?.length)
    conditions.push({ category: { slug: { in: filter.category } } });
  if (filter.name)
    conditions.push({ name: { contains: filter.name, mode: "insensitive" } });
  if (filter.sku) conditions.push({ sku: { contains: filter.sku } });
  if (filter.search) {
    conditions.push({
      OR: [
        { name: { contains: filter.search, mode: "insensitive" } },
        { sku: { contains: filter.search, mode: "insensitive" } },
        { barcode: { contains: filter.search } },
      ],
    });
  }

  const minPrice = toPriceFromPennies(filter.minValue);
  const maxPrice = toPriceFromPennies(filter.maxValue);
  if (minPrice !== undefined) conditions.push({ salePrice: { gte: minPrice } });
  if (maxPrice !== undefined) conditions.push({ salePrice: { lte: maxPrice } });
  if (filter.dateInit && filter.dateEnd) {
    conditions.push({
      createdAt: { gte: filter.dateInit, lte: filter.dateEnd },
    });
  }

  const byStock = stockWhere(filter.stock);
  if (byStock) conditions.push(byStock);
  const byImage = imageWhere(filter.image);
  if (byImage) conditions.push(byImage);
  if (filter.status) conditions.push({ isActive: filter.status === "active" });
  if (filter.withPromotion)
    conditions.push({ promotionalPrice: { not: null } });
  if (filter.catalog)
    conditions.push({ showInCatalog: filter.catalog === "visible" });
  if (filter.branchCode) {
    conditions.push({
      branchStocks: { some: { branchCode: filter.branchCode } },
    });
  }

  return { organizationId, AND: conditions };
}

// O `id` fecha toda ordenação: a paginação é por cursor de `id`, e sem um
// critério único no fim duas linhas empatadas trocariam de lugar entre páginas.
export const PRODUCT_LIST_ORDER_BY: Record<
  ProductSortKey,
  Prisma.ProductOrderByWithRelationInput[]
> = {
  "stock-desc": [{ currentStock: "desc" }, { name: "asc" }, { id: "desc" }],
  "stock-asc": [{ currentStock: "asc" }, { name: "asc" }, { id: "desc" }],
  "name-asc": [{ name: "asc" }, { id: "desc" }],
  "name-desc": [{ name: "desc" }, { id: "desc" }],
  "price-asc": [{ salePrice: "asc" }, { id: "desc" }],
  "price-desc": [{ salePrice: "desc" }, { id: "desc" }],
  recent: [{ createdAt: "desc" }, { id: "desc" }],
};
