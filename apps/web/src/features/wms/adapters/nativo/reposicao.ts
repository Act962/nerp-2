// Picking fixo e reposição (spec wms-p2c). Roda dentro da transação de quem baixou o picking (concluir separação):
// só leituras e escritas no banco, nada de rede. A reposição nasce por evento, sem cron varrendo a tabela.
import type { Prisma } from "@/generated/prisma/client";
import { quantidadeDeReposicao } from "../../domain/enderecamento";
import { ordemFefo } from "../../domain/separacao";
import { findWmsShelf } from "./nivel";

const OPEN_TASK_STATUSES = ["PENDENTE", "EM_ANDAMENTO"] as const;
const OPEN_OCCURRENCE_STATUSES = ["BLOQUEADA", "AGUARDANDO_APROVACAO"] as const;

/** O picking do produto no galpão, se o galpão é misto e o endereço está num nível de picking. */
export async function pickingDoProduto(
  tx: Prisma.TransactionClient,
  organizationId: string,
  floorPlanId: string,
  productId: string,
) {
  const floorPlan = await tx.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId },
    select: { addressingMode: true, pickingMaxLevel: true },
  });
  if (floorPlan?.addressingMode !== "MISTO") return null;
  const shelf = await tx.planogramShelf.findFirst({
    where: {
      organizationId,
      fixedProductId: productId,
      index: { lt: floorPlan.pickingMaxLevel },
      module: { fixture: { planogram: { purpose: "WMS", floorPlanId } } },
    },
    select: {
      id: true,
      pickingMinQty: true,
      pickingMaxQty: true,
      items: { where: { productId }, select: { quantity: true } },
    },
  });
  if (!shelf) return null;
  const wmsShelf = await findWmsShelf(tx, organizationId, shelf.id);
  if (!wmsShelf) return null;
  return {
    shelfId: shelf.id,
    address: wmsShelf.address,
    min: shelf.pickingMinQty === null ? null : Number(shelf.pickingMinQty),
    max: shelf.pickingMaxQty === null ? null : Number(shelf.pickingMaxQty),
    balance: shelf.items.reduce(
      (total, item) => total + Number(item.quantity ?? 0),
      0,
    ),
  };
}

/**
 * Picking abaixo do mínimo: uma tarefa de reposição do pulmão (lote que vence primeiro) até o máximo. Se já existe
 * reposição aberta para o picking, não cria outra.
 */
export async function criarReposicaoSeFaltar(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
  floorPlanId: string,
  productId: string,
) {
  const picking = await pickingDoProduto(
    tx,
    organizationId,
    floorPlanId,
    productId,
  );
  if (!picking) return;
  const quantity = quantidadeDeReposicao(
    picking.balance,
    picking.min,
    picking.max,
  );
  if (quantity === null) return;
  const alreadyOpen = await tx.warehouseTask.count({
    where: {
      organizationId,
      floorPlanId,
      type: "REPOSICAO",
      productId,
      toAddress: picking.address,
      status: { in: [...OPEN_TASK_STATUSES] },
    },
  });
  if (alreadyOpen > 0) return;

  // Lotes do pulmão: porta-palete (não área de chão), fora do picking, menos o que já está bloqueado ou reservado.
  const lots = await tx.planogramItem.findMany({
    where: {
      organizationId,
      productId,
      shelfId: { not: picking.shelfId },
      planogram: { purpose: "WMS", floorPlanId },
      // Porta-palete (com ou sem objeto na planta); áreas de chão como expedição e avarias não são pulmão.
      shelf: {
        module: {
          fixture: {
            OR: [{ mapObjectId: null }, { mapObject: { type: "PALLET_RACK" } }],
          },
        },
      },
    },
    select: {
      id: true,
      shelfId: true,
      quantity: true,
      lot: true,
      expiresAt: true,
      occurrences: {
        where: { status: { in: [...OPEN_OCCURRENCE_STATUSES] } },
        select: { quantity: true },
      },
      warehouseTasks: {
        where: { status: { in: [...OPEN_TASK_STATUSES] } },
        select: { quantity: true },
      },
    },
  });
  const candidates = await Promise.all(
    lots.map(async (lot) => ({
      lot,
      address:
        (await findWmsShelf(tx, organizationId, lot.shelfId))?.address ?? "",
      available:
        Number(lot.quantity ?? 0) -
        lot.occurrences.reduce(
          (total, occurrence) => total + Number(occurrence.quantity),
          0,
        ) -
        lot.warehouseTasks.reduce(
          (total, task) => total + Number(task.quantity),
          0,
        ),
    })),
  );
  const source = candidates
    .filter((candidate) => candidate.available > 0 && candidate.address)
    .sort((first, second) =>
      ordemFefo(
        {
          lotId: first.lot.id,
          productId,
          address: first.address,
          lot: first.lot.lot,
          expiresAt: first.lot.expiresAt,
          available: first.available,
        },
        {
          lotId: second.lot.id,
          productId,
          address: second.address,
          lot: second.lot.lot,
          expiresAt: second.lot.expiresAt,
          available: second.available,
        },
      ),
    )[0];
  if (!source) return;
  await tx.warehouseTask.create({
    data: {
      organizationId,
      floorPlanId,
      type: "REPOSICAO",
      productId,
      lotId: source.lot.id,
      lot: source.lot.lot,
      fromAddress: source.address,
      toAddress: picking.address,
      quantity: Math.min(quantity, source.available),
      createdById: userId,
    },
  });
}
