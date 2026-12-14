import { describe, expect, it } from "vitest";
import {
  amountToCover,
  coveredByPayment,
  mixedRemaining,
  mixedTolerance,
  tableDiscountPercent,
} from "./mixed-payment-discount";

describe("tableDiscountPercent", () => {
  it("é quanto o carrinho cai na tabela da forma", () => {
    expect(tableDiscountPercent(45, 43)).toBe(4.44);
    expect(tableDiscountPercent(100, 90)).toBe(10);
  });

  it("tabela igual ou mais cara não dá desconto", () => {
    expect(tableDiscountPercent(45, 45)).toBe(0);
    expect(tableDiscountPercent(45, 47)).toBe(0);
    expect(tableDiscountPercent(0, 0)).toBe(0);
  });
});

describe("pagamento misto com desconto por forma", () => {
  it("a parte com desconto cobre mais da conta do que o valor pago", () => {
    expect(coveredByPayment(50, 0)).toBe(50);
    expect(coveredByPayment(48, 4)).toBeCloseTo(50, 10);
  });

  it("o restante fecha a conta somando as partes cobertas", () => {
    const total = 89.74;
    const pix = { amount: 50, discountPercent: 4.4 };
    const restanteNoCredito = mixedRemaining(total, [pix]);
    const credito = { amount: amountToCover(restanteNoCredito, 0) };
    expect(Math.abs(mixedRemaining(total, [pix, credito]))).toBeLessThanOrEqual(
      mixedTolerance(2),
    );
    expect(credito.amount).toBe(37.44);
  });

  it("'Restante' numa forma com desconto cobra o valor já descontado", () => {
    expect(amountToCover(100, 10)).toBe(90);
    expect(amountToCover(0, 10)).toBe(0);
    expect(amountToCover(-5, 0)).toBe(0);
  });

  it("tudo numa forma só pelo 'Restante' quita a conta", () => {
    const total = 67;
    const amount = amountToCover(total, 4.48);
    expect(
      Math.abs(mixedRemaining(total, [{ amount, discountPercent: 4.48 }])),
    ).toBeLessThanOrEqual(mixedTolerance(1));
  });
});
