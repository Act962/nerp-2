// Nível de um apartamento do WMS (PlanogramShelf de uma rua WMS da organização), com o endereço já montado.
import type { Prisma } from "@/generated/prisma/client";
import { formatAddress, streetCodeOf } from "@/features/wms/lib/address";
import { papelDoEndereco } from "../../domain/enderecamento";

export async function findWmsShelf(
  db: Prisma.TransactionClient,
  organizationId: string,
  shelfId: string,
) {
  const shelf = await db.planogramShelf.findFirst({
    where: {
      id: shelfId,
      organizationId,
      module: { fixture: { planogram: { purpose: "WMS" } } },
    },
    select: {
      id: true,
      index: true,
      fixedProductId: true,
      fixedProduct: { select: { name: true } },
      module: {
        select: {
          index: true,
          fixture: {
            select: {
              order: true,
              mapObject: { select: { type: true } },
              planogram: {
                select: {
                  id: true,
                  code: true,
                  floorPlan: {
                    select: {
                      id: true,
                      addressMask: true,
                      branchCode: true,
                      addressingMode: true,
                      pickingMaxLevel: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!shelf) return null;
  const { fixture } = shelf.module;
  const floorPlan = fixture.planogram.floorPlan;
  return {
    /** Spec wms-p2c: picking, pulmão ou `null` (variável ou área de chão), e o produto fixo do picking. */
    role: papelDoEndereco({
      mode: floorPlan?.addressingMode ?? "VARIAVEL",
      pickingMaxLevel: floorPlan?.pickingMaxLevel ?? 1,
      level: shelf.index + 1,
      isFloorArea:
        !!fixture.mapObject && fixture.mapObject.type !== "PALLET_RACK",
    }),
    fixedProductId: shelf.fixedProductId,
    fixedProductName: shelf.fixedProduct?.name ?? null,
    shelfId: shelf.id,
    planogramId: fixture.planogram.id,
    floorPlanId: fixture.planogram.floorPlan?.id ?? null,
    branchCode: fixture.planogram.floorPlan?.branchCode ?? null,
    address: formatAddress(fixture.planogram.floorPlan?.addressMask, {
      street: streetCodeOf(fixture.planogram.code),
      building: fixture.order,
      level: shelf.index + 1,
      position: shelf.module.index + 1,
    }),
  };
}

/** Próxima posição livre no nível: `(shelfId, position)` é único. */
export async function nextShelfPosition(
  db: Prisma.TransactionClient,
  shelfId: string,
) {
  const last = await db.planogramItem.findFirst({
    where: { shelfId },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return (last?.position ?? -1) + 1;
}
