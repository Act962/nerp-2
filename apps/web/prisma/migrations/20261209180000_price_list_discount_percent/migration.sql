-- Desconto da tabela inteira (% sobre o preço de venda), editável na tela de
-- Tabelas de preço. Idempotente: o Neon de dev pode já ter a coluna.
ALTER TABLE "price_lists" ADD COLUMN IF NOT EXISTS "discount_percent" DECIMAL(5,2);
