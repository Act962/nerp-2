// Chão de produção da estação (spec 0131, seção 11): todas as salas de Produção juntas. Cada coluna do workspace mora
// numa sala, como posto (alguém trabalhando) ou espera. Quando o cartão muda de coluna, o veículo sai pela porta de uma
// sala e entra na outra pelo corredor. Nada aqui é de um ramo específico: os nomes e o tipo de posto vêm do editor.
// O lugar do veículo e o responsável vêm do workspace; os gestos de quem trabalha são ilustrativos.
import * as THREE from "three";
import { defaultLook, type AvatarLook } from "../lib/avatar-look";
import { PRODUCTION_DEFAULT_LABELS, type ProductionItems, type ProductionStationStyle, type StationRoom, type VehicleOverride } from "../lib/station-settings";
import { documentSpots, stationCapacity, stationSpot, yardSpotArea, yardSpots } from "../layout/production-layout";
import { FLOOR_TOP, doorWaypoints, localDirection, localToWorld, roomYaw, type Obstacle, type Point2, type RoomLayout } from "../layout/station-layout";
import type { CharacterFactory, CharacterRig } from "./character";
import { canvasTexture, glowMaterial, litMaterial } from "./materials";
import { addBox, addCylinder, disposeObject } from "./primitives";
import { footprintObstacles, measureFootprint } from "./footprint";
import { TradeDecorMaterials, addToolCart } from "./trade-decor";
import { modelForVehicle, type VehicleLibrary, type VehicleModel } from "./vehicle-library";

const DRIVE_SPEED = 3.2;
const WALK_SPEED = 1.6;
const LIFT_DOWN = 0.12;
const LIFT_UP = 1.55;
const LIFT_SPEED = 0.45;
const COLUMN_OFFSET = 1.45;
/** Carrinho de ferramentas do elevador (RF-47): encostado por fora da coluna da direita, visto dos dois lados. */
const CART_X = COLUMN_OFFSET + 0.6;
const CART_TOWARD_DOOR = 0;
const NEUTRAL_COLOR = "#c9ced6";
/** Folga entre o para-choque e uma pessoa: o veículo para antes de encostar. */
const PERSON_LOOKAHEAD = 0.5;
const PERSON_CLEARANCE = 0.9;
const REROUTE_AFTER_SECONDS = 1.5;
/** Distância mínima entre a vaga da fila e um veículo solto pela mão: o comprimento de um carro. */
const CHOSEN_SPOT_CLEARANCE = 3.2;
const STATION_DEFAULT_LABEL: Record<ProductionStationStyle, string> = { lift: "Elevador", bay: "Vaga", desk: "Mesa" };

/** Cores escritas no checklist (campo "Cor"), em português. Cor desconhecida fica com a pintura original (RF-21). */
const COLOR_WORDS: readonly (readonly [RegExp, string])[] = [
  [/prata|prateado/i, "#c0c6cf"],
  [/branc/i, "#f2f2f0"],
  [/pret/i, "#2a2c31"],
  [/vermelh/i, "#c9302c"],
  [/vinho|bord/i, "#6d1f2c"],
  [/azul/i, "#2f6fd6"],
  [/cinza|grafite/i, "#6b7280"],
  [/verde/i, "#2f9e5b"],
  [/amarel/i, "#f2c230"],
  [/laranja/i, "#f07b2c"],
  [/marrom|caf[eé]/i, "#6b4a2f"],
  [/bege|areia/i, "#d9c7a3"],
  [/dourad/i, "#c8a14a"],
];

export function vehicleColor(color: string | null): string | null {
  if (!color) return null;
  return COLOR_WORDS.find(([pattern]) => pattern.test(color))?.[1] ?? null;
}

export interface ProductionCardInput {
  id: string;
  columnId: string;
  vehicle: string;
  plate: string | null;
  color: string | null;
  client: string | null;
  since: string;
}

export interface ProductionRoomInput {
  columns: readonly { id: string; name: string }[];
  cards: readonly ProductionCardInput[];
  workers: Readonly<Record<string, { name: string; look: AvatarLook }>>;
}

export interface CarLabel {
  cardId: string;
  roomKey: string;
  /** "2", "Pátio": o começo da etiqueta. */
  tagPrefix: string;
  /** Frase do painel: "No elevador 2", "Em Conferência Final". */
  placeText: string;
  workerName: string | null;
  /** "Mecânico", "Responsável": como a empresa chama quem trabalha no posto. */
  workerTitle: string;
  /** Posição na coluna do workspace (1 = primeiro) e os vizinhos, para trocar a ordem pelo painel. */
  columnId: string;
  queuePosition: number;
  queueSize: number;
  x: number;
  y: number;
}

export interface LiftLabel {
  key: string;
  roomKey: string;
  columnId: string;
  text: string;
  x: number;
  y: number;
}

type Spot = "hood" | "door" | "control" | "under" | "bench" | "side" | "cart";
type Corner = "FL" | "FR" | "RR" | "RL";
/** Volta em torno do posto, por fora das colunas: F = lado da parede (frente do veículo), R = lado da espera. */
const RING: readonly Corner[] = ["FL", "FR", "RR", "RL"];
/** Por qual canto o trabalhador entra em cada ponto: ele nunca atravessa o veículo nem passa para o posto vizinho. */
const SPOT_CORNER: Record<Spot, Corner> = { hood: "FR", door: "RL", control: "RR", under: "RR", bench: "FR", side: "RL", cart: "RR" };
type Step = { kind: "work"; at: Spot; pose: string | null; seconds: readonly [number, number]; lift?: "up" | "down" } | { kind: "walk"; to: Spot } | { kind: "inside"; seconds: readonly [number, number] };

// Com ferramenta na mão, o mecânico volta ao carrinho para trocar de ferramenta entre um serviço e outro (RF-48).
const LIFT_ROUTINE: readonly Step[] = [
  { kind: "work", at: "hood", pose: "Interact", seconds: [5, 9] },
  { kind: "walk", to: "cart" },
  { kind: "work", at: "cart", pose: "PickUp", seconds: [2, 3] },
  { kind: "walk", to: "door" },
  { kind: "inside", seconds: [3, 5] },
  { kind: "walk", to: "control" },
  { kind: "work", at: "control", pose: "Use_Item", seconds: [2, 3], lift: "up" },
  { kind: "walk", to: "under" },
  { kind: "work", at: "under", pose: "Interact", seconds: [6, 10] },
  { kind: "walk", to: "cart" },
  { kind: "work", at: "cart", pose: "PickUp", seconds: [2, 3] },
  { kind: "walk", to: "under" },
  { kind: "work", at: "under", pose: "Use_Item", seconds: [4, 6] },
  { kind: "walk", to: "control" },
  { kind: "work", at: "control", pose: "Use_Item", seconds: [2, 3], lift: "down" },
];
const BAY_ROUTINE: readonly Step[] = [
  { kind: "work", at: "side", pose: "Interact", seconds: [4, 7] },
  { kind: "walk", to: "hood" },
  { kind: "work", at: "hood", pose: "Interact", seconds: [4, 7] },
  { kind: "walk", to: "control" },
  { kind: "work", at: "control", pose: "Use_Item", seconds: [3, 5] },
  { kind: "walk", to: "side" },
];

interface RoomPlan {
  room: RoomLayout;
  config: StationRoom;
  items: ProductionItems;
  style: ProductionStationStyle;
  stationLabel: string;
  workerLabel: string;
  stations: StationVisual[];
  group: THREE.Group;
  signature: string;
}

interface StationVisual {
  roomKey: string;
  columnId: string;
  number: number;
  /** Nome escolhido no painel do posto (RF-42); sem ele, "Elevador 2". */
  customLabel: string | null;
  /** Giro do posto no sistema da sala, em radianos (RF-42). */
  rotation: number;
  workerName: string;
  rig: CharacterRig;
  anchor: THREE.Vector3;
  carriage: THREE.Group;
  height: number;
  targetHeight: number;
  stepIndex: number;
  timer: number;
  worker: THREE.Vector3;
  walkPath: THREE.Vector3[];
  atSpot: Spot;
  /** Comprimento do veículo no posto; 0 = posto vazio (sem ninguém). */
  carLength: number;
  /** Chave na mão do mecânico (RF-48); só existe em elevador. */
  tool: THREE.Object3D | null;
}

interface CarVisual {
  root: THREE.Group;
  plateTexture: THREE.CanvasTexture | null;
  ownMaterials: THREE.Material[];
  lookKey: string;
  /** Sala e posto onde o veículo está agora; `stationIndex` = null na espera. */
  roomKey: string;
  stationIndex: number | null;
  isDocument: boolean;
  position: THREE.Vector3;
  route: THREE.Vector3[];
  finalRotation: number;
  label: Omit<CarLabel, "x" | "y" | "cardId" | "roomKey">;
  length: number;
  /** Segundos parado esperando alguém sair da frente; passado o limite, procura outro caminho. */
  waitTime?: number;
}

export interface ProductionFloorDeps {
  scene: THREE.Scene;
  sharedMaterials: ReadonlySet<THREE.Material>;
  bindEnvironment: (root: THREE.Object3D) => void;
  toScreen: (x: number, y: number, z: number) => { x: number; y: number };
  isRoomOpen: (room: RoomLayout) => boolean;
  /** Caminho de um veículo entre salas, desviando das paredes (`findVehiclePath`); `null` = sem caminho. */
  /** Caminho de um veículo desviando de móveis, postos e dos outros veículos parados; `cardId`: o próprio veículo. */
  findVehicleRoute: (from: Point2, to: Point2, roomKeys: ReadonlySet<string>, cardId: string) => Point2[] | null;
  /** Tipo e cor escolhidos no painel do veículo (RF-43); mandam sobre o checklist. */
  vehicleOverride: (cardId: string) => VehicleOverride | null;
  /** Ponto logo dentro da entrada de veículos do terreno mais perto (RF-41); `null` = a estação não tem. */
  vehicleGate: (near: Point2) => Point2 | null;
  /** Há decoração em cima desta área? Vaga de espera coberta por um item não recebe veículo (spec 0131, seção 14). */
  isAreaDecorated: (area: Obstacle) => boolean;
  /** Tem alguém (personagem, colega, cliente ou trabalhador) a menos de `radius` do ponto. */
  isPersonNear: (x: number, z: number, radius: number) => boolean;
}

/** Ponto deslocado no sistema da sala (x ao longo da parede da porta, z para a porta), no mundo. */
/** Ponto deslocado no sistema do posto (girado pelo painel do posto), no mundo. */
function offsetInStation(room: RoomLayout, station: Pick<StationVisual, "anchor" | "rotation">, localX: number, localZ: number): THREE.Vector3 {
  const cos = Math.cos(station.rotation);
  const sin = Math.sin(station.rotation);
  return offsetInRoom(room, station.anchor, localX * cos + localZ * sin, -localX * sin + localZ * cos);
}

function offsetInRoom(room: RoomLayout, base: THREE.Vector3, localX: number, localZ: number): THREE.Vector3 {
  const step = localDirection(room, localX, localZ);
  return new THREE.Vector3(base.x + step.x, 0, base.z + step.z);
}

function sameRoomPlace(first: RoomLayout, second: RoomLayout): boolean {
  return (
    first.cx === second.cx &&
    first.cz === second.cz &&
    first.width === second.width &&
    first.depth === second.depth &&
    first.axis === second.axis &&
    first.towardDoor === second.towardDoor
  );
}

/** Como o painel do posto mudou o desenho dele (RF-42). */
interface StationLook {
  rotation: number;
  color: string | null;
}

function hashOf(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function plateTexture(plate: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 80;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#f4f6f8";
  context.fillRect(0, 0, 256, 80);
  context.fillStyle = "#1f4fa8";
  context.fillRect(0, 0, 256, 18);
  context.fillStyle = "#111827";
  context.font = "bold 46px monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(plate.slice(0, 8), 128, 50);
  return canvasTexture(canvas, false);
}

/** Papel de cada coluna nesta sala. Sala salva no formato antigo: entrada e saída esperam, as demais são postos. */
function columnRoleOf(config: StationRoom, columnId: string): "station" | "waiting" | null {
  if (config.columnRoles) return config.columnRoles[columnId] ?? null;
  if (config.entryColumnIds?.includes(columnId) || config.exitColumnIds?.includes(columnId)) return "waiting";
  return "station";
}

export type ProductionTargetRef = { type: "car"; cardId: string } | { type: "post"; roomKey: string; columnId: string };

export class ProductionFloor {
  /** Chão ocupado de cada objeto, refeito só quando ele muda de lugar ou de giro. */
  private readonly footprints = new WeakMap<THREE.Object3D, { key: string; obstacles: Obstacle[] }>();
  private readonly plans = new Map<string, RoomPlan>();
  private readonly cars = new Map<string, CarVisual>();
  /** Veículos cujo cartão saiu das salas, dirigindo até a entrada do terreno antes de sumir (RF-41). */
  private readonly leavingCars = new Set<CarVisual>();
  private readonly inputs = new Map<string, ProductionRoomInput>();
  private readonly materials = {
    red: litMaterial({ color: "#d42a2a", roughness: 0.45, metalness: 0.2 }),
    dark: litMaterial({ color: "#2b2f37", roughness: 0.7 }),
    pad: litMaterial({ color: "#16181c", roughness: 0.9 }),
    steel: litMaterial({ color: "#9aa3ad", roughness: 0.4, metalness: 0.6 }),
    engine: litMaterial({ color: "#3a3f47", roughness: 0.6, metalness: 0.4 }),
    bay: litMaterial({ color: "#59606b", roughness: 0.8 }),
    stripe: litMaterial({ color: "#f2c230", roughness: 0.6 }),
    pallet: litMaterial({ color: "#a87a4a", roughness: 0.9 }),
    desk: litMaterial({ color: "#d7dce4", roughness: 0.6 }),
    paper: litMaterial({ color: "#f8f8f4", roughness: 0.9 }),
    clip: litMaterial({ color: "#8a5a2b", roughness: 0.7 }),
    lamp: glowMaterial({ color: "#ffe9a8" }),
  };
  private readonly trade = new TradeDecorMaterials();
  private readonly keepMaterials: ReadonlySet<THREE.Material>;
  private visibleRoomKeys = new Set<string>();

  constructor(
    private readonly characters: CharacterFactory,
    private readonly vehicles: VehicleLibrary,
    private readonly deps: ProductionFloorDeps,
  ) {
    this.keepMaterials = new Set([...deps.sharedMaterials, ...Object.values(this.materials)]);
    // Os modelos chegam depois: quando chegarem, os veículos são refeitos com eles.
    void this.vehicles.load().then(() => {
      this.cars.forEach((car) => this.disposeCar(car));
      this.cars.clear();
      this.apply(true);
    });
  }

  /** Salas de Produção da estação atual. Sala nova ou mudada é remontada; as que sumiram são liberadas. */
  setRooms(rooms: readonly RoomLayout[]) {
    const keys = new Set(rooms.map((room) => room.key));
    const rebuiltKeys = new Set<string>();
    this.plans.forEach((plan, key) => {
      if (keys.has(key)) return;
      rebuiltKeys.add(key);
      this.disposePlan(plan);
      this.plans.delete(key);
    });
    rooms.forEach((room) => {
      const config = room.config ?? { kind: "production" as const, size: "m" as const };
      const existing = this.plans.get(room.key);
      if (existing && sameRoomPlace(existing.room, room)) {
        existing.room = room;
        existing.config = config;
        return;
      }
      if (existing) this.disposePlan(existing);
      rebuiltKeys.add(room.key);
      const group = new THREE.Group();
      this.deps.scene.add(group);
      const style = config.stationStyle ?? "lift";
      const items = config.items ?? "cars";
      this.plans.set(room.key, {
        room,
        config,
        items,
        style,
        stationLabel: config.stationLabel ?? STATION_DEFAULT_LABEL[style],
        workerLabel: config.workerLabel ?? (style === "desk" ? "Responsável" : PRODUCTION_DEFAULT_LABELS[items].worker),
        stations: [],
        group,
        signature: "",
      });
    });
    // Sala que mudou de lugar: os veículos dela são refeitos no lugar novo, sem atravessar paredes. Os das outras ficam
    // onde estão (a prévia do editor remonta a estação a cada mudança).
    this.cars.forEach((car, cardId) => {
      if (!rebuiltKeys.has(car.roomKey)) return;
      this.disposeCar(car);
      this.cars.delete(cardId);
    });
    this.leavingCars.forEach((car) => {
      if (!rebuiltKeys.has(car.roomKey)) return;
      this.disposeCar(car);
      this.leavingCars.delete(car);
    });
    this.apply(true);
  }

  /** Workspace de cada sala, pela chave da sala (a mesma leitura serve para várias salas do mesmo workspace). */
  /** `appearInPlace`: primeira leitura, os veículos aparecem direto no lugar, sem entrar pela entrada (RF-41). */
  setInputs(inputs: ReadonlyMap<string, ProductionRoomInput>, appearInPlace = false) {
    this.inputs.clear();
    inputs.forEach((input, key) => this.inputs.set(key, input));
    this.apply(appearInPlace);
  }

  update(delta: number) {
    this.visibleRoomKeys = new Set([...this.plans.values()].filter((plan) => this.deps.isRoomOpen(plan.room)).map((plan) => plan.room.key));
    this.plans.forEach((plan) => {
      const isVisible = this.visibleRoomKeys.has(plan.room.key);
      plan.group.visible = isVisible;
      plan.stations.forEach((station) => this.updateStation(plan, station, delta, isVisible));
    });
    this.cars.forEach((car, cardId) => this.updateCar(car, delta, cardId));
    this.leavingCars.forEach((car) => {
      this.updateCar(car, delta, null);
      if (car.route.length) return;
      this.disposeCar(car);
      this.leavingCars.delete(car);
    });
  }

  /**
   * O que há onde o objeto foi solto (seção 13): a sala de Produção do ponto e, para veículo, o posto a até 2,2 m dele.
   * `isOnStation`: o veículo está hoje num posto (não larga o posto ao ser solto no piso).
   */
  dropInfo(target: { type: "car"; cardId: string } | { type: "post"; roomKey: string; columnId: string }, x: number, z: number) {
    const plan = [...this.plans.values()].find((candidate) => Math.abs(x - candidate.room.cx) <= candidate.room.halfX && Math.abs(z - candidate.room.cz) <= candidate.room.halfZ);
    const car = target.type === "car" ? this.cars.get(target.cardId) : undefined;
    const station = plan?.stations.find((candidate) => Math.hypot(candidate.anchor.x - x, candidate.anchor.z - z) <= 2.2);
    return {
      roomKey: plan?.room.key ?? null,
      room: plan?.room ?? null,
      stationColumnId: target.type === "car" ? (station?.columnId ?? null) : null,
      currentRoomKey: target.type === "car" ? (car?.roomKey ?? null) : target.roomKey,
      isOnStation: !!car && car.stationIndex !== null,
    };
  }

  /**
   * Postos e veículos parados como obstáculo de quem anda (o personagem não entra neles). Veículo andando não conta:
   * ele mesmo desvia dos parados pelo caminho. `except`: o objeto que está sendo arrastado.
   */
  solidObstacles(except: ProductionTargetRef | null = null): Obstacle[] {
    const obstacles: Obstacle[] = [];
    this.plans.forEach((plan) => {
      if (!this.visibleRoomKeys.has(plan.room.key)) return;
      plan.stations.forEach((station) => {
        const base = station.carriage.parent;
        const isExcluded = except?.type === "post" && except.roomKey === plan.room.key && except.columnId === station.columnId;
        if (base && !isExcluded) obstacles.push(...this.obstaclesOf(base));
      });
    });
    this.cars.forEach((car, cardId) => {
      if (car.route.length || !car.root.visible || car.isDocument) return;
      if (except?.type === "car" && except.cardId === cardId) return;
      obstacles.push(...this.obstaclesOf(car.root));
    });
    return obstacles;
  }

  /** Onde estão os trabalhadores dos postos (para não atravessar ninguém). */
  workerPositions(): THREE.Vector3[] {
    const positions: THREE.Vector3[] = [];
    this.plans.forEach((plan) => {
      if (!this.visibleRoomKeys.has(plan.room.key)) return;
      plan.stations.forEach((station) => {
        if (station.rig.root.visible) positions.push(station.rig.root.position);
      });
    });
    return positions;
  }

  private obstaclesOf(object: THREE.Object3D): Obstacle[] {
    const key = `${object.position.x.toFixed(2)}:${object.position.z.toFixed(2)}:${object.rotation.y.toFixed(3)}`;
    const cached = this.footprints.get(object);
    if (cached?.key === key) return cached.obstacles;
    const footprint = measureFootprint(object);
    const obstacles = footprint ? footprintObstacles(footprint) : [];
    this.footprints.set(object, { key, obstacles });
    return obstacles;
  }

  /** O objeto 3D de um veículo ou posto (para a prévia do painel e o destaque de selecionado). */
  objectOf(target: { type: "car"; cardId: string } | { type: "post"; roomKey: string; columnId: string }): THREE.Object3D | null {
    if (target.type === "car") return this.cars.get(target.cardId)?.root ?? null;
    const station = this.plans.get(target.roomKey)?.stations.find((candidate) => candidate.columnId === target.columnId);
    return station?.carriage.parent ?? null;
  }

  /** Veículo ou posto sob o clique (só nas salas abertas para quem clica). */
  pick(raycaster: THREE.Raycaster): { type: "car"; cardId: string } | { type: "post"; roomKey: string; columnId: string } | null {
    const targets: { object: THREE.Object3D; result: { type: "car"; cardId: string } | { type: "post"; roomKey: string; columnId: string } }[] = [];
    this.cars.forEach((car, cardId) => {
      if (car.root.visible) targets.push({ object: car.root, result: { type: "car", cardId } });
    });
    this.plans.forEach((plan) => {
      if (!this.visibleRoomKeys.has(plan.room.key)) return;
      plan.stations.forEach((station) => {
        const base = station.carriage.parent;
        if (base) targets.push({ object: base, result: { type: "post", roomKey: plan.room.key, columnId: station.columnId } });
      });
    });
    let best: { distance: number; result: (typeof targets)[number]["result"] } | null = null;
    targets.forEach(({ object, result }) => {
      const hit = raycaster.intersectObject(object, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { distance: hit.distance, result };
    });
    return (best as { result: (typeof targets)[number]["result"] } | null)?.result ?? null;
  }

  carLabels(): CarLabel[] {
    const labels: CarLabel[] = [];
    this.cars.forEach((car, cardId) => {
      if (!car.root.visible || car.route.length) return;
      const lift = car.stationIndex !== null ? this.plans.get(car.roomKey)?.stations[car.stationIndex] : null;
      labels.push({ cardId, roomKey: car.roomKey, ...car.label, ...this.deps.toScreen(car.root.position.x, (lift?.height ?? 0) + (car.isDocument ? 1.5 : 2.1), car.root.position.z) });
    });
    return labels;
  }

  liftLabels(): LiftLabel[] {
    const labels: LiftLabel[] = [];
    this.plans.forEach((plan) => {
      if (!this.visibleRoomKeys.has(plan.room.key)) return;
      plan.stations.forEach((station) => {
        labels.push({
          key: `${plan.room.key}:${station.columnId}`,
          roomKey: plan.room.key,
          columnId: station.columnId,
          text: `${station.customLabel ?? `${plan.stationLabel} ${station.number}`} · ${station.workerName}`,
          ...(() => {
            const point = offsetInStation(plan.room, station, 0, -plan.room.towardDoor * (plan.style === "desk" ? 0.9 : 1.6));
            return this.deps.toScreen(point.x, plan.style === "desk" ? 2.2 : 3.1, point.z);
          })(),
        });
      });
    });
    return labels;
  }

  dispose() {
    this.cars.forEach((car) => this.disposeCar(car));
    this.cars.clear();
    this.leavingCars.forEach((car) => this.disposeCar(car));
    this.leavingCars.clear();
    this.plans.forEach((plan) => this.disposePlan(plan));
    this.plans.clear();
    Object.values(this.materials).forEach((material) => material.dispose());
    this.trade.dispose();
  }

  /** Decoração mudou: vagas de espera cobertas ou liberadas mudam para onde os veículos vão. */
  refreshWaitingSpots() {
    this.apply(false);
  }

  /** Recalcula postos, veículos e para onde cada um vai. */
  private apply(appearInPlace: boolean) {
    type Target = { roomKey: string; spot: THREE.Vector3; stationIndex: number | null; isDocument: boolean; rotation: number; label: CarVisual["label"]; card: ProductionCardInput; items: ProductionItems; onLift: boolean };
    const targets = new Map<string, Target>();
    this.plans.forEach((plan) => {
      const input = this.inputs.get(plan.room.key);
      if (!input) {
        this.buildStations(plan, [], { columns: [], cards: [], workers: {} });
        return;
      }
      const stationColumns = input.columns.filter((column) => columnRoleOf(plan.config, column.id) === "station").slice(0, stationCapacity(plan.room, plan.style));
      const waitingColumns = input.columns.filter((column) => columnRoleOf(plan.config, column.id) === "waiting");
      this.buildStations(plan, stationColumns, input);
      const cardsByColumn = new Map<string, ProductionCardInput[]>();
      input.cards.forEach((card) => cardsByColumn.set(card.columnId, [...(cardsByColumn.get(card.columnId) ?? []), card]));
      const isDeskRoom = plan.style === "desk";
      const freeYardSpots = isDeskRoom ? documentSpots(plan.room) : yardSpots(plan.room).filter((spot) => !this.deps.isAreaDecorated(yardSpotArea(plan.room, spot)));
      let nextSpot = 0;
      const yaw = roomYaw(plan.room);
      const facingBack = (plan.room.towardDoor < 0 ? 0 : Math.PI) + yaw;
      const stationName = plan.stationLabel.toLowerCase();
      const queueOf = (columnId: string) => cardsByColumn.get(columnId) ?? [];
      // Lugar escolhido arrastando o veículo nesta sala (seção 13): fica ali enquanto espera, sem ocupar vaga da fila.
      const chosenSpot = (cardId: string) => {
        const spot = this.deps.vehicleOverride(cardId)?.spot;
        return spot && spot.roomKey === plan.room.key ? localToWorld(plan.room, spot.x, spot.z) : null;
      };
      // Vaga da fila tomada por um veículo solto ali pela mão (seção 13): o próximo da fila não estaciona por cima dele.
      const chosenPoints = input.cards.map((card) => chosenSpot(card.id)).filter((point) => point !== null);
      const waitingSpots = freeYardSpots.filter((spot) => !chosenPoints.some((point) => Math.hypot(point.x - spot.x, point.z - spot.z) < CHOSEN_SPOT_CLEARANCE));
      plan.stations.forEach((station, index) => {
        queueOf(station.columnId).forEach((card, order) => {
          const queue = { columnId: station.columnId, queuePosition: order + 1, queueSize: queueOf(station.columnId).length };
          if (order === 0) {
            const spot = isDeskRoom ? offsetInStation(plan.room, station, 0, plan.room.towardDoor * 0.1) : station.anchor.clone();
            targets.set(card.id, {
              roomKey: plan.room.key,
              spot,
              stationIndex: index,
              isDocument: isDeskRoom,
              rotation: facingBack + station.rotation,
              card,
              items: plan.items,
              onLift: plan.style === "lift" && plan.items !== "cargo",
              label: { tagPrefix: String(station.number), placeText: station.customLabel ? `Em ${station.customLabel}` : `No ${stationName} ${station.number}`, workerName: station.workerName, workerTitle: plan.workerLabel, ...queue },
            });
          } else if (chosenSpot(card.id) || nextSpot < waitingSpots.length) {
            const { x, z } = chosenSpot(card.id) ?? waitingSpots[nextSpot++];
            targets.set(card.id, {
              roomKey: plan.room.key,
              spot: new THREE.Vector3(x, 0, z),
              stationIndex: null,
              isDocument: isDeskRoom,
              rotation: Math.PI / 2 + yaw,
              card,
              items: plan.items,
              onLift: false,
              label: { tagPrefix: `→${station.number}`, placeText: `Aguardando ${station.customLabel ?? `o ${stationName} ${station.number}`}`, workerName: station.workerName, workerTitle: plan.workerLabel, ...queue },
            });
          }
        });
      });
      waitingColumns.forEach((column) => {
        queueOf(column.id).forEach((card, order) => {
          if (!chosenSpot(card.id) && nextSpot >= waitingSpots.length) return;
          const { x, z } = chosenSpot(card.id) ?? waitingSpots[nextSpot++];
          targets.set(card.id, {
            roomKey: plan.room.key,
            spot: new THREE.Vector3(x, 0, z),
            stationIndex: null,
            isDocument: isDeskRoom,
            rotation: Math.PI / 2 + yaw,
            card,
            items: plan.items,
            onLift: false,
            label: { tagPrefix: column.name, placeText: `Em ${column.name}`, workerName: null, workerTitle: plan.workerLabel, columnId: column.id, queuePosition: order + 1, queueSize: queueOf(column.id).length },
          });
        });
      });
    });

    this.plans.forEach((plan) =>
      plan.stations.forEach((station) => {
        station.carLength = 0;
      }),
    );
    // Veículo que saiu de todas as salas: dirige até a entrada do terreno e some lá; sem entrada, some na hora.
    this.cars.forEach((car, cardId) => {
      if (targets.has(cardId)) return;
      this.cars.delete(cardId);
      const gate = appearInPlace || car.isDocument ? null : this.deps.vehicleGate(car.position);
      const path = gate ? this.deps.findVehicleRoute(car.position, gate, new Set([car.roomKey]), cardId) : null;
      if (!path) return this.disposeCar(car);
      car.route = path.map((point) => new THREE.Vector3(point.x, 0, point.z));
      car.stationIndex = null;
      this.leavingCars.add(car);
    });
    const isLoaded = !!this.vehicles.template("sedan");
    targets.forEach((target, cardId) => {
      const override = this.deps.vehicleOverride(cardId);
      // Giro escolhido no painel: a mais sobre o da vaga, para o veículo voltar a ele sempre que estacionar.
      const parkedRotation = target.rotation + THREE.MathUtils.degToRad(override?.rotation ?? 0);
      const lookKey = `${target.card.vehicle}|${target.card.color}|${target.card.plate}|${target.items}|${target.isDocument}|${target.onLift}|${isLoaded}|${override?.model}|${override?.color}`;
      let car = this.cars.get(cardId);
      const isNewCard = !car;
      const previousRoom = car?.roomKey;
      const previousPosition = car?.position.clone();
      if (car && car.lookKey !== lookKey) {
        this.disposeCar(car);
        car = undefined;
      }
      if (!car) {
        const built = target.isDocument ? this.buildDocument() : this.buildVehicle(target.card, target.items, target.onLift, override);
        car = {
          ...built,
          lookKey,
          roomKey: target.roomKey,
          stationIndex: target.stationIndex,
          isDocument: target.isDocument,
          position: previousPosition ?? target.spot.clone(),
          route: [],
          finalRotation: parkedRotation,
          label: target.label,
        };
        this.cars.set(cardId, car);
      }
      // Trocou de sala: sai pela porta de uma e entra na outra, sem atravessar outra sala (RF-33).
      const fromPlan = previousRoom ? this.plans.get(previousRoom) : undefined;
      const toPlan = this.plans.get(target.roomKey)!;
      // Cartão novo: o veículo entra pela entrada do terreno e dirige até a vaga (RF-41).
      const gate = isNewCard && !appearInPlace && !target.isDocument ? this.deps.vehicleGate(target.spot) : null;
      const pathFromGate = gate ? this.deps.findVehicleRoute(gate, target.spot, new Set([toPlan.room.key]), cardId) : null;
      if (gate && pathFromGate) {
        car.position.set(gate.x, 0, gate.z);
        car.route = [...pathFromGate.map((point) => new THREE.Vector3(point.x, 0, point.z)), target.spot.clone()];
      } else if (fromPlan && fromPlan.room.key !== toPlan.room.key) {
        const path = this.deps.findVehicleRoute(car.position, target.spot, new Set([fromPlan.room.key, toPlan.room.key]), cardId);
        if (path) {
          car.route = path.map((point) => new THREE.Vector3(point.x, 0, point.z));
        } else {
          const from = doorWaypoints(fromPlan.room);
          const to = doorWaypoints(toPlan.room);
          car.route = [from.inside, from.outside, to.outside, to.inside].map((point) => new THREE.Vector3(point.x, 0, point.z));
        }
        car.route.push(target.spot.clone());
      } else if (car.position.distanceTo(target.spot) > 0.05) {
        // Na mesma sala também desvia: de um posto para outro ou para a vaga escolhida, sem passar por cima de nada.
        const path = this.deps.findVehicleRoute(car.position, target.spot, new Set([toPlan.room.key]), cardId);
        car.route = [...(path ?? []).map((point) => new THREE.Vector3(point.x, 0, point.z)), target.spot.clone()];
      }
      car.roomKey = target.roomKey;
      car.stationIndex = target.stationIndex;
      car.finalRotation = parkedRotation;
      car.label = target.label;
      if (!car.route.length) {
        car.root.rotation.y = parkedRotation;
        car.position.copy(target.spot);
      }
      if (target.stationIndex !== null) toPlan.stations[target.stationIndex].carLength = car.length;
    });
  }

  private updateCar(car: CarVisual, delta: number, cardId: string | null) {
    const target = car.route[0];
    if (target) {
      const toTarget = target.clone().sub(car.position).setY(0);
      const distance = toTarget.length();
      // Alguém na frente: o veículo para e espera; se a pessoa não sai, ele contorna por outro caminho.
      const ahead = car.position.clone().addScaledVector(toTarget.clone().normalize(), car.length / 2 + PERSON_LOOKAHEAD);
      if (distance > 0.01 && this.deps.isPersonNear(ahead.x, ahead.z, PERSON_CLEARANCE)) {
        car.waitTime = (car.waitTime ?? 0) + delta;
        if (car.waitTime > REROUTE_AFTER_SECONDS && cardId) {
          car.waitTime = 0;
          const goal = car.route[car.route.length - 1];
          const path = this.deps.findVehicleRoute(car.position, goal, new Set(this.plans.keys()), cardId);
          if (path?.length) car.route = [...path.map((point) => new THREE.Vector3(point.x, 0, point.z)), goal];
        }
        return this.placeCar(car);
      }
      car.waitTime = 0;
      const stride = DRIVE_SPEED * delta;
      if (distance <= stride) {
        car.position.copy(target);
        car.route.shift();
        if (!car.route.length) car.root.rotation.y = car.finalRotation;
      } else {
        car.position.addScaledVector(toTarget.normalize(), stride);
        car.root.rotation.y = Math.atan2(toTarget.x, toTarget.z);
      }
    }
    this.placeCar(car);
  }

  private placeCar(car: CarVisual) {
    // No corredor o veículo aparece para todos; dentro de uma sala trancada, não.
    const isInRoom = !car.route.length || car.route.length === 1;
    car.root.visible = !isInRoom || this.visibleRoomKeys.has(car.roomKey);
    const station = !car.route.length && car.stationIndex !== null ? this.plans.get(car.roomKey)?.stations[car.stationIndex] : null;
    const plan = this.plans.get(car.roomKey);
    const height = station && plan?.style === "lift" && plan.items !== "cargo" ? station.height : 0;
    car.root.position.set(car.position.x, FLOOR_TOP + height + (car.isDocument ? 0.86 : 0), car.position.z);
  }

  private cornerPosition(station: StationVisual, room: RoomLayout, corner: Corner): THREE.Vector3 {
    const back = -room.towardDoor;
    const half = Math.max(station.carLength, 3.4) / 2;
    // Por fora das colunas, com folga do corpo do trabalhador: ele nunca passa por dentro delas.
    const x = corner === "FL" || corner === "RL" ? -(COLUMN_OFFSET + 0.85) : COLUMN_OFFSET + 1.15;
    const z = corner === "FL" || corner === "FR" ? back * (half + 0.5) : -back * (half + 0.8);
    return offsetInStation(room, station, x, z);
  }

  private spotPosition(station: StationVisual, room: RoomLayout, spot: Spot): THREE.Vector3 {
    const back = -room.towardDoor;
    const half = Math.max(station.carLength, 3.4) / 2;
    const at = (localX: number, localZ: number) => offsetInStation(room, station, localX, localZ);
    switch (spot) {
      case "hood":
        return at(0.2, back * (half + 0.55));
      // Porta do motorista e controle ficam por fora da linha das colunas, à frente delas: o caminho não cruza coluna nem braço.
      case "door":
        return at(-(COLUMN_OFFSET + 0.65), back * 0.9);
      case "control":
        return at(COLUMN_OFFSET + 1.15, back * 0.6);
      case "under":
        return at(0.25, -back * 0.4);
      case "bench":
        return at(COLUMN_OFFSET + 0.4, back * (half + 0.5));
      case "side":
        return at(-1.2, 0);
      case "cart":
        return at(COLUMN_OFFSET + 1.15, -back * CART_TOWARD_DOOR);
    }
  }

  /** Caminho de um ponto a outro pela volta do posto, pelo lado mais curto. */
  private routeTo(station: StationVisual, room: RoomLayout, to: Spot): THREE.Vector3[] {
    const fromCorner = RING.indexOf(SPOT_CORNER[station.atSpot]);
    const toCorner = RING.indexOf(SPOT_CORNER[to]);
    const forward = (toCorner - fromCorner + RING.length) % RING.length;
    const direction = forward <= RING.length / 2 ? 1 : -1;
    const steps = direction === 1 ? forward : RING.length - forward;
    const path: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) path.push(this.cornerPosition(station, room, RING[(fromCorner + direction * i + RING.length) % RING.length]));
    path.push(this.spotPosition(station, room, to));
    return path;
  }

  private updateStation(plan: RoomPlan, station: StationVisual, delta: number, isVisible: boolean) {
    const heightGap = station.targetHeight - station.height;
    station.height += Math.sign(heightGap) * Math.min(Math.abs(heightGap), LIFT_SPEED * delta);
    station.carriage.position.y = station.height;
    const isLift = plan.style === "lift" && plan.items !== "cargo";
    if (station.carLength === 0) {
      station.targetHeight = LIFT_DOWN;
      // Elevador vazio: o mecânico guarda a ferramenta e espera ao lado do carrinho (RF-48). Vaga e mesa vazias ficam sem ninguém.
      if (!isLift) {
        station.rig.root.visible = false;
        return;
      }
      this.waitByCart(plan, station, delta, isVisible);
      return;
    }
    station.rig.root.visible = isVisible;
    station.rig.holdTool(station.tool);
    if (plan.style === "desk") {
      // Na mesa, sentado de frente para a porta, mexendo na ficha.
      station.rig.setSeated(true);
      station.rig.setPose(null);
      station.rig.root.position.copy(offsetInStation(plan.room, station, 0, -plan.room.towardDoor * 0.85)).setY(0.08);
      station.rig.root.rotation.y = (plan.room.towardDoor > 0 ? 0 : Math.PI) + roomYaw(plan.room) + station.rotation;
      if (isVisible) station.rig.update(delta, false);
      return;
    }
    const routine = isLift ? LIFT_ROUTINE : BAY_ROUTINE;
    const step = routine[station.stepIndex % routine.length];
    let isWalking = false;
    if (step.kind === "walk") {
      if (!station.walkPath.length) station.walkPath = this.routeTo(station, plan.room, step.to);
      const target = station.walkPath[0];
      const toTarget = target.clone().sub(station.worker);
      const distance = toTarget.length();
      const stride = WALK_SPEED * delta;
      if (distance <= stride) {
        station.worker.copy(target);
        station.walkPath.shift();
        if (!station.walkPath.length) {
          station.atSpot = step.to;
          this.nextStep(station, routine.length);
        }
      } else {
        station.worker.addScaledVector(toTarget.normalize(), stride);
        station.rig.root.rotation.y = Math.atan2(toTarget.x, toTarget.z);
        isWalking = true;
      }
      station.rig.setPose(null);
    } else {
      if (station.timer === 0) {
        const [min, max] = step.seconds;
        station.timer = min + ((hashOf(`${station.columnId}:${station.stepIndex}:${Math.floor(performance.now() / 1000)}`) % 1000) / 1000) * (max - min);
        if (step.kind === "work" && step.lift) station.targetHeight = step.lift === "up" ? LIFT_UP : LIFT_DOWN;
      }
      if (step.kind === "inside") station.rig.root.visible = false;
      if (step.kind === "work") {
        station.rig.setPose(step.pose);
        const facing = step.at === "cart" ? this.cartPosition(plan.room, station) : station.anchor;
        const toTarget = facing.clone().sub(station.worker);
        if (toTarget.lengthSq() > 0.01) station.rig.root.rotation.y = Math.atan2(toTarget.x, toTarget.z);
      }
      station.timer -= delta;
      if (station.timer <= 0) this.nextStep(station, routine.length);
    }
    station.rig.root.position.copy(station.worker);
    if (isVisible) station.rig.update(delta, isWalking);
  }

  private cartPosition(room: RoomLayout, station: StationVisual): THREE.Vector3 {
    return offsetInStation(room, station, CART_X, room.towardDoor * CART_TOWARD_DOOR);
  }

  /** Volta ao carrinho pela volta do posto e fica parado ali, de frente para ele, sem ferramenta. */
  private waitByCart(plan: RoomPlan, station: StationVisual, delta: number, isVisible: boolean) {
    station.rig.root.visible = isVisible;
    station.rig.holdTool(null);
    station.rig.setPose(null);
    let isWalking = false;
    if (station.atSpot !== "cart" && !station.walkPath.length) station.walkPath = this.routeTo(station, plan.room, "cart");
    const target = station.walkPath[0];
    if (target) {
      const toTarget = target.clone().sub(station.worker);
      const stride = WALK_SPEED * delta;
      if (toTarget.length() <= stride) {
        station.worker.copy(target);
        station.walkPath.shift();
        if (!station.walkPath.length) station.atSpot = "cart";
      } else {
        station.worker.addScaledVector(toTarget.normalize(), stride);
        station.rig.root.rotation.y = Math.atan2(toTarget.x, toTarget.z);
        isWalking = true;
      }
    } else {
      const toCart = this.cartPosition(plan.room, station).sub(station.worker);
      if (toCart.lengthSq() > 0.01) station.rig.root.rotation.y = Math.atan2(toCart.x, toCart.z);
    }
    station.rig.root.position.copy(station.worker);
    if (isVisible) station.rig.update(delta, isWalking);
  }

  private nextStep(station: StationVisual, length: number) {
    station.stepIndex = (station.stepIndex + 1) % length;
    station.timer = 0;
    station.walkPath = [];
  }

  /** Postos e trabalhadores: refeitos só quando muda a lista de colunas, o estilo ou quem trabalha nelas. */
  private buildStations(plan: RoomPlan, columns: readonly { id: string; name: string }[], input: ProductionRoomInput) {
    const columnUserIds = plan.config.columnUserIds ?? {};
    const overrides = plan.config.stationOverrides ?? {};
    const signature = `${plan.style}|${plan.items}|${columns.map((column) => `${column.id}:${column.name}:${columnUserIds[column.id] ?? ""}:${JSON.stringify(overrides[column.id] ?? {})}`).join("|")}`;
    if (plan.signature === signature) return;
    plan.signature = signature;
    plan.stations.forEach((station) => this.disposeWorker(station));
    // Libera filho a filho: liberar o grupo o tiraria da cena.
    [...plan.group.children].forEach((child) => disposeObject(child, this.keepMaterials));
    plan.stations = columns.map((column, index) => {
      const chosen = overrides[column.id];
      // Lugar escolhido arrastando o posto (seção 13); sem ele, a fileira automática.
      const { x, z } =
        chosen?.x !== undefined && chosen.z !== undefined ? localToWorld(plan.room, chosen.x, chosen.z) : stationSpot(plan.room, plan.style, index, columns.length);
      const anchor = new THREE.Vector3(x, 0, z);
      const override = overrides[column.id] ?? {};
      const rotation = THREE.MathUtils.degToRad(override.rotation ?? 0);
      const look = { rotation, color: override.color ?? null };
      const carriage =
        plan.style === "desk"
          ? this.buildDesk(plan, anchor, look)
          : plan.style === "lift" && plan.items !== "cargo"
            ? this.buildTwoPostLift(plan, anchor, look)
            : this.buildBay(plan, anchor, look);
      const userId = columnUserIds[column.id];
      const person = userId ? input.workers[userId] : undefined;
      const rig = this.characters.build(person?.look ?? defaultLook(column.id));
      rig.root.visible = false;
      this.deps.bindEnvironment(rig.root);
      this.deps.scene.add(rig.root);
      const station: StationVisual = {
        roomKey: plan.room.key,
        columnId: column.id,
        number: index + 1,
        customLabel: override.label ?? null,
        rotation,
        workerName: person?.name ?? column.name,
        rig,
        anchor,
        carriage,
        height: LIFT_DOWN,
        targetHeight: LIFT_DOWN,
        stepIndex: hashOf(column.id) % 9,
        timer: 0,
        worker: new THREE.Vector3(),
        walkPath: [],
        atSpot: "control",
        carLength: 0,
        tool: plan.style === "lift" && plan.items !== "cargo" ? this.buildWrench() : null,
      };
      station.worker.copy(this.spotPosition(station, plan.room, "control"));
      return station;
    });
  }

  /** Elevador de duas colunas (como o ER2500): colunas vermelhas, base escura no piso, braços vermelhos com sapatas. */
  private buildTwoPostLift(plan: RoomPlan, anchor: THREE.Vector3, look: StationLook): THREE.Group {
    const lift = new THREE.Group();
    lift.position.set(anchor.x, FLOOR_TOP, anchor.z);
    lift.rotation.y = roomYaw(plan.room) + look.rotation;
    const { dark, pad, steel, lamp } = this.materials;
    const red = look.color ? litMaterial({ color: look.color, roughness: 0.45, metalness: 0.2 }) : this.materials.red;
    addBox(lift, COLUMN_OFFSET * 2 + 0.5, 0.06, 0.5, dark, 0, 0.03, 0);
    [-1, 1].forEach((side) => {
      const x = side * COLUMN_OFFSET;
      addBox(lift, 0.26, 2.9, 0.26, red, x, 1.45, 0);
      addBox(lift, 0.08, 2.6, 0.12, dark, x - side * 0.15, 1.35, 0);
      addBox(lift, 0.18, 0.06, 1.1, dark, x, 0.03, 0);
    });
    addCylinder(lift, 0.32, 0.32, 0.14, dark, COLUMN_OFFSET, 2.98, 0, 20);
    addBox(lift, 0.2, 0.32, 0.18, steel, COLUMN_OFFSET + 0.02, 2.55, 0.18);
    addBox(lift, 0.18, 0.05, 0.05, lamp, COLUMN_OFFSET, 2.3, 0.15);
    // Gaveteiro virado para o veículo; ele gira e muda de lugar junto com o elevador (RF-47).
    addToolCart(lift, this.trade, CART_X, plan.room.towardDoor * CART_TOWARD_DOOR, -Math.PI / 2);
    const carriage = new THREE.Group();
    lift.add(carriage);
    [-1, 1].forEach((side) => {
      [-1, 1].forEach((end) => {
        const arm = addBox(carriage, COLUMN_OFFSET - 0.45, 0.08, 0.12, red, (side * (COLUMN_OFFSET + 0.45)) / 2, -0.06, end * 0.85);
        arm.rotation.y = end * side * 0.35;
        addCylinder(carriage, 0.1, 0.1, 0.06, pad, side * 0.55, -0.02, end * 1.05, 12);
      });
    });
    plan.group.add(lift);
    return carriage;
  }

  /** Chave inglesa para a mão do mecânico: cabo para cima a partir do encaixe da mão. */
  private buildWrench(): THREE.Object3D {
    const wrench = new THREE.Group();
    addBox(wrench, 0.05, 0.36, 0.03, this.trade.steel, 0, 0.14, 0);
    addBox(wrench, 0.13, 0.06, 0.03, this.trade.steel, 0, 0.34, 0);
    addBox(wrench, 0.06, 0.12, 0.035, this.trade.red, 0, -0.02, 0);
    return wrench;
  }

  /** Vaga no piso (lavagem, conferência): retângulo escuro com faixas amarelas. */
  private buildBay(plan: RoomPlan, anchor: THREE.Vector3, look: StationLook): THREE.Group {
    const bay = new THREE.Group();
    bay.position.set(anchor.x, FLOOR_TOP, anchor.z);
    bay.rotation.y = roomYaw(plan.room) + look.rotation;
    const stripe = look.color ? litMaterial({ color: look.color, roughness: 0.6 }) : this.materials.stripe;
    addBox(bay, 3, 0.02, 4.6, this.materials.bay, 0, 0.01, 0);
    [-1, 1].forEach((side) => addBox(bay, 0.08, 0.025, 4.6, stripe, side * 1.5, 0.012, 0));
    plan.group.add(bay);
    // Grupo vazio preso à vaga: o clique na vaga acha o posto pelo pai dele.
    const carriage = new THREE.Group();
    bay.add(carriage);
    return carriage;
  }

  /** Mesa de atendimento: a ficha do cartão fica em cima, quem trabalha senta atrás. */
  private buildDesk(plan: RoomPlan, anchor: THREE.Vector3, look: StationLook): THREE.Group {
    const desk = new THREE.Group();
    desk.position.set(anchor.x, FLOOR_TOP, anchor.z);
    desk.rotation.y = roomYaw(plan.room) + look.rotation;
    const { dark } = this.materials;
    const top = look.color ? litMaterial({ color: look.color, roughness: 0.6 }) : this.materials.desk;
    addBox(desk, 1.8, 0.06, 0.9, top, 0, 0.8, 0);
    [-0.8, 0.8].forEach((x) => addBox(desk, 0.06, 0.8, 0.8, dark, x, 0.4, 0));
    addBox(desk, 0.5, 0.45, 0.5, dark, 0, 0.23, -plan.room.towardDoor * 0.85);
    plan.group.add(desk);
    const carriage = new THREE.Group();
    desk.add(carriage);
    return carriage;
  }

  /** Ficha do cartão (prancheta com papel), para salas de mesa e para a espera delas. */
  private buildDocument(): Pick<CarVisual, "root" | "plateTexture" | "ownMaterials" | "length"> {
    const root = new THREE.Group();
    addBox(root, 0.34, 0.02, 0.46, this.materials.clip, 0, 0.01, 0);
    addBox(root, 0.3, 0.012, 0.4, this.materials.paper, 0, 0.026, 0.01);
    addBox(root, 0.12, 0.03, 0.04, this.materials.steel, 0, 0.04, -0.2);
    this.deps.scene.add(root);
    return { root, plateTexture: null, ownMaterials: [], length: 0.5 };
  }

  private buildVehicle(
    card: ProductionCardInput,
    items: ProductionItems,
    isOnLift: boolean,
    override: VehicleOverride | null,
  ): Pick<CarVisual, "root" | "plateTexture" | "ownMaterials" | "length"> {
    const root = new THREE.Group();
    const ownMaterials: THREE.Material[] = [];
    const model: VehicleModel = override?.model ?? modelForVehicle(card.vehicle, items, hashOf(card.id));
    const template = this.vehicles.template(model);
    const paint = override?.color ?? vehicleColor(card.color);
    let width = 1.8;
    let length = 3.6;
    let height = 1.3;
    if (items === "cargo") {
      addBox(root, 1.2, 0.14, 1.0, this.materials.pallet, 0, 0.07, 0);
      const box = this.vehicles.template("box");
      [
        [-0.3, -0.25, 0],
        [0.3, -0.25, 0],
        [-0.3, 0.25, 0],
        [0.3, 0.25, 0],
        [0, 0, 1],
      ].forEach(([x, z, level]) => {
        if (box) {
          const copy = box.root.clone(true);
          copy.scale.setScalar(0.62);
          copy.position.set(x, 0.14 + level * 0.5, z);
          root.add(copy);
        } else {
          addBox(root, 0.5, 0.45, 0.45, this.materials.pallet, x, 0.37 + level * 0.5, z);
        }
      });
      length = 1;
      height = 1.2;
    } else if (template) {
      const copy = template.root.clone(true);
      const material = this.vehicles.material(model, paint);
      if (material) {
        copy.traverse((object) => {
          if (object instanceof THREE.Mesh) object.material = material;
        });
      }
      root.add(copy);
      ({ width, length, height } = template);
    } else {
      const body = litMaterial({ color: paint ?? NEUTRAL_COLOR, roughness: 0.4 });
      ownMaterials.push(body);
      addBox(root, 1.7, 0.9, 3.4, body, 0, 0.6, 0);
    }
    // Capô aberto no elevador (o veículo em serviço).
    if (isOnLift && items !== "cargo" && model !== "tractor") {
      const hoodColor = paint ?? this.vehicles.bodyColor(model);
      const hoodMaterial = hoodColor ? litMaterial({ color: hoodColor, roughness: 0.4, metalness: 0.3 }) : this.materials.steel;
      if (hoodColor) ownMaterials.push(hoodMaterial);
      const frontZ = length / 2;
      const hoodLength = length * 0.26;
      const hingeZ = frontZ - hoodLength - 0.05;
      const hoodY = height * 0.62;
      addBox(root, width * 0.7, 0.18, hoodLength * 0.8, this.materials.engine, 0, hoodY - 0.08, frontZ - hoodLength / 2 - 0.05);
      const hood = new THREE.Group();
      hood.position.set(0, hoodY + 0.04, hingeZ);
      hood.rotation.x = -1.05;
      addBox(hood, width * 0.82, 0.04, hoodLength, hoodMaterial, 0, 0, hoodLength / 2);
      root.add(hood);
    }
    // Placa onde ela fica num veículo de verdade: frente e traseira (RF-20).
    let texture: THREE.CanvasTexture | null = null;
    if (card.plate && items !== "cargo") {
      texture = plateTexture(card.plate);
      const plate = glowMaterial({ map: texture });
      ownMaterials.push(plate);
      const plateY = Math.max(0.3, height * 0.28);
      addBox(root, 0.5, 0.15, 0.02, plate, 0, plateY, length / 2 + 0.02);
      addBox(root, 0.5, 0.15, 0.02, plate, 0, plateY, -length / 2 - 0.02).rotation.y = Math.PI;
    }
    this.deps.bindEnvironment(root);
    this.deps.scene.add(root);
    return { root, plateTexture: texture, ownMaterials, length };
  }

  private disposeCar(car: CarVisual) {
    disposeObject(car.root, this.keepMaterials);
    car.ownMaterials.forEach((material) => material.dispose());
    car.plateTexture?.dispose();
  }

  private disposeWorker(station: StationVisual) {
    station.rig.holdTool(null);
    if (station.tool) disposeObject(station.tool, this.keepMaterials);
    disposeObject(station.rig.root, this.deps.sharedMaterials);
  }

  private disposePlan(plan: RoomPlan) {
    plan.stations.forEach((station) => this.disposeWorker(station));
    disposeObject(plan.group, this.keepMaterials);
  }
}
