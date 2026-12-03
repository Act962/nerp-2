// Tamanho do volume desenhado de um produto do galpão (spec 0134): a caixa do produto, se o NERP tem a medida dela; senão a
// unidade, uma por volume; sem medida nenhuma, uma caixa padrão.
import type { GalpaoV1 } from "../domain/galpao-v1";

type WarehouseProduct = GalpaoV1["products"][number];

const MM = 0.001;
const DEFAULT_BOX_M = { width: 0.4, height: 0.3, depth: 0.3 };

export interface ProductVolume {
  width: number;
  height: number;
  depth: number;
  /** Unidades em cada volume desenhado. */
  unitsPerVolume: number;
  hasDimensions: boolean;
}

export function productVolume(product: WarehouseProduct | undefined): ProductVolume {
  if (product?.packWidthMm && product.packHeightMm && product.packDepthMm) {
    return { width: product.packWidthMm * MM, height: product.packHeightMm * MM, depth: product.packDepthMm * MM, unitsPerVolume: Math.max(product.packQty ?? 1, 1), hasDimensions: true };
  }
  if (product?.unitWidthMm && product.unitHeightMm && product.unitDepthMm) {
    return { width: product.unitWidthMm * MM, height: product.unitHeightMm * MM, depth: product.unitDepthMm * MM, unitsPerVolume: 1, hasDimensions: true };
  }
  return { ...DEFAULT_BOX_M, unitsPerVolume: Math.max(product?.packQty ?? 1, 1), hasDimensions: false };
}
