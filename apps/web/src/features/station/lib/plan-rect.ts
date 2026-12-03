// Retângulo da planta do galpão (spec 0138): x/y é o canto do retângulo sem giro, e o giro é em volta do centro, como no
// editor de planta do NERP. O editor trabalha com o centro e o espaço que a área ocupa no chão (giro de 90° troca os lados).

export interface PlanRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface PlanBox {
  centerX: number;
  centerY: number;
  spanX: number;
  spanY: number;
}

export const PLAN_SNAP_M = 0.5;
export const PLAN_MIN_SIDE_M = 1;

const isQuarterTurned = (rotation: number) => Math.abs(Math.round(rotation / 90)) % 2 === 1;

export const snapToGrid = (value: number) => Math.round(value / PLAN_SNAP_M) * PLAN_SNAP_M;

export function boxOf(rect: PlanRect): PlanBox {
  const isTurned = isQuarterTurned(rect.rotation);
  return {
    centerX: rect.x + rect.width / 2,
    centerY: rect.y + rect.height / 2,
    spanX: isTurned ? rect.height : rect.width,
    spanY: isTurned ? rect.width : rect.height,
  };
}

/** Volta do centro e do espaço no chão para o retângulo da planta, mantendo o giro. */
export function rectOf(box: PlanBox, rotation: number): PlanRect {
  const isTurned = isQuarterTurned(rotation);
  const width = isTurned ? box.spanY : box.spanX;
  const height = isTurned ? box.spanX : box.spanY;
  return { x: box.centerX - width / 2, y: box.centerY - height / 2, width, height, rotation };
}

export function overlaps(first: PlanBox, second: PlanBox): boolean {
  const gap = 0.01;
  return (
    Math.abs(first.centerX - second.centerX) < (first.spanX + second.spanX) / 2 - gap &&
    Math.abs(first.centerY - second.centerY) < (first.spanY + second.spanY) / 2 - gap
  );
}

export function contains(box: PlanBox, x: number, y: number): boolean {
  return Math.abs(x - box.centerX) <= box.spanX / 2 && Math.abs(y - box.centerY) <= box.spanY / 2;
}

/** Gira 90° em volta do centro: o espaço no chão troca de lado. */
export function rotateQuarter(rect: PlanRect): PlanRect {
  return { ...rect, rotation: (Math.round(rect.rotation / 90) * 90 + 90) % 360 };
}
