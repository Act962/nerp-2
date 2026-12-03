// Passagem entre fileiras e planta livre no editor (spec 0131, RF-27), sem Three.js.
import { minRoomDepth, roomWidth, type StationRoom, type StationRooms } from "../lib/station-settings";
import type { RoomKindKey } from "./room-kinds";
import { resolveLayout } from "./station-layout";

/** Fileiras viram retângulos nos mesmos lugares (arredondados para a grade de 1 m), com a porta para o corredor. */
export function rowsToFreePlan(templateKey: string, rows: StationRooms): StationRooms {
  const layout = resolveLayout(templateKey, {}, { ...rows, mode: "rows" });
  const withPlan = (side: "top" | "bottom") =>
    rows[side].map((room, index): StationRoom => {
      const placed = layout.rooms.find((candidate) => candidate.key === `${side}-${index}`)!;
      return {
        ...room,
        plan: {
          minX: Math.round(placed.cx - placed.halfX),
          minZ: Math.round(placed.cz - placed.halfZ),
          sizeX: Math.round(placed.halfX * 2),
          sizeZ: Math.round(placed.halfZ * 2),
          door: side === "top" ? "s" : "n",
        },
      };
    });
  return { mode: "free", top: withPlan("top"), bottom: withPlan("bottom") };
}

/** Volta para as fileiras: as posições são descartadas, a ordem das listas fica. */
export function freePlanToRows(rows: StationRooms): StationRooms {
  const withoutPlan = (rooms: StationRoom[]) => rooms.map(({ plan: _plan, ...room }) => room);
  return { mode: "rows", top: withoutPlan(rows.top), bottom: withoutPlan(rows.bottom) };
}

/** Sala nova na planta: à direita de tudo, com a largura do tamanho médio e o fundo mínimo do tipo. */
export function newPlannedRoom(rows: StationRooms, kind: RoomKindKey): StationRoom {
  const plans = [...rows.top, ...rows.bottom].flatMap((room) => (room.plan ? [room.plan] : []));
  const right = plans.length ? Math.max(...plans.map((plan) => plan.minX + plan.sizeX)) : 0;
  const top = plans.length ? Math.min(...plans.map((plan) => plan.minZ)) : 0;
  return { kind, size: "m", plan: { minX: right + 2, minZ: top, sizeX: Math.min(40, roomWidth(kind, "m")), sizeZ: minRoomDepth(kind), door: "s" } };
}

/** Chaves das salas que estão uma em cima da outra, para a planta marcar em vermelho (RF-34). */
export function overlappingRoomKeys(rows: StationRooms): Set<string> {
  const placed = (["top", "bottom"] as const).flatMap((side) => rows[side].flatMap((room, index) => (room.plan ? [{ key: `${side}-${index}`, plan: room.plan }] : [])));
  const keys = new Set<string>();
  placed.forEach((first, firstIndex) =>
    placed.slice(firstIndex + 1).forEach((second) => {
      const isOverlapping =
        first.plan.minX < second.plan.minX + second.plan.sizeX &&
        second.plan.minX < first.plan.minX + first.plan.sizeX &&
        first.plan.minZ < second.plan.minZ + second.plan.sizeZ &&
        second.plan.minZ < first.plan.minZ + first.plan.sizeZ;
      if (!isOverlapping) return;
      keys.add(first.key);
      keys.add(second.key);
    }),
  );
  return keys;
}
