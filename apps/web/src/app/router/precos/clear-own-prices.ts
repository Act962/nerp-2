import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";

/**
 * "Usar o % em todos": apaga os preços próprios da tabela que davam desconto,
 * para o desconto da tabela inteira valer neles também.
 *
 * Fica o preço próprio igual ou acima do preço de venda: é o jeito de dizer
 * "este produto não tem desconto aqui" (ex.: o item "Preço Direto" da balança,
 * cujo valor vem pronto na etiqueta). Faixas de atacado (a partir de 2) ficam.
 */
export const clearOwnPrices = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ priceListId: z.string() }))
  .output(z.object({ removed: z.number(), kept: z.number() }))
  .handler(async ({ input, context, errors }) => {
    const list = await prisma.priceList.findFirst({
      where: { id: input.priceListId, organizationId: context.org.id },
      select: { id: true },
    });
    if (!list) {
      throw errors.NOT_FOUND({ message: "Tabela de preço não encontrada" });
    }

    const rows = await prisma.productPrice.findMany({
      where: {
        organizationId: context.org.id,
        priceListId: list.id,
        minQuantity: { lte: 1 },
      },
      select: {
        id: true,
        pricingMode: true,
        unitPrice: true,
        product: { select: { salePrice: true } },
      },
    });
    const discounting = rows.filter(
      (row) =>
        row.pricingMode === "PERCENT_DISCOUNT" ||
        Number(row.unitPrice ?? 0) < Number(row.product.salePrice),
    );
    if (discounting.length > 0) {
      await prisma.productPrice.deleteMany({
        where: {
          organizationId: context.org.id,
          id: { in: discounting.map((row) => row.id) },
        },
      });
    }
    return {
      removed: discounting.length,
      kept: rows.length - discounting.length,
    };
  });
