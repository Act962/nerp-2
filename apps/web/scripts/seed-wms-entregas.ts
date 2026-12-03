/**
 * Dados de teste das entregas do WMS (spec wms-entregas): 5 docas na planta do galpão de teste, frota, motoristas
 * (CLT e terceiro) e 3 cargas abertas com pedidos confirmados. Pode rodar de novo: não duplica.
 *
 * Uso: npx tsx --env-file=.env scripts/seed-wms-entregas.ts
 */
import prisma from "@/lib/db";

const FLOOR_PLAN_ID = "cmw0ye2v10000wh4ya7vc1hvn"; // CD Teste WMS (Gotham)
const DOCK_COUNT = 5;

async function main() {
  const plan = await prisma.floorPlan.findUniqueOrThrow({ where: { id: FLOOR_PLAN_ID }, select: { organizationId: true, widthM: true, heightM: true } });
  const organizationId = plan.organizationId;
  const owner = await prisma.member.findFirstOrThrow({ where: { organizationId }, orderBy: { createdAt: "asc" }, select: { userId: true } });
  const layer = await prisma.mapObject.findFirstOrThrow({ where: { floorPlanId: FLOOR_PLAN_ID }, select: { layerId: true } });

  const docks = [];
  for (let index = 0; index < DOCK_COUNT; index++) {
    const name = `Doca ${index + 1}`;
    const existing = await prisma.mapObject.findFirst({ where: { floorPlanId: FLOOR_PLAN_ID, type: "EXIT", name }, select: { id: true } });
    docks.push(
      existing ??
        (await prisma.mapObject.create({
          data: {
            organizationId,
            floorPlanId: FLOOR_PLAN_ID,
            layerId: layer.layerId,
            type: "EXIT",
            name,
            geometry: { kind: "RECT", x: 11.6 + index * 4.2, y: plan.heightM - 0.8, width: 3.4, height: 0.8, rotation: 0 },
          },
          select: { id: true },
        })),
    );
  }

  const carrier =
    (await prisma.supplier.findFirst({ where: { organizationId, name: "Transportadora Rota Norte" }, select: { id: true } })) ??
    (await prisma.supplier.create({ data: { organizationId, name: "Transportadora Rota Norte" }, select: { id: true } }));

  const vehicleSpecs = [
    { plate: "QWE1A23", kind: "BAU" as const, model: "VW Delivery 11.180", capacityKg: 6000, carrierId: null },
    { plate: "RTY4B56", kind: "TRUCK" as const, model: "Mercedes Atego 2430", capacityKg: 14000, carrierId: carrier.id },
    { plate: "UIO7C89", kind: "VAN" as const, model: "Renault Master", capacityKg: 1500, carrierId: null },
  ];
  const vehicles = [];
  for (const spec of vehicleSpecs) {
    vehicles.push(await prisma.vehicle.upsert({ where: { organizationId_plate: { organizationId, plate: spec.plate } }, create: { organizationId, ...spec }, update: {}, select: { id: true } }));
  }

  const driverSpecs = [
    { name: "Marcos Pereira", employment: "CLT" as const, phone: "(86) 99811-2233", carrierId: null },
    { name: "Raimundo Sousa", employment: "TERCEIRO" as const, phone: "(86) 99922-3344", carrierId: carrier.id },
    { name: "Josué Nunes", employment: "CLT" as const, phone: "(86) 99733-4455", carrierId: null },
  ];
  const drivers = [];
  for (const spec of driverSpecs) {
    const existing = await prisma.collaborator.findFirst({ where: { organizationId, name: spec.name }, select: { id: true } });
    drivers.push(existing ?? (await prisma.collaborator.create({ data: { organizationId, role: "Motorista", ...spec }, select: { id: true } })));
  }

  const sales = await prisma.sale.findMany({
    where: { organizationId, status: { in: ["CONFIRMED", "PROCESSING"] }, deliveryLoadId: null },
    orderBy: { saleNumber: "asc" },
    take: 7,
    select: { id: true },
  });
  const loadPlan = [
    { dock: 0, vehicle: 0, driver: 0, status: "LOADING" as const, sales: sales.slice(0, 3) },
    { dock: 2, vehicle: 1, driver: 1, status: "AT_DOCK" as const, sales: sales.slice(3, 5) },
    { dock: 3, vehicle: 2, driver: 2, status: "LOADED" as const, sales: sales.slice(5, 7) },
  ];
  for (const entry of loadPlan) {
    const busy = await prisma.deliveryLoad.findFirst({ where: { dockId: docks[entry.dock].id, status: { in: ["AT_DOCK", "LOADING", "LOADED"] } }, select: { id: true } });
    if (busy) continue;
    const load = await prisma.deliveryLoad.create({
      data: { organizationId, floorPlanId: FLOOR_PLAN_ID, dockId: docks[entry.dock].id, vehicleId: vehicles[entry.vehicle].id, driverId: drivers[entry.driver].id, status: entry.status, createdById: owner.userId },
      select: { id: true },
    });
    await prisma.sale.updateMany({ where: { id: { in: entry.sales.map((sale) => sale.id) } }, data: { deliveryLoadId: load.id } });
  }
  console.log("Docas, frota e cargas de teste prontas.");
}

main().finally(() => prisma.$disconnect());
