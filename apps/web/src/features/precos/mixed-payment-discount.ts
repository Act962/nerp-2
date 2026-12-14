import { round2 } from "@/utils/pricing";

/**
 * Desconto por forma no pagamento misto (puro: tela e servidor usam o mesmo).
 *
 * A tabela de cada forma (PIX/Débito, Espécie...) vira um percentual sobre o
 * carrinho, e ele vale SÓ na parte paga naquela forma. O operador digita o que
 * o cliente entrega em cada forma; essa parte cobre mais da conta do que o
 * valor entregue: R$ 50 no PIX com 4% cobrem R$ 52,08.
 */

/** Percentual da tabela de uma forma: quanto o carrinho cai nela. */
export function tableDiscountPercent(
  baseSubtotal: number,
  methodSubtotal: number,
): number {
  if (baseSubtotal <= 0 || methodSubtotal >= baseSubtotal) return 0;
  return round2((1 - methodSubtotal / baseSubtotal) * 100);
}

/** Quanto da conta (no preço normal) um pagamento com desconto cobre. */
export function coveredByPayment(amount: number, percent: number): number {
  if (percent <= 0) return amount;
  return amount / (1 - percent / 100);
}

export type MixedPart = { amount: number; discountPercent?: number };

/** O que ainda falta da conta, já contando o desconto de cada parte. */
export function mixedRemaining(total: number, parts: MixedPart[]): number {
  const covered = parts.reduce(
    (sum, part) =>
      sum + coveredByPayment(part.amount, part.discountPercent ?? 0),
    0,
  );
  return total - covered;
}

/** Valor a cobrar numa forma para quitar `remaining` com o desconto dela. */
export function amountToCover(remaining: number, percent: number): number {
  if (remaining <= 0) return 0;
  return round2(remaining * (1 - Math.max(0, percent) / 100));
}

/**
 * Folga de arredondamento: cada parte é arredondada ao centavo e, dividida pelo
 * fator de desconto, pode desviar um pouco mais de um centavo.
 */
export function mixedTolerance(parts: number): number {
  return 0.01 * (parts + 1);
}
