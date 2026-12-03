import { describe, expect, it } from "vitest";
import { areasQueFaltam } from "./areas-padrao";

describe("areasQueFaltam (spec wms-areas-padrao)", () => {
  it("CA-1: galpão vazio ganha as cinco áreas na parede de baixo", () => {
    const areas = areasQueFaltam({ widthM: 35, lengthM: 36, existing: [] });
    expect(areas.map((area) => area.name)).toEqual([
      "Recebimento",
      "Separação",
      "Expedição",
      "Avarias",
      "Vencidos",
    ]);
    for (const area of areas) {
      expect(area.geometry.x).toBeGreaterThanOrEqual(0);
      expect(area.geometry.x + area.geometry.width).toBeLessThanOrEqual(35);
      expect(area.geometry.y + area.geometry.height).toBeLessThanOrEqual(36);
      expect(area.geometry.y).toBeGreaterThan(30);
    }
  });

  it("CA-2: as áreas ficam junto à parede das docas sem cobrir as docas", () => {
    const dock = { x: 5, y: 0, width: 4, height: 1.5 };
    const areas = areasQueFaltam({
      widthM: 35,
      lengthM: 36,
      existing: [{ type: "EXIT", name: "Doca 1", geometry: dock }],
    });
    expect(areas).toHaveLength(5);
    for (const area of areas) {
      const { x, y, width, height } = area.geometry;
      const coversDock =
        x < dock.x + dock.width &&
        dock.x < x + width &&
        y < dock.y + dock.height &&
        dock.y < y + height;
      expect(coversDock).toBe(false);
      expect(y + height).toBeLessThanOrEqual(8);
    }
  });

  it("CA-3: área que já existe não é criada de novo; doca não conta como expedição", () => {
    const areas = areasQueFaltam({
      widthM: 35,
      lengthM: 36,
      existing: [
        { type: "ENTRANCE", name: "Recebimento", geometry: null },
        { type: "RESTRICTED_AREA", name: "Avarias", geometry: null },
        { type: "EXIT", name: "Doca 2", geometry: null },
      ],
    });
    expect(areas.map((area) => area.name)).toEqual([
      "Separação",
      "Expedição",
      "Vencidos",
    ]);
  });

  it("CA-4: galpão completo não ganha nada", () => {
    const existing = [
      { type: "ENTRANCE", name: "Recebimento", geometry: null },
      { type: "SECTOR", name: "Separação", geometry: null },
      { type: "EXIT", name: "Expedição", geometry: null },
      { type: "RESTRICTED_AREA", name: "Avarias", geometry: null },
      { type: "RESTRICTED_AREA", name: "Vencidos", geometry: null },
    ];
    expect(areasQueFaltam({ widthM: 35, lengthM: 36, existing })).toEqual([]);
  });

  it("CA-5: a área encolhe para não cobrir porta-palete", () => {
    const rack = { x: 0, y: 30, width: 35, height: 3 };
    const areas = areasQueFaltam({
      widthM: 35,
      lengthM: 36,
      existing: [],
      obstacles: [rack],
    });
    for (const area of areas) {
      expect(area.geometry.y).toBeGreaterThanOrEqual(33.5);
      expect(area.geometry.height).toBeGreaterThanOrEqual(1);
    }
  });
});
