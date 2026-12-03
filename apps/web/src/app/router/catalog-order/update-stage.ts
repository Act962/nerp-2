import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { SaleFulfillmentStage, SaleStatus } from "@/generated/prisma/enums";
import { statusDaEtapa } from "@/features/orbita-orders/lib/etapa-entrega";
import prisma from "@/lib/db";
import { z } from "zod";

/**
 * Etapa de separação/entrega de um pedido do Catálogo Online, vinda do Órbita
 * quando a equipe arrasta o card (Separado → Em rota → Entregue).
 *
 * Só depois de pago: o pedido precisa já ter passado por `updateStatus`
 * (CONFIRMED). Se a etapa chegar antes da confirmação — os dois avisos saem do
 * Órbita em filas separadas — responde erro e o Inngest do Órbita tenta de novo.
 * Idempotente: repetir a mesma etapa não muda nada.
 */
export const updateCatalogOrderStage = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary:
      "Atualizar a etapa de entrega de pedido do Catálogo vinda do Órbita",
    tags: ["catalog-order"],
  })
  .input(
    z.object({
      saleId: z.string().min(1),
      stage: z.enum(SaleFulfillmentStage),
      at: z.iso.datetime({ offset: true }).optional(),
    }),
  )
  .output(z.object({ ok: z.literal(true), status: z.string() }))
  .handler(async ({ input, context, errors }) => {
    if (!context.isS2S) {
      throw errors.FORBIDDEN({
        message: "Só a integração com o Órbita atualiza pedidos do catálogo.",
      });
    }

    const sale = await prisma.sale.findFirst({
      where: { id: input.saleId, organizationId: context.org.id },
      select: {
        id: true,
        status: true,
        fulfillmentStage: true,
        fulfillmentStageAt: true,
      },
    });
    if (!sale) throw errors.NOT_FOUND({ message: "Pedido não encontrado." });

    if (sale.status === SaleStatus.PENDING_APPROVAL) {
      throw errors.BAD_REQUEST({
        message: "Pedido ainda não foi confirmado; tente de novo em instantes.",
      });
    }
    if (
      sale.status === SaleStatus.CANCELLED ||
      sale.status === SaleStatus.DRAFT
    ) {
      throw errors.BAD_REQUEST({
        message: `Pedido ${sale.status} não muda de etapa.`,
      });
    }
    const at = input.at ? new Date(input.at) : new Date();
    // Retry atrasado de uma etapa antiga não desfaz a mais nova.
    const etapaVelha =
      sale.fulfillmentStageAt !== null && at < sale.fulfillmentStageAt;
    if (sale.fulfillmentStage === input.stage || etapaVelha) {
      return { ok: true as const, status: sale.status };
    }

    const status = statusDaEtapa(input.stage);
    await prisma.sale.update({
      where: { id: sale.id },
      data: {
        status,
        fulfillmentStage: input.stage,
        fulfillmentStageAt: at,
        completedAt: status === SaleStatus.COMPLETED ? at : null,
      },
    });
    return { ok: true as const, status };
  });
