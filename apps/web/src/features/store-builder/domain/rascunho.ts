// Rascunho do editor 3D da loja (specs/loja-3d-montar-loja.md, D-12): os móveis como o usuário está deixando, antes de
// "Salvar alterações e publicar". Coordenadas do mapa em metros: x para a direita, y para o fundo da loja; o móvel gira
// (graus) em torno do centro, e o comprimento fica no eixo dele.
import {
  defaultModelOf,
  hasGondolaShelves,
  MODEL_BY_KEY,
} from "./catalogo-moveis";
import { PIECES, type PieceRole } from "./pecas";

export interface DraftPiece {
  /** Id do espaço no mapa; `null` enquanto o móvel é novo. */
  id: string | null;
  /** Chave estável no rascunho (o id, ou um provisório do móvel novo). */
  draftId: string;
  role: PieceRole;
  modelKey: string | null;
  name: string;
  centerX: number;
  centerY: number;
  lengthM: number;
  depthM: number;
  rotation: number;
  shelves: number | null;
  color: string | null;
  accent: string | null;
  /** Só no bloco (parede ou móvel simples): a altura dele, em metros. */
  heightM: number | null;
  /** Móveis com o mesmo grupo andam juntos no editor. */
  groupId: string | null;
  endCaps: boolean;
  frontCategoryId: string | null;
  backCategoryId: string | null;
  productCount: number;
  /** Produto de cada espaço, por lado: `[nível de baixo para cima][posição]` (o que está publicado, ou o editado). */
  slots: PieceSlots | null;
  /** O usuário escolheu produto espaço a espaço: publicar grava os espaços, não a categoria. */
  slotsEdited: boolean;
}

export interface PieceSlots {
  front: (string | null)[][];
  back: (string | null)[][];
}

/** Um produto a cada 25 cm de prateleira, como no planograma (módulos de ~1 m). */
const SLOT_WIDTH_M = 0.25;

/**
 * A grade de espaços do móvel, igual à que o planograma monta: módulos de ~1 m, um espaço a cada 25 cm, prateleiras
 * escolhidas (gôndola) ou as padrão do tipo (4 em gôndola/geladeira, 2 em ilha, freezer e balcão).
 */
type GridPiece = Pick<DraftPiece, "role" | "lengthM" | "shelves"> & {
  modelKey?: string | null;
};

export function slotGridOf(piece: GridPiece) {
  const modules = Math.max(1, Math.round(piece.lengthM));
  const moduleWidthM = piece.lengthM / modules;
  const perModule = Math.max(1, Math.floor(moduleWidthM / SLOT_WIDTH_M + 1e-6));
  // Móvel desenhado em código (ilha de hortifruti): um nível por degrau do modelo.
  const model = piece.modelKey ? MODEL_BY_KEY.get(piece.modelKey) : undefined;
  const drawnLevels =
    model?.build === "drawn" ? model.displayLevels?.length : undefined;
  const levels =
    piece.shelves ??
    drawnLevels ??
    (PIECES[piece.role].mapType === "ISLAND" ? 2 : 4);
  return { modules, perModule, levels, positions: modules * perModule };
}

/** Espaços no tamanho atual do móvel: corta o que sobrou e completa com vazio. */
export function fitSlots(
  slots: PieceSlots | null,
  piece: GridPiece,
): PieceSlots {
  const { levels, positions } = slotGridOf(piece);
  const fit = (side: (string | null)[][] | undefined) =>
    Array.from({ length: levels }, (_, level) =>
      Array.from(
        { length: positions },
        (_, position) => side?.[level]?.[position] ?? null,
      ),
    );
  return { front: fit(slots?.front), back: fit(slots?.back) };
}

export const DEFAULT_SHELVES = 5;
/** Bloco novo: balcão baixo, branco. Parede vinda do mapa sem altura: 2,8 m. */
export const DEFAULT_BLOCK_HEIGHT_M = 0.95;
export const DEFAULT_WALL_HEIGHT_M = 2.8;
export const DEFAULT_BLOCK_COLOR = "#f4f4f2";
export const DEFAULT_GONDOLA_COLOR = "#1c1f26";
export const DEFAULT_GONDOLA_ACCENT = "#d0021b";
export const STANDARD_STORE = { widthM: 10, heightM: 30 };

let draftSeq = 0;
export const newDraftId = () =>
  `novo-${Date.now().toString(36)}-${(draftSeq++).toString(36)}`;

/** Medida inicial de um móvel do modelo: a pegada do modelo (ou `modules` módulos de 1 m). */
export function newPiece(
  role: PieceRole,
  options: {
    modelKey?: string;
    name: string;
    centerX: number;
    centerY: number;
    rotation?: number;
    modules?: number;
    endCaps?: boolean;
  },
): DraftPiece {
  const model =
    (options.modelKey && MODEL_BY_KEY.get(options.modelKey)) ||
    defaultModelOf(role);
  const spec = PIECES[role];
  const isModular = model?.build === "gondola" || model?.build === "modular";
  const lengthM = model
    ? isModular
      ? (options.modules ?? Math.round(spec.defaultLengthM)) * model.lengthM
      : model.lengthM
    : spec.defaultLengthM;
  return {
    id: null,
    draftId: newDraftId(),
    role,
    modelKey: model?.key ?? null,
    name: options.name,
    centerX: options.centerX,
    centerY: options.centerY,
    lengthM,
    depthM: model?.depthM ?? spec.depthM,
    rotation: options.rotation ?? 0,
    shelves: hasGondolaShelves(model) ? DEFAULT_SHELVES : null,
    color: hasGondolaShelves(model) ? DEFAULT_GONDOLA_COLOR : null,
    accent: hasGondolaShelves(model) ? DEFAULT_GONDOLA_ACCENT : null,
    heightM: role === "BLOCO" ? DEFAULT_BLOCK_HEIGHT_M : null,
    groupId: null,
    endCaps: options.endCaps ?? false,
    frontCategoryId: null,
    backCategoryId: null,
    productCount: 0,
    slots: null,
    slotsEdited: false,
  };
}

/** Fundo da ponta de gôndola (m): é a distância do centro dela até a ponta da gôndola, mais a metade. */
const END_CAP_DEPTH_M = PIECES.PONTA.depthM;

/**
 * As duas pontas de uma gôndola, como móveis próprios: encostadas nas pontas dela e com as prateleiras abertas para o
 * corredor. Levam a cor, a régua e as prateleiras da gôndola; categoria e produtos ficam por conta de cada uma.
 */
export function endCapPiecesFor(gondola: DraftPiece): DraftPiece[] {
  const radians = (gondola.rotation * Math.PI) / 180;
  const along = { x: Math.cos(radians), y: Math.sin(radians) };
  const reach = gondola.lengthM / 2 + END_CAP_DEPTH_M / 2;
  return [1, -1].map((end) => ({
    ...newPiece("PONTA", {
      name: `${gondola.name} · ponta ${end > 0 ? "A" : "B"}`.slice(0, 60),
      centerX: gondola.centerX + end * reach * along.x,
      centerY: gondola.centerY + end * reach * along.y,
      // A frente da ponta (+z do móvel) aponta para fora, no sentido do comprimento da gôndola.
      rotation: gondola.rotation + (end > 0 ? -90 : 90),
    }),
    shelves: gondola.shelves ?? DEFAULT_SHELVES,
    color: gondola.color ?? DEFAULT_GONDOLA_COLOR,
    accent: gondola.accent ?? DEFAULT_GONDOLA_ACCENT,
  }));
}

/**
 * Gôndolas com a opção antiga de pontas (desenhadas junto com ela) viram gôndola + duas pontas próprias. `changed`
 * avisa que o rascunho precisa ser publicado para gravar a separação.
 */
export function splitEndCaps(pieces: DraftPiece[]): {
  pieces: DraftPiece[];
  changed: boolean;
} {
  const caps: DraftPiece[] = [];
  const next = pieces.map((piece) => {
    if (!piece.endCaps) return piece;
    const gondola = { ...piece, endCaps: false };
    caps.push(...endCapPiecesFor(gondola));
    return gondola;
  });
  return { pieces: [...next, ...caps], changed: caps.length > 0 };
}

/**
 * Loja padrão de varejo, 10 m × 30 m (entrada na frente, embaixo no mapa): gôndolas de parede nas laterais, duas
 * gôndolas duplas no meio, geladeiras e balcões de atendimento no fundo, freezers e ilha refrigerada antes dos caixas.
 */
export function standardStorePieces(): DraftPiece[] {
  return splitEndCaps([
    newPiece("PAREDE", {
      name: "Parede esquerda",
      centerX: 0.3,
      centerY: 11,
      rotation: 90,
      modules: 12,
    }),
    newPiece("PAREDE", {
      name: "Parede direita",
      centerX: 9.7,
      centerY: 11,
      rotation: -90,
      modules: 12,
    }),
    newPiece("DUPLA", {
      name: "Gôndola 01",
      centerX: 3.6,
      centerY: 11.5,
      rotation: 90,
      modules: 9,
      endCaps: true,
    }),
    newPiece("DUPLA", {
      name: "Gôndola 02",
      centerX: 6.4,
      centerY: 11.5,
      rotation: 90,
      modules: 9,
      endCaps: true,
    }),
    newPiece("GELADEIRA", {
      name: "Geladeiras",
      centerX: 7,
      centerY: 0.5,
      rotation: 180,
      modules: 5,
    }),
    newPiece("BALCAO", {
      modelKey: "balcao-cubas",
      name: "Açougue",
      centerX: 1.6,
      centerY: 0.6,
      rotation: 180,
    }),
    newPiece("BALCAO", {
      modelKey: "balcao-prateleiras",
      name: "Frios",
      centerX: 3.7,
      centerY: 0.6,
      rotation: 180,
    }),
    newPiece("FREEZER", {
      modelKey: "freezer-b",
      name: "Freezer 01",
      centerX: 3,
      centerY: 19.5,
    }),
    newPiece("FREEZER", {
      modelKey: "freezer-b",
      name: "Freezer 02",
      centerX: 7,
      centerY: 19.5,
    }),
    newPiece("ILHA", {
      modelKey: "ilha-fernando",
      name: "Ilha refrigerada",
      centerX: 5,
      centerY: 22,
    }),
    newPiece("CAIXA", {
      modelKey: "caixa-olympia-a",
      name: "Caixa 01",
      centerX: 2.2,
      centerY: 25.5,
    }),
    newPiece("CAIXA", {
      modelKey: "caixa-olympia-a",
      name: "Caixa 02",
      centerX: 2.2,
      centerY: 27.6,
    }),
  ]).pieces;
}
