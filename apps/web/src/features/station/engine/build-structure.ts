import * as THREE from "three";
import { ROOM_KINDS } from "../layout/room-kinds";
import {
  DOCK_DOOR_HEIGHT,
  DOCK_HEADER_TOP,
  DOCK_PIT_DEPTH,
  DOCK_PIT_FLAT,
  DOCK_PIT_FLOOR_Y,
  DOCK_PIT_RAMP,
  DOCK_WIDTH,
  dockPits,
  type DockPit,
  DOOR_WIDTH,
  HALL_WIDTH,
  GATE_WIDTH,
  WALL_HEIGHT,
  fromBackZ,
  localDirection,
  localToWorld,
  roomYaw,
  type LocalWall,
  type Obstacle,
  type RoomLayout,
  type StationLayout,
} from "../layout/station-layout";
import { canvasTexture, drawFloorTexture, glowMaterial, litMaterial, type StationMaterials } from "./materials";
import { addBox, addCylinder, addTube } from "./primitives";

/** O que o motor anima em cada sala depois de montada. */
export interface RoomVisual {
  layout: RoomLayout;
  group: THREE.Group;
  floorMaterial: THREE.MeshStandardMaterial;
  doorPanels: THREE.Mesh[];
  doorOpen: number;
  enterGlow: number;
}

export interface BuiltStation {
  root: THREE.Group;
  rooms: RoomVisual[];
  obstacles: Obstacle[];
}

function buildHall(root: THREE.Group, layout: StationLayout, materials: StationMaterials) {
  const length = layout.hallLength + 2;
  const hallMaterial = materials.hall.clone();
  hallMaterial.map = materials.hall.map!.clone();
  hallMaterial.map.repeat.set(length / 6, 1);
  hallMaterial.userData.ownsMap = true;
  addBox(root, length, 0.4, HALL_WIDTH, hallMaterial, 0, 0.05, 0);
  addBox(root, length + 0.6, 1.3, HALL_WIDTH + 0.6, materials.hull, 0, -0.75, 0);
  addBox(root, length - 2, 0.7, HALL_WIDTH - 1.6, materials.hullDark, 0, -1.6, 0);
  [-1, 1].forEach((side) => {
    const edgeZ = side * (HALL_WIDTH / 2 + 0.05);
    const openings = layout.rooms
      .filter((room) => (room.side === "top" ? -1 : 1) === side)
      .map((room) => [room.cx - DOOR_WIDTH / 2 - 0.3, room.cx + DOOR_WIDTH / 2 + 0.3] as const)
      .sort((first, second) => first[0] - second[0]);
    let start = -length / 2;
    [...openings, [length / 2, length / 2] as const].forEach(([openFrom, openTo]) => {
      const segment = openFrom - start;
      if (segment > 0.3) {
        addBox(root, segment, 0.55, 0.3, materials.wallLow, start + segment / 2, 0.5, edgeZ);
        addTube(root, segment, 0.13, materials.rail, start + segment / 2, 0.85, edgeZ, true);
      }
      start = openTo;
    });
    addBox(root, length, 0.06, 0.12, materials.glow, 0, 0.27, side * (HALL_WIDTH / 2 - 0.12));
  });
  [-1, 1].forEach((end) => {
    addBox(root, 0.4, 0.9, HALL_WIDTH, materials.wall, end * (length / 2), 0.6, 0);
    addTube(root, HALL_WIDTH, 0.2, materials.rail, end * (length / 2), 1.1, 0, false);
  });
}

/** Pátio da planta livre (RF-32): um piso só, por baixo das salas, com a borda do terreno. */
function buildGround(root: THREE.Group, layout: StationLayout, materials: StationMaterials) {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const sizeX = maxX - minX;
  const sizeZ = maxZ - minZ;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const groundMaterial = materials.hall.clone();
  groundMaterial.map = materials.hall.map!.clone();
  groundMaterial.userData.ownsMap = true;
  const pits = dockPits(layout.rooms);
  // Topo 1 cm abaixo do piso das salas: sem piscar onde os dois se encontram. O fosso das docas fura o piso e o casco.
  rectsAround({ minX, maxX, minZ, maxZ }, pits).forEach((rect) => addGroundBox(root, rect, 0.24, -0.16, groundMaterial));
  rectsAround({ minX: minX - 0.3, maxX: maxX + 0.3, minZ: minZ - 0.3, maxZ: maxZ + 0.3 }, pits).forEach((rect) =>
    addBox(root, rect.maxX - rect.minX, 1.3, rect.maxZ - rect.minZ, materials.hull, (rect.minX + rect.maxX) / 2, -0.75, (rect.minZ + rect.maxZ) / 2),
  );
  pits.forEach((pit) => buildDockPit(root, pit, materials));
  addBox(root, sizeX - 2, 0.7, sizeZ - 2, materials.hullDark, centerX, -1.6, centerZ);
  ([[sizeX, centerX, minZ, 0, -1], [sizeX, centerX, maxZ, 0, 1], [sizeZ, minX, centerZ, -1, 0], [sizeZ, maxX, centerZ, 1, 0]] as const).forEach(
    ([length, x, z, outX, outZ]) => {
      const isAlongX = outZ !== 0;
      // Muro com vãos onde há portão (RF-39).
      const openings = layout.gates
        .filter((gate) => gate.outX === outX && gate.outZ === outZ)
        .map((gate) => (isAlongX ? gate.x : gate.z) - (isAlongX ? x : z))
        .sort((first, second) => first - second);
      let start = -length / 2;
      [...openings.map((along) => [along - GATE_WIDTH / 2, along + GATE_WIDTH / 2] as const), [length / 2, length / 2] as const].forEach(([openFrom, openTo]) => {
        const segment = openFrom - start;
        if (segment > 0.2) {
          const center = start + segment / 2;
          const segmentX = isAlongX ? x + center : x;
          const segmentZ = isAlongX ? z : z + center;
          addBox(root, isAlongX ? segment : 0.3, 0.55, isAlongX ? 0.3 : segment, materials.wallLow, segmentX, 0.5, segmentZ);
          addTube(root, segment, 0.13, materials.rail, segmentX, 0.85, segmentZ, isAlongX);
        }
        start = openTo;
      });
    },
  );
  layout.gates.forEach((gate) => buildGate(root, gate, materials));
}

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Retângulo menos os buracos, em faixas: corta nas bordas dos buracos e junta as células livres de cada faixa. */
function rectsAround(outer: Rect, holes: readonly Rect[]): Rect[] {
  if (holes.length === 0) return [outer];
  const clamp = (value: number, from: number, to: number) => Math.min(to, Math.max(from, value));
  const xs = [...new Set([outer.minX, outer.maxX, ...holes.flatMap((hole) => [clamp(hole.minX, outer.minX, outer.maxX), clamp(hole.maxX, outer.minX, outer.maxX)])])].sort((first, second) => first - second);
  const zs = [...new Set([outer.minZ, outer.maxZ, ...holes.flatMap((hole) => [clamp(hole.minZ, outer.minZ, outer.maxZ), clamp(hole.maxZ, outer.minZ, outer.maxZ)])])].sort((first, second) => first - second);
  const rects: Rect[] = [];
  for (let row = 0; row < zs.length - 1; row++) {
    let open: Rect | null = null;
    for (let column = 0; column < xs.length - 1; column++) {
      const centerX = (xs[column] + xs[column + 1]) / 2;
      const centerZ = (zs[row] + zs[row + 1]) / 2;
      const isHole = holes.some((hole) => centerX > hole.minX && centerX < hole.maxX && centerZ > hole.minZ && centerZ < hole.maxZ);
      if (isHole) {
        if (open) rects.push(open);
        open = null;
      } else if (open) open.maxX = xs[column + 1];
      else open = { minX: xs[column], maxX: xs[column + 1], minZ: zs[row], maxZ: zs[row + 1] };
    }
    if (open) rects.push(open);
  }
  return rects.filter((rect) => rect.maxX - rect.minX > 0.01 && rect.maxZ - rect.minZ > 0.01);
}

/** Caixa do piso com a textura presa ao mundo: os pedaços em volta do fosso continuam o mesmo desenho. */
function addGroundBox(root: THREE.Group, rect: Rect, top: number, bottom: number, material: THREE.Material) {
  const geometry = new THREE.BoxGeometry(rect.maxX - rect.minX, top - bottom, rect.maxZ - rect.minZ);
  geometry.translate((rect.minX + rect.maxX) / 2, (top + bottom) / 2, (rect.minZ + rect.maxZ) / 2);
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const isTop = Math.abs(normal.getY(vertex)) > 0.5;
    const x = position.getX(vertex);
    const z = position.getZ(vertex);
    uv.setXY(vertex, isTop ? x / 6 : (x + z) / 6, isTop ? -z / 6 : position.getY(vertex) / 6);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  root.add(mesh);
}

const pitFloorMaterial = litMaterial({ color: 0x4a4e58, roughness: 0.95 });
const pitWallMaterial = litMaterial({ color: 0x8c909b, roughness: 0.9 });

/**
 * Rampa rebaixada das docas: fundo plano junto da parede, onde o caminhão encosta de ré com o baú no nível do galpão,
 * rampa de subida até o pátio, muros de arrimo nas laterais e guarda-corpo na borda.
 */
function buildDockPit(root: THREE.Group, pit: DockPit, materials: StationMaterials) {
  const floorY = DOCK_PIT_FLOOR_Y;
  const groundTop = floorY + DOCK_PIT_DEPTH;
  const isAlongX = pit.outZ !== 0;
  const out = isAlongX ? pit.outZ : pit.outX;
  const wallLine = out > 0 ? (isAlongX ? pit.minZ : pit.minX) : isAlongX ? pit.maxZ : pit.maxX;
  const alongMin = isAlongX ? pit.minX : pit.minZ;
  const alongMax = isAlongX ? pit.maxX : pit.maxZ;
  const width = alongMax - alongMin;
  const alongCenter = (alongMin + alongMax) / 2;
  /** Ponto do fosso: `distance` metros para fora da parede, no meio da largura. */
  const at = (distance: number, along = alongCenter) => (isAlongX ? { x: along, z: wallLine + out * distance } : { x: wallLine + out * distance, z: along });
  const box = (sizeAlong: number, height: number, sizeOut: number, material: THREE.Material, distance: number, y: number, along = alongCenter) => {
    const point = at(distance, along);
    return addBox(root, isAlongX ? sizeAlong : sizeOut, height, isAlongX ? sizeOut : sizeAlong, material, point.x, y, point.z);
  };
  const length = DOCK_PIT_FLAT + DOCK_PIT_RAMP;
  // Fundo do fosso até a base do casco, e o muro de arrimo debaixo das docas.
  box(width, floorY + 1.4, length, pitFloorMaterial, length / 2, (floorY - 1.4) / 2);
  box(width, DOCK_PIT_DEPTH, 0.15, pitWallMaterial, 0.075, floorY + DOCK_PIT_DEPTH / 2);
  // Rampa: uma laje inclinada do fundo até o pátio.
  const slope = Math.atan2(DOCK_PIT_DEPTH, DOCK_PIT_RAMP);
  const rampLength = Math.hypot(DOCK_PIT_RAMP, DOCK_PIT_DEPTH);
  const ramp = box(width, 0.3, rampLength, pitFloorMaterial, DOCK_PIT_FLAT + DOCK_PIT_RAMP / 2, floorY + DOCK_PIT_DEPTH / 2 - 0.15 / Math.cos(slope));
  if (isAlongX) ramp.rotation.x = -out * slope;
  else ramp.rotation.z = out * slope;
  // Muros de arrimo nas laterais, com a faixa amarela e o guarda-corpo em cima.
  [alongMin + 0.15, alongMax - 0.15].forEach((along) => {
    box(0.3, DOCK_PIT_DEPTH + 0.05, length, pitWallMaterial, length / 2, floorY + (DOCK_PIT_DEPTH + 0.05) / 2, along);
    box(0.32, 0.04, length, materials.hazard, length / 2, groundTop + 0.04, along);
    const rail = at(DOCK_PIT_FLAT / 2, along);
    addTube(root, DOCK_PIT_FLAT, 0.08, materials.rail, rail.x, groundTop + 1.05, rail.z, !isAlongX);
    [0.5, DOCK_PIT_FLAT / 2, DOCK_PIT_FLAT - 0.5].forEach((distance) => box(0.08, 1, 0.08, materials.rail, distance, groundTop + 0.5, along));
  });
}

/** Cor do portão por quem passa: pessoas, veículos ou os dois. */
const GATE_COLORS = { people: 0x3de0f0, vehicles: 0xffa53d, both: 0x43d17a } as const;

/** Portão do terreno: duas colunas e uma faixa luminosa no alto, na cor de quem passa. */
function buildGate(root: THREE.Group, gate: StationLayout["gates"][number], materials: StationMaterials) {
  const holder = new THREE.Group();
  holder.position.set(gate.x, 0, gate.z);
  holder.rotation.y = gate.outX !== 0 ? Math.PI / 2 : 0;
  root.add(holder);
  const glow = glowMaterial({ color: GATE_COLORS[gate.use] });
  [-1, 1].forEach((side) => {
    addBox(holder, 0.35, 2.6, 0.35, materials.wall, side * (GATE_WIDTH / 2 + 0.2), 1.3, 0);
    addBox(holder, 0.38, 0.12, 0.38, glow, side * (GATE_WIDTH / 2 + 0.2), 2.66, 0);
  });
  addBox(holder, GATE_WIDTH + 0.75, 0.22, 0.3, materials.wall, 0, 2.55, 0);
  addBox(holder, GATE_WIDTH + 0.4, 0.08, 0.32, glow, 0, 2.4, 0);
  addBox(holder, GATE_WIDTH, 0.05, 0.6, materials.hazard, 0, 0.25, 0);
}

/** Nome da sala desenhado numa placa (RF-38): no piso ou na parede do fundo. */
function nameMaterial(text: string, color: string): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map: nameTexture(text, color), transparent: true, depthWrite: false });
  material.userData.ownsMap = true;
  return material;
}

function nameTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const context = canvas.getContext("2d")!;
  context.font = "bold 120px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = color;
  context.fillText(text.toUpperCase().slice(0, 18), 512, 100, 980);
  return canvasTexture(canvas, false);
}

/** Cor mais escura para o desenho do piso escolhido (o mesmo par de cores dos tipos de sala). */
function shade(color: string, amount: number): string {
  return `#${new THREE.Color(color).lerp(new THREE.Color(0x000000), amount).getHexString()}`;
}

/** Parede da sala no sistema dela: onde fica e para que lado é "dentro". */
interface LocalWallSpec {
  wall: LocalWall;
  axis: "x" | "z";
  offset: number;
  length: number;
  inward: 1 | -1;
}

/** Tira dos trechos de parede os pedaços encostados numa sala vizinha. */
export function withoutSharedWall(segments: readonly [number, number][], shared: RoomLayout["sharedWalls"], wall: LocalWall): [number, number][] {
  const cuts = (shared ?? []).filter((piece) => piece.wall === wall);
  return cuts.reduce<[number, number][]>(
    (remaining, cut) =>
      remaining.flatMap(([from, to]): [number, number][] => {
        if (cut.to <= from || cut.from >= to) return [[from, to]];
        return [
          [from, Math.max(from, cut.from)],
          [Math.min(to, cut.to), to],
        ];
      }),
    [...segments],
  );
}

function buildRoom(root: THREE.Group, room: RoomLayout, materials: StationMaterials): RoomVisual {
  const kind = ROOM_KINDS[room.kind];
  const group = new THREE.Group();
  group.position.set(room.cx, 0, room.cz);
  group.rotation.y = roomYaw(room);
  root.add(group);
  const rimMaterial = litMaterial({ color: new THREE.Color(kind.color) });

  const appearance = room.config?.appearance ?? {};
  // "Sem piso": o pátio aparece por dentro da sala (RF-38).
  let floorTop: THREE.MeshStandardMaterial;
  if (appearance.floorStyle === "none") {
    floorTop = materials.hall.clone();
    floorTop.map = materials.hall.map!.clone();
    floorTop.map.repeat.set(room.width / 6, room.depth / 6);
  } else {
    const floorColors: readonly [string, string] = appearance.floorColor ? [appearance.floorColor, shade(appearance.floorColor, 0.18)] : [kind.floor[1], kind.floor[2]];
    const floorMap = drawFloorTexture([appearance.floorStyle ?? kind.floor[0], ...floorColors]);
    floorMap.repeat.set(room.width / 7, room.depth / 7);
    floorTop = litMaterial({ color: 0xffffff, map: floorMap, roughness: 0.6, metalness: 0.05 });
  }
  floorTop.userData.ownsMap = true;
  addBox(group, room.width, 0.5, room.depth, [materials.dark, materials.dark, floorTop, materials.dark, materials.dark, materials.dark], 0, 0, 0);
  const wallMaterial = appearance.wallColor ? litMaterial({ color: new THREE.Color(appearance.wallColor), roughness: 0.7, metalness: 0.15 }) : materials.wall;
  const wallLowMaterial = appearance.wallColor
    ? litMaterial({ color: new THREE.Color(appearance.wallColor).lerp(new THREE.Color(0xffffff), 0.2), roughness: 0.7, metalness: 0.15 })
    : materials.wallLow;

  const towardDoor = room.towardDoor;
  const halfWidth = room.width / 2;
  const halfDepth = room.depth / 2;

  // casco do módulo
  addBox(group, room.width + 0.7, 1.3, room.depth + 0.7, materials.hull, 0, -0.75, 0);
  addBox(group, room.width - 1.2, 0.8, room.depth - 1.2, materials.hullDark, 0, -1.7, 0);
  addBox(group, room.width + 0.8, 0.16, room.depth + 0.8, rimMaterial, 0, -0.32, 0);

  const walls: LocalWallSpec[] = [
    { wall: towardDoor === 1 ? "back" : "front", axis: "x", offset: -halfDepth, length: room.width, inward: 1 },
    { wall: towardDoor === 1 ? "front" : "back", axis: "x", offset: halfDepth, length: room.width, inward: -1 },
    { wall: "left", axis: "z", offset: -halfWidth, length: room.depth, inward: 1 },
    { wall: "right", axis: "z", offset: halfWidth, length: room.depth, inward: -1 },
  ];
  const rimY = 0.25 + WALL_HEIGHT + 0.12;
  const doorPanels: THREE.Mesh[] = [];
  // Área aberta (RF-31): só o piso e a borda colorida, sem parede, coluna nem porta.
  if (!room.isOpenAir) walls.forEach((wall) => {
    // Parede virada para a câmera (+z no mundo) fica baixa, para ver dentro da sala.
    const normal = wall.axis === "x" ? localDirection(room, 0, -wall.inward) : localDirection(room, -wall.inward, 0);
    const material = normal.z > 0.5 ? wallLowMaterial : wallMaterial;
    const openings = [
      ...room.doors.map((door) => ({ wall: door.wall, along: door.along, width: DOOR_WIDTH })),
      ...(room.docks ?? []).map((dock) => ({ wall: dock.wall, along: dock.along, width: DOCK_WIDTH })),
    ]
      .filter((opening) => opening.wall === wall.wall)
      .sort((first, second) => first.along - second.along);
    const segments: [number, number][] = [];
    let start = -wall.length / 2;
    openings.forEach((opening) => {
      segments.push([start, opening.along - opening.width / 2]);
      start = opening.along + opening.width / 2;
    });
    segments.push([start, wall.length / 2]);
    // Trecho encostado na sala vizinha: a parede única é dela (spec station-ligacao-entre-salas).
    withoutSharedWall(segments, room.sharedWalls, wall.wall).filter(([from, to]) => to - from > 0.05).forEach(([from, to]) => {
      const length = to - from;
      const center = (from + to) / 2;
      if (wall.axis === "x") {
        addBox(group, length, WALL_HEIGHT, 0.4, material, center, 0.25 + WALL_HEIGHT / 2, wall.offset);
        addBox(group, length, 0.08, 0.42, materials.panelLine, center, 0.25 + WALL_HEIGHT * 0.55, wall.offset);
        addTube(group, length, 0.26, rimMaterial, center, rimY, wall.offset, true);
        addBox(group, length, 0.06, 0.08, materials.glow, center, 0.29, wall.offset + wall.inward * 0.24);
      } else {
        addBox(group, 0.4, WALL_HEIGHT, length, material, wall.offset, 0.25 + WALL_HEIGHT / 2, center);
        addBox(group, 0.42, 0.08, length, materials.panelLine, wall.offset, 0.25 + WALL_HEIGHT * 0.55, center);
        addTube(group, length, 0.26, rimMaterial, wall.offset, rimY, center, false);
        addBox(group, 0.08, 0.06, length, materials.glow, wall.offset + wall.inward * 0.24, 0.29, center);
      }
    });
  });
  if (room.isOpenAir) {
    // Meio-fio na cor do tipo de sala: marca a área sem fechar a passagem.
    walls.forEach((wall) => {
      if (wall.axis === "x") addBox(group, wall.length, 0.12, 0.25, rimMaterial, 0, 0.3, wall.offset + wall.inward * 0.12);
      else addBox(group, 0.25, 0.12, wall.length, rimMaterial, wall.offset + wall.inward * 0.12, 0.3, 0);
    });
  } else {
    [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [-halfWidth, halfDepth], [halfWidth, halfDepth]].forEach(([x, z]) => {
      addCylinder(group, 0.38, 0.38, WALL_HEIGHT + 0.3, rimMaterial, x, 0.25 + (WALL_HEIGHT + 0.3) / 2, z, 16);
    });
    const frameMaterial = litMaterial({ color: 0xb7bdd6 });
    room.doors.forEach((door) => {
      // Porta de ligação vista da outra sala: a moldura é da sala que desenha a parede única.
      if (door.isShadow) return;
      const wall = walls.find((candidate) => candidate.wall === door.wall)!;
      // Porta montada como se a parede fosse a da frente e depois virada para a parede dela.
      const holder = new THREE.Group();
      if (wall.axis === "x") holder.position.set(door.along, 0, wall.offset);
      else {
        holder.position.set(wall.offset, 0, door.along);
        holder.rotation.y = Math.PI / 2;
      }
      group.add(holder);
      [-1, 1].forEach((side) => addBox(holder, 0.3, 2.3, 0.6, frameMaterial, side * (DOOR_WIDTH / 2 + 0.15), 1.4, 0));
      addBox(holder, DOOR_WIDTH + 0.6, 0.3, 0.6, frameMaterial, 0, 2.55, 0);
      [-1, 1].forEach((side) => {
        const panel = addBox(holder, DOOR_WIDTH / 2, 1.9, 0.14, materials.doorPanel, (side * DOOR_WIDTH) / 4, 1.2, 0);
        panel.userData.closedX = (side * DOOR_WIDTH) / 4;
        panel.userData.side = side;
        panel.userData.doorX = door.x;
        panel.userData.doorZ = door.z;
        doorPanels.push(panel);
      });
    });
  }

  if (!room.isOpenAir) (room.docks ?? []).forEach((dock) => buildDock(group, walls.find((candidate) => candidate.wall === dock.wall)!, dock.along, materials));

  // ponte até o corredor (fileiras): a porta fica a um vão do corredor
  room.doors
    .filter((door) => door.outsideReach > 1)
    .forEach((door) => {
      const bridgeLength = door.outsideReach - 0.4 + 0.5;
      const bridgeZ = door.z + door.outZ * (door.outsideReach - 0.4) / 2;
      addBox(root, DOOR_WIDTH + 0.6, 0.36, bridgeLength, materials.hall, door.x, 0.04, bridgeZ);
      addBox(root, DOOR_WIDTH + 0.2, 0.9, bridgeLength - 0.2, materials.hullDark, door.x, -0.6, bridgeZ);
      [-1, 1].forEach((side) => {
        addBox(root, 0.22, 0.5, bridgeLength, materials.wallLow, door.x + side * (DOOR_WIDTH / 2 + 0.2), 0.45, bridgeZ);
        addTube(root, bridgeLength, 0.1, materials.rail, door.x + side * (DOOR_WIDTH / 2 + 0.2), 0.75, bridgeZ, false);
      });
      [door.z + door.outZ * 0.35, door.z + door.outZ * (door.outsideReach - 0.4 - 0.3)].forEach((z) =>
        addBox(root, DOOR_WIDTH, 0.05, 0.4, materials.hazard, door.x, 0.24, z),
      );
    });

  if (appearance.namePlace === "floor" || (appearance.namePlace === "wall" && room.isOpenAir)) {
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(room.width - 1.5, 9), Math.min(room.width - 1.5, 9) * 0.1875),
      nameMaterial(room.name, "rgba(255,255,255,0.85)"),
    );
    // No mundo, não no grupo girado da sala: o texto fica sempre de frente para a câmera.
    label.rotation.x = -Math.PI / 2;
    const spot = localToWorld(room, 0, fromBackZ(room, room.depth / 2));
    label.position.set(spot.x, 0.27, spot.z);
    root.add(label);
  } else if (appearance.namePlace === "wall") {
    const width = Math.min(room.width - 2, 8);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(width, width * 0.1875),
      nameMaterial(room.name, "#ffffff"),
    );
    // Parede do fundo virada para a câmera: a placa vai por fora, senão o texto sairia espelhado.
    const isBackFacingCamera = localDirection(room, 0, room.towardDoor).z < -0.5;
    const facing = room.towardDoor > 0 ? 0 : Math.PI;
    label.rotation.y = isBackFacingCamera ? facing + Math.PI : facing;
    label.position.set(0, 1.75, fromBackZ(room, isBackFacingCamera ? -0.23 : 0.23));
    group.add(label);
  }

  // Os móveis são itens da estação (spec 0131, seção 15): a sala só tem piso, paredes e portas.
  return { layout: room, group, floorMaterial: floorTop, doorPanels, doorOpen: 0, enterGlow: 0 };
}

const dockFrameMaterial = litMaterial({ color: 0x3b3f4a });
const dockSealMaterial = litMaterial({ color: 0x1c1d22, roughness: 0.95 });
const dockShutterMaterial = litMaterial({ color: 0x9aa3b5, metalness: 0.4, roughness: 0.5 });
const dockBumperMaterial = litMaterial({ color: 0x111111, roughness: 0.9 });
const dockLevelerMaterial = litMaterial({ color: 0x6b7280, metalness: 0.6, roughness: 0.45 });

/**
 * Doca de caminhão (spec 0134, seção 8): vão largo na parede com batentes, vedação de lona, porta de enrolar levantada,
 * para-choques de borracha do lado de fora, nivelador no piso e faixa zebrada na frente. Montada como na parede da
 * frente (fora = +z) e virada para a parede dela, igual à porta.
 */
function buildDock(group: THREE.Group, wall: LocalWallSpec, along: number, materials: StationMaterials) {
  const holder = new THREE.Group();
  const outward = -wall.inward;
  if (wall.axis === "x") {
    holder.position.set(along, 0, wall.offset);
    if (outward < 0) holder.rotation.y = Math.PI;
  } else {
    holder.position.set(wall.offset, 0, along);
    holder.rotation.y = outward > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  group.add(holder);
  const halfWidth = DOCK_WIDTH / 2;
  // A doca passa da altura da parede: o vão livre (abaixo da lona e da porta de enrolar) é maior que a porta do baú.
  const top = DOCK_HEADER_TOP;
  [-1, 1].forEach((side) => {
    // Batente largo e fundo: cobre a ponta da parede e do tubo da borda, sem faces coladas piscando.
    addBox(holder, 0.3, top - 0.25, 0.6, dockFrameMaterial, side * (halfWidth + 0.1), 0.25 + (top - 0.25) / 2, 0);
    addBox(holder, 0.22, DOCK_DOOR_HEIGHT, 0.25, dockSealMaterial, side * (halfWidth - 0.16), 0.25 + DOCK_DOOR_HEIGHT / 2, 0.43);
    // Para-choques no muro do fosso, na altura da traseira do baú.
    addBox(holder, 0.25, 0.35, 0.18, dockBumperMaterial, side * (halfWidth - 0.45), 0.05, 0.4);
  });
  addBox(holder, DOCK_WIDTH + 0.5, 0.5, 0.6, dockFrameMaterial, 0, top - 0.25, 0);
  addBox(holder, DOCK_WIDTH - 0.3, 0.22, 0.25, dockSealMaterial, 0, top - 0.62, 0.43);
  // Porta de enrolar levantada: o rolo no alto, com um palmo de lâmina à mostra.
  addCylinder(holder, 0.22, 0.22, DOCK_WIDTH, dockShutterMaterial, 0, top - 0.55, -0.1, 16).rotation.z = Math.PI / 2;
  addBox(holder, DOCK_WIDTH - 0.1, 0.25, 0.05, dockShutterMaterial, 0, top - 0.85, -0.1);
  addBox(holder, DOCK_WIDTH - 0.6, 0.04, 1.6, dockLevelerMaterial, 0, 0.27, -0.55);
  // Aba do nivelador: entra pelo vão da porta do baú (mais estreita que o baú da van) e apoia no piso dele.
  addBox(holder, 1.5, 0.03, 0.75, dockLevelerMaterial, 0, 0.265, 0.6);
  addBox(holder, DOCK_WIDTH, 0.03, 0.45, materials.hazard, 0, 0.265, -1.6);
}

export function buildStation(layout: StationLayout, materials: StationMaterials): BuiltStation {
  const root = new THREE.Group();
  // Ninguém anda por cima do fosso das docas.
  const obstacles: Obstacle[] = layout.mode === "free" ? dockPits(layout.rooms).map((pit) => ({ x: (pit.minX + pit.maxX) / 2, z: (pit.minZ + pit.maxZ) / 2, halfWidth: (pit.maxX - pit.minX) / 2, halfDepth: (pit.maxZ - pit.minZ) / 2 })) : [];
  if (layout.mode === "rows") buildHall(root, layout, materials);
  else buildGround(root, layout, materials);
  const rooms = layout.rooms.map((room) => buildRoom(root, room, materials));
  return { root, rooms, obstacles };
}
