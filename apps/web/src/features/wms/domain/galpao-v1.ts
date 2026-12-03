// Contrato "Galpão v1" (spec wms-p2a): o que o NERP entrega sobre um galpão, venha o dado do WMS do próprio NERP ou do
// espelho do ERP do cliente. É o que a tela do WMS e o Órbita Station desenham. Nomes do negócio, não das tabelas.
// Mudança que quebre quem lê sobe `GALPAO_CONTRACT_VERSION`; campo novo opcional não sobe.
import type { Capacidade, WmsSource } from "./capacidades";

export const GALPAO_CONTRACT_VERSION = 1 as const;

export interface RectPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface GalpaoV1Rack {
  id: string;
  streetId: string;
  streetCode: string;
  streetName: string;
  building: number;
  name: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  positionWidthsMm: number[];
  levelHeightsMm: number[];
  /** Carga máxima de cada nível, em kg (`null` = não informada). */
  levelMaxWeightsKg: (number | null)[];
  /** `null`: porta-palete. Com valor: vagas de palete no chão de uma área da planta. */
  floorArea: { id: string; type: string; name: string | null } | null;
  placement: RectPlacement | null;
}

export interface GalpaoV1Cell {
  shelfId: string;
  rackId: string;
  level: number;
  position: number;
  address: string;
  /** Spec wms-p2c: no misto, picking (nível de baixo) ou pulmão; no variável e nas áreas de chão, `null`. */
  role: "PICKING" | "PULMAO" | null;
  fixedProductId: string | null;
  pickingMinQty: number | null;
  pickingMaxQty: number | null;
  /** Largura do endereço e a distância dele até a esquerda do prédio (nível dividido do espelho do ERP). */
  widthMm: number;
  xMm: number;
}

/** Lote num endereço: produto, quantidade, lote e validade. */
export interface GalpaoV1Lot {
  id: string;
  shelfId: string;
  rackId: string;
  level: number;
  position: number;
  address: string;
  productId: string;
  quantity: number;
  lot: string | null;
  expiresAt: string | null;
}

export interface GalpaoV1Product {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  imageUrl: string | null;
  supplierName: string | null;
  unit: string;
  packQty: number | null;
  unitWidthMm: number | null;
  unitHeightMm: number | null;
  unitDepthMm: number | null;
  packWidthMm: number | null;
  packHeightMm: number | null;
  packDepthMm: number | null;
  minStock: number;
  stock: number;
  addressedQuantity: number;
  overAddressedQuantity: number;
  blockedQuantity: number;
  availableStock: number;
}

export interface GalpaoV1Load {
  id: string;
  dockId: string | null;
  status: string;
  vehicle: {
    plate: string;
    kind: string;
    capacityKg: number | null;
    bodyColor?: string | null;
    cabColor?: string | null;
    bodyLogoUrl?: string | null;
  };
  driver: { firstName: string | null; employment: string | null } | null;
  sales: { saleNumber: number; customerFirstName: string | null }[];
  weightKg: number;
  isLoadConfirmed: boolean;
  loadedAt: string | null;
  loadedByFirstName: string | null;
}

export interface GalpaoV1Occurrence {
  id: string;
  productId: string;
  /** Lote em que está (`items[].id`). */
  lotId: string | null;
  address: string | null;
  lot: string | null;
  type: string;
  origin: string;
  quantity: number;
  totalCost: number;
  status: string;
  reportedAt: string;
  reportedByFirstName: string | null;
}

/** Tarefa em andamento, com a posição da pessoa só quando comprovada (QR lido). */
export interface GalpaoV1Task {
  id: string;
  type: string;
  status: string;
  productId: string;
  lotId: string | null;
  fromAddress: string | null;
  toAddress: string | null;
  quantity: number;
  /** Mesmo id de usuário no NERP e no Órbita (sync de login). `null` no espelho sem usuário. */
  assigneeId: string | null;
  assigneeFirstName: string | null;
  startedAt: string | null;
  scannedAt: string | null;
  scannedAddress: string | null;
  isLate: boolean;
}

export interface GalpaoV1 {
  contractVersion: typeof GALPAO_CONTRACT_VERSION;
  source: WmsSource;
  /** Última sincronização do espelho; `null` no galpão do próprio NERP. */
  sourceSyncedAt: string | null;
  capabilities: Capacidade[];
  warehouse: {
    id: string;
    name: string;
    storeId: string;
    storeName: string;
    branchCode: string | null;
    widthM: number;
    lengthM: number;
    ceilingHeightM: number | null;
    addressMask: string | null;
    addressingMode: "VARIAVEL" | "MISTO";
    pickingMaxLevel: number;
  };
  areas: {
    id: string;
    type: string;
    name: string | null;
    geometry: unknown;
    heightM: number | null;
    updatedAt: string;
  }[];
  racks: GalpaoV1Rack[];
  cells: GalpaoV1Cell[];
  items: GalpaoV1Lot[];
  loads: GalpaoV1Load[];
  occurrences: GalpaoV1Occurrence[];
  losses: {
    blockedQuantity: number;
    blockedCost: number;
    discardedThisMonthCost: number;
  };
  tasks: {
    inProgress: GalpaoV1Task[];
    /** Fila por tipo de tarefa. */
    pendingByType: { type: string; pending: number; late: number }[];
    /** Contagem do dia por pessoa (sem detalhe de desempenho: esse fica no NERP, para o gestor). */
    doneTodayByAssignee: {
      assigneeId: string | null;
      assigneeFirstName: string | null;
      done: number;
    }[];
  };
  products: GalpaoV1Product[];
  unaddressed: {
    productCount: number;
    quantity: number;
    top: { productId: string; quantity: number }[];
  };
  divergence: { productCount: number; quantity: number };
}

export interface GalpaoV1Versao {
  version: string;
  checkedAt: string;
}
