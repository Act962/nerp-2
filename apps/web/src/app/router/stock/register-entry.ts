import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  MIN_REASON_LENGTH,
  registerMovement,
} from "@/features/stock/server/register-movement";
import { MovementType } from "@/generated/prisma/enums";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";

export const registerEntry = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/stock/entry",
    summary: "Register a stock entry",
  })
  .input(
    z.object({
      // Só entrada manual: venda, ajuste e perda têm rotas próprias, com as próprias travas.
      type: z
        .enum([
          MovementType.ENTRADA,
          MovementType.COMPRA,
          MovementType.DEVOLUCAO,
        ])
        .default(MovementType.ENTRADA),
      quantity: z.number().positive(),
      productId: z.string(),
      description: z
        .string()
        .trim()
        .min(MIN_REASON_LENGTH, "Informe o motivo da entrada")
        .max(500),
    }),
  )
  .output(
    z.object({
      movimentId: z.string(),
    }),
  )
  .handler(async ({ context, input }) => {
    await requireMemberPermission(context, ["estoque-movimentar"]);
    const { movementId } = await registerMovement({
      organizationId: context.org.id,
      userId: context.user.id,
      productId: input.productId,
      type: input.type,
      notes: input.description,
      nextStock: (currentStock) => currentStock + input.quantity,
    });
    return { movimentId: movementId ?? "" };
  });
