// Planta das salas de Produção (spec 0131, seção 11), sem Three.js: postos encostados no fundo e vagas de espera perto
// da porta. O espaçamento depende de como o posto aparece (elevador, vaga no piso ou mesa).
import type { ProductionStationStyle } from "../lib/station-settings";
import { fromBackZ, localToWorld, type Obstacle, type RoomLayout } from "./station-layout";

// Elevador de duas colunas tem ~3,4 m de largura; o resto é a volta do trabalhador, sem passar pelo vizinho.
const STATION_SPACING: Record<ProductionStationStyle, number> = { lift: 4.8, bay: 4.4, desk: 3 };
export const STATION_FROM_BACK: Record<ProductionStationStyle, number> = { lift: 2.8, bay: 2.8, desk: 2.2 };
// Na espera os veículos ficam de lado (comprimento no eixo x), em duas fileiras, longe dos postos.
const YARD_SPACING = 4.2;
const YARD_ROWS_FROM_BACK = [7.3, 9.9] as const;
const SIDE_MARGIN = 1.2;

export interface FloorSpot {
  x: number;
  z: number;
}

/** Quantos postos cabem na largura da sala. */
export function stationCapacity(room: RoomLayout, style: ProductionStationStyle): number {
  return Math.max(1, Math.floor((room.width - SIDE_MARGIN * 2) / STATION_SPACING[style]));
}

/** Posto `index` (da esquerda para a direita), no mundo. */
export function stationSpot(room: RoomLayout, style: ProductionStationStyle, index: number, count: number): FloorSpot {
  const span = (count - 1) * STATION_SPACING[style];
  return localToWorld(room, -span / 2 + index * STATION_SPACING[style], fromBackZ(room, STATION_FROM_BACK[style]));
}

/** Vagas de espera (veículo de lado), em fileiras perto da porta; a vaga em frente à porta fica livre para passar. */
export function yardSpots(room: RoomLayout): FloorSpot[] {
  const columns = Math.max(1, Math.floor((room.width - SIDE_MARGIN * 2) / YARD_SPACING));
  const span = (columns - 1) * YARD_SPACING;
  const spots: FloorSpot[] = [];
  // Sala mais rasa: só as fileiras que cabem antes da porta.
  YARD_ROWS_FROM_BACK.filter((fromBack) => fromBack <= room.depth - 1.8).forEach((fromBack) => {
    for (let column = 0; column < columns; column++) {
      const x = -span / 2 + column * YARD_SPACING;
      if (Math.abs(x) < 2.2) continue;
      spots.push(localToWorld(room, x, fromBackZ(room, fromBack)));
    }
  });
  return spots;
}

/** Retângulo no sistema da sala (`halfAlong` ao longo da parede da porta), no mundo. */
export function roomAlignedRect(room: RoomLayout, center: FloorSpot, halfAlong: number, halfAcross: number): Obstacle {
  const isTurned = room.axis === "x";
  return { x: center.x, z: center.z, halfWidth: isTurned ? halfAcross : halfAlong, halfDepth: isTurned ? halfAlong : halfAcross };
}

/** Pegada do veículo parado de lado numa vaga de espera. */
export function yardSpotArea(room: RoomLayout, spot: FloorSpot): Obstacle {
  return roomAlignedRect(room, spot, 2.1, 1.1);
}

/** Fichas em espera numa sala de mesas: numa bancada perto da porta, em grade. */
export function documentSpots(room: RoomLayout): FloorSpot[] {
  const spots: FloorSpot[] = [];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 6; column++) {
      spots.push(localToWorld(room, -room.width / 2 + 1.4 + column * 0.6, fromBackZ(room, Math.min(8.6, room.depth - 3.4) + row * 0.5)));
    }
  }
  return spots;
}
