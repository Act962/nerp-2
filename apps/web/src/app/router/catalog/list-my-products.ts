import { base } from "@/app/middlewares/base";
import { resolveManyPrices } from "@/features/precos/server/resolve-price";
import prisma from "@/lib/db";
import z from "zod";

export const listProductsOfCart = base
  .route({
    method: "GET",
    summary: "Listar produtos do carrinho",
    tags: ["products"],
  })
  .input(
    z.object({
      subdomain: z.string(),
      productIds: z.array(z.string()).optional(),
    }),
  )
  .output(
    z.object({
      products: z.array(
        z.object({
          id: z.string(),
          organizationId: z.string(),
          name: z.string(),
          packQty: z.number().nullable(),
          unit: z.string(),
          description: z.string().nullable(),
          slug: z.string(),
          minStock: z.number(),
          categoryId: z.string().nullable(),
          weight: z.number().nullable(),
          thumbnail: z.string(),
          currentStock: z.number(),
          salePrice: z.number(),
          /** Mesma regra do checkout: ativo e com estoque (ou sem controle de estoque). */
          disponivel: z.boolean(),
        }),
      ),
    }),
  )
  .handler(async ({ input, errors }) => {
    try {
      const { subdomain } = input;
      const organization = await prisma.organization.findUnique({
        where: {
          subdomain,
        },
      });
      if (!organization) {
        throw errors.NOT_FOUND();
      }

      const products = await prisma.product.findMany({
        where: {
          organizationId: organization.id,
          id: {
            in: input.productIds,
          },
        },
      });

      // O mesmo preço que o checkout cobra (tabela padrão, desconto promocional dentro da vigência), e não o de cadastro.
      const resolved = await resolveManyPrices({
        organizationId: organization.id,
        priceListId: null,
        items: products.map((product) => ({
          productId: product.id,
          quantity: 1,
        })),
      });
      const priceById = new Map(
        resolved.map((price) => [price.productId, price.unitPrice]),
      );

      const productList = products.map((product) => ({
        id: product.id,
        organizationId: product.organizationId,
        name: product.name,
        packQty: product.packQty ?? null,
        unit: product.unit,
        description: product.description,
        slug: product.slug,
        minStock: Number(product.minStock),
        categoryId: product.categoryId,
        weight: Number(product.weight),
        thumbnail: product.thumbnail,
        currentStock: Number(product.currentStock),
        salePrice: priceById.get(product.id) ?? Number(product.salePrice),
        disponivel:
          product.isActive &&
          (!product.trackStock || Number(product.currentStock) >= 1),
      }));

      return {
        products: productList,
      };
    } catch (error) {
      throw errors.INTERNAL_SERVER_ERROR();
    }
  });
