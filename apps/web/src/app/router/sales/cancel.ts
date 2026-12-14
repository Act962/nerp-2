import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { memberCan } from "@/lib/permissions";
import { z } from "zod";

// Nota ainda válida na SEFAZ: cancelar só a venda deixaria a nota órfã.
const NOTA_ATIVA = ["PROCESSING", "AUTHORIZED", "CONTINGENCY"] as const;

/**
 * Cancela uma venda concluída e desfaz o que ela lançou: devolve o estoque,
 * estorna no caixa e cancela a receita/custo no Financeiro.
 *
 * A venda não é apagada. Fica CANCELLED com quem cancelou, quando e o motivo —
 * é o histórico que o dono confere depois. Quem pode é o mesmo que autoriza o
 * cancelamento de item no PDV (`autorizar-cancelamento`); dono e admin sempre.
 */
export const cancelSale = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      saleId: z.string(),
      reason: z
        .string()
        .trim()
        .min(3, "Informe o motivo do cancelamento")
        .max(500),
    }),
  )
  .output(z.object({ saleNumber: z.number() }))
  .handler(async ({ input, context, errors }) => {
    const orgId = context.org.id;

    const member = await prisma.member.findFirst({
      where: { organizationId: orgId, userId: context.user.id },
      select: { id: true, role: true, permissions: true },
    });
    if (!memberCan(member, "autorizar-cancelamento") || !member) {
      throw errors.FORBIDDEN({
        message: "Você não tem permissão para cancelar vendas",
      });
    }

    const sale = await prisma.sale.findFirst({
      where: { id: input.saleId, organizationId: orgId },
      select: {
        id: true,
        saleNumber: true,
        status: true,
        cashSessionId: true,
        cashSession: { select: { status: true } },
        fiscalDocument: { select: { status: true } },
        cashMovements: {
          where: { type: "VENDA" },
          select: { amount: true, paymentMethod: true },
        },
      },
    });
    if (!sale) throw errors.NOT_FOUND({ message: "Venda não encontrada" });
    if (sale.status === "CANCELLED") {
      throw errors.BAD_REQUEST({ message: "Esta venda já foi cancelada" });
    }
    if (sale.status !== "COMPLETED") {
      throw errors.BAD_REQUEST({
        message: "Só dá para cancelar uma venda concluída",
      });
    }
    const notaStatus = sale.fiscalDocument?.status;
    if (notaStatus && (NOTA_ATIVA as readonly string[]).includes(notaStatus)) {
      throw errors.BAD_REQUEST({
        message: "Esta venda tem nota fiscal emitida. Cancele a nota antes.",
      });
    }

    // O estorno entra no caixa da venda enquanto ele está aberto. Fechado, o
    // fechamento já foi conferido e não pode mudar: o dinheiro sai do caixa de
    // quem está cancelando, que é quem devolve ao cliente.
    let estornoSessionId: string | null = null;
    if (sale.cashMovements.length > 0) {
      if (sale.cashSession?.status === "OPEN" && sale.cashSessionId) {
        estornoSessionId = sale.cashSessionId;
      } else {
        const own = await prisma.cashSession.findFirst({
          where: { organizationId: orgId, memberId: member.id, status: "OPEN" },
          select: { id: true },
        });
        if (!own) {
          throw errors.BAD_REQUEST({
            message:
              "O caixa desta venda já foi fechado. Abra o seu caixa para registrar a devolução.",
          });
        }
        estornoSessionId = own.id;
      }
    }

    const nota = `Cancelamento da venda #${sale.saleNumber}`;

    await prisma.$transaction(async (tx) => {
      // Condicionado ao status: dois cliques (ou dois caixas) ao mesmo tempo
      // não estornam duas vezes.
      const marcada = await tx.sale.updateMany({
        where: { id: sale.id, organizationId: orgId, status: "COMPLETED" },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledById: context.user.id,
          cancellationReason: input.reason,
        },
      });
      if (marcada.count === 0) {
        throw errors.BAD_REQUEST({ message: "Esta venda já foi cancelada" });
      }

      // Devolve só o que a venda baixou de fato: produto sem controle de
      // estoque não gerou movimento e não deve ganhar saldo agora.
      const saidas = await tx.stockMovement.findMany({
        where: { organizationId: orgId, saleId: sale.id, type: "VENDA" },
        select: { productId: true, quantity: true },
      });
      for (const saida of saidas) {
        const quantity = Number(saida.quantity);
        const product = await tx.product.update({
          where: { id: saida.productId },
          data: { currentStock: { increment: quantity } },
          select: { currentStock: true },
        });
        const newStock = Number(product.currentStock);
        await tx.stockMovement.create({
          data: {
            organizationId: orgId,
            productId: saida.productId,
            type: "DEVOLUCAO",
            quantity,
            previousStock: newStock - quantity,
            newStock,
            saleId: sale.id,
            notes: nota,
            createdById: context.user.id,
          },
        });
      }

      if (estornoSessionId) {
        for (const movimento of sale.cashMovements) {
          await tx.cashMovement.create({
            data: {
              organizationId: orgId,
              sessionId: estornoSessionId,
              type: "ESTORNO",
              amount: movimento.amount,
              paymentMethod: movimento.paymentMethod,
              saleId: sale.id,
              description: nota,
              createdById: context.user.id,
            },
          });
        }
      }

      await tx.paymentEntry.updateMany({
        where: {
          organizationId: orgId,
          saleId: sale.id,
          status: { not: "CANCELLED" },
        },
        data: { status: "CANCELLED" },
      });
    });

    return { saleNumber: sale.saleNumber };
  });
