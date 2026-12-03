-- Endereçamento variável ou misto (spec wms-p2c): modo do galpão e picking fixo no endereço. Só adiciona colunas;
-- os galpões que já existem ficam VARIAVEL, como antes.

-- CreateEnum
CREATE TYPE "WmsAddressingMode" AS ENUM ('VARIAVEL', 'MISTO');

-- AlterTable
ALTER TABLE "floor_plans" ADD COLUMN     "addressingMode" "WmsAddressingMode" NOT NULL DEFAULT 'VARIAVEL',
ADD COLUMN     "pickingMaxLevel" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "planogram_shelves" ADD COLUMN     "fixedProductId" TEXT,
ADD COLUMN     "pickingMaxQty" DECIMAL(14,3),
ADD COLUMN     "pickingMinQty" DECIMAL(14,3);

-- CreateIndex
CREATE INDEX "planogram_shelves_fixedProductId_idx" ON "planogram_shelves"("fixedProductId");

-- AddForeignKey
ALTER TABLE "planogram_shelves" ADD CONSTRAINT "planogram_shelves_fixedProductId_fkey" FOREIGN KEY ("fixedProductId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
