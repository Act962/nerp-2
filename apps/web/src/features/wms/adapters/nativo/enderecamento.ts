// Endereçar e mover lote no galpão do próprio NERP (specs wms-galpao, wms-p0-fidelidade). Endereçar diz em que
// apartamento está parte do saldo: não muda o saldo, e a soma dos endereços do galpão não passa do saldo.
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/db";
import type {
  EnderecarInput,
  MoverLoteInput,
} from "../../ports/galpao-comandos";
import { motivoParaRecusarNoPicking } from "../../domain/enderecamento";
import type { EscopoNativo } from "./escopo";
import { movePlanogramItem } from "./mover-lote";
import { findWmsShelf, nextShelfPosition } from "./nivel";
import { addressedQuantityOf, referenceStockOf } from "./saldo-do-endereco";

export async function enderecar(escopo: EscopoNativo, input: EnderecarInput) {
  const { organizationId } = escopo;
  const product = await prisma.product.findFirst({
    where: { id: input.productId, organizationId },
    select: {
      id: true,
      currentStock: true,
      packWidthMm: true,
      packHeightMm: true,
      packDepthMm: true,
    },
  });
  if (!product)
    throw new ORPCError("NOT_FOUND", { message: "Produto não encontrado" });

  const item = await prisma.$transaction(async (tx) => {
    const shelf = await findWmsShelf(tx, organizationId, input.shelfId);
    if (!shelf)
      throw new ORPCError("NOT_FOUND", { message: "Endereço não encontrado" });
    const pickingRefusal = motivoParaRecusarNoPicking(
      shelf,
      product.id,
      shelf.fixedProductName,
    );
    if (pickingRefusal)
      throw new ORPCError("BAD_REQUEST", { message: pickingRefusal });
    if (shelf.floorPlanId) {
      const [stock, addressed] = await Promise.all([
        referenceStockOf(tx, organizationId, product.id, shelf.branchCode),
        addressedQuantityOf(tx, organizationId, product.id, shelf.floorPlanId),
      ]);
      const free = Math.max(0, stock - addressed);
      if (input.quantity > free) {
        throw new ORPCError("BAD_REQUEST", {
          message: `Saldo ${shelf.branchCode ? "da filial" : "do produto"}: ${stock.toLocaleString("pt-BR")}; já endereçado: ${addressed.toLocaleString("pt-BR")}. Cabem no máximo ${free.toLocaleString("pt-BR")}.`,
        });
      }
    }
    const created = await tx.planogramItem.create({
      data: {
        organizationId,
        planogramId: shelf.planogramId,
        shelfId: shelf.shelfId,
        productId: product.id,
        position: await nextShelfPosition(tx, shelf.shelfId),
        widthMm: product.packWidthMm ?? 0,
        heightMm: product.packHeightMm ?? 0,
        depthMm: product.packDepthMm ?? 0,
        quantity: input.quantity,
        lot: input.lot || null,
        expiresAt: input.expiresAt,
      },
      select: { id: true },
    });
    await tx.stockMovement.create({
      data: {
        organizationId,
        productId: product.id,
        type: "TRANSFERENCIA",
        quantity: input.quantity,
        previousStock: product.currentStock,
        newStock: product.currentStock,
        toAddress: shelf.address,
        lot: input.lot || null,
        notes: `Endereçado em ${shelf.address}${input.lot ? ` · lote ${input.lot}` : ""}`,
        createdById: escopo.userId,
      },
    });
    return created;
  });
  return { id: item.id };
}

export async function moverLote(escopo: EscopoNativo, input: MoverLoteInput) {
  await prisma.$transaction((tx) =>
    movePlanogramItem(tx, {
      organizationId: escopo.organizationId,
      userId: escopo.userId,
      itemId: input.lotId,
      toShelfId: input.toShelfId,
      quantity: input.quantity,
    }),
  );
  return { id: input.lotId };
}
