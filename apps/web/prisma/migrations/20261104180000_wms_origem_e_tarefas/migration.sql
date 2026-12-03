-- Gêmeo operacional (spec wms-p2a): origem e id externo nas tabelas do WMS (espelho do ERP do cliente sem duplicar)
-- e tarefas de armazém genéricas. Os registros que já existem ficam source = NERP.

-- CreateEnum
CREATE TYPE "WmsSource" AS ENUM ('NERP', 'ERP');

-- CreateEnum
CREATE TYPE "WarehouseTaskType" AS ENUM ('SEPARACAO', 'CONFERENCIA', 'ARMAZENAGEM', 'REPOSICAO', 'CARREGAMENTO', 'MOVIMENTACAO', 'INVENTARIO');

-- CreateEnum
CREATE TYPE "WarehouseTaskStatus" AS ENUM ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA', 'CANCELADA');

-- AlterTable
ALTER TABLE "delivery_loads" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "source" "WmsSource" NOT NULL DEFAULT 'NERP';

-- AlterTable
ALTER TABLE "floor_plans" ADD COLUMN     "source" "WmsSource" NOT NULL DEFAULT 'NERP',
ADD COLUMN     "sourceSyncedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "planogram_items" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "source" "WmsSource" NOT NULL DEFAULT 'NERP',
ADD COLUMN     "sourcePayload" JSONB;

-- AlterTable
ALTER TABLE "stock_occurrences" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "source" "WmsSource" NOT NULL DEFAULT 'NERP';

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "source" "WmsSource" NOT NULL DEFAULT 'NERP';

-- CreateTable
CREATE TABLE "warehouse_tasks" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "floorPlanId" TEXT NOT NULL,
    "source" "WmsSource" NOT NULL DEFAULT 'NERP',
    "externalId" TEXT,
    "sourcePayload" JSONB,
    "type" "WarehouseTaskType" NOT NULL,
    "status" "WarehouseTaskStatus" NOT NULL DEFAULT 'PENDENTE',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "deliveryLoadId" TEXT,
    "saleId" TEXT,
    "saleItemId" TEXT,
    "productId" TEXT NOT NULL,
    "lotId" TEXT,
    "fromAddress" TEXT,
    "toAddress" TEXT,
    "lot" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "doneQuantity" DECIMAL(14,3),
    "assigneeId" TEXT,
    "assigneeName" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "scannedAt" TIMESTAMP(3),
    "scannedAddress" TEXT,
    "occurrenceId" TEXT,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouse_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "warehouse_tasks_organizationId_floorPlanId_status_idx" ON "warehouse_tasks"("organizationId", "floorPlanId", "status");

-- CreateIndex
CREATE INDEX "warehouse_tasks_organizationId_assigneeId_status_idx" ON "warehouse_tasks"("organizationId", "assigneeId", "status");

-- CreateIndex
CREATE INDEX "warehouse_tasks_deliveryLoadId_idx" ON "warehouse_tasks"("deliveryLoadId");

-- CreateIndex
CREATE INDEX "warehouse_tasks_lotId_status_idx" ON "warehouse_tasks"("lotId", "status");

-- CreateIndex
CREATE INDEX "warehouse_tasks_organizationId_completedAt_idx" ON "warehouse_tasks"("organizationId", "completedAt");

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_floorPlanId_fkey" FOREIGN KEY ("floorPlanId") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "planogram_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_deliveryLoadId_fkey" FOREIGN KEY ("deliveryLoadId") REFERENCES "delivery_loads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_saleItemId_fkey" FOREIGN KEY ("saleItemId") REFERENCES "sale_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_tasks" ADD CONSTRAINT "warehouse_tasks_occurrenceId_fkey" FOREIGN KEY ("occurrenceId") REFERENCES "stock_occurrences"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Espelho idempotente: o mesmo registro do ERP grava uma linha só (só quando há id externo).
CREATE UNIQUE INDEX "planogram_items_source_externalId_key" ON "planogram_items"("organizationId", "source", "externalId") WHERE "externalId" IS NOT NULL;
CREATE UNIQUE INDEX "delivery_loads_source_externalId_key" ON "delivery_loads"("organizationId", "source", "externalId") WHERE "externalId" IS NOT NULL;
CREATE UNIQUE INDEX "vehicles_source_externalId_key" ON "vehicles"("organizationId", "source", "externalId") WHERE "externalId" IS NOT NULL;
CREATE UNIQUE INDEX "stock_occurrences_source_externalId_key" ON "stock_occurrences"("organizationId", "source", "externalId") WHERE "externalId" IS NOT NULL;
CREATE UNIQUE INDEX "warehouse_tasks_source_externalId_key" ON "warehouse_tasks"("organizationId", "source", "externalId") WHERE "externalId" IS NOT NULL;
