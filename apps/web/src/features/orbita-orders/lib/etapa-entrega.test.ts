import { describe, expect, it } from "vitest";
import { rotuloDaEtapa, statusDaEtapa } from "./etapa-entrega";

describe("statusDaEtapa", () => {
  it("entregue conclui a venda", () => {
    expect(statusDaEtapa("DELIVERED")).toBe("COMPLETED");
  });

  it("separado, pronto e em rota deixam em andamento", () => {
    expect(statusDaEtapa("SEPARATED")).toBe("PROCESSING");
    expect(statusDaEtapa("READY_FOR_PICKUP")).toBe("PROCESSING");
    expect(statusDaEtapa("ON_ROUTE")).toBe("PROCESSING");
  });
});

describe("rotuloDaEtapa", () => {
  it("sem etapa é pago", () => {
    expect(rotuloDaEtapa(null)).toBe("Pago");
  });

  it("traduz a etapa", () => {
    expect(rotuloDaEtapa("ON_ROUTE")).toBe("Em rota");
  });
});
