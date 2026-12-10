import prisma from "@/lib/db";
import { z } from "zod";
import { base } from "@/app/middlewares/base";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { PRODUCT_SORT_KEYS } from "@/features/products/lib/product-list-options";
import {
  PRODUCT_LIST_ORDER_BY,
  productListFilterShape,
  productListWhere,
} from "@/features/products/server/product-list-where";

export const listProducts = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    summary: "Listar todos os produtos",
    tags: ["products"],
  })
  .input(
    z.object({
      ...productListFilterShape,
      cursor: z.string().optional(),
      limit: z.number(),
      // SEM default: quem não manda nada continua recebendo nome A-Z. A tela de
      // Produtos manda "stock-desc" (ver PRODUCT_SCREEN_DEFAULT_SORT).
      sort: z.enum(PRODUCT_SORT_KEYS).optional(),
    }),
  )
  .output(
    z.object({
      products: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          sku: z.string(),
          barcode: z.string(),
          category: z.string(),
          salePrice: z.number(),
          // Preço promocional do cadastro. `null` = sem promoção.
          promotionalPrice: z.number().nullable(),
          costPrice: z.number(),
          currentStock: z.number(),
          minStock: z.number(),
          maxStock: z.number().optional(),
          // Unidade cadastrada (UN, KG, G, L, ML, M, M2, M3, CX, PC, PAR, DZ).
          // Enviada como string para o cliente traduzir em rótulo pt-BR.
          unit: z.string(),
          image: z.string(),
          isActive: z.boolean(),
          trackStock: z.boolean(),
        }),
      ),
      totalCount: z.number(),
      nextCursor: z.string().nullable(),
      hasNextPage: z.boolean(),
    }),
  )
  .handler(async ({ context, input }) => {
    const { limit } = input;

    try {
      const where = productListWhere(context.org.id, input);

      const [products, totalCount] = await Promise.all([
        prisma.product.findMany({
          select: {
            id: true,
            name: true,
            sku: true,
            barcode: true,
            category: {
              select: {
                name: true,
              },
            },
            salePrice: true,
            promotionalPrice: true,
            costPrice: true,
            currentStock: true,
            minStock: true,
            maxStock: true,
            unit: true,
            images: true,
            isActive: true,
            trackStock: true,
            thumbnail: true,
          },
          // Busca um item extra para saber se há próxima página.
          take: limit + 1,
          ...(input.cursor && {
            cursor: { id: input.cursor },
            skip: 1,
          }),
          orderBy: PRODUCT_LIST_ORDER_BY[input.sort ?? "name-asc"],
          where,
        }),
        prisma.product.count({ where }),
      ]);

      const hasNextPage = products.length > limit;
      const items = hasNextPage ? products.slice(0, limit) : products;
      const nextCursor = hasNextPage ? items[items.length - 1].id : null;

      const productList = items.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku ?? "",
        barcode: product.barcode ?? "",
        category: product.category?.name ?? "",
        salePrice: product.salePrice.toNumber(),
        promotionalPrice: product.promotionalPrice?.toNumber() ?? null,
        costPrice: product.costPrice.toNumber(),
        currentStock: product.currentStock.toNumber(),
        minStock: product.minStock.toNumber(),
        maxStock: product.maxStock?.toNumber(),
        unit: product.unit,
        image: product.thumbnail ?? "",
        isActive: product.isActive,
        trackStock: product.trackStock,
      }));

      return {
        products: productList,
        totalCount,
        nextCursor,
        hasNextPage,
      };
    } catch (error) {
      throw error;
    }
  });
