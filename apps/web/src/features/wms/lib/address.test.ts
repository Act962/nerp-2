import { describe, expect, it } from "vitest";
import { firstLevelNumber, formatAddress, isValidAddressMask } from "./address";

const floorOfBuilding3 = { street: "1", building: 3, level: 1, position: 2 };

describe("máscara do endereço", () => {
  it("NIVEL conta o chão como 1", () => {
    expect(formatAddress("RUA-PREDIO-NIVEL-APTO", floorOfBuilding3)).toBe(
      "1-03-01-02",
    );
    expect(firstLevelNumber("RUA-PREDIO-NIVEL-APTO")).toBe(1);
  });

  it("NIVEL0 conta o chão como 0, como o WMS que começa do zero", () => {
    expect(isValidAddressMask("RUA-PREDIO-NIVEL0-APTO")).toBe(true);
    expect(formatAddress("RUA-PREDIO-NIVEL0-APTO", floorOfBuilding3)).toBe(
      "1-03-00-02",
    );
    expect(firstLevelNumber("rua.predio.nivel0.apto")).toBe(0);
  });

  it("recusa máscara com o nível duas vezes ou faltando", () => {
    expect(isValidAddressMask("RUA-PREDIO-NIVEL-NIVEL0-APTO")).toBe(false);
    expect(isValidAddressMask("RUA-PREDIO-APTO")).toBe(false);
  });
});
