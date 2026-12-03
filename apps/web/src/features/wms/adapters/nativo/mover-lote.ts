// Mover um lote entre endereços do WMS (ou retirar do endereço), dentro de uma transação. Usado pelo "Mover" do painel
// do endereço e pelas ocorrências (spec wms-p1-ocorrencias), que levam o lote para Avarias ou Vencidos e de volta.
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import { motivoParaRecusarNoPicking } from "@/features/wms/domain/enderecamento";
import {
  findWmsShelf,
  nextShelfPosition,
} from "@/features/wms/adapters/nativo/nivel";

interface MoveInput {
  organizationId: string;
  userId: string;
  itemId: string;
  /** `null` = retirar do endereço. */
  toShelfId: string | null;
  /** Sem quantidade (ou com tudo) o lote muda de lugar; com parte, divide em dois mantendo lote e validade. */
  quantity?: number;
  occurrenceId?: string | null;
  /** Venda que a separação atende (histórico). */
  saleId?: string | null;
  /** Para onde foi quando sai do galpão (`toShelfId` nulo), ex.: "Carga ABC1D23". */
  destinationLabel?: string | null;
}

export async function movePlanogramItem(
  tx: Prisma.TransactionClient,
  input: MoveInput,
) {
  const { organizationId } = input;
  const item = await tx.planogramItem.findFirst({
    where: { id: input.itemId, organizationId, planogram: { purpose: "WMS" } },
    select: {
      id: true,
      shelfId: true,
      productId: true,
      quantity: true,
      lot: true,
      expiresAt: true,
      widthMm: true,
      heightMm: true,
      depthMm: true,
      product: { select: { currentStock: true } },
    },
  });
  if (!item)
    throw new ORPCError("NOT_FOUND", {
      message: "Produto não encontrado no endereço",
    });
  const from = await findWmsShelf(tx, organizationId, item.shelfId);
  const available = Number(item.quantity ?? 0);
  const moved = Math.min(input.quantity ?? available, available);
  const isWhole = moved >= available;

  let toAddress: string | null = null;
  /** Lote que ficou no destino (o mesmo, se mudou inteiro; um novo, se dividiu). */
  let movedItemId: string | null = null;
  if (input.toShelfId) {
    const to = await findWmsShelf(tx, organizationId, input.toShelfId);
    if (!to)
      throw new ORPCError("NOT_FOUND", {
        message: "Endereço de destino não encontrado",
      });
    const pickingRefusal = motivoParaRecusarNoPicking(
      to,
      item.productId,
      to.fixedProductName,
    );
    if (pickingRefusal)
      throw new ORPCError("BAD_REQUEST", { message: pickingRefusal });
    toAddress = to.address;
    const position = await nextShelfPosition(tx, to.shelfId);
    if (isWhole) {
      await tx.planogramItem.update({
        where: { id: item.id },
        data: { shelfId: to.shelfId, planogramId: to.planogramId, position },
      });
      movedItemId = item.id;
    } else {
      const created = await tx.planogramItem.create({
        data: {
          organizationId,
          planogramId: to.planogramId,
          shelfId: to.shelfId,
          productId: item.productId,
          position,
          widthMm: item.widthMm,
          heightMm: item.heightMm,
          depthMm: item.depthMm,
          quantity: moved,
          lot: item.lot,
          expiresAt: item.expiresAt,
        },
        select: { id: true },
      });
      movedItemId = created.id;
    }
  } else if (isWhole) {
    await tx.planogramItem.delete({ where: { id: item.id } });
  }
  if (!isWhole)
    await tx.planogramItem.update({
      where: { id: item.id },
      data: { quantity: available - moved },
    });

  await tx.stockMovement.create({
    data: {
      organizationId,
      productId: item.productId,
      type: "TRANSFERENCIA",
      quantity: moved,
      previousStock: item.product.currentStock,
      newStock: item.product.currentStock,
      fromAddress: from?.address ?? null,
      toAddress: toAddress ?? input.destinationLabel ?? null,
      lot: item.lot,
      occurrenceId: input.occurrenceId ?? null,
      saleId: input.saleId ?? null,
      notes: toAddress
        ? `Endereço ${from?.address ?? "?"} → ${toAddress}`
        : input.destinationLabel
          ? `Saiu do endereço ${from?.address ?? "?"}: ${input.destinationLabel}`
          : `Retirado do endereço ${from?.address ?? "?"}`,
      createdById: input.userId,
    },
  });
  return { movedItemId, fromAddress: from?.address ?? null, toAddress, moved };
}
