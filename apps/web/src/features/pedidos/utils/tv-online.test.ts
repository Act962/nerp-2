import { describe, expect, it } from "vitest";
import { haQuantoTempo, pedidosQueChegaram, primeiroNome } from "./tv-online";

describe("primeiroNome", () => {
  it("fica só com o primeiro nome, capitalizado", () => {
    expect(primeiroNome("maria clara souza")).toBe("Maria");
    expect(primeiroNome("  JOÃO   da Silva ")).toBe("João");
  });

  it("sem nome vira Cliente", () => {
    expect(primeiroNome(null)).toBe("Cliente");
    expect(primeiroNome("   ")).toBe("Cliente");
  });
});

describe("pedidosQueChegaram", () => {
  it("na primeira leitura nada é novo", () => {
    expect(pedidosQueChegaram(null, ["a", "b"])).toEqual([]);
  });

  it("devolve só os que a tela não tinha visto", () => {
    expect(pedidosQueChegaram(new Set(["a"]), ["a", "b", "c"])).toEqual([
      "b",
      "c",
    ]);
  });

  it("pedido que saiu da lista não conta", () => {
    expect(pedidosQueChegaram(new Set(["a", "b"]), ["b"])).toEqual([]);
  });
});

describe("haQuantoTempo", () => {
  const agora = new Date("2026-12-02T15:00:00Z");

  it("menos de um minuto é agora", () => {
    expect(haQuantoTempo("2026-12-02T14:59:30Z", agora)).toBe("agora");
  });

  it("minutos e horas", () => {
    expect(haQuantoTempo("2026-12-02T14:52:00Z", agora)).toBe("há 8 min");
    expect(haQuantoTempo("2026-12-02T12:40:00Z", agora)).toBe("há 2 h");
  });

  it("de um dia para cima conta em dias", () => {
    expect(haQuantoTempo("2026-12-01T14:00:00Z", agora)).toBe("há 1 dia");
    expect(haQuantoTempo("2026-09-21T10:00:00Z", agora)).toBe("há 72 dias");
  });
});
