import { base } from "@/app/middlewares/base";
import { verifiedBuyerId } from "@/features/storefront/server/customer-session";
import {
  fotoDoProduto,
  temFotoCadastrada,
} from "@/features/storefront/lib/foto-do-produto";
import prisma from "@/lib/db";
import {
  resolvePrice,
  resolveManyPrices,
} from "@/features/precos/server/resolve-price";
import z, { string } from "zod";

export const getProductAndProductsByCategory = base
  .route({
    method: "GET",
    summary: "Listar produtos com e produtos com a catagoria relacionada",
    tags: ["products_selected_with_category"],
  })
  .input(
    z.object({
      subdomain: z.string(),
      productSlug: z.string(),
      // Storefront logado — projeta preço da tabela do usuário.
      catalogUserId: z.string().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    try {
      const organization = await prisma.organization.findUnique({
        where: {
          subdomain: input.subdomain,
        },
      });
      if (!organization) {
        throw errors.NOT_FOUND();
      }

      const product = await prisma.product.findUnique({
        where: {
          organizationId_slug: {
            organizationId: organization.id,
            slug: input.productSlug,
          },
        },
        include: {
          category: {
            select: {
              name: true,
              slug: true,
            },
          },
        },
      });

      if (!product) {
        throw errors.NOT_FOUND({
          message: "Produto não encontrado",
        });
      }

      const productsWithCategory = await prisma.product.findMany({
        where: {
          slug: {
            not: input.productSlug,
          },
          organizationId: organization.id,
          categoryId: product.categoryId,
          isActive: true,
          showInCatalog: true,
          // A vitrine só mostra produto com foto (ver `fotoDoProduto`).
          OR: [{ thumbnail: { not: "" } }, { images: { isEmpty: false } }],
        },
        // Pega folga: miniatura só com espaço em branco também cai fora.
        take: 12,
      });

      const relacionados = productsWithCategory
        .filter(temFotoCadastrada)
        .slice(0, 4);

      // Resolve tabela do buyer (guest = default).
      let buyerPriceListId: string | null = null;
      const buyerId = await verifiedBuyerId(
        context.headers,
        organization.id,
        input.catalogUserId,
      );
      if (buyerId) {
        const cu = await prisma.catalogUser.findFirst({
          where: { id: buyerId, organizationId: organization.id },
          select: { priceListId: true },
        });
        buyerPriceListId = cu?.priceListId ?? null;
      }
      const mainPrice = await resolvePrice({
        organizationId: organization.id,
        productId: product.id,
        quantity: 1,
        priceListId: buyerPriceListId,
        productSalePrice: Number(product.salePrice),
      });
      const relatedResolved = relacionados.length
        ? await resolveManyPrices({
            organizationId: organization.id,
            priceListId: buyerPriceListId,
            items: relacionados.map((p) => ({
              productId: p.id,
              quantity: 1,
            })),
          })
        : [];
      const relatedById = new Map(
        relatedResolved.map((r) => [r.productId, r.unitPrice]),
      );

      const productsList = relacionados.map((product) => ({
        id: product.id,
        isActive: product.isActive,
        name: product.name,
        description: product.description,
        slug: product.slug,
        sku: product.sku,
        unit: product.unit,
        minStock: Number(product.minStock),
        categoryId: product.categoryId,
        weight: Number(product.weight),
        thumbnail: fotoDoProduto(product),
        currentStock: Number(product.currentStock),
        salePrice: relatedById.get(product.id) ?? Number(product.salePrice),
        promotionalPrice: Number(product.promotionalPrice),
        images: product.images,
      }));

      const productIsDisponile = Number(product.currentStock) > 0;
      return {
        product: {
          ...product,
          salePrice: mainPrice.unitPrice,
          currentStock: Number(product.currentStock),
          minStock: Number(product.minStock),
          weight: Number(product.weight),
          category: product.category as { name: string; slug: string },
          promotionalPrice: Number(product.promotionalPrice),
        },
        productsWithThisCategory: productsList || [],
        productIsDisponile,
      };
    } catch (error) {
      throw errors.INTERNAL_SERVER_ERROR();
    }
  });
