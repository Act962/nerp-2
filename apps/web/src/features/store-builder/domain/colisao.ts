// Colisão entre móveis no editor da loja: um móvel nunca entra em outro. Cada móvel é um retângulo girado (comprimento
// × fundo, em torno do centro); encostar pode, sobrepor não. Sobreposição que já existia antes de um movimento (loja
// antiga, paredes que se cruzam no canto) não trava o móvel: só é barrada a sobreposição nova.
import type { DraftPiece } from "./rascunho";

type Footprint = Pick<
  DraftPiece,
  "draftId" | "role" | "centerX" | "centerY" | "lengthM" | "depthM" | "rotation"
>;

/** Folga para dois móveis encostados (ou com erro de arredondamento) não contarem como sobrepostos. */
const TOUCH_TOLERANCE_M = 0.01;

const axesOf = (piece: Footprint) => {
  const radians = (piece.rotation * Math.PI) / 180;
  const along = { x: Math.cos(radians), y: Math.sin(radians) };
  return { along, across: { x: -along.y, y: along.x } };
};

/** Teste dos eixos separadores entre dois retângulos girados. */
function overlaps(first: Footprint, second: Footprint): boolean {
  const firstAxes = axesOf(first);
  const secondAxes = axesOf(second);
  const offset = {
    x: second.centerX - first.centerX,
    y: second.centerY - first.centerY,
  };
  const reachOf = (
    piece: Footprint,
    axes: ReturnType<typeof axesOf>,
    axis: { x: number; y: number },
  ) =>
    (piece.lengthM / 2) *
      Math.abs(axes.along.x * axis.x + axes.along.y * axis.y) +
    (piece.depthM / 2) *
      Math.abs(axes.across.x * axis.x + axes.across.y * axis.y);
  for (const axis of [
    firstAxes.along,
    firstAxes.across,
    secondAxes.along,
    secondAxes.across,
  ]) {
    const distance = Math.abs(offset.x * axis.x + offset.y * axis.y);
    const reach =
      reachOf(first, firstAxes, axis) + reachOf(second, secondAxes, axis);
    if (distance >= reach - TOUCH_TOLERANCE_M) return false;
  }
  return true;
}

/** A entrada é um tapete no chão: os móveis passam por cima. */
const isSolid = (piece: Footprint) => piece.role !== "ENTRADA";

const pairKey = (firstId: string, secondId: string) =>
  firstId < secondId ? `${firstId}|${secondId}` : `${secondId}|${firstId}`;

/**
 * Pares sobrepostos entre os móveis em movimento (`moving`) e os outros (`others`). Os que se movem juntos não
 * contam entre si.
 */
export function overlapPairs(
  moving: readonly Footprint[],
  others: readonly Footprint[],
): Set<string> {
  const movingIds = new Set(moving.map((piece) => piece.draftId));
  const pairs = new Set<string>();
  for (const piece of moving) {
    if (!isSolid(piece)) continue;
    for (const other of others) {
      if (movingIds.has(other.draftId) || !isSolid(other)) continue;
      if (overlaps(piece, other))
        pairs.add(pairKey(piece.draftId, other.draftId));
    }
  }
  return pairs;
}

/**
 * O movimento criaria uma sobreposição nova? `allowed` são os pares que já estavam sobrepostos antes dele
 * (`overlapPairs` no começo).
 */
export function createsOverlap(
  moving: readonly Footprint[],
  others: readonly Footprint[],
  allowed: ReadonlySet<string>,
): boolean {
  for (const pair of overlapPairs(moving, others))
    if (!allowed.has(pair)) return true;
  return false;
}

/** Gira os móveis `degrees` em torno do ponto `pivot` (o conjunto gira inteiro, como uma peça só). */
export function rotateAround<Piece extends Footprint>(
  pieces: readonly Piece[],
  pivot: { x: number; y: number },
  degrees: number,
): Piece[] {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return pieces.map((piece) => {
    const offsetX = piece.centerX - pivot.x;
    const offsetY = piece.centerY - pivot.y;
    return {
      ...piece,
      centerX: pivot.x + offsetX * cos - offsetY * sin,
      centerY: pivot.y + offsetX * sin + offsetY * cos,
      rotation: (((piece.rotation + degrees) % 360) + 360) % 360,
    };
  });
}

/** Meio do conjunto (do retângulo que envolve os centros). */
export function centerOf(pieces: readonly Footprint[]): {
  x: number;
  y: number;
} {
  const xs = pieces.map((piece) => piece.centerX);
  const ys = pieces.map((piece) => piece.centerY);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

/** Passo da procura de um lugar livre para um móvel novo ou duplicado. */
const SEARCH_STEP_M = 0.25;

/**
 * Lugar livre mais perto para o conjunto: desloca todos juntos, do deslocamento menor para o maior e em qualquer
 * direção, até não sobrepor nenhum móvel e ficar dentro da loja. `null` se a loja não tiver espaço.
 */
export function freeSpotFor<Piece extends Footprint>(
  pieces: readonly Piece[],
  others: readonly Footprint[],
  store: { widthM: number; heightM: number },
): Piece[] | null {
  const stepsX = Math.ceil(store.widthM / SEARCH_STEP_M);
  const stepsY = Math.ceil(store.heightM / SEARCH_STEP_M);
  const offsets: { x: number; y: number }[] = [];
  for (let stepX = -stepsX; stepX <= stepsX; stepX++)
    for (let stepY = -stepsY; stepY <= stepsY; stepY++)
      offsets.push({ x: stepX * SEARCH_STEP_M, y: stepY * SEARCH_STEP_M });
  offsets.sort(
    (first, second) =>
      Math.hypot(first.x, first.y) - Math.hypot(second.x, second.y),
  );
  for (const offset of offsets) {
    const shifted = pieces.map((piece) => ({
      ...piece,
      centerX: piece.centerX + offset.x,
      centerY: piece.centerY + offset.y,
    }));
    const isInside = shifted.every(
      (piece) =>
        piece.centerX >= 0 &&
        piece.centerX <= store.widthM &&
        piece.centerY >= 0 &&
        piece.centerY <= store.heightM,
    );
    if (isInside && overlapPairs(shifted, others).size === 0) return shifted;
  }
  return null;
}
