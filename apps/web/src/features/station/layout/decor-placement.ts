// Regra de onde um item de decoração pode ficar (spec 0118, RF-9 e D-7). Função pura: a prévia no navegador e as
// procedures no servidor usam exatamente a mesma, para as duas nunca discordarem.
import type { AvatarLook } from "../lib/avatar-look";
import { findDecorItem, type DecorItem, type ItemRole } from "./decor-catalog";
import { STATION_FROM_BACK, documentSpots, roomAlignedRect, stationCapacity, stationSpot } from "./production-layout";
import { CHAT_QUEUE_SPOTS, chatQueueSpot, stationObstacles } from "./room-furniture";
import {
  DOOR_WIDTH,
  doorWaypoints,
  floorAt as layoutFloorAt,
  fromBackZ,
  localToWorld,
  spawnPoint,
  type RoomLayout,
  type Obstacle,
  type RoomOpenCheck,
  type StationLayout,
} from "./station-layout";

export const MAX_ITEMS_PER_STATION = 300;

export type PlacementProblem = "UNKNOWN_ITEM" | "INVALID_TRANSFORM" | "OUT_OF_BOUNDS" | "ROOM_LOCKED" | "BLOCKED_AREA" | "OVERLAPS_ITEM" | "BLOCKS_PASSAGE";

export const PLACEMENT_PROBLEM_TEXT: Record<PlacementProblem, string> = {
  UNKNOWN_ITEM: "Item fora do catálogo",
  INVALID_TRANSFORM: "Giro inválido",
  OUT_OF_BOUNDS: "Fora do piso",
  ROOM_LOCKED: "Sala sem acesso para você",
  BLOCKED_AREA: "Em cima de um móvel ou de uma área reservada",
  OVERLAPS_ITEM: "Em cima de outro item",
  BLOCKS_PASSAGE: "Bloqueia uma porta ou a passagem do corredor",
};

/** Item já colocado, no formato que a regra precisa. */
export interface PlacedDecor {
  id: string;
  itemKey: string;
  x: number;
  z: number;
  quarterTurns: number;
  /** Função do móvel (spec 0131, seção 15) e o primeiro nome de quem está ligado a ela. */
  role?: ItemRole | null;
  roleUserId?: string | null;
  roleUserName?: string | null;
  /** Avatar de quem opera o equipamento ou trabalha no posto do galpão (spec 0134). */
  roleUserLook?: AvatarLook | null;
}

export interface PlacementCandidate {
  itemKey: string;
  x: number;
  z: number;
  quarterTurns: number;
  /** Mover: o próprio item não conta como sobreposição. */
  ignoreId?: string;
}

export type PlacementResult = { ok: true } | { ok: false; problem: PlacementProblem };

/** Meia largura e meia profundidade da pegada, já com o giro (quartos de volta ímpares trocam os lados). */
export function decorHalfExtents(item: DecorItem, quarterTurns: number) {
  const isSideways = quarterTurns % 2 === 1;
  return { halfWidth: (isSideways ? item.depth : item.width) / 2, halfDepth: (isSideways ? item.width : item.depth) / 2 };
}

/** Retângulo que bloqueia o personagem. Tapete não bloqueia. */
export function decorObstacle(placed: PlacedDecor): Obstacle | null {
  const item = findDecorItem(placed.itemKey);
  if (!item || item.isWalkable) return null;
  return { x: placed.x, z: placed.z, ...decorHalfExtents(item, placed.quarterTurns) };
}

const overlaps = (first: Obstacle, second: Obstacle) =>
  Math.abs(first.x - second.x) < first.halfWidth + second.halfWidth && Math.abs(first.z - second.z) < first.halfDepth + second.halfDepth;

// Volta de cada posto, com o carrinho e o caminho do trabalhador, em quadrado: vale para qualquer giro do posto.
const POST_HALF_EXTENT: Record<"lift" | "bay" | "desk", number> = { lift: 3, bay: 2.8, desk: 1.6 };
const AISLE_HALF_WIDTH = 1.6;
const DOCUMENT_TABLE_HALF_EXTENT = 0.6;

/**
 * Produção (spec 0131, seção 14): ficam livres os postos e o corredor dos veículos da porta até eles; o resto do piso
 * aceita decoração (o suporte de ferramentas da oficina, o palete do depósito). Vaga de espera coberta por um item
 * deixa de ser usada pelo veículo (`production-floor.ts`). Sala salva no formato antigo, sem o papel das colunas, não
 * diz quantos postos tem: continua toda reservada.
 */
function productionAreas(room: RoomLayout): Obstacle[] {
  const config = room.config;
  if (!config?.columnRoles) return [{ x: room.cx, z: room.cz, halfWidth: room.halfX, halfDepth: room.halfZ }];
  const style = config.stationStyle ?? "lift";
  const postHalf = POST_HALF_EXTENT[style];
  const count = Math.min(Object.values(config.columnRoles).filter((role) => role === "station").length, stationCapacity(room, style));
  const areas: Obstacle[] = [];
  for (let index = 0; index < count; index++) areas.push(roomAlignedRect(room, stationSpot(room, style, index, count), postHalf, postHalf));
  Object.values(config.stationOverrides ?? {}).forEach((override) => {
    if (override.x !== undefined && override.z !== undefined) areas.push(roomAlignedRect(room, localToWorld(room, override.x, override.z), postHalf, postHalf));
  });
  if (style === "desk") {
    documentSpots(room).forEach((spot) => areas.push(roomAlignedRect(room, spot, DOCUMENT_TABLE_HALF_EXTENT, DOCUMENT_TABLE_HALF_EXTENT)));
    return areas;
  }
  const aisleStart = STATION_FROM_BACK[style] + postHalf;
  if (aisleStart < room.depth) {
    const middle = localToWorld(room, 0, fromBackZ(room, (aisleStart + room.depth) / 2));
    areas.push(roomAlignedRect(room, middle, AISLE_HALF_WIDTH, (room.depth - aisleStart) / 2));
  }
  return areas;
}

/**
 * Áreas onde nada pode ficar: portas, a faixa do meio do corredor, o círculo de chegada e a fila do chat. Com a mobília
 * como itens (spec 0131, seção 15), a fila são as cadeiras e marcas de fila, que já são itens: a faixa da fila sai.
 */
function reservedAreas(layout: StationLayout, isFurnitureAsItems: boolean): { area: Obstacle; problem: PlacementProblem }[] {
  const areas: { area: Obstacle; problem: PlacementProblem }[] = [];
  if (layout.mode === "rows") areas.push({ area: { x: 0, z: 0, halfWidth: layout.hallLength / 2 + 2, halfDepth: 1.5 }, problem: "BLOCKS_PASSAGE" });
  layout.rooms.forEach((room) => {
    // De 2,4 m para dentro da sala até o ponto de fora da porta (o meio do corredor, nas fileiras), com folga.
    const outsideDistance = Math.hypot(doorWaypoints(room).outside.x - room.doors[0].x, doorWaypoints(room).outside.z - room.doors[0].z);
    room.doors.forEach((door, index) => {
      const outside = index === 0 ? outsideDistance : 1.6;
      const middle = (outside - 2.4) / 2;
      const halfAcross = (outside + 2.4) / 2;
      const halfAlong = DOOR_WIDTH / 2 + 0.5;
      areas.push({
        area: {
          x: door.x + door.outX * middle,
          z: door.z + door.outZ * middle,
          halfWidth: door.outX !== 0 ? halfAcross : halfAlong,
          halfDepth: door.outX !== 0 ? halfAlong : halfAcross,
        },
        problem: "BLOCKS_PASSAGE",
      });
    });
    if (room.kind === "production") areas.push(...productionAreas(room).map((area) => ({ area, problem: "BLOCKED_AREA" as const })));
    if (room.kind === "chat" && !isFurnitureAsItems) {
      const first = chatQueueSpot(room, 0);
      const last = chatQueueSpot(room, CHAT_QUEUE_SPOTS - 1);
      areas.push({
        area: { x: (first.x + last.x) / 2, z: (first.z + last.z) / 2, halfWidth: Math.abs(last.x - first.x) / 2 + 1, halfDepth: Math.abs(last.z - first.z) / 2 + 1 },
        problem: "BLOCKED_AREA",
      });
    }
  });
  const spawn = spawnPoint(layout);
  areas.push({ area: { x: spawn.x, z: spawn.z, halfWidth: 2.2, halfDepth: 2.2 }, problem: "BLOCKED_AREA" });
  return areas;
}

/** O ponto está no piso? E, se estiver numa sala, ela está aberta para quem coloca? */
function floorAt(layout: StationLayout, x: number, z: number, isRoomOpen: RoomOpenCheck): "ok" | "out" | "locked" {
  // Por dentro das paredes (0,2 m de espessura).
  const hit = layoutFloorAt(layout, x, z, 0.25);
  if (hit === "ground") return "ok";
  if (!hit) return "out";
  return isRoomOpen(hit.room) ? "ok" : "locked";
}

export interface PlacementContext {
  layout: StationLayout;
  /** Móveis fixos (`stationObstacles`). Recebido de fora para não recalcular a cada movimento do cursor. */
  fixedObstacles: readonly Obstacle[];
  /** A mobília das salas já é item (spec 0131, seção 15): sem móveis fixos nem a faixa da fila do chat. */
  isFurnitureAsItems: boolean;
  placed: readonly PlacedDecor[];
  isRoomOpen: RoomOpenCheck;
}

export function createPlacementContext(layout: StationLayout, placed: readonly PlacedDecor[], isRoomOpen: RoomOpenCheck, isFurnitureAsItems: boolean): PlacementContext {
  return { layout, fixedObstacles: isFurnitureAsItems ? [] : stationObstacles(layout.rooms), placed, isRoomOpen, isFurnitureAsItems };
}

export function validatePlacement(context: PlacementContext, candidate: PlacementCandidate): PlacementResult {
  const item = findDecorItem(candidate.itemKey);
  if (!item || item.retired) return { ok: false, problem: "UNKNOWN_ITEM" };
  if (!Number.isInteger(candidate.quarterTurns) || candidate.quarterTurns < 0 || candidate.quarterTurns > 3) return { ok: false, problem: "INVALID_TRANSFORM" };
  if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.z)) return { ok: false, problem: "OUT_OF_BOUNDS" };
  const footprint: Obstacle = { x: candidate.x, z: candidate.z, ...decorHalfExtents(item, candidate.quarterTurns) };

  // Cantos, meio das bordas e centro: todos no piso. Uma sala trancada no meio do caminho é o motivo mais útil.
  let floorProblem: PlacementProblem | null = null;
  for (const factorX of [-1, 0, 1]) {
    for (const factorZ of [-1, 0, 1]) {
      const state = floorAt(context.layout, footprint.x + factorX * footprint.halfWidth, footprint.z + factorZ * footprint.halfDepth, context.isRoomOpen);
      if (state === "locked") return { ok: false, problem: "ROOM_LOCKED" };
      if (state === "out") floorProblem = "OUT_OF_BOUNDS";
    }
  }
  if (floorProblem) return { ok: false, problem: floorProblem };
  // Tapete fica no chão: pode ir para baixo de móvel, de outro item e até no corredor.
  if (item.isWalkable) return { ok: true };

  for (const { area, problem } of reservedAreas(context.layout, context.isFurnitureAsItems)) {
    if (overlaps(footprint, area)) return { ok: false, problem };
  }
  if (context.fixedObstacles.some((obstacle) => overlaps(footprint, obstacle))) return { ok: false, problem: "BLOCKED_AREA" };
  for (const other of context.placed) {
    if (other.id === candidate.ignoreId) continue;
    const obstacle = decorObstacle(other);
    if (obstacle && overlaps(footprint, obstacle)) return { ok: false, problem: "OVERLAPS_ITEM" };
  }
  return { ok: true };
}
