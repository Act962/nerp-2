// Calculadora de eficiência de espaço do almoxarifado (spec 0134), com as fórmulas do artigo da Storage Guarda Tudo:
// eficiência de área = área utilizada ÷ área total; vertical = altura média ÷ altura máxima; geral = média das duas.
// Os valores sugeridos saem do galpão do NERP; a pessoa troca para simular.
import type { GalpaoV1 } from "../domain/galpao-v1";
import { productVolume } from "./nerp-box";

export interface EfficiencyInput {
  totalAreaM2: number;
  usedAreaM2: number;
  averageHeightM: number;
  maxHeightM: number;
}

export interface EfficiencyResult {
  areaPercent: number;
  verticalPercent: number;
  overallPercent: number;
}

export function computeEfficiency(input: EfficiencyInput): EfficiencyResult | null {
  if (input.totalAreaM2 <= 0 || input.maxHeightM <= 0) return null;
  const areaPercent = (input.usedAreaM2 / input.totalAreaM2) * 100;
  const verticalPercent = (input.averageHeightM / input.maxHeightM) * 100;
  return { areaPercent, verticalPercent, overallPercent: (areaPercent + verticalPercent) / 2 };
}

const MM = 0.001;
const PALLET_HEIGHT_M = 0.14;

/**
 * Sugestões a partir do galpão: área total da planta, base de todos os porta-paletes, pé-direito (ou o porta-palete mais
 * alto) e a altura média até o topo da carga nos endereços ocupados (nível + palete + camadas de caixas).
 */
export function suggestedEfficiencyInput(snapshot: GalpaoV1): EfficiencyInput {
  const { warehouse, racks, items, products } = snapshot;
  const productsById = new Map(products.map((product) => [product.id, product]));
  const racksById = new Map(racks.map((rack) => [rack.id, rack]));

  const loadTopByShelf = new Map<string, number>();
  items.forEach((item) => {
    const rack = racksById.get(item.rackId);
    const product = productsById.get(item.productId);
    if (!rack) return;
    const levelY = (rack.levelHeightsMm[item.level - 1] ?? 0) * MM;
    const positionWidth = (rack.positionWidthsMm[item.position - 1] ?? 1200) * MM;
    const volume = productVolume(product);
    const perLayer = Math.max(1, Math.floor(Math.min(positionWidth, 1.2) / volume.width)) * Math.max(1, Math.floor(Math.min(rack.depthMm * MM, 1) / volume.depth));
    const boxCount = Math.ceil(item.quantity / volume.unitsPerVolume);
    const boxHeight = volume.height;
    const top = (loadTopByShelf.get(item.shelfId) ?? levelY + PALLET_HEIGHT_M) + Math.ceil(boxCount / perLayer) * boxHeight;
    loadTopByShelf.set(item.shelfId, top);
  });
  const tops = [...loadTopByShelf.values()];
  // Vagas no chão das áreas (recebimento, expedição…) não são estrutura: ficam fora da área ocupada e da altura.
  const structures = racks.filter((rack) => !rack.floorArea);
  const tallestRack = Math.max(0, ...structures.map((rack) => rack.heightMm * MM));

  return {
    totalAreaM2: round(warehouse.widthM * warehouse.lengthM),
    usedAreaM2: round(structures.reduce((total, rack) => total + rack.widthMm * MM * rack.depthMm * MM, 0)),
    averageHeightM: round(tops.length ? tops.reduce((total, top) => total + top, 0) / tops.length : 0),
    maxHeightM: round(warehouse.ceilingHeightM ?? tallestRack),
  };
}

const round = (value: number) => Math.round(value * 100) / 100;
