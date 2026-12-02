// Medida interna típica do baú por tipo de veículo do NERP (spec wms-p2b, tabela "Padrão por tipo"), em metros.
// Enquanto o NERP não manda a medida do veículo, o caminhão da doca usa o padrão do tipo.

export type TruckCab = "light" | "heavy" | "tractor";

export interface TruckDimensions {
  bodyLengthM: number;
  bodyWidthM: number;
  bodyHeightM: number;
  /** Largura de fora a fora das rodas, que dá a escala da cabine. */
  overallWidthM: number;
  cab: TruckCab;
  frontAxles: number;
  rearAxles: number;
}

export const TRUCK_DIMENSIONS: Record<string, TruckDimensions> = {
  VAN: { bodyLengthM: 3.3, bodyWidthM: 1.7, bodyHeightM: 1.8, overallWidthM: 2.0, cab: "light", frontAxles: 1, rearAxles: 1 },
  VUC: { bodyLengthM: 4.3, bodyWidthM: 2.1, bodyHeightM: 2.1, overallWidthM: 2.25, cab: "light", frontAxles: 1, rearAxles: 1 },
  TRES_QUARTOS: { bodyLengthM: 5.2, bodyWidthM: 2.3, bodyHeightM: 2.3, overallWidthM: 2.45, cab: "light", frontAxles: 1, rearAxles: 1 },
  BAU: { bodyLengthM: 6.0, bodyWidthM: 2.4, bodyHeightM: 2.4, overallWidthM: 2.5, cab: "heavy", frontAxles: 1, rearAxles: 1 },
  TOCO: { bodyLengthM: 7.0, bodyWidthM: 2.45, bodyHeightM: 2.6, overallWidthM: 2.55, cab: "heavy", frontAxles: 1, rearAxles: 1 },
  TRUCK: { bodyLengthM: 8.5, bodyWidthM: 2.45, bodyHeightM: 2.6, overallWidthM: 2.55, cab: "heavy", frontAxles: 1, rearAxles: 2 },
  BITRUCK: { bodyLengthM: 10.0, bodyWidthM: 2.48, bodyHeightM: 2.7, overallWidthM: 2.6, cab: "heavy", frontAxles: 2, rearAxles: 2 },
  CARRETA: { bodyLengthM: 14.6, bodyWidthM: 2.48, bodyHeightM: 2.7, overallWidthM: 2.6, cab: "tractor", frontAxles: 1, rearAxles: 3 },
};

export function truckDimensionsOf(kind: string): TruckDimensions {
  return TRUCK_DIMENSIONS[kind] ?? TRUCK_DIMENSIONS.BAU;
}
