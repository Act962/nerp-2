// Movimento manual de estoque: movimento e saldo gravados juntos, e só se o saldo ainda é o que foi lido.
import "server-only";
import { ORPCError } from "@orpc/server";
import type { MovementType } from "@/generated/prisma/enums";
import prisma from "@/lib/db";

/** Motivo é obrigatório: o histórico precisa dizer por que o saldo mudou. */
export const MIN_REASON_LENGTH = 3;

interface RegisterMovementInput {
  organizationId: string;
  userId: string;
  productId: string;
  type: MovementType;
  notes: string;
  /** Saldo depois do movimento, a partir do saldo lido. */
  nextStock: (currentStock: number) => number;
}

export interface RegisteredMovement {
  /** `null` quando o saldo já era esse: nada moveu. */
  movementId: string | null;
  previousStock: number;
  newStock: number;
}

export async function registerMovement({
  organizationId,
  userId,
  productId,
  type,
  notes,
  nextStock,
}: RegisterMovementInput): Promise<RegisteredMovement> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, organizationId },
      select: { id: true, currentStock: true },
    });
    if (!product)
      throw new ORPCError("NOT_FOUND", { message: "Produto não encontrado" });

    const previousStock = product.currentStock.toNumber();
    const newStock = nextStock(previousStock);
    if (newStock < 0)
      throw new ORPCError("BAD_REQUEST", { message: "Estoque insuficiente" });
    if (newStock === previousStock)
      return { movementId: null, previousStock, newStock };

    // Só grava se ninguém mexeu no saldo desde a leitura: dois movimentos juntos não se apagam.
    const { count } = await tx.product.updateMany({
      where: {
        id: product.id,
        organizationId,
        currentStock: product.currentStock,
      },
      data: { currentStock: newStock },
    });
    if (count === 0)
      throw new ORPCError("BAD_REQUEST", {
        message: "O saldo mudou enquanto isso. Atualize e tente de novo.",
      });

    const movement = await tx.stockMovement.create({
      data: {
        type,
        quantity: Math.abs(newStock - previousStock),
        productId: product.id,
        notes,
        organizationId,
        createdById: userId,
        previousStock,
        newStock,
      },
      select: { id: true },
    });
    return { movementId: movement.id, previousStock, newStock };
  });
}
