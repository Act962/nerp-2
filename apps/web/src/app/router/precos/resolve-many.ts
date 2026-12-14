import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { resolveManyPrices } from "@/features/precos/server/resolve-price";
import { resolveSalePriceListId } from "@/features/precos/server/sale-price-list";
import { PaymentMethod } from "@/generated/prisma/enums";
import { z } from "zod";

// Usado pelo PDV pra recalcular preços do carrinho quando o cliente ou a forma
// de pagamento muda, e por qualquer outra tela que precise do preço "vigente".
// A tabela sai de `resolveSalePriceListId` — a mesma regra do `sales/create`.
export const resolveManyPricesProcedure = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      customerId: z.string().optional(),
      priceListId: z.string().nullable().optional(),
      // Forma de pagamento única escolhida no PDV. Ausente = pagamento ainda
      // não escolhido ou misto → preço normal.
      paymentMethod: z.enum(PaymentMethod).optional(),
      items: z
        .array(
          z.object({
            productId: z.string(),
            quantity: z.number().positive().default(1),
          }),
        )
        .min(1),
    }),
  )
  .output(
    z.object({
      priceListId: z.string().nullable(),
      lines: z.array(
        z.object({
          productId: z.string(),
          quantity: z.number(),
          unitPrice: z.number(),
          appliedDiscountPercent: z.number().nullable(),
          resolvedFrom: z.enum([
            "tier-fixed",
            "tier-percent",
            "product-discount",
            "category-discount",
            "list-discount",
            "product",
          ]),
        }),
      ),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (input.customerId) {
      const customer = await prisma.customer.findFirst({
        where: { id: input.customerId, organizationId: context.org.id },
        select: { id: true },
      });
      if (!customer) {
        throw errors.NOT_FOUND({ message: "Cliente não encontrado" });
      }
    }

    const priceListId = await resolveSalePriceListId({
      organizationId: context.org.id,
      priceListId: input.priceListId,
      customerId: input.customerId,
      paymentMethod: input.paymentMethod,
    });

    const results = await resolveManyPrices({
      organizationId: context.org.id,
      priceListId,
      items: input.items,
    });

    return {
      priceListId: results[0]?.priceListId ?? null,
      lines: results.map((r) => ({
        productId: r.productId,
        quantity: r.quantity,
        unitPrice: r.unitPrice,
        appliedDiscountPercent: r.appliedDiscountPercent,
        resolvedFrom: r.resolvedFrom,
      })),
    };
  });
