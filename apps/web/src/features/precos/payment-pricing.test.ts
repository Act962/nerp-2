import { describe, expect, it } from "vitest";
import { pricingMethodFromPayments } from "./payment-pricing";

describe("pricingMethodFromPayments", () => {
  it("devolve a forma quando a venda é paga numa forma só", () => {
    expect(pricingMethodFromPayments([{ method: "PIX" }])).toBe("PIX");
  });

  it("trata duas linhas da mesma forma como forma única", () => {
    expect(
      pricingMethodFromPayments([
        { method: "DINHEIRO" },
        { method: "DINHEIRO" },
      ]),
    ).toBe("DINHEIRO");
  });

  it("devolve null no pagamento misto, que fica no preço normal", () => {
    expect(
      pricingMethodFromPayments([{ method: "PIX" }, { method: "CREDITO" }]),
    ).toBeNull();
  });

  it("devolve null sem pagamento", () => {
    expect(pricingMethodFromPayments([])).toBeNull();
  });
});
