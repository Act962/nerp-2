import type { PaymentMethod } from "@/generated/prisma/enums";

/**
 * Forma de pagamento que decide a tabela de preço da venda, ou null.
 *
 * Só uma venda paga numa forma só ganha o preço daquela forma. No pagamento
 * misto vale o preço normal: senão bastava pagar R$ 1 no PIX para levar o
 * carrinho inteiro com o desconto do PIX.
 */
export function pricingMethodFromPayments(
  payments: ReadonlyArray<{ method: PaymentMethod }>,
): PaymentMethod | null {
  const methods = new Set(payments.map((p) => p.method));
  if (methods.size !== 1) return null;
  const [only] = methods;
  return only ?? null;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "PIX",
  DEBITO: "Débito",
  CREDITO: "Crédito",
  BOLETO: "Boleto",
  TRANSFERENCIA: "Transferência",
  OUTROS: "Outros",
};
