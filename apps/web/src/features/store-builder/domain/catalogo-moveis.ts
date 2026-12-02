// Catálogo de móveis do editor 3D da loja (specs/loja-3d-montar-loja.md, D-11): modelos do 3D Warehouse convertidos
// para GLB em `public/store-models/` (créditos em `public/store-models/CREDITOS.md`). Cada móvel do mapa guarda a chave
// do modelo em `MapObject.properties.builder.modelKey`; a medida no mapa é a pegada do modelo (ou dos módulos dele).
import type { PieceRole } from "./pecas";

export type FurnitureBuild =
  /** Módulos de 1 m repetidos no comprimento, pontas opcionais, prateleiras escolhidas. */
  | "gondola"
  /** Módulos de 1 m (uma porta dupla cada) repetidos. */
  | "modular"
  /** Peça pronta: a medida é a do modelo. */
  | "static"
  /** A ponta do arquivo da gôndola, sozinha: um lado, prateleiras e cores como a gôndola. */
  | "endcap"
  /** Desenhado em código (sem arquivo de modelo), na medida da peça. */
  | "drawn";

/** Móvel com prateleiras de gôndola (quantidade, cor da estrutura e da régua escolhidas). */
export const hasGondolaShelves = (model: FurnitureModel | null | undefined) =>
  model?.build === "gondola" || model?.build === "endcap";

export interface FurnitureModel {
  key: string;
  role: PieceRole;
  label: string;
  author: string;
  file: string;
  build: FurnitureBuild;
  /** Pegada no chão (m): comprimento × fundo. Nos modulares, o comprimento é de um módulo. */
  lengthM: number;
  depthM: number;
  heightM: number;
  /**
   * Onde o produto apoia, de baixo para cima, medido no GLB (frente do móvel em +z). Gôndola: cada prateleira; ilha,
   * freezer, geladeira e balcão: os tampos e degraus de exposição.
   */
  displayLevels?: DisplayLevel[];
  /** Expõe produto nos dois lados (o verso é o espelho em -z) ou só na frente. */
  displaySides?: 1 | 2;
  /** Caixa: onde o operador senta, por onde o produto anda e onde fica a tela do PDV (medido no GLB). */
  checkout?: CheckoutLayout;
}

/**
 * Posições do caixa nas coordenadas do modelo (comprimento em x). O operador senta virado para o cliente; o produto sai
 * da ponta da esteira, passa por ele e pelo leitor e vai para a área de ensacar, no sentido `flow` em x.
 */
export interface CheckoutLayout {
  /** Quadril do operador sentado. */
  seat: { x: number; z: number };
  /** Lado do cliente em z: o operador fica do outro lado. */
  customerSide: 1 | -1;
  /** Sentido em que o produto anda na esteira, em x. */
  flow: 1 | -1;
  /** Poste da luz do caixa, com a tela do PDV presa nele. */
  pole: { x: number; z: number };
  /** Esteira: ponta onde o cliente põe o produto, linha do meio (z) e altura da lona. */
  belt: { startX: number; z: number; topY: number };
  scannerX: number;
  baggingX: number;
  /** Onde o cliente fica, em z (padrão: 1,05 m do meio, do lado dele). */
  customerZ?: number;
  /** Onde o cliente fica, em x, quando algo do modelo tapa o operador (padrão: em frente a ele). */
  customerX?: number;
  /** Altura do piso do operador (tablado). */
  floorY?: number;
  /** O modelo já tem cadeira: não desenha a nossa. */
  hasChair?: boolean;
  /** Caixa de recorte para as pernas do operador: o gabinete some ali (a esteira, acima de `belowY`, continua). */
  recess?: {
    fromX: number;
    toX: number;
    fromZ: number;
    toZ: number;
    belowY: number;
  };
}

/** Um tampo de exposição: o produto apoia em `topM`, numa faixa de `backM` a `frontM` (z) e sobe até `ceilingM`. */
export interface DisplayLevel {
  topM: number;
  frontM: number;
  backM: number;
  ceilingM: number;
  /** Parte do comprimento do móvel aproveitável neste tampo (pontas arredondadas ficam de fora). */
  lengthRatio: number;
}

const level = (
  topM: number,
  frontM: number,
  backM: number,
  ceilingM: number,
  lengthRatio = 1,
): DisplayLevel => ({ topM, frontM, backM, ceilingM, lengthRatio });

/** Tampo de cada prateleira da gôndola (0,36 m, 0,73 m…) e a chapa de cima, medidos no GLB; frente na régua. */
const GONDOLA_TOPS_M = [0.36, 0.73, 1.1, 1.46, 1.83];
const GONDOLA_CEILINGS_M = [0.6, 0.96, 1.33, 1.7, 2];
const gondolaLevels = (frontM: number, backM: number) =>
  GONDOLA_TOPS_M.map((topM, index) =>
    level(topM, frontM, backM, GONDOLA_CEILINGS_M[index]),
  );

export const FRUIT_ISLAND_KEY = "ilha-hortifruti";

/**
 * Níveis da ilha de hortifruti (medidas do modelo de 1,40 m de fundo), de baixo para cima: o deque largo de madeira,
 * a bandeja de cima (avança sobre o deque) e a prateleira do topo. Altura do tampo, até onde ele vai para cada lado
 * a partir do meio, onde começa a exposição daquele lado, a altura livre para o monte e a parte do comprimento que o
 * nível ocupa. O desenho e os espaços de produto saem daqui.
 */
export const FRUIT_ISLAND_TIERS = [
  { topM: 0.38, halfDepthM: 0.7, innerM: 0.3, roomM: 0.36, lengthRatio: 1 },
  { topM: 0.82, halfDepthM: 0.5, innerM: 0.03, roomM: 0.34, lengthRatio: 0.84 },
  { topM: 1.22, halfDepthM: 0.17, innerM: 0, roomM: 0.36, lengthRatio: 0.5 },
] as const;

export const TABLE_ISLAND_KEY = "ilha-mesas";

/**
 * Níveis da ilha de mesas encaixadas (medidas da peça de 2,4 × 1,6 m), de baixo para cima: as mesas baixas dos dois
 * lados (entram por baixo da mesa alta, então só a parte de fora expõe), a mesa alta do meio e o nicho de cima.
 * Mesmos campos da ilha de hortifruti; o desenho e os espaços de produto saem daqui.
 */
export const TABLE_ISLAND_TIERS = [
  { topM: 0.45, halfDepthM: 0.8, innerM: 0.43, roomM: 0.3, lengthRatio: 0.94 },
  { topM: 0.9, halfDepthM: 0.42, innerM: 0.17, roomM: 0.22, lengthRatio: 1 },
  { topM: 1.14, halfDepthM: 0.17, innerM: 0, roomM: 0.3, lengthRatio: 0.5 },
] as const;

export const FURNITURE_MODELS: FurnitureModel[] = [
  {
    key: "gondola-dupla",
    role: "DUPLA",
    label: "Gôndola dupla",
    author: "nicolas lincoln mello",
    file: "gondola.glb",
    build: "gondola",
    lengthM: 1,
    depthM: 0.98,
    heightM: 2,
    displayLevels: gondolaLevels(0.46, 0.04),
    displaySides: 2,
  },
  {
    key: "gondola-parede",
    role: "PAREDE",
    label: "Gôndola de parede",
    author: "nicolas lincoln mello",
    file: "gondola.glb",
    build: "gondola",
    lengthM: 1,
    depthM: 0.5,
    heightM: 2,
    displayLevels: gondolaLevels(0.585, 0.165),
    displaySides: 1,
  },
  {
    key: "ponta-gondola",
    role: "PONTA",
    label: "Ponta de gôndola",
    author: "nicolas lincoln mello",
    file: "gondola.glb",
    build: "endcap",
    lengthM: 1,
    depthM: 0.5,
    heightM: 2,
    // No arquivo a ponta tem 0,5 m de fundo; virada para o corredor, a régua fica em +0,25 m.
    displayLevels: gondolaLevels(0.25, -0.2),
    displaySides: 1,
  },
  {
    key: "geladeira-refrimate",
    role: "GELADEIRA",
    label: "Geladeira de portas",
    author: "Pagelar",
    file: "geladeira-refrimate.glb",
    build: "modular",
    lengthM: 1,
    depthM: 0.8,
    heightM: 2,
    displayLevels: [
      level(0.36, 0.08, -0.26, 0.66, 0.9),
      level(0.7, 0.08, -0.26, 0.9, 0.9),
      level(0.94, 0.08, -0.26, 1.12, 0.9),
      level(1.16, 0.08, -0.26, 1.34, 0.9),
      level(1.38, 0.08, -0.26, 1.56, 0.9),
      level(1.6, 0.08, -0.26, 1.84, 0.9),
    ],
    displaySides: 1,
  },
  {
    key: "ilha-fernando",
    role: "ILHA",
    label: "Ilha refrigerada",
    author: "Fernando C.",
    file: "ilha-fernando.glb",
    build: "static",
    lengthM: 3.46,
    depthM: 1.46,
    heightM: 1.46,
    // Poço refrigerado, degrau do meio e degrau de cima (a tampa de vidro fica a 1,40 m).
    displayLevels: [
      level(0.58, 0.57, 0.41, 0.92, 0.86),
      level(0.84, 0.39, 0.31, 1.1, 0.78),
      level(1.14, 0.29, 0.03, 1.38, 0.72),
    ],
    displaySides: 2,
  },
  {
    key: FRUIT_ISLAND_KEY,
    role: "ILHA",
    label: "Ilha de hortifruti",
    author: "NERP",
    file: "",
    build: "drawn",
    lengthM: 2.4,
    depthM: 1.4,
    heightM: 1.25,
    // Deque, bandeja e prateleira do topo, dos dois lados: frutas e verduras em monte.
    displayLevels: FRUIT_ISLAND_TIERS.map((tier) =>
      level(
        tier.topM,
        tier.halfDepthM - 0.02,
        tier.innerM,
        tier.topM + tier.roomM,
        tier.lengthRatio * 0.96,
      ),
    ),
    displaySides: 2,
  },
  {
    key: TABLE_ISLAND_KEY,
    role: "ILHA",
    label: "Ilha de mesas (madeira e ferro)",
    author: "NERP",
    file: "",
    build: "drawn",
    lengthM: 2.4,
    depthM: 1.6,
    heightM: 1.16,
    // Mesas baixas, mesa alta e nicho, dos dois lados: utilidades, louça e presentes.
    displayLevels: TABLE_ISLAND_TIERS.map((tier) =>
      level(
        tier.topM,
        tier.halfDepthM - 0.03,
        tier.innerM,
        tier.topM + tier.roomM,
        tier.lengthRatio * 0.96,
      ),
    ),
    displaySides: 2,
  },
  {
    key: "freezer-ilha",
    role: "ILHA",
    label: "Freezer em ilha (12 m)",
    author: "nicolas lincoln mello",
    file: "freezer-ilha.glb",
    build: "static",
    lengthM: 12.34,
    depthM: 1.95,
    heightM: 1.12,
    displayLevels: [
      level(0.54, 0.86, 0.36, 0.84, 0.95),
      level(1.12, 0.29, 0.03, 1.45, 0.84),
    ],
    displaySides: 2,
  },
  {
    key: "freezer-venax",
    role: "FREEZER",
    label: "Freezer Venax 420 L",
    author: "Wyano N.",
    file: "freezer-venax.glb",
    build: "static",
    lengthM: 1.27,
    depthM: 0.65,
    heightM: 0.96,
    displayLevels: [level(0.38, 0.28, 0.02, 0.88, 0.9)],
    displaySides: 2,
  },
  {
    key: "freezer-metalfrio",
    role: "FREEZER",
    label: "Freezer MetalFrio",
    author: "3D Warehouse",
    file: "freezer-metalfrio.glb",
    build: "static",
    lengthM: 1.7,
    depthM: 0.67,
    heightM: 0.86,
    displayLevels: [level(0.16, 0.24, 0.02, 0.8, 0.88)],
    displaySides: 2,
  },
  {
    key: "freezer-a",
    role: "FREEZER",
    label: "Freezer baú 1,47 m",
    author: "3D Warehouse",
    file: "freezer-a.glb",
    build: "static",
    lengthM: 1.47,
    depthM: 0.78,
    heightM: 0.83,
    displayLevels: [level(0.3, 0.32, 0.02, 0.78, 0.9)],
    displaySides: 2,
  },
  {
    key: "freezer-b",
    role: "FREEZER",
    label: "Freezer baú 1,80 m",
    author: "3D Warehouse",
    file: "freezer-b.glb",
    build: "static",
    lengthM: 1.8,
    depthM: 0.76,
    heightM: 0.95,
    displayLevels: [level(0.25, 0.28, 0.02, 0.86, 0.9)],
    displaySides: 2,
  },
  {
    key: "balcao-cubas",
    role: "BALCAO",
    label: "Balcão refrigerado com cubas",
    author: "Milton Doni",
    file: "balcao-cubas.glb",
    build: "static",
    lengthM: 2.03,
    depthM: 1.03,
    heightM: 1.31,
    displayLevels: [level(0.5, 0.4, -0.3, 0.82, 0.92)],
    displaySides: 1,
  },
  {
    key: "balcao-prateleiras",
    role: "BALCAO",
    label: "Balcão refrigerado com prateleiras",
    author: "Milton Doni",
    file: "balcao-prateleiras.glb",
    build: "static",
    lengthM: 2.03,
    depthM: 1.03,
    heightM: 1.31,
    displayLevels: [level(0.5, 0.4, -0.3, 0.82, 0.92)],
    displaySides: 1,
  },
  {
    key: "balcao-gancheira",
    role: "BALCAO",
    label: "Balcão refrigerado gancheira",
    author: "Milton Doni",
    file: "balcao-gancheira.glb",
    build: "static",
    lengthM: 2.03,
    depthM: 1.03,
    heightM: 1.31,
    displayLevels: [level(0.5, 0.4, -0.3, 0.82, 0.92)],
    displaySides: 1,
  },
  {
    key: "balcao-carnes",
    role: "BALCAO",
    label: "Balcão casa de carnes (em L)",
    author: "Alex Marques",
    file: "balcao-carnes.glb",
    build: "static",
    lengthM: 6.81,
    depthM: 2.8,
    heightM: 1.34,
    displayLevels: [level(0.56, 1.3, 0.6, 1.28, 0.85)],
    displaySides: 1,
  },
  {
    key: "caixa-olympia-a",
    role: "CAIXA",
    label: "Caixa Olympia A",
    author: "Mirco G.",
    file: "caixa-olympia-a.glb",
    build: "static",
    lengthM: 3.3,
    depthM: 1.12,
    heightM: 0.9,
    // Esteira preta de x -1,58 a -0,13 (depois vem o leitor de granito e a área de ensacar).
    checkout: {
      seat: { x: -0.45, z: -0.66 },
      customerSide: 1,
      flow: 1,
      pole: { x: -1.5, z: -0.42 },
      belt: { startX: -1.3, z: 0.25, topY: 0.86 },
      scannerX: -0.05,
      baggingX: 0.3,
      recess: { fromX: -1.6, toX: -0.13, fromZ: -0.56, toZ: 0, belowY: 0.71 },
    },
  },
  {
    key: "caixa-olympia-nssm",
    role: "CAIXA",
    label: "Caixa Olympia NSSM",
    author: "Mirco G.",
    file: "caixa-olympia-nssm.glb",
    build: "static",
    lengthM: 2.8,
    depthM: 1.12,
    heightM: 0.89,
    // Mesmo desenho do Olympia A, mais curto: esteira de x -1,32 a -0,13.
    checkout: {
      seat: { x: -0.45, z: -0.66 },
      customerSide: 1,
      flow: 1,
      pole: { x: -1.25, z: -0.42 },
      belt: { startX: -1.05, z: 0.25, topY: 0.86 },
      scannerX: -0.05,
      baggingX: 0.3,
      recess: { fromX: -1.36, toX: -0.13, fromZ: -0.56, toZ: 0, belowY: 0.71 },
    },
  },
  {
    key: "caixa-deck",
    role: "CAIXA",
    label: "Caixa duplo com tablado",
    author: "Cengiz Durmaz",
    file: "caixa-deck.glb",
    build: "static",
    lengthM: 3.9,
    depthM: 3.9,
    heightM: 1.62,
    // Dois caixas sobre um tablado de 0,3 m; o operador fica no de trás (-z), no tablado.
    checkout: {
      seat: { x: -0.2, z: -1.6 },
      customerSide: 1,
      flow: -1,
      pole: { x: 0.9, z: -1.2 },
      belt: { startX: 0.9, z: -0.8, topY: 1.18 },
      scannerX: -0.15,
      baggingX: -0.6,
      floorY: 0.3,
    },
  },
  {
    key: "caixa-eric",
    role: "CAIXA",
    label: "Caixa com separador",
    author: "Eric",
    file: "caixa-eric.glb",
    build: "static",
    lengthM: 2.2,
    depthM: 1.1,
    heightM: 1.35,
    // Já vem com a cadeira do operador, entre as duas abas do balcão.
    checkout: {
      seat: { x: 0.05, z: -0.15 },
      customerSide: 1,
      flow: 1,
      pole: { x: -0.85, z: -0.1 },
      belt: { startX: -0.8, z: 0.25, topY: 0.85 },
      scannerX: 0.45,
      baggingX: 0.8,
      hasChair: true,
    },
  },
  {
    key: "caixa-nicolas",
    role: "CAIXA",
    label: "Caixa com expositor",
    author: "nicolas lincoln mello",
    file: "caixa-nicolas.glb",
    build: "static",
    lengthM: 2.92,
    depthM: 1.8,
    heightM: 1.53,
    // Ao contrário dos outros: cliente em -z e esteira andando para -x (leitor em -0,78, ensacar no fim).
    checkout: {
      seat: { x: -0.35, z: 0.7 },
      // O painel preto atrás do leitor tapa o operador de frente: o cliente olha da ponta do ensacar.
      customerX: -1.05,
      customerSide: -1,
      flow: -1,
      pole: { x: 0.1, z: 0.3 },
      belt: { startX: 0.5, z: 0, topY: 0.88 },
      scannerX: -0.78,
      baggingX: -1.1,
      recess: { fromX: -0.75, toX: 0.05, fromZ: 0, toZ: 0.3, belowY: 0.72 },
    },
  },
  {
    key: "caixa-alessandra",
    role: "CAIXA",
    label: "Caixa com esteira longa",
    author: "alessandra R.",
    file: "caixa-alessandra.glb",
    build: "static",
    lengthM: 4.58,
    depthM: 1.15,
    heightM: 1.55,
    // Esteira de x -1,91 a 0,69, leitor em 0,9; do lado do operador o balcão já é recuado entre o gabinete e o leitor.
    checkout: {
      seat: { x: 0.45, z: -0.55 },
      customerSide: 1,
      flow: 1,
      pole: { x: -0.6, z: -0.1 },
      belt: { startX: -1.6, z: 0.27, topY: 0.87 },
      scannerX: 0.9,
      baggingX: 1.5,
    },
  },
];

export const MODEL_BY_KEY = new Map(
  FURNITURE_MODELS.map((model) => [model.key, model]),
);

/** Modelo padrão de cada tipo (o primeiro do catálogo). */
export function defaultModelOf(role: PieceRole): FurnitureModel | null {
  return FURNITURE_MODELS.find((model) => model.role === role) ?? null;
}

export function modelsOf(role: PieceRole): FurnitureModel[] {
  return FURNITURE_MODELS.filter((model) => model.role === role);
}

export const MODEL_BASE_URL = "/store-models";

/**
 * Os tampos de exposição para `levels` níveis do planograma (de baixo para cima). Gôndola: as prateleiras de baixo (as
 * de cima ficam escondidas). Outros: espalha pelos tampos; com mais níveis que tampos, o último vira fileiras da frente
 * para o fundo (freezer e balcão expõem em fileiras).
 */
export function displayLevelsFor(
  model: FurnitureModel | undefined,
  levels: number,
): DisplayLevel[] {
  const surfaces = model?.displayLevels ?? [];
  if (!surfaces.length || levels < 1) return [];
  if (model?.build === "gondola") return surfaces.slice(0, levels);
  if (levels <= surfaces.length) {
    if (levels === 1) return [surfaces[0]];
    return Array.from(
      { length: levels },
      (_, index) =>
        surfaces[Math.round((index * (surfaces.length - 1)) / (levels - 1))],
    );
  }
  const last = surfaces[surfaces.length - 1];
  const rows = levels - surfaces.length + 1;
  const rowDepth = (last.frontM - last.backM) / rows;
  return [
    ...surfaces.slice(0, -1),
    ...Array.from({ length: rows }, (_, row) => ({
      ...last,
      frontM: last.frontM - row * rowDepth,
      backM: last.frontM - (row + 1) * rowDepth,
    })),
  ];
}
