import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ default: {} }));

const { summarizeSession } = await import("./_access");

describe("summarizeSession", () => {
  it("venda cancelada sai do total e, em dinheiro, da gaveta", () => {
    const summary = summarizeSession(100, [
      { type: "VENDA", amount: 30, paymentMethod: "DINHEIRO" },
      { type: "VENDA", amount: 46.89, paymentMethod: "PIX" },
      { type: "ESTORNO", amount: 30, paymentMethod: "DINHEIRO" },
      { type: "ESTORNO", amount: 46.89, paymentMethod: "PIX" },
    ]);
    expect(summary.salesTotal).toBeCloseTo(0);
    expect(summary.salesCash).toBeCloseTo(0);
    expect(summary.expectedCash).toBeCloseTo(100);
  });
});
