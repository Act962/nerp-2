-- Ocorrências de estoque (spec wms-p1-ocorrencias): avaria, vencido, bloqueio, quarentena e devolução, com aprovação
-- do descarte. Histórico de estoque ganha endereço de origem e destino, lote e a ocorrência ligada.

-- CreateEnum
CREATE TYPE "OccurrenceType" AS ENUM ('AVARIA', 'VENCIDO', 'BLOQUEIO', 'QUARENTENA', 'DEVOLUCAO');

-- CreateEnum
CREATE TYPE "OccurrenceOrigin" AS ENUM ('RECEBIMENTO', 'ARMAZENAGEM', 'SEPARACAO', 'TRANSPORTE', 'CLIENTE', 'INVENTARIO');

-- CreateEnum
CREATE TYPE "OccurrenceStatus" AS ENUM ('BLOQUEADA', 'AGUARDANDO_APROVACAO', 'DESCARTADA', 'RECUPERADA', 'CANCELADA');

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "fromAddress" TEXT,
ADD COLUMN     "lot" TEXT,
ADD COLUMN     "occurrenceId" TEXT,
ADD COLUMN     "toAddress" TEXT;

-- CreateTable
CREATE TABLE "stock_occurrences" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "floorPlanId" TEXT,
    "productId" TEXT NOT NULL,
    "planogramItemId" TEXT,
    "address" TEXT,
    "lot" TEXT,
    "expiresAt" TIMESTAMP(3),
    "type" "OccurrenceType" NOT NULL,
    "origin" "OccurrenceOrigin" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "reason" TEXT NOT NULL,
    "unitCost" DECIMAL(10,2) NOT NULL,
    "status" "OccurrenceStatus" NOT NULL DEFAULT 'BLOQUEADA',
    "reportedById" TEXT NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "saleId" TEXT,
    "deliveryLoadId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_occurrences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_occurrences_organizationId_status_idx" ON "stock_occurrences"("organizationId", "status");

-- CreateIndex
CREATE INDEX "stock_occurrences_organizationId_productId_status_idx" ON "stock_occurrences"("organizationId", "productId", "status");

-- CreateIndex
CREATE INDEX "stock_occurrences_floorPlanId_status_idx" ON "stock_occurrences"("floorPlanId", "status");

-- CreateIndex
CREATE INDEX "stock_occurrences_organizationId_decidedAt_idx" ON "stock_occurrences"("organizationId", "decidedAt");

-- CreateIndex
CREATE INDEX "stock_occurrences_planogramItemId_idx" ON "stock_occurrences"("planogramItemId");

-- CreateIndex
CREATE INDEX "stock_movements_occurrenceId_idx" ON "stock_movements"("occurrenceId");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_occurrenceId_fkey" FOREIGN KEY ("occurrenceId") REFERENCES "stock_occurrences"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_occurrences" ADD CONSTRAINT "stock_occurrences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_occurrences" ADD CONSTRAINT "stock_occurrences_floorPlanId_fkey" FOREIGN KEY ("floorPlanId") REFERENCES "floor_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_occurrences" ADD CONSTRAINT "stock_occurrences_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_occurrences" ADD CONSTRAINT "stock_occurrences_planogramItemId_fkey" FOREIGN KEY ("planogramItemId") REFERENCES "planogram_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_occurrences" ADD CONSTRAINT "stock_occurrences_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_occurrences" ADD CONSTRAINT "stock_occurrences_deliveryLoadId_fkey" FOREIGN KEY ("deliveryLoadId") REFERENCES "delivery_loads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
