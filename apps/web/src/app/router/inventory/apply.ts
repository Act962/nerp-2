import { buildAdjustmentPlan } from "@/features/stock/lib/inventory-count";
import { MIN_REASON_LENGTH } from "@/features/stock/server/register-movement";
import { MovementType } from "@/generated/prisma/enums";
import prisma from "@/lib/db";
import { getMemberRole, requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";
import { p } from "./_shared";

// Encerra a contagem lançando as divergências como AJUSTE.
//
// Tudo numa transação: ou o inventário inteiro entra, ou nada entra. Meio
// inventário aplicado é pior que nenhum, porque ninguém sabe onde parou.
//
// Quem contou não aplica a própria contagem. Só o dono pode, com motivo (empresa
// de uma pessoa só), e o motivo fica no histórico.
export const applyInventoryCount = p
  .input(
    z.object({ id: z.string(), reason: z.string().trim().max(500).optional() }),
  )
  .output(
    z.object({
      adjusted: z.number(),
      netUnits: z.number(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    await requireMemberPermission(context, ["estoque-ajustar"]);
    const count = await prisma.inventoryCount.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: {
        id: true,
        status: true,
        name: true,
        items: {
          select: {
            productId: true,
            countedById: true,
            countedQuantity: true,
            systemQuantity: true,
            product: { select: { name: true, currentStock: true } },
          },
        },
      },
    });
    if (!count) throw errors.NOT_FOUND({ message: "Contagem não encontrada" });
    if (count.status !== "OPEN") {
      // Sem esta trava, aplicar duas vezes dobraria cada divergência.
      throw errors.BAD_REQUEST({ message: "Esta contagem já foi encerrada" });
    }
    if (count.items.length === 0) {
      throw errors.BAD_REQUEST({
        message: "Nenhum produto foi contado nesta sessão",
      });
    }

    const countedByMe = count.items.some(
      (item) => item.countedById === context.user.id,
    );
    const hasReason = (input.reason?.length ?? 0) >= MIN_REASON_LENGTH;
    if (countedByMe) {
      const isOwner =
        (await getMemberRole(context.org.id, context.user.id)) === "owner";
      if (!isOwner) {
        throw errors.FORBIDDEN({
          message:
            "Quem contou não aplica a própria contagem. Peça a outra pessoa.",
        });
      }
      if (!hasReason) {
        throw errors.BAD_REQUEST({
          message:
            "Você contou produtos desta contagem: informe o motivo para aplicar.",
        });
      }
    }

    const plan = buildAdjustmentPlan(
      count.items.map((item) => ({
        productId: item.productId,
        productName: item.product.name,
        countedQuantity: item.countedQuantity.toNumber(),
        systemQuantity: item.systemQuantity.toNumber(),
        currentStock: item.product.currentStock.toNumber(),
      })),
    );

    await prisma.$transaction(async (tx) => {
      // Primeiro fecha a contagem: dois cliques juntos não aplicam duas vezes.
      const { count: closed } = await tx.inventoryCount.updateMany({
        where: { id: count.id, organizationId: context.org.id, status: "OPEN" },
        data: { status: "APPLIED", appliedAt: new Date() },
      });
      if (closed === 0) {
        throw errors.BAD_REQUEST({ message: "Esta contagem já foi encerrada" });
      }
      for (const item of plan) {
        // Soma a diferença no banco: uma venda no meio da aplicação não se perde.
        const product = await tx.product.update({
          where: { id: item.productId, organizationId: context.org.id },
          data: { currentStock: { increment: item.divergence } },
          select: { currentStock: true },
        });
        const newStock = product.currentStock.toNumber();
        await tx.stockMovement.create({
          data: {
            type: MovementType.AJUSTE,
            quantity: Math.abs(item.divergence),
            productId: item.productId,
            organizationId: context.org.id,
            createdById: context.user.id,
            previousStock: newStock - item.divergence,
            newStock,
            notes: `Inventário "${count.name}": ${
              item.divergence > 0 ? "sobra" : "falta"
            } de ${Math.abs(item.divergence)}${
              countedByMe
                ? ` · aplicado por quem contou. Motivo: ${input.reason}`
                : ""
            }`,
          },
        });
      }
    });

    return {
      adjusted: plan.length,
      netUnits: plan.reduce((sum, item) => sum + item.divergence, 0),
    };
  });
