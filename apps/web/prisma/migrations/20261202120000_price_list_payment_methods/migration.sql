-- Formas de pagamento que puxam esta tabela no PDV (ex.: PIX e Débito → "PIX/Débito").
ALTER TABLE "price_lists" ADD COLUMN IF NOT EXISTS "paymentMethods" "PaymentMethod"[] NOT NULL DEFAULT ARRAY[]::"PaymentMethod"[];
