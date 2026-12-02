-- WMS: entregas (spec wms-entregas): veículo, carga de entrega e campos de motorista no colaborador.
CREATE TYPE "EmploymentType" AS ENUM ('CLT', 'TERCEIRO');
CREATE TYPE "VehicleKind" AS ENUM ('VAN', 'BAU', 'TRUCK', 'CARRETA');
CREATE TYPE "DeliveryLoadStatus" AS ENUM ('AT_DOCK', 'LOADING', 'LOADED', 'DISPATCHED', 'DELIVERED', 'CANCELLED');

ALTER TABLE "collaborators"
  ADD COLUMN "employment" "EmploymentType",
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "carrierId" TEXT;
ALTER TABLE "collaborators" ADD CONSTRAINT "collaborators_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "vehicles" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "model" TEXT,
    "kind" "VehicleKind" NOT NULL DEFAULT 'BAU',
    "capacityKg" INTEGER,
    "carrierId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "vehicles_organizationId_plate_key" ON "vehicles"("organizationId", "plate");
CREATE INDEX "vehicles_organizationId_isActive_idx" ON "vehicles"("organizationId", "isActive");
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "delivery_loads" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "floorPlanId" TEXT NOT NULL,
    "dockId" TEXT,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT,
    "status" "DeliveryLoadStatus" NOT NULL DEFAULT 'AT_DOCK',
    "arrivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "delivery_loads_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "delivery_loads_organizationId_floorPlanId_status_idx" ON "delivery_loads"("organizationId", "floorPlanId", "status");
CREATE INDEX "delivery_loads_dockId_status_idx" ON "delivery_loads"("dockId", "status");
ALTER TABLE "delivery_loads" ADD CONSTRAINT "delivery_loads_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_loads" ADD CONSTRAINT "delivery_loads_floorPlanId_fkey" FOREIGN KEY ("floorPlanId") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_loads" ADD CONSTRAINT "delivery_loads_dockId_fkey" FOREIGN KEY ("dockId") REFERENCES "map_objects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_loads" ADD CONSTRAINT "delivery_loads_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_loads" ADD CONSTRAINT "delivery_loads_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "collaborators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "sales" ADD COLUMN "deliveryLoadId" TEXT;
CREATE INDEX "sales_deliveryLoadId_idx" ON "sales"("deliveryLoadId");
ALTER TABLE "sales" ADD CONSTRAINT "sales_deliveryLoadId_fkey" FOREIGN KEY ("deliveryLoadId") REFERENCES "delivery_loads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Uma carga aberta por doca e por veículo, garantido no banco (dois cliques ao mesmo tempo não abrem duas).
-- Índice parcial: o Prisma não descreve no schema; fica só na migration.
CREATE UNIQUE INDEX "delivery_loads_open_dock_key" ON "delivery_loads"("dockId") WHERE "status" IN ('AT_DOCK', 'LOADING', 'LOADED') AND "dockId" IS NOT NULL;
CREATE UNIQUE INDEX "delivery_loads_open_vehicle_key" ON "delivery_loads"("vehicleId") WHERE "status" IN ('AT_DOCK', 'LOADING', 'LOADED');
