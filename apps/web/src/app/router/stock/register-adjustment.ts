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

// Ajuste por CONTAGEM: o operador informa quanto CONTOU, não quanto sobrou ou
// faltou. A diferença é o sistema que calcula — pedir o delta convida a erro de
// sinal no chão da loja, onde ninguém quer fazer subtração de cabeça.
//
// O movimento gravado registra a quantidade da DIFERENÇA (é o que moveu), mas
// `previousStock`/`newStock` contam a história inteira para a auditoria.
export const registerAdjustment = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/stock/adjustment",
    summary: "Ajustar estoque por contagem de inventário",
  })
  .input(
    z.object({
      productId: z.string(),
      /** Quantidade CONTADA na prateleira. */
      countedQuantity: z.number().min(0),
      description: z
        .string()
        .trim()
        .min(MIN_REASON_LENGTH, "Informe o motivo do ajuste")
        .max(500),
    }),
  )
  .output(
    z.object({
      movimentId: z.string().nullable(),
      previousStock: z.number(),
      newStock: z.number(),
      difference: z.number(),
    }),
  )
  .handler(async ({ context, input }) => {
    await requireMemberPermission(context, ["estoque-ajustar"]);
    const { movementId, previousStock, newStock } = await registerMovement({
      organizationId: context.org.id,
      userId: context.user.id,
      productId: input.productId,
      type: MovementType.AJUSTE,
      notes: `${input.description} (contado ${input.countedQuantity})`,
      nextStock: () => input.countedQuantity,
    });
    return {
      movimentId: movementId,
      previousStock,
      newStock,
      difference: newStock - previousStock,
    };
  });
