-- WMS do galpão (spec wms-galpao): só colunas e valores de enum, nenhuma tabela.
CREATE TYPE "SpacePurpose" AS ENUM ('LOJA', 'WMS');

ALTER TYPE "MapObjectType" ADD VALUE 'PALLET_RACK';
ALTER TYPE "FixtureKind" ADD VALUE 'PORTA_PALETE';

ALTER TABLE "floor_plans"
  ADD COLUMN "purpose" "SpacePurpose" NOT NULL DEFAULT 'LOJA',
  ADD COLUMN "branchCode" TEXT,
  ADD COLUMN "ceilingHeightM" DOUBLE PRECISION,
  ADD COLUMN "addressMask" TEXT;
CREATE INDEX "floor_plans_organizationId_purpose_idx" ON "floor_plans"("organizationId", "purpose");

ALTER TABLE "planograms"
  ADD COLUMN "purpose" "SpacePurpose" NOT NULL DEFAULT 'LOJA',
  ADD COLUMN "floorPlanId" TEXT;
ALTER TABLE "planograms"
  ADD CONSTRAINT "planograms_floorPlanId_fkey" FOREIGN KEY ("floorPlanId") REFERENCES "floor_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "planograms_organizationId_purpose_floorPlanId_idx" ON "planograms"("organizationId", "purpose", "floorPlanId");

ALTER TABLE "planogram_items"
  ADD COLUMN "quantity" DECIMAL(14,3),
  ADD COLUMN "lot" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3);
CREATE INDEX "planogram_items_organizationId_expiresAt_idx" ON "planogram_items"("organizationId", "expiresAt");
