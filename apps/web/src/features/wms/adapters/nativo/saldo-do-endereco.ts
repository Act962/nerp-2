// Endereço × saldo (spec wms-p0-fidelidade): o endereço diz onde está parte do saldo, então a soma dos endereços de um
// galpão não pode passar do saldo de referência dele. Venda e compra não mexem no endereço; a sobra vira divergência.
import type { Prisma } from "@/generated/prisma/client";

/** Saldo de referência do galpão: o da filial quando o galpão tem filial; senão, o do produto. */
export async function referenceStockOf(
  db: Prisma.TransactionClient,
  organizationId: string,
  productId: string,
  branchCode: string | null,
) {
  if (branchCode) {
    const row = await db.productBranchStock.findFirst({
      where: { organizationId, productId, branchCode },
      select: { stock: true },
    });
    return Number(row?.stock ?? 0);
  }
  const product = await db.product.findFirst({
    where: { id: productId, organizationId },
    select: { currentStock: true },
  });
  return Number(product?.currentStock ?? 0);
}

/** Quanto do produto já está endereçado no galpão. */
export async function addressedQuantityOf(
  db: Prisma.TransactionClient,
  organizationId: string,
  productId: string,
  floorPlanId: string,
) {
  const sum = await db.planogramItem.aggregate({
    where: {
      organizationId,
      productId,
      planogram: { purpose: "WMS", floorPlanId },
      // Mercadoria na expedição já foi vendida e separada: não conta como saldo endereçado (spec wms-p2a).
      NOT: { shelf: { module: { fixture: { mapObject: { type: "EXIT" } } } } },
    },
    _sum: { quantity: true },
  });
  return Number(sum._sum.quantity ?? 0);
}
