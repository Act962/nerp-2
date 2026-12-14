-- Cancelamento de venda com histórico: quem cancelou, por quê, e o estorno no
-- caixa. Idempotente: o Neon de dev pode já ter recebido parte disto.
ALTER TYPE "CashMovementType" ADD VALUE IF NOT EXISTS 'ESTORNO';

ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "cancelled_by_id" TEXT;
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "cancellation_reason" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_cancelled_by_id_fkey'
  ) THEN
    ALTER TABLE "sales" ADD CONSTRAINT "sales_cancelled_by_id_fkey"
      FOREIGN KEY ("cancelled_by_id") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
