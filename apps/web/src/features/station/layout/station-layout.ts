// Montagem da estação e regras de onde o personagem pode pisar. Sem Three.js e sem DOM: roda no
// navegador e no servidor (a validação de posição da loja, spec 0118, usa as mesmas funções).
// Cada sala tem um sistema próprio (spec 0131, seção 12): x ao longo da parede da porta, z do fundo para a porta.
// Os móveis são montados nesse sistema e `localToWorld` gira a sala para o lado da porta principal.
import { ROOM_KINDS, type RoomKindKey } from "./room-kinds";
import { findTemplate, type StationTemplate } from "./station-templates";
import { planWidthDepth, stationRoomWidth, type GateUse, type PlanSide, type StationRoom, type StationRooms } from "../lib/station-settings";

/** Profundidade das salas em fileira, largura do corredor e vão da porta, em metros. */
export const ROOM_DEPTH = 12;
export const HALL_WIDTH = 6;
export const DOOR_WIDTH = 3;
/** Vão da doca de caminhão (baú de 2,5 m com folga) e distância entre o meio de duas docas. */
export const DOCK_WIDTH = 3.4;
export const DOCK_SPACING = 4.2;
/** Rampa rebaixada das docas: o pátio desce até o piso do baú ficar no nível do piso do galpão (altura de doca padrão). */
export const DOCK_PIT_DEPTH = 1.3;
/** Trecho plano no fundo, onde o caminhão para: cabe até o bitruck (baú de 10 m mais a cabine). */
export const DOCK_PIT_FLAT = 12.5;
/** Rampa de subida até o pátio, com 16% de inclinação. */
export const DOCK_PIT_RAMP = 8;
/** Vão livre da porta da doca, do piso do galpão para cima: passa o baú mais alto (2,7 m sobre o nivelador). */
export const DOCK_DOOR_HEIGHT = 3.2;
export const ROOM_GAP_X = 1.4;
export const ROOM_GAP_Z = 1.8;
export const WALL_HEIGHT = 2;
export const FLOOR_TOP = 0.25;
/** Fundo do fosso das docas: o pátio fica 1 cm abaixo do piso das salas. */
export const DOCK_PIT_FLOOR_Y = FLOOR_TOP - 0.01 - DOCK_PIT_DEPTH;
/** Alto da viga da doca: vão livre mais a porta de enrolar recolhida. */
export const DOCK_HEADER_TOP = FLOOR_TOP + DOCK_DOOR_HEIGHT + 1;
export const ROOM_OFFSET_Z = HALL_WIDTH / 2 + ROOM_GAP_Z + ROOM_DEPTH / 2;
export const PLAYER_RADIUS = 0.38;
/** Margem de pátio em volta das salas da planta livre (RF-32). */
export const TERRAIN_MARGIN = 4;
/** Faixa da parede, por fora da sala: ninguém pisa nela. */
const WALL_BAND = 0.45;
const DOOR_INSIDE_REACH = 1.15;
const FREE_DOOR_OUTSIDE_REACH = 0.9;

export type RoomSide = "top" | "bottom";
export type StationMode = "rows" | "free";
export type LocalWall = "front" | "back" | "left" | "right";

export interface Point2 {
  x: number;
  z: number;
}

export interface DoorLayout {
  /** Centro do vão, no mundo, na linha da parede. */
  x: number;
  z: number;
  /** Direção para fora da sala, no mundo (um eixo só). */
  outX: number;
  outZ: number;
  /** Parede e posição ao longo dela no sistema da sala, para o desenho. */
  wall: LocalWall;
  along: number;
  /** Quanto a passagem segue para fora da parede (nas fileiras, até o corredor). */
  outsideReach: number;
  /** Doca que veio de uma área "Doca N" da planta do WMS: o id da área, para o caminhão da carga achar a doca. */
  areaId?: string;
  /** Porta entre duas salas encostadas (spec station-ligacao-entre-salas): leva para a sala vizinha, não para o pátio. */
  isConnector?: boolean;
  /** Mesma porta de ligação vista da outra sala: conta para andar, mas quem desenha a parede e a porta é a vizinha. */
  isShadow?: boolean;
}

/** Trecho de parede que a sala não desenha porque a vizinha encostada desenha a parede única (no sistema da sala). */
export interface SharedWall {
  wall: LocalWall;
  from: number;
  to: number;
}

/** Área "Doca N" da planta do WMS, com o centro em metros da planta (x na largura, y no comprimento). */
export interface WarehouseDockArea {
  areaId: string;
  name: string;
  centerX: number;
  centerY: number;
}

/** Docas de uma sala NERP vindas do WMS: a planta do galpão é a fonte das docas, não o editor da estação. */
export interface WarehouseDocks {
  widthM: number;
  lengthM: number;
  areas: WarehouseDockArea[];
}

export interface RoomLayout {
  key: string;
  kind: RoomKindKey;
  /** Lista do editor onde a sala está (nas fileiras, também o lado do corredor). */
  side: RoomSide;
  name: string;
  module: string;
  /** Largura ao longo da parede da porta principal e fundo, em metros. */
  width: number;
  depth: number;
  /** Centro da sala no mundo. */
  cx: number;
  cz: number;
  /** Meia largura da sala nos eixos do mundo. */
  halfX: number;
  halfZ: number;
  /** "z": a porta principal olha para ±z (sala sem giro); "x": para ±x (sala girada 90°). */
  axis: "x" | "z";
  /** +1 quando a porta principal fica no lado + do eixo dela. */
  towardDoor: 1 | -1;
  /** Área aberta, sem parede nem teto (RF-31). */
  isOpenAir: boolean;
  /** A primeira é a principal, centrada na parede da frente. */
  doors: DoorLayout[];
  /** Docas de caminhão (sala NERP): vãos largos na parede, sem porta de passagem. */
  docks?: DoorLayout[];
  /** Trechos de parede encostados numa sala vizinha que esta sala não desenha (a vizinha desenha). */
  sharedWalls?: SharedWall[];
  /** Configuração do editor de salas (spec 0131): número do chat, workspace da Produção. Ausente em estação de modelo. */
  config?: StationRoom;
}

/** Entrada do terreno (seção 13, RF-39): portão no muro, com a direção para fora do terreno. */
export interface GateLayout {
  x: number;
  z: number;
  outX: number;
  outZ: number;
  use: GateUse;
}

/** Largura do portão no muro do terreno, em metros. */
export const GATE_WIDTH = 4;

export interface StationLayout {
  template: StationTemplate;
  mode: StationMode;
  rooms: RoomLayout[];
  /** Fileiras: comprimento do corredor. Planta livre: 0. */
  hallLength: number;
  /** Piso fora das salas: o corredor nas fileiras, o pátio do terreno na planta livre. */
  grounds: Obstacle[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Portões do terreno (só na planta livre). */
  gates: GateLayout[];
}

/** Retângulo sólido no piso (centro e meia largura/profundidade). */
/** Fosso na frente de uma fileira de docas, no mundo. Começa colado na parede e segue para fora (`outX`/`outZ`). */
export interface DockPit {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  outX: number;
  outZ: number;
}

export interface Obstacle {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

/** Giro da sala no mundo: some ao giro de um móvel montado no sistema da sala. */
export function roomYaw(room: RoomLayout): number {
  return room.axis === "x" ? Math.PI / 2 : 0;
}

export function localToWorld(room: RoomLayout, localX: number, localZ: number): Point2 {
  return room.axis === "x" ? { x: room.cx + localZ, z: room.cz - localX } : { x: room.cx + localX, z: room.cz + localZ };
}

export function worldToLocal(room: RoomLayout, x: number, z: number): Point2 {
  return room.axis === "x" ? { x: -(z - room.cz), z: x - room.cx } : { x: x - room.cx, z: z - room.cz };
}

/** Deslocamento no sistema da sala virado para o mundo (sem somar o centro). */
export function localDirection(room: RoomLayout, localX: number, localZ: number): Point2 {
  return room.axis === "x" ? { x: localZ, z: -localX } : { x: localX, z: localZ };
}

/** Retângulo montado no sistema da sala, no mundo (na sala girada, largura e fundo trocam de eixo). */
export function localObstacle(room: RoomLayout, localX: number, localZ: number, width: number, depth: number): Obstacle {
  const center = localToWorld(room, localX, localZ);
  return room.axis === "x"
    ? { x: center.x, z: center.z, halfWidth: depth / 2, halfDepth: width / 2 }
    : { x: center.x, z: center.z, halfWidth: width / 2, halfDepth: depth / 2 };
}

/** z local a partir da parede do fundo (oposta à porta principal). */
export function fromBackZ(room: RoomLayout, fromBack: number): number {
  return (-room.towardDoor * room.depth) / 2 + room.towardDoor * fromBack;
}

/** Lado da porta principal → eixo e sentido (a sala se vira para ela, RF-30). */
const SIDE_FRAME: Record<PlanSide, { axis: "x" | "z"; towardDoor: 1 | -1 }> = {
  s: { axis: "z", towardDoor: 1 },
  n: { axis: "z", towardDoor: -1 },
  e: { axis: "x", towardDoor: 1 },
  w: { axis: "x", towardDoor: -1 },
};
const SIDE_NORMAL: Record<PlanSide, Point2> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } };

function wallOfDirection(room: Pick<RoomLayout, "axis" | "towardDoor">, outX: number, outZ: number): LocalWall {
  // Direção do mundo no sistema da sala (inversa de `localDirection`).
  const localX = room.axis === "x" ? -outZ : outX;
  const localZ = room.axis === "x" ? outX : outZ;
  if (localZ !== 0) return Math.sign(localZ) === room.towardDoor ? "front" : "back";
  return localX < 0 ? "left" : "right";
}

function makeDoor(room: Omit<RoomLayout, "doors">, x: number, z: number, outX: number, outZ: number, outsideReach: number): DoorLayout {
  const local = worldToLocal({ ...room, doors: [] }, x, z);
  const wall = wallOfDirection(room, outX, outZ);
  return { x, z, outX, outZ, wall, along: wall === "front" || wall === "back" ? local.x : local.z, outsideReach };
}

/**
 * `roomNames`: nomes que a empresa deu às salas, pela chave da sala (spec 0119, RF-2).
 * `stationRooms`: salas do editor (spec 0131); quando existem, mandam no lugar do modelo. Com `mode: "free"`, cada
 * sala fica no lugar da planta (seção 12).
 */
export function resolveLayout(
  templateKey: string,
  roomNames: Readonly<Record<string, string>> = {},
  stationRooms: StationRooms | null = null,
  warehouseDocks: Readonly<Record<string, WarehouseDocks>> = {},
): StationLayout {
  const template = findTemplate(templateKey);
  if (stationRooms?.mode === "free" && [...stationRooms.top, ...stationRooms.bottom].every((room) => room.plan)) {
    return resolveFreeLayout(template, stationRooms, warehouseDocks);
  }
  const rooms: RoomLayout[] = [];
  let hallLength = 0;
  const rowOf = (side: RoomSide): { kind: RoomKindKey; width: number; customName?: string; config?: StationRoom }[] =>
    stationRooms
      ? stationRooms[side].map((room) => ({ kind: room.kind, width: stationRoomWidth(room), customName: room.name, config: room }))
      : template[side].map(([kind, width, customName]) => ({ kind, width, customName }));
  (["top", "bottom"] as const).forEach((side) => {
    const row = rowOf(side);
    const total = row.reduce((sum, room) => sum + room.width, 0) + ROOM_GAP_X * (row.length - 1);
    hallLength = Math.max(hallLength, total);
    let cursor = -total / 2;
    row.forEach(({ kind, width, customName, config }, index) => {
      const towardDoor = side === "top" ? 1 : -1;
      const key = `${side}-${index}`;
      const base: Omit<RoomLayout, "doors"> = {
        key,
        kind,
        side,
        name: (stationRooms ? customName : roomNames[key] ?? customName) ?? ROOM_KINDS[kind].label,
        module: ROOM_KINDS[kind].module,
        width,
        depth: ROOM_DEPTH,
        cx: cursor + width / 2,
        cz: side === "top" ? -ROOM_OFFSET_Z : ROOM_OFFSET_Z,
        halfX: width / 2,
        halfZ: ROOM_DEPTH / 2,
        axis: "z",
        towardDoor,
        isOpenAir: false,
        ...(config ? { config } : {}),
      };
      const doorZ = base.cz + (towardDoor * ROOM_DEPTH) / 2;
      rooms.push({ ...base, doors: [makeDoor(base, base.cx, doorZ, 0, towardDoor, ROOM_GAP_Z + 0.4)] });
      cursor += width + ROOM_GAP_X;
    });
  });
  const halfLength = hallLength / 2;
  return {
    template,
    mode: "rows",
    rooms,
    hallLength,
    grounds: [{ x: 0, z: 0, halfWidth: halfLength + 0.6, halfDepth: HALL_WIDTH / 2 - 0.35 }],
    bounds: { minX: -halfLength - 1, maxX: halfLength + 1, minZ: -(ROOM_OFFSET_Z + ROOM_DEPTH / 2 + 0.5), maxZ: ROOM_OFFSET_Z + ROOM_DEPTH / 2 + 0.5 },
    gates: [],
  };
}

/**
 * Docas no lugar das áreas "Doca" do WMS: todas na parede mais perto do centro delas (o fosso dos caminhões é de uma
 * parede só), cada uma em frente à sua área, sem encostar na vizinha nem cair em cima de uma porta.
 */
export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function docksFromWarehouse(base: Omit<RoomLayout, "doors">, warehouse: WarehouseDocks, doors: readonly DoorLayout[], otherRooms: readonly Box[]): DoorLayout[] {
  const points = warehouse.areas.map((area) => ({
    areaId: area.areaId,
    x: base.cx + area.centerX - warehouse.widthM / 2,
    z: base.cz + area.centerY - warehouse.lengthM / 2,
  }));
  const averageX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const averageZ = points.reduce((sum, point) => sum + point.z, 0) / points.length;
  const distanceToWall: Record<PlanSide, number> = {
    n: averageZ - (base.cz - base.halfZ),
    s: base.cz + base.halfZ - averageZ,
    w: averageX - (base.cx - base.halfX),
    e: base.cx + base.halfX - averageX,
  };
  // Parede com outra sala do lado de fora não serve: o fosso e o caminhão passariam por cima dela. Vale a mais perto livre.
  const pitReach = DOCK_PIT_FLAT + DOCK_PIT_RAMP;
  const isBlocked = (candidate: PlanSide) => {
    const out = SIDE_NORMAL[candidate];
    const pit: Box =
      out.x !== 0
        ? { minX: out.x > 0 ? base.cx + base.halfX : base.cx - base.halfX - pitReach, maxX: out.x > 0 ? base.cx + base.halfX + pitReach : base.cx - base.halfX, minZ: base.cz - base.halfZ, maxZ: base.cz + base.halfZ }
        : { minZ: out.z > 0 ? base.cz + base.halfZ : base.cz - base.halfZ - pitReach, maxZ: out.z > 0 ? base.cz + base.halfZ + pitReach : base.cz - base.halfZ, minX: base.cx - base.halfX, maxX: base.cx + base.halfX };
    return otherRooms.some((room) => room.minX < pit.maxX && pit.minX < room.maxX && room.minZ < pit.maxZ && pit.minZ < room.maxZ);
  };
  const sides = (Object.keys(distanceToWall) as PlanSide[]).sort((first, second) => distanceToWall[first] - distanceToWall[second]);
  const side = sides.find((candidate) => !isBlocked(candidate)) ?? sides[0];
  const normal = SIDE_NORMAL[side];
  const isNorthSouth = normal.z !== 0;
  const halfAlong = Math.max(0, (isNorthSouth ? base.halfX : base.halfZ) - DOCK_WIDTH / 2 - 0.4);
  const clampAlong = (along: number) => Math.max(-halfAlong, Math.min(halfAlong, along));
  const wallDoors = doors.filter((door) => (isNorthSouth ? door.outZ === normal.z && door.outX === 0 : door.outX === normal.x && door.outZ === 0));
  const placed: { areaId: string; along: number }[] = [];
  points
    .map((point) => ({ areaId: point.areaId, along: clampAlong(isNorthSouth ? point.x - base.cx : point.z - base.cz) }))
    .sort((first, second) => first.along - second.along)
    .forEach((dock) => {
      let along = dock.along;
      const previous = placed[placed.length - 1];
      if (previous && along - previous.along < DOCK_SPACING) along = previous.along + DOCK_SPACING;
      wallDoors.forEach((door) => {
        const doorAlong = isNorthSouth ? door.x - base.cx : door.z - base.cz;
        const minGap = (DOOR_WIDTH + DOCK_WIDTH) / 2 + 0.1;
        if (Math.abs(along - doorAlong) < minGap) along = doorAlong + (along >= doorAlong ? minGap : -minGap);
      });
      placed.push({ areaId: dock.areaId, along: clampAlong(along) });
    });
  return placed.map(({ areaId, along }) => {
    const x = base.cx + normal.x * base.halfX + (isNorthSouth ? along : 0);
    const z = base.cz + normal.z * base.halfZ + (isNorthSouth ? 0 : along);
    return { ...makeDoor(base, x, z, normal.x, normal.z, 0), areaId };
  });
}

/** Trecho encostado menor que isto vira parede única sem porta: a porta de 3 m não caberia com folga. */
export const CONNECTOR_MIN_LENGTH = DOOR_WIDTH + 1;
const TOUCH_TOLERANCE = 0.01;
/** Encostadas, com pelo menos isto de parede em comum, as salas viram uma parede só. */
const SHARED_MIN_LENGTH = 0.5;

/**
 * Salas cobertas que encostam parede com parede viram um espaço só (spec station-ligacao-entre-salas): a primeira
 * desenha a parede única e ganha a porta de ligação no meio; a segunda deixa de desenhar o trecho e recebe a mesma
 * porta como "sombra", para andar de uma para a outra. Porta que já estava no trecho vale como ligação.
 */
function connectTouchingRooms(rooms: RoomLayout[]) {
  const closed = rooms.filter((room) => !room.isOpenAir);
  for (let firstIndex = 0; firstIndex < closed.length; firstIndex++) {
    for (let secondIndex = firstIndex + 1; secondIndex < closed.length; secondIndex++) {
      const first = closed[firstIndex];
      const second = closed[secondIndex];
      const contact = contactBetween(first, second);
      if (!contact) continue;
      const toSecond = { x: contact.normalX, z: contact.normalZ };
      const segmentStart = contact.isAlongZ ? { x: contact.line, z: contact.from } : { x: contact.from, z: contact.line };
      const segmentEnd = contact.isAlongZ ? { x: contact.line, z: contact.to } : { x: contact.to, z: contact.line };
      second.sharedWalls = [...(second.sharedWalls ?? []), alongRange(second, segmentStart, segmentEnd, -toSecond.x, -toSecond.z)];
      const isInSegment = (door: DoorLayout) => {
        const along = contact.isAlongZ ? door.z : door.x;
        const across = contact.isAlongZ ? door.x : door.z;
        return Math.abs(across - contact.line) < TOUCH_TOLERANCE && along > contact.from && along < contact.to;
      };
      const realDoor = (x: number, z: number): DoorLayout => ({ ...makeDoor(first, x, z, toSecond.x, toSecond.z, 0), isConnector: true });
      const shadowDoor = (x: number, z: number): DoorLayout => ({ ...makeDoor(second, x, z, -toSecond.x, -toSecond.z, 0), isConnector: true, isShadow: true });
      // Porta que já abria no trecho vira a ligação. Quem desenha é sempre a primeira sala (dona da parede única).
      const firstInSegment = first.doors.filter(isInSegment);
      const secondInSegment = second.doors.filter(isInSegment);
      first.doors = first.doors.map((door) => (isInSegment(door) ? { ...door, isConnector: true } : door));
      second.doors = second.doors.map((door) => (isInSegment(door) ? { ...door, isConnector: true, isShadow: true } : door));
      firstInSegment.forEach((door) => second.doors.push(shadowDoor(door.x, door.z)));
      secondInSegment.forEach((door) => first.doors.push(realDoor(door.x, door.z)));
      if (firstInSegment.length + secondInSegment.length > 0 || contact.to - contact.from < CONNECTOR_MIN_LENGTH) continue;
      const middle = (contact.from + contact.to) / 2;
      const x = contact.isAlongZ ? contact.line : middle;
      const z = contact.isAlongZ ? middle : contact.line;
      first.doors.push(realDoor(x, z));
      second.doors.push(shadowDoor(x, z));
    }
  }
}

function contactBetween(first: RoomLayout, second: RoomLayout) {
  const box = (room: RoomLayout): Box => ({ minX: room.cx - room.halfX, maxX: room.cx + room.halfX, minZ: room.cz - room.halfZ, maxZ: room.cz + room.halfZ });
  return boxContact(box(first), box(second));
}

/**
 * Onde dois retângulos da planta encostam: a linha da parede comum, o trecho em comum e a direção do primeiro para o
 * segundo. `null` quando não encostam. O editor usa o mesmo cálculo para pintar o trecho de verde.
 */
export function boxContact(a: Box, b: Box) {
  const overlapZ = { from: Math.max(a.minZ, b.minZ), to: Math.min(a.maxZ, b.maxZ) };
  const overlapX = { from: Math.max(a.minX, b.minX), to: Math.min(a.maxX, b.maxX) };
  if (overlapZ.to - overlapZ.from >= SHARED_MIN_LENGTH) {
    if (Math.abs(a.maxX - b.minX) < TOUCH_TOLERANCE) return { isAlongZ: true, line: a.maxX, ...overlapZ, normalX: 1, normalZ: 0 };
    if (Math.abs(b.maxX - a.minX) < TOUCH_TOLERANCE) return { isAlongZ: true, line: a.minX, ...overlapZ, normalX: -1, normalZ: 0 };
  }
  if (overlapX.to - overlapX.from >= SHARED_MIN_LENGTH) {
    if (Math.abs(a.maxZ - b.minZ) < TOUCH_TOLERANCE) return { isAlongZ: false, line: a.maxZ, ...overlapX, normalX: 0, normalZ: 1 };
    if (Math.abs(b.maxZ - a.minZ) < TOUCH_TOLERANCE) return { isAlongZ: false, line: a.minZ, ...overlapX, normalX: 0, normalZ: -1 };
  }
  return null;
}

/** O trecho em comum no sistema da sala: qual parede e de onde até onde ao longo dela. */
function alongRange(room: RoomLayout, start: Point2, end: Point2, outX: number, outZ: number): SharedWall {
  const from = makeDoor(room, start.x, start.z, outX, outZ, 0);
  const to = makeDoor(room, end.x, end.z, outX, outZ, 0);
  return { wall: from.wall, from: Math.min(from.along, to.along), to: Math.max(from.along, to.along) };
}

function resolveFreeLayout(template: StationTemplate, stationRooms: StationRooms, warehouseDocks: Readonly<Record<string, WarehouseDocks>>): StationLayout {
  const listed = (["top", "bottom"] as const).flatMap((side) => stationRooms[side].map((room, index) => ({ room, side, key: `${side}-${index}` })));
  const plans = listed.map(({ room }) => room.plan!);
  // O mundo usa as coordenadas da planta: mover uma sala não desloca as outras nem a decoração do pátio.
  const minX = Math.min(...plans.map((plan) => plan.minX)) - TERRAIN_MARGIN;
  const maxX = Math.max(...plans.map((plan) => plan.minX + plan.sizeX)) + TERRAIN_MARGIN;
  const minZ = Math.min(...plans.map((plan) => plan.minZ)) - TERRAIN_MARGIN;
  const maxZ = Math.max(...plans.map((plan) => plan.minZ + plan.sizeZ)) + TERRAIN_MARGIN;
  const rooms = listed.map(({ room, side, key }): RoomLayout => {
    const plan = room.plan!;
    const frame = SIDE_FRAME[plan.door];
    const { width, depth } = planWidthDepth(plan);
    const base: Omit<RoomLayout, "doors"> = {
      key,
      kind: room.kind,
      side,
      name: room.name ?? ROOM_KINDS[room.kind].label,
      module: ROOM_KINDS[room.kind].module,
      width,
      depth,
      cx: plan.minX + plan.sizeX / 2,
      cz: plan.minZ + plan.sizeZ / 2,
      halfX: plan.sizeX / 2,
      halfZ: plan.sizeZ / 2,
      axis: frame.axis,
      towardDoor: frame.towardDoor,
      isOpenAir: plan.open === true,
      config: room,
    };
    const doorAt = (doorSide: PlanSide, offset: number) => {
      const normal = SIDE_NORMAL[doorSide];
      const isNorthSouth = normal.z !== 0;
      const halfAlong = Math.max(0, (isNorthSouth ? base.halfX : base.halfZ) - DOOR_WIDTH / 2 - 0.4);
      const along = Math.max(-halfAlong, Math.min(halfAlong, offset));
      const x = base.cx + normal.x * base.halfX + (isNorthSouth ? along : 0);
      const z = base.cz + normal.z * base.halfZ + (isNorthSouth ? 0 : along);
      return makeDoor(base, x, z, normal.x, normal.z, FREE_DOOR_OUTSIDE_REACH);
    };
    const doors = [doorAt(plan.door, 0), ...(plan.extraDoors ?? []).filter((door) => door.side !== plan.door).map((door) => doorAt(door.side, door.offset))];
    // Galpão com áreas "Doca" no WMS: as docas seguem a planta do WMS. Sem elas, vale o que o editor da estação pediu:
    // docas lado a lado, centradas no deslocamento; uma doca não cai em cima de uma porta da mesma parede.
    const fromWarehouse = warehouseDocks[key];
    if (room.kind === "nerp" && fromWarehouse && fromWarehouse.areas.length > 0) {
      const otherRooms = listed.filter((other) => other.key !== key).map(({ room: other }) => ({ minX: other.plan!.minX, maxX: other.plan!.minX + other.plan!.sizeX, minZ: other.plan!.minZ, maxZ: other.plan!.minZ + other.plan!.sizeZ }));
      return { ...base, doors, docks: docksFromWarehouse(base, fromWarehouse, doors, otherRooms) };
    }
    const docks = plan.docks
      ? Array.from({ length: plan.docks.count }, (_, index) => {
          const normal = SIDE_NORMAL[plan.docks!.side];
          const isNorthSouth = normal.z !== 0;
          const halfAlong = Math.max(0, (isNorthSouth ? base.halfX : base.halfZ) - DOCK_WIDTH / 2 - 0.4);
          const along = Math.max(-halfAlong, Math.min(halfAlong, plan.docks!.offset + (index - (plan.docks!.count - 1) / 2) * DOCK_SPACING));
          const x = base.cx + normal.x * base.halfX + (isNorthSouth ? along : 0);
          const z = base.cz + normal.z * base.halfZ + (isNorthSouth ? 0 : along);
          return makeDoor(base, x, z, normal.x, normal.z, 0);
        }).filter((dock) => !doors.some((door) => door.wall === dock.wall && Math.abs(door.along - dock.along) < (DOOR_WIDTH + DOCK_WIDTH) / 2))
      : undefined;
    return { ...base, doors, docks };
  });
  connectTouchingRooms(rooms);
  // O terreno cresce até caber o fosso das docas e a rampa.
  const pits = dockPits(rooms);
  const terrain = {
    minX: Math.min(minX, ...pits.map((pit) => pit.minX - 1)),
    maxX: Math.max(maxX, ...pits.map((pit) => pit.maxX + 1)),
    minZ: Math.min(minZ, ...pits.map((pit) => pit.minZ - 1)),
    maxZ: Math.max(maxZ, ...pits.map((pit) => pit.maxZ + 1)),
  };
  return {
    template,
    mode: "free",
    rooms,
    hallLength: 0,
    grounds: [{ x: (terrain.minX + terrain.maxX) / 2, z: (terrain.minZ + terrain.maxZ) / 2, halfWidth: (terrain.maxX - terrain.minX) / 2 - 0.4, halfDepth: (terrain.maxZ - terrain.minZ) / 2 - 0.4 }],
    bounds: terrain,
    gates: (stationRooms.gates ?? []).map((gate) => {
      const normal = SIDE_NORMAL[gate.side];
      const isNorthSouth = normal.z !== 0;
      const halfEdge = (isNorthSouth ? terrain.maxX - terrain.minX : terrain.maxZ - terrain.minZ) / 2 - GATE_WIDTH / 2 - 0.5;
      const along = Math.max(-halfEdge, Math.min(halfEdge, gate.offset));
      return {
        x: isNorthSouth ? (terrain.minX + terrain.maxX) / 2 + along : normal.x > 0 ? terrain.maxX : terrain.minX,
        z: isNorthSouth ? (normal.z > 0 ? terrain.maxZ : terrain.minZ) : (terrain.minZ + terrain.maxZ) / 2 + along,
        outX: normal.x,
        outZ: normal.z,
        use: gate.use,
      };
    }),
  };
}

function isInFootprint(room: RoomLayout, x: number, z: number, margin: number): boolean {
  return Math.abs(x - room.cx) <= room.halfX - margin && Math.abs(z - room.cz) <= room.halfZ - margin;
}

/** Posição em relação à porta: ao longo do vão e para fora da parede (negativo = dentro da sala). */
export function doorOffset(door: DoorLayout, x: number, z: number): { along: number; across: number } {
  const deltaX = x - door.x;
  const deltaZ = z - door.z;
  return { along: door.outX !== 0 ? deltaZ : deltaX, across: deltaX * door.outX + deltaZ * door.outZ };
}

/** Passagem da porta: da soleira dentro da sala até o piso de fora. */
function isInDoorway(door: DoorLayout, x: number, z: number): boolean {
  const { along, across } = doorOffset(door, x, z);
  return Math.abs(along) <= DOOR_WIDTH / 2 - 0.4 && across >= -DOOR_INSIDE_REACH && across <= door.outsideReach;
}

/** Sala trancada para a pessoa (spec 0120): o piso dela e a passagem da porta deixam de ser pisáveis. */
export type RoomOpenCheck = (room: RoomLayout) => boolean;
const everyRoomOpen: RoomOpenCheck = () => true;

export type FloorHit = { room: RoomLayout } | "ground" | null;

/** O que há no ponto: o piso de uma sala (ou a passagem da porta dela), o piso de fora, ou nada (parede, vazio). */
export function floorAt(layout: StationLayout, x: number, z: number, interiorMargin = 0.65): FloorHit {
  for (const room of layout.rooms) {
    if (isInFootprint(room, x, z, room.isOpenAir ? 0.3 : interiorMargin)) return { room };
    if (!room.isOpenAir && room.doors.some((door) => isInDoorway(door, x, z))) return { room };
  }
  if (layout.rooms.some((room) => !room.isOpenAir && isInFootprint(room, x, z, -WALL_BAND))) return null;
  return layout.grounds.some((ground) => Math.abs(x - ground.x) <= ground.halfWidth && Math.abs(z - ground.z) <= ground.halfDepth) ? "ground" : null;
}

export function isWalkable(layout: StationLayout, x: number, z: number, isRoomOpen: RoomOpenCheck = everyRoomOpen): boolean {
  const hit = floorAt(layout, x, z);
  if (hit === "ground") return true;
  return hit !== null && isRoomOpen(hit.room);
}

export function hitsObstacle(obstacles: readonly Obstacle[], x: number, z: number, radius: number): boolean {
  return obstacles.some((box) => Math.abs(x - box.x) < box.halfWidth + radius && Math.abs(z - box.z) < box.halfDepth + radius);
}

/**
 * Anda eixo por eixo: encostado numa parede, o personagem ainda desliza ao longo dela.
 * `lockedRoom`: a sala trancada em que ele esbarrou neste passo, para a porta tremer.
 */
export function moveWithCollision(
  layout: StationLayout,
  obstacles: readonly Obstacle[],
  position: { x: number; z: number },
  deltaX: number,
  deltaZ: number,
  isRoomOpen: RoomOpenCheck = everyRoomOpen,
): { x: number; z: number; lockedRoom: RoomLayout | null } {
  let { x, z } = position;
  let lockedRoom: RoomLayout | null = null;
  const canStep = (nextX: number, nextZ: number) => {
    if (hitsObstacle(obstacles, nextX, nextZ, PLAYER_RADIUS)) return false;
    const hit = floorAt(layout, nextX, nextZ);
    if (hit === "ground") return true;
    if (!hit) return false;
    if (isRoomOpen(hit.room)) return true;
    lockedRoom = hit.room;
    return false;
  };
  if (canStep(x + deltaX, z)) x += deltaX;
  if (canStep(x, z + deltaZ)) z += deltaZ;
  return { x, z, lockedRoom };
}

export function roomAt(layout: StationLayout, x: number, z: number): RoomLayout | null {
  return layout.rooms.find((room) => isInFootprint(room, x, z, 0)) ?? null;
}

/** Pontos de passagem da porta principal: logo dentro da sala e do lado de fora (no meio do corredor, nas fileiras). */
export function doorWaypoints(room: RoomLayout) {
  const door = room.doors[0];
  const outsideDistance = door.outsideReach > FREE_DOOR_OUTSIDE_REACH ? door.outsideReach + HALL_WIDTH / 2 - 0.4 : 1.6;
  return {
    inside: { x: door.x - door.outX * 1.5, z: door.z - door.outZ * 1.5 },
    outside: { x: door.x + door.outX * outsideDistance, z: door.z + door.outZ * outsideDistance },
  };
}

/** Caminho em linhas retas até dentro de uma sala, pelas portas principais. Reserva para quando o A* não acha caminho. */
export function planRouteToRoom(layout: StationLayout, from: { x: number; z: number }, targetRoom: RoomLayout, stopAtDoor = false): { x: number; z: number }[] {
  const fromRoom = roomAt(layout, from.x, from.z);
  const target = doorWaypoints(targetRoom);
  if (fromRoom?.key === targetRoom.key) return [target.inside];
  const route: { x: number; z: number }[] = [];
  if (fromRoom) {
    const exit = doorWaypoints(fromRoom);
    route.push(exit.inside, exit.outside);
  }
  // Sala trancada: o caminho termina do lado de fora, em frente à porta (spec 0120, RF-4).
  route.push(target.outside);
  if (!stopAtDoor) route.push(target.inside);
  return route;
}

/** Sala trancada cuja porta está logo à frente: o botão de proximidade mostra "Sem acesso". */
export function lockedDoorNear(layout: StationLayout, x: number, z: number, isRoomOpen: RoomOpenCheck): RoomLayout | null {
  return (
    layout.rooms.find(
      (room) =>
        !isRoomOpen(room) &&
        room.doors.some((door) => {
          const { along, across } = doorOffset(door, x, z);
          return Math.abs(along) < DOOR_WIDTH && across >= 0 && across <= door.outsideReach + 2.8;
        }),
    ) ?? null
  );
}

/** Ponto logo dentro do portão, no pátio: onde quem chega aparece e para onde quem sai anda. */
export function gateInside(gate: GateLayout): Point2 {
  return { x: gate.x - gate.outX * 1.6, z: gate.z - gate.outZ * 1.6 };
}

/** Portão mais perto de um ponto que serve para pessoas ou para veículos. `null`: a estação não tem. */
export function nearestGate(layout: StationLayout, point: Point2, use: "people" | "vehicles"): GateLayout | null {
  let best: GateLayout | null = null;
  let bestDistance = Infinity;
  layout.gates.forEach((gate) => {
    if (gate.use !== use && gate.use !== "both") return;
    const distance = Math.hypot(gate.x - point.x, gate.z - point.z);
    if (distance < bestDistance) {
      best = gate;
      bestDistance = distance;
    }
  });
  return best;
}

/** Ponto onde o personagem nasce: o centro do círculo do Portal de chegada; sem Portal, em frente à porta da primeira sala. */
export function spawnPoint(layout: StationLayout): { x: number; z: number } {
  const terminal = layout.rooms.find((room) => room.kind === "terminal");
  if (terminal) return localToWorld(terminal, 0, fromBackZ(terminal, 3.4));
  const entryRoom = layout.rooms.find((room) => room.kind === "nerp") ?? layout.rooms[0];
  return entryRoom ? doorWaypoints(entryRoom).outside : { x: 0, z: 0 };
}

export function hasArrivalPortal(layout: StationLayout): boolean {
  return layout.rooms.some((room) => room.kind === "terminal");
}

/** Fossos das docas (rampa rebaixada): um por fileira de docas de sala coberta, da largura das docas mais a folga. */
export function dockPits(rooms: readonly RoomLayout[]): DockPit[] {
  return rooms.flatMap((room) => {
    const docks = room.docks ?? [];
    if (room.isOpenAir || docks.length === 0) return [];
    const { outX, outZ } = docks[0];
    const isAlongX = outZ !== 0;
    const alongs = docks.map((dock) => (isAlongX ? dock.x : dock.z));
    const fromAlong = Math.min(...alongs) - DOCK_WIDTH / 2 - 0.3;
    const toAlong = Math.max(...alongs) + DOCK_WIDTH / 2 + 0.3;
    const start = (isAlongX ? docks[0].z : docks[0].x) + (isAlongX ? outZ : outX) * 0.15;
    const end = start + (isAlongX ? outZ : outX) * (DOCK_PIT_FLAT + DOCK_PIT_RAMP);
    const [outFrom, outTo] = [Math.min(start, end), Math.max(start, end)];
    return [isAlongX ? { minX: fromAlong, maxX: toAlong, minZ: outFrom, maxZ: outTo, outX, outZ } : { minX: outFrom, maxX: outTo, minZ: fromAlong, maxZ: toAlong, outX, outZ }];
  });
}
