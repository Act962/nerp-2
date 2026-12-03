-- Carga com quem e quando (spec wms-p0-fidelidade): data e usuário de cada etapa. Só colunas opcionais.
ALTER TABLE "delivery_loads" ADD COLUMN "loadingStartedAt" TIMESTAMP(3);
ALTER TABLE "delivery_loads" ADD COLUMN "loadingStartedById" TEXT;
ALTER TABLE "delivery_loads" ADD COLUMN "loadedAt" TIMESTAMP(3);
ALTER TABLE "delivery_loads" ADD COLUMN "loadedById" TEXT;
ALTER TABLE "delivery_loads" ADD COLUMN "dispatchedById" TEXT;
ALTER TABLE "delivery_loads" ADD COLUMN "deliveredById" TEXT;

-- Versão do galpão lê o último movimento da organização (spec wms-p0-fidelidade).
CREATE INDEX "stock_movements_organizationId_createdAt_idx" ON "stock_movements"("organizationId", "createdAt");
