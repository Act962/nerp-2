// Móveis padrão de cada tipo de sala, como itens da estação (spec 0131, seção 15). São os mesmos que a sala desenhava
// sozinha, nas mesmas posições: a conversão das estações antigas e o "Pôr os móveis padrão" usam esta lista. Função pura,
// sem Three.js, para rodar no servidor.
import { MEETING_TABLE_LENGTHS, PARTITION_LENGTHS, STALL_WIDTHS, type ItemRole } from "./decor-catalog";
import { chatCounter, chatWaitingChairs, roomColumns, roomFurniture } from "./room-furniture";
import { fromBackZ, localToWorld, roomYaw, type RoomLayout } from "./station-layout";

export interface DefaultPiece {
  itemKey: string;
  x: number;
  z: number;
  quarterTurns: number;
  role: ItemRole | null;
}

/** Telas e quadros de parede: encostados no fundo, mas com a pegada inteira dentro do piso (a regra de posição pede 25 cm). */
const WALL_FROM_BACK = 0.42;

const nearest = <Size extends number>(sizes: readonly Size[], wanted: number): Size =>
  sizes.reduce((best, size) => (Math.abs(size - wanted) < Math.abs(best - wanted) ? size : best), sizes[0]);

export function defaultRoomPieces(room: RoomLayout): DefaultPiece[] {
  const pieces: DefaultPiece[] = [];
  const halfWidth = room.width / 2;
  const faceDoor = room.towardDoor > 0 ? 0 : Math.PI;
  const faceBack = room.towardDoor > 0 ? Math.PI : 0;
  const yaw = roomYaw(room);
  /** Peça na posição local da sala (`fromBack` metros da parede do fundo), virada `rotation` no sistema da sala. */
  const piece = (itemKey: string, localX: number, fromBack: number, rotation: number, role: ItemRole | null = null) => {
    const { x, z } = localToWorld(room, localX, fromBackZ(room, fromBack));
    const quarterTurns = (((Math.round((rotation + yaw) / (Math.PI / 2)) % 4) + 4) % 4) as number;
    pieces.push({ itemKey, x, z, quarterTurns, role });
  };
  const fromBackOf = (localZ: number) => (localZ - fromBackZ(room, 0)) * room.towardDoor;
  const across = (spacing: number, margin = 1.6) => roomColumns(room, spacing, margin);
  const workstation = (x: number, fromBack: number) => {
    piece("workstation", x, fromBack, faceDoor, "work_desk");
    piece("attendant-chair", x, fromBack + 1, faceBack);
  };

  switch (room.kind) {
    case "chat": {
      const counter = chatCounter(room);
      for (let index = 0; index < counter.attendantCount; index++) {
        const x = counter.left + counter.slot * (index + 0.5);
        piece("guiche", x, counter.fromBack, faceDoor);
        piece("attendant-chair", x, 1.15, faceDoor, "attendant_seat");
      }
      piece("wall-screen", halfWidth - 1.6, WALL_FROM_BACK, faceDoor);
      chatWaitingChairs(room).forEach(({ x, z }) => piece("waiting-chair", x, fromBackOf(z), faceBack, "waiting_seat"));
      break;
    }
    case "workspace":
    case "admin":
    case "finance": {
      const rows = room.kind === "workspace" ? [1.4, 5.2] : [1.6];
      rows.forEach((row) => across(3).forEach((x) => workstation(x, row)));
      if (room.kind === "finance") piece("safe", halfWidth - 1.5, room.depth - 3.2, faceDoor);
      if (room.kind === "admin" || room.kind === "finance") {
        across(1.4, 1)
          .slice(0, 3)
          .forEach((x, index) => piece(index % 2 ? "file-cabinet-wide" : "file-cabinet-tall", x, room.depth - 1.6, faceBack));
      }
      if (room.kind === "workspace") piece("whiteboard", 0, WALL_FROM_BACK, faceDoor);
      break;
    }
    case "sales":
    case "field": {
      across(3.2).forEach((x) => {
        piece("sales-desk", x, 4, faceDoor, "work_desk");
        piece("stool", x, 5.4, 0);
        piece("attendant-chair", x, 2.8, faceDoor);
      });
      if (room.kind === "field") piece("field-board", 0, WALL_FROM_BACK, faceDoor);
      break;
    }
    case "agenda":
      piece("agenda-counter", 0, room.depth - 4.2, faceDoor);
      piece("agenda-board", 0, WALL_FROM_BACK, faceDoor);
      break;
    case "meeting": {
      const tableLength = Math.max(3, room.width - 5);
      piece(`meeting-table-${nearest(MEETING_TABLE_LENGTHS, tableLength)}`, 0, 5.4, 0);
      piece("wall-screen-large", 0, WALL_FROM_BACK, faceDoor);
      const chairs = Math.max(2, Math.floor(tableLength / 1.4));
      for (let index = 0; index < chairs; index++) {
        const x = -tableLength / 2 + 0.7 + index * ((tableLength - 1.4) / Math.max(1, chairs - 1));
        [3.6, 7.2].forEach((fromBack) => piece("waiting-chair", x, fromBack, fromBack < 5.4 ? faceDoor : faceBack));
      }
      break;
    }
    case "restroom": {
      piece(`partition-${nearest(PARTITION_LENGTHS, room.depth - 4)}`, 0, (room.depth - 4) / 2, 0);
      [-1, 1].forEach((half) => {
        const centerX = (half * room.width) / 4;
        piece(`restroom-stall-${nearest(STALL_WIDTHS, room.width / 2 - 1)}`, centerX, 1.2, faceDoor);
        piece("sink", centerX, room.depth - 3, faceDoor);
      });
      break;
    }
    case "common": {
      const tables = room.width > 9 ? [-2.4, 2.4] : [0];
      tables.forEach((x) => {
        piece("round-table", x, 6, 0);
        ([[0, -1.6, faceDoor], [0, 1.6, faceBack], [-1.6, 0, Math.PI / 2], [1.6, 0, -Math.PI / 2]] as const).forEach(([offsetX, offsetFromBack, rotation]) =>
          piece("wood-chair", x + offsetX, 6 + offsetFromBack, rotation),
        );
      });
      piece("tall-locker", -halfWidth + 1.2, 1, faceDoor);
      piece("couch-large", halfWidth - 2.2, 1.1, faceDoor);
      break;
    }
    case "terminal": {
      piece("arrival-pad", 0, 3.4, 0);
      across(1.4, 1.2)
        .slice(0, 4)
        .forEach((x) => piece("attendant-chair", x, room.depth - 2, faceBack));
      piece("holo-table", halfWidth - 1.1, 1.3, faceDoor);
      break;
    }
  }

  if (room.kind === "common" || room.kind === "meeting" || room.kind === "agenda") {
    piece(`room-rug-${room.kind}`, 0, room.kind === "agenda" ? room.depth - 3 : 5.6, 0);
  }
  roomFurniture(room).plants.forEach((plant) => piece(plant.model, plant.x, fromBackOf(plant.z), 0));
  return pieces;
}
