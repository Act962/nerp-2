// Móveis do "Montar loja" (specs/loja-3d-montar-loja.md): cada um vira um espaço do mapa da loja (MapObject) com o tipo
// e o fundo certos, para a Loja 3D e o planograma entenderem sem configuração extra.

export const PIECE_ROLES = [
  "PAREDE",
  "DUPLA",
  "PONTA",
  "GELADEIRA",
  "ILHA",
  "BALCAO",
  "FREEZER",
  "CAIXA",
  "ENTRADA",
  "BLOCO",
] as const;
export type PieceRole = (typeof PIECE_ROLES)[number];

export type PieceMapType =
  | "GONDOLA"
  | "ISLAND"
  | "CHECKOUT"
  | "ENTRANCE"
  | "WALL";

export interface PieceSpec {
  label: string;
  short: string;
  mapType: PieceMapType;
  /** Fundo no mapa, em metros: 0,8 m ou mais tem frente e verso na Loja 3D. */
  depthM: number;
  lengthsM: number[];
  defaultLengthM: number;
  color: string;
  hasProducts: boolean;
  hasBack: boolean;
}

export const PIECES: Record<PieceRole, PieceSpec> = {
  PAREDE: {
    label: "Gôndola de parede",
    short: "Parede",
    mapType: "GONDOLA",
    depthM: 0.5,
    lengthsM: [1.3, 2.6, 3.9, 5.2],
    defaultLengthM: 2.6,
    color: "#334155",
    hasProducts: true,
    hasBack: false,
  },
  DUPLA: {
    label: "Gôndola dupla",
    short: "Dupla",
    mapType: "GONDOLA",
    depthM: 1,
    lengthsM: [1.3, 2.6, 3.9, 5.2],
    defaultLengthM: 2.6,
    color: "#2563eb",
    hasProducts: true,
    hasBack: true,
  },
  // Ponta de gôndola: móvel próprio (cor, categoria e produtos dela), criado encostado na gôndola dupla.
  PONTA: {
    label: "Ponta de gôndola",
    short: "Ponta",
    mapType: "GONDOLA",
    depthM: 0.5,
    lengthsM: [1],
    defaultLengthM: 1,
    color: "#1d4ed8",
    hasProducts: true,
    hasBack: false,
  },
  GELADEIRA: {
    label: "Geladeira",
    short: "Geladeira",
    mapType: "GONDOLA",
    depthM: 0.7,
    lengthsM: [1.25, 2.5, 3.75, 5],
    defaultLengthM: 2.5,
    color: "#0e7490",
    hasProducts: true,
    hasBack: false,
  },
  ILHA: {
    label: "Ilha",
    short: "Ilha",
    mapType: "ISLAND",
    depthM: 1.2,
    lengthsM: [1.5, 2, 3],
    defaultLengthM: 2,
    color: "#0891b2",
    hasProducts: true,
    hasBack: true,
  },
  BALCAO: {
    label: "Balcão",
    short: "Balcão",
    mapType: "ISLAND",
    depthM: 0.8,
    lengthsM: [1.5, 2, 3, 4],
    defaultLengthM: 2,
    color: "#a16207",
    hasProducts: true,
    hasBack: true,
  },
  FREEZER: {
    label: "Freezer",
    short: "Freezer",
    mapType: "ISLAND",
    depthM: 0.7,
    lengthsM: [1.27, 1.47, 1.7, 1.8],
    defaultLengthM: 1.27,
    color: "#0284c7",
    hasProducts: true,
    hasBack: false,
  },
  CAIXA: {
    label: "Caixa",
    short: "Caixa",
    mapType: "CHECKOUT",
    depthM: 0.8,
    lengthsM: [1.6],
    defaultLengthM: 1.6,
    color: "#059669",
    hasProducts: false,
    hasBack: false,
  },
  // Bloco liso com comprimento, espessura, altura e cor livres: parede, divisória, porta ou um móvel simples (balcão).
  BLOCO: {
    label: "Parede ou móvel simples",
    short: "Bloco",
    mapType: "WALL",
    depthM: 0.5,
    lengthsM: [1, 2, 3],
    defaultLengthM: 2,
    color: "#94a3b8",
    hasProducts: false,
    hasBack: false,
  },
  ENTRADA: {
    label: "Entrada",
    short: "Entrada",
    mapType: "ENTRANCE",
    depthM: 0.4,
    lengthsM: [2, 3, 4, 6],
    defaultLengthM: 4,
    color: "#16a34a",
    hasProducts: false,
    hasBack: false,
  },
};

/** Móveis da paleta (a entrada já nasce com a loja). */
export const PALETTE_ROLES: PieceRole[] = [
  "PAREDE",
  "DUPLA",
  "ILHA",
  "GELADEIRA",
  "FREEZER",
  "CAIXA",
  "BALCAO",
  "BLOCO",
];

/** Tipo do móvel desenhado antes do "Montar loja": pelo tipo do mapa e pelo fundo. */
export function roleOf(
  mapType: string,
  depthM: number,
  savedRole: unknown,
): PieceRole | null {
  if (
    typeof savedRole === "string" &&
    (PIECE_ROLES as readonly string[]).includes(savedRole)
  )
    return savedRole as PieceRole;
  if (mapType === "GONDOLA") return depthM >= 0.8 ? "DUPLA" : "PAREDE";
  if (mapType === "ISLAND") return "ILHA";
  if (mapType === "CHECKOUT") return "CAIXA";
  if (mapType === "ENTRANCE") return "ENTRADA";
  if (mapType === "WALL") return "BLOCO";
  return null;
}

export const STORE_SIZES_M = [
  { label: "Pequena", widthM: 15, heightM: 12 },
  { label: "Média", widthM: 25, heightM: 20 },
  { label: "Grande", widthM: 40, heightM: 30 },
];
