-- Etapa de separação/entrega do pedido do catálogo, vinda do Órbita.
DO $$ BEGIN
  CREATE TYPE "SaleFulfillmentStage" AS ENUM ('SEPARATED', 'READY_FOR_PICKUP', 'ON_ROUTE', 'DELIVERED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "fulfillment_stage" "SaleFulfillmentStage";
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "fulfillment_stage_at" TIMESTAMP(3);
