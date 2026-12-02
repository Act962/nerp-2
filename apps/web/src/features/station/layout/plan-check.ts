// Regras da planta livre que dependem da estação montada (spec 0131, RF-34): porta de frente para a parede de outra
// sala e sala que não dá para alcançar a partir do Terminal. Sem Three.js: o editor e o servidor usam a mesma.
import { reachableFrom } from "./path-finding";
import { doorWaypoints, floorAt, spawnPoint, type StationLayout } from "./station-layout";

export interface PlanProblem {
  roomKey: string;
  message: string;
}

/** Distância livre exigida na frente de cada porta, em metros. */
const DOOR_CLEARANCE = 1.5;

export function checkFreePlan(layout: StationLayout): PlanProblem[] {
  if (layout.mode !== "free") return [];
  const problems: PlanProblem[] = [];
  layout.rooms.forEach((room) => {
    if (room.isOpenAir) return;
    room.doors.forEach((door) => {
      // Porta de ligação dá na sala vizinha de propósito (spec station-ligacao-entre-salas).
      if (door.isConnector) return;
      const hit = floorAt(layout, door.x + door.outX * DOOR_CLEARANCE, door.z + door.outZ * DOOR_CLEARANCE);
      if (hit === "ground" || (hit && hit.room.isOpenAir)) return;
      const blocker = layout.rooms.find(
        (other) => other.key !== room.key && Math.abs(door.x + door.outX * DOOR_CLEARANCE - other.cx) <= other.halfX + 0.5 && Math.abs(door.z + door.outZ * DOOR_CLEARANCE - other.cz) <= other.halfZ + 0.5,
      );
      problems.push({ roomKey: room.key, message: blocker ? `${room.name}: porta bloqueada por ${blocker.name}.` : `${room.name}: porta virada para fora do terreno.` });
    });
  });
  if (problems.length) return problems;
  const targets = layout.rooms.map((room) => (room.isOpenAir ? { x: room.cx, z: room.cz } : doorWaypoints(room).inside));
  // Móveis são itens e nunca podem tapar uma porta (spec 0118, BLOCKS_PASSAGE): o caminho só depende das paredes.
  const isReached = reachableFrom(layout, [], spawnPoint(layout), targets);
  layout.rooms.forEach((room, index) => {
    if (!isReached[index]) problems.push({ roomKey: room.key, message: `${room.name}: não dá para chegar até ela a partir do Terminal.` });
  });
  return problems;
}
