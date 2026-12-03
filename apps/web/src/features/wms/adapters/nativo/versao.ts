// Versão do galpão (spec wms-p0-fidelidade): o Órbita Station pergunta "mudou?" e só baixa o galpão inteiro quando a
// versão muda. Só datas e contagens, sem dado de negócio. Aproximada de propósito: o que não passa por estas tabelas
// aparece na leitura completa seguinte, que o Órbita faz pelo menos a cada 10 minutos.
import { OPEN_LOAD_STATUSES } from "@/features/wms/adapters/nativo/cargas";
import prisma from "@/lib/db";

const toStamp = (date: Date | null | undefined) => date?.getTime() ?? 0;

export async function loadWarehouseVersion(
  organizationId: string,
  floorPlanId: string,
) {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "WMS" },
    select: { updatedAt: true, branchCode: true },
  });
  if (!floorPlan) return null;
  const streetFilter = { organizationId, purpose: "WMS" as const, floorPlanId };
  const openLoadFilter = {
    organizationId,
    floorPlanId,
    status: { in: [...OPEN_LOAD_STATUSES] },
  };
  const [
    lastMovement,
    streets,
    objects,
    loads,
    occurrences,
    itemCount,
    fixtureCount,
    openLoadCount,
    openLoadSaleCount,
    branchSync,
    loadVehicles,
  ] = await Promise.all([
    prisma.stockMovement.findFirst({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.planogram.aggregate({
      where: streetFilter,
      _max: { updatedAt: true },
    }),
    prisma.mapObject.aggregate({
      where: { organizationId, floorPlanId },
      _max: { updatedAt: true },
    }),
    prisma.deliveryLoad.aggregate({
      where: { organizationId, floorPlanId },
      _max: { updatedAt: true },
    }),
    prisma.stockOccurrence.aggregate({
      where: { organizationId, floorPlanId },
      _max: { updatedAt: true },
    }),
    prisma.planogramItem.count({
      where: { organizationId, planogram: streetFilter },
    }),
    prisma.planogramFixture.count({
      where: { organizationId, planogram: streetFilter },
    }),
    prisma.deliveryLoad.count({ where: openLoadFilter }),
    prisma.sale.count({
      where: { organizationId, deliveryLoad: openLoadFilter },
    }),
    floorPlan.branchCode
      ? prisma.productBranchStock.aggregate({
          where: { organizationId, branchCode: floorPlan.branchCode },
          _max: { syncedAt: true },
        })
      : null,
    // Cor e logo do baú (specs/station-galpao.md, seção 7) mudam no veículo, não na carga.
    prisma.vehicle.aggregate({
      where: { organizationId, loads: { some: openLoadFilter } },
      _max: { updatedAt: true },
    }),
  ]);
  const version = [
    toStamp(floorPlan.updatedAt),
    toStamp(lastMovement?.createdAt),
    toStamp(streets._max.updatedAt),
    toStamp(objects._max.updatedAt),
    toStamp(loads._max.updatedAt),
    toStamp(occurrences._max.updatedAt),
    toStamp(branchSync?._max.syncedAt),
    toStamp(loadVehicles._max.updatedAt),
    itemCount,
    fixtureCount,
    openLoadCount,
    openLoadSaleCount,
  ].join(".");
  return { version, checkedAt: new Date().toISOString() };
}
