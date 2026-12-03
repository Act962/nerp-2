// Onde dá para andar na Loja 3D: dentro da loja, fora das gôndolas, ilhas, checkouts e paredes. E o caminho até um
// ponto tocado no mapa, numa grade da planta (A*). Sem Three.js: só contas no plano (x na largura, z no comprimento).
import type { LojaRect, LojaV1 } from "../domain/loja-v1";

export const PLAYER_RADIUS_M = 0.35;
const GRID_CELL_M = 0.4;
const WALL_MARGIN_M = 0.25;
/** De quanto em quanto a reta é conferida. */
const LINE_STEP_M = 0.1;

export interface StoreObstacle {
  cx: number;
  cz: number;
  halfLength: number;
  halfWidth: number;
  /** Giro da peça em radianos, no mesmo sentido do mapa da loja. */
  angle: number;
}

export interface Point {
  x: number;
  z: number;
}

export function obstacleOf(rect: LojaRect, padding = 0): StoreObstacle {
  return {
    cx: rect.x + rect.width / 2,
    cz: rect.y + rect.height / 2,
    halfLength: rect.width / 2 + padding,
    halfWidth: rect.height / 2 + padding,
    angle: (rect.rotation * Math.PI) / 180,
  };
}

function isInside(
  obstacle: StoreObstacle,
  x: number,
  z: number,
  radius: number,
): boolean {
  const dx = x - obstacle.cx;
  const dz = z - obstacle.cz;
  const cos = Math.cos(-obstacle.angle);
  const sin = Math.sin(-obstacle.angle);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) <= obstacle.halfLength + radius &&
    Math.abs(localZ) <= obstacle.halfWidth + radius
  );
}

export class StoreWalkMap {
  constructor(
    private readonly bounds: { widthM: number; lengthM: number },
    readonly obstacles: StoreObstacle[],
  ) {}

  static fromLoja(loja: LojaV1): StoreWalkMap {
    return new StoreWalkMap(
      loja.store,
      loja.fixtures.map((fixture) => obstacleOf(fixture.rect)),
    );
  }

  isWalkable(x: number, z: number, radius = PLAYER_RADIUS_M): boolean {
    const { widthM, lengthM } = this.bounds;
    if (
      x < WALL_MARGIN_M + radius ||
      z < WALL_MARGIN_M + radius ||
      x > widthM - WALL_MARGIN_M - radius ||
      z > lengthM - WALL_MARGIN_M - radius
    )
      return false;
    return !this.obstacles.some((obstacle) => isInside(obstacle, x, z, radius));
  }

  /** Anda o que der em cada eixo: encostado numa gôndola, desliza ao longo dela em vez de parar. */
  move(
    from: Point,
    deltaX: number,
    deltaZ: number,
    radius = PLAYER_RADIUS_M,
  ): Point {
    let { x, z } = from;
    if (this.isWalkable(x + deltaX, z, radius)) x += deltaX;
    if (this.isWalkable(x, z + deltaZ, radius)) z += deltaZ;
    return { x, z };
  }

  /** A reta entre os dois pontos passa livre (com a folga `radius` dos dois lados). */
  isClearLine(from: Point, to: Point, radius = PLAYER_RADIUS_M): boolean {
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.max(1, Math.ceil(length / LINE_STEP_M));
    for (let step = 0; step <= steps; step++) {
      const ratio = step / steps;
      if (
        !this.isWalkable(
          from.x + (to.x - from.x) * ratio,
          from.z + (to.z - from.z) * ratio,
          radius,
        )
      )
        return false;
    }
    return true;
  }

  /** Tira os degraus da grade: de cada ponto, vai direto ao mais distante que a reta alcança. */
  straighten(route: readonly Point[], radius = PLAYER_RADIUS_M): Point[] {
    if (route.length <= 2) return [...route];
    const result = [route[0]];
    let anchor = 0;
    while (anchor < route.length - 1) {
      let next = anchor + 1;
      for (let candidate = route.length - 1; candidate > next; candidate--) {
        if (this.isClearLine(route[anchor], route[candidate], radius)) {
          next = candidate;
          break;
        }
      }
      result.push(route[next]);
      anchor = next;
    }
    return result;
  }

  /**
   * Caminho até o ponto (A* na grade). Ponto dentro de uma gôndola vai para a célula livre mais perto. `radius` maior
   * deixa o caminho mais longe dos móveis (espaço para o carrinho virar).
   */
  path(from: Point, to: Point, radius = PLAYER_RADIUS_M): Point[] | null {
    const columns = Math.ceil(this.bounds.widthM / GRID_CELL_M);
    const rows = Math.ceil(this.bounds.lengthM / GRID_CELL_M);
    const cellCenter = (column: number, row: number): Point => ({
      x: (column + 0.5) * GRID_CELL_M,
      z: (row + 0.5) * GRID_CELL_M,
    });
    const free = new Uint8Array(columns * rows);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const center = cellCenter(column, row);
        free[row * columns + column] = this.isWalkable(
          center.x,
          center.z,
          radius,
        )
          ? 1
          : 0;
      }
    }
    const cellOf = (point: Point) => ({
      column: Math.min(
        columns - 1,
        Math.max(0, Math.floor(point.x / GRID_CELL_M)),
      ),
      row: Math.min(rows - 1, Math.max(0, Math.floor(point.z / GRID_CELL_M))),
    });
    const nearestFree = (point: Point): number | null => {
      const start = cellOf(point);
      for (let ring = 0; ring < Math.max(columns, rows); ring++) {
        let best: number | null = null;
        let bestDistance = Infinity;
        for (let row = start.row - ring; row <= start.row + ring; row++) {
          for (
            let column = start.column - ring;
            column <= start.column + ring;
            column++
          ) {
            if (
              row < 0 ||
              column < 0 ||
              row >= rows ||
              column >= columns ||
              !free[row * columns + column]
            )
              continue;
            const center = cellCenter(column, row);
            const distance = Math.hypot(center.x - point.x, center.z - point.z);
            if (distance < bestDistance) {
              bestDistance = distance;
              best = row * columns + column;
            }
          }
        }
        if (best !== null) return best;
      }
      return null;
    };
    const startIndex = nearestFree(from);
    const goalIndex = nearestFree(to);
    if (startIndex === null || goalIndex === null) return null;
    const goalColumn = goalIndex % columns;
    const goalRow = Math.floor(goalIndex / columns);
    const heuristic = (index: number) =>
      Math.hypot(
        (index % columns) - goalColumn,
        Math.floor(index / columns) - goalRow,
      );
    const cost = new Float32Array(columns * rows).fill(Infinity);
    const cameFrom = new Int32Array(columns * rows).fill(-1);
    const open: number[] = [startIndex];
    cost[startIndex] = 0;
    const closed = new Uint8Array(columns * rows);
    while (open.length) {
      let bestPosition = 0;
      for (let position = 1; position < open.length; position++) {
        if (
          cost[open[position]] + heuristic(open[position]) <
          cost[open[bestPosition]] + heuristic(open[bestPosition])
        )
          bestPosition = position;
      }
      const current = open.splice(bestPosition, 1)[0];
      if (current === goalIndex) break;
      closed[current] = 1;
      const column = current % columns;
      const row = Math.floor(current / columns);
      for (let stepRow = -1; stepRow <= 1; stepRow++) {
        for (let stepColumn = -1; stepColumn <= 1; stepColumn++) {
          if (!stepRow && !stepColumn) continue;
          const nextColumn = column + stepColumn;
          const nextRow = row + stepRow;
          if (
            nextColumn < 0 ||
            nextRow < 0 ||
            nextColumn >= columns ||
            nextRow >= rows
          )
            continue;
          const next = nextRow * columns + nextColumn;
          if (!free[next] || closed[next]) continue;
          // Diagonal só com as duas laterais livres: não corta a quina da gôndola.
          if (
            stepRow &&
            stepColumn &&
            (!free[row * columns + nextColumn] ||
              !free[nextRow * columns + column])
          )
            continue;
          const nextCost =
            cost[current] + (stepRow && stepColumn ? Math.SQRT2 : 1);
          if (nextCost < cost[next]) {
            cost[next] = nextCost;
            cameFrom[next] = current;
            if (!open.includes(next)) open.push(next);
          }
        }
      }
    }
    if (cameFrom[goalIndex] === -1 && goalIndex !== startIndex) return null;
    const cells: number[] = [];
    for (let index = goalIndex; index !== -1; index = cameFrom[index])
      cells.unshift(index);
    return cells.map((index) =>
      cellCenter(index % columns, Math.floor(index / columns)),
    );
  }
}
