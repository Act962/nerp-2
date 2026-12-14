// Motor da Órbita Station: Three.js puro, sem React. A interface conversa com ele pelos métodos públicos e
// pelos eventos de `onEvent` (spec 0117, D-2). Tudo que ele cria é liberado em `dispose` (RNF-4).
import * as THREE from "three";
import type { AvatarLook } from "../lib/avatar-look";
import type { StationRooms, VehicleOverride } from "../lib/station-settings";
import { emoteClip, type EmoteKey } from "../lib/emotes";
import {
  DOOR_WIDTH,
  FLOOR_TOP,
  PLAYER_RADIUS,
  doorWaypoints,
  hitsObstacle,
  isWalkable,
  localToWorld,
  lockedDoorNear,
  moveWithCollision,
  planRouteToRoom,
  resolveLayout,
  roomAt,
  spawnPoint,
  hasArrivalPortal,
  gateInside,
  nearestGate,
  type Obstacle,
  type Point2,
  type RoomLayout,
  type WarehouseDocks,
  type StationLayout,
} from "../layout/station-layout";
import { findPath, findVehiclePath, stopShortOf } from "../layout/path-finding";
import { ROOM_KINDS } from "../layout/room-kinds";
import type { PlacedDecor } from "../layout/decor-placement";
import { buildStation, type BuiltStation } from "./build-structure";
import { DecorLayer, type DecorPlacementState } from "./decor-layer";
import { ChatRoomScene, type ChatRoomInput, type QueueLabel, type ServingLabel } from "./chat-room-scene";
import type { AttendantSeat, ChatSpots, CounterLabel, QueuePlace } from "./chat-counter-layer";
import { ProductionFloor, type CarLabel, type LiftLabel, type ProductionRoomInput } from "./production-floor";
import { footprintObstacles, measureFootprint, obstaclesOverlap, type Footprint } from "./footprint";
import { VehicleLibrary } from "./vehicle-library";
import { DockTrucksLayer } from "./dock-trucks";
import { AreaEditorLayer, type AreaDrag, type AreaEditorState } from "./area-editor";
import { TaskOperatorsLayer } from "./task-operators";
import { CharacterFactory, type CharacterRig } from "./character";
import { FinishPipeline, createEnvironmentTarget } from "./finish";
import { DEFAULT_ENV_INTENSITY, createStationMaterials, glowMaterial, type StationMaterials } from "./materials";
import { ModelLibrary } from "./model-library";
import { ParticleEffects } from "./particles";
import { NerpWarehouseLayer, type NerpWarehouseView } from "./nerp-warehouse";
import { WarehouseCrew } from "./warehouse-crew";
import { PortalEffects } from "./portal";
import type { GalpaoV1 } from "../domain/galpao-v1";
import { addBox, disposeObject } from "./primitives";
import { FirstPersonView } from "./first-person";
import { InteriorShell, ROOM_CEILING_M, warehouseCeilingM } from "./interior-shell";
import { DOCK_AREA_NAME } from "./dock-trucks";
import { StudioPreview } from "./studio-preview";
import { ThumbnailStage, type CharacterRegion } from "./thumbnail-stage";
import { findDecorItem } from "../layout/decor-catalog";

/** A ação que o botão de proximidade oferece agora (spec 0120, RF-5), na ordem de prioridade. */
export type StationInteraction =
  | { kind: "colleague"; id: string; name: string }
  | { kind: "lead"; id: string; name: string }
  | { kind: "lockedDoor"; room: RoomLayout }
  | { kind: "room"; room: RoomLayout };

/** Veículo ou posto da Produção, como o painel e o destaque o identificam. */
export type ProductionTarget = { type: "car"; cardId: string } | { type: "post"; roomKey: string; columnId: string };

export type StationEngineEvent =
  | { type: "ready" }
  | { type: "roomChange"; room: RoomLayout | null }
  | { type: "interactionChange"; interaction: StationInteraction | null }
  | { type: "lockedDoor"; room: RoomLayout }
  /** A prévia do modo Decorar mudou de lugar, de giro ou de validade (spec 0118, RF-10). `null` = sem prévia. */
  | { type: "decorPlacement"; state: DecorPlacementState | null }
  /** Clique (ou "Soltar aqui") com a prévia num lugar válido: a interface grava. */
  | { type: "decorConfirm"; state: DecorPlacementState }
  /** Clique num item colocado, com o modo Decorar aberto (RF-11). */
  | { type: "decorPick"; id: string }
  /** Itens que não couberam no modelo de estação atual (RF-15). */
  | { type: "decorHidden"; ids: string[] }
  /** Clique num veículo ou num posto da Produção: a interface abre o painel dele (spec 0131, RF-42 e RF-43). */
  | { type: "carPick"; cardId: string }
  /** Modo mover (seção 13): a cópia transparente foi solta num ponto; a interface decide o que gravar. */
  | {
      type: "moveDrop";
      target: ProductionTarget;
      x: number;
      z: number;
      roomKey: string | null;
      room: RoomLayout | null;
      stationColumnId: string | null;
      currentRoomKey: string | null;
      isOnStation: boolean;
    }
  /** `isDrag`: segurando e arrastando o veículo (solta ao largar o botão); senão, o clique solta. */
  | { type: "moveStart"; target: ProductionTarget; isDrag: boolean }
  | { type: "moveEnd" }
  /** Soltou em cima de um móvel, de outro veículo ou de um posto: não muda nada. */
  | { type: "moveBlocked" }
  | { type: "postPick"; roomKey: string; columnId: string }
  /** Clique num endereço do galpão da sala NERP (spec 0134). */
  | { type: "nerpCellPick"; shelfId: string }
  | { type: "dockTruckPick"; loadId: string }
  | { type: "error"; message: string };

export interface StationEngineOptions {
  templateKey: string;
  roomNames: Readonly<Record<string, string>>;
  look: AvatarLook;
  /** Apps da matriz que a pessoa pode ver, vindos do servidor: decidem as portas trancadas (spec 0120, RF-2). */
  appAccess: Readonly<Record<string, boolean>>;
  /** Fileiras do editor de salas (spec 0131); `null` = estação de modelo. */
  rooms: StationRooms | null;
  /** Funis e workspaces da pessoa: trancam as salas de chat por número e as de Produção (spec 0131, RF-6 e RF-17). */
  roomAccess: { trackingIds: readonly string[]; workspaceIds: readonly string[] };
  onEvent: (event: StationEngineEvent) => void;
}

/** Colega na estação, para os painéis. `isRestricted`: está numa sala trancada para quem olha (RF-8). */
export interface ColleagueInfo {
  id: string;
  name: string;
  room: RoomLayout | null;
  isRestricted: boolean;
}

export type StationMode = "play" | "map";

/** Etiqueta de sala para a interface desenhar por cima do canvas, em pixels CSS. */
export interface RoomLabel {
  key: string;
  name: string;
  module: string;
  color: string;
  isLocked: boolean;
  x: number;
  y: number;
}

/** Nome de um colega por cima do personagem dele, em pixels CSS. */
export interface RemoteLabel {
  id: string;
  name: string;
  x: number;
  y: number;
}

export type { CounterAttendantInput, CounterLabel } from "./chat-counter-layer";
export type { ChatRoomInput, QueueLabel, QueueLeadInput, ServingLabel, ServingLeadInput } from "./chat-room-scene";
export type { CarLabel, LiftLabel, ProductionRoomInput } from "./production-floor";

/** Posição do próprio personagem, para a presença enviar aos colegas. */
export interface PlayerState {
  x: number;
  z: number;
  facing: number;
  isWalking: boolean;
}

export class WebGLUnavailableError extends Error {
  constructor() {
    super("WebGL indisponível neste navegador");
  }
}

/** Meio lado do quadrado de uma pessoa: com o raio do personagem, ninguém entra em ninguém. */
const PERSON_HALF_SIZE = 0.22;
const NO_OBSTACLES: readonly Obstacle[] = [];

/** Galpão da sala NERP: o que veio do WMS, o que está aceso e o link do galpão no NERP (para o QR das etiquetas). */
interface NerpWarehouseInput {
  roomKey: string;
  snapshot: GalpaoV1;
  view: NerpWarehouseView;
  qrBaseUrl: string | null;
  /** Avatar de quem está com tarefa em andamento (mesmo id de usuário no WMS e no Órbita). */
  operatorLooks: Readonly<Record<string, AvatarLook | null>>;
}
/** Perto da partida ou da chegada do veículo, nada bloqueia: é o posto dele ou a vaga em que ele encosta. */
const VEHICLE_END_CLEARANCE = 1.2;
const CAMERA_OFFSET = new THREE.Vector3(12, 60, 44);
const CAMERA_DISTANCE = CAMERA_OFFSET.length();
const DEFAULT_CAMERA_YAW = Math.atan2(CAMERA_OFFSET.x, CAMERA_OFFSET.z);
const DEFAULT_CAMERA_PITCH = Math.asin(CAMERA_OFFSET.y / CAMERA_DISTANCE);
/** Mais baixo que isso a câmera entra nas paredes; mais alto vira planta vista de cima. */
const MIN_CAMERA_PITCH = THREE.MathUtils.degToRad(25);
const MAX_CAMERA_PITCH = THREE.MathUtils.degToRad(85);
/** Quanto a vista gira por pixel arrastado no modo "Girar em 3D". */
const ORBIT_RADIANS_PER_PX = 0.008;
/** Abaixo disso o gesto ainda é clique, não arraste. */
const DRAG_THRESHOLD_PX = 6;
const WALK_SPEED = 7.5;
/** Vista de cima, 1ª pessoa (`avatar`, nos olhos) ou 3ª pessoa (`behind`, atrás do avatar). */
export type StationViewMode = "top" | "avatar" | "behind";
/** Giro do avatar com ←/→ na visão do avatar, em radianos por segundo. */
const AVATAR_TURN_SPEED = 2.4;
/** Na visão do avatar, só os nomes de perto: os de longe estariam em outra sala, aparecendo através da parede. */
const AVATAR_LABEL_RANGE_M = 14;
const OFF_SCREEN = { x: -10_000, y: -10_000 };
const MOVE_KEYS: Record<string, [number, number]> = {
  w: [0, 1], arrowup: [0, 1],
  s: [0, -1], arrowdown: [0, -1],
  d: [1, 0], arrowright: [1, 0],
  a: [-1, 0], arrowleft: [-1, 0],
};
/** Quanto o zoom muda por pixel de rolagem: a pinça manda deltas bem menores que a roda. */
const WHEEL_ZOOM_PER_PX = 0.0015;
const PINCH_ZOOM_PER_PX = 0.012;
const MIN_ZOOM = 0.6;
/** Perto o bastante para ler a carga de um palete no galpão da sala NERP. */
const MAX_ZOOM = 6;
const TALK_DISTANCE = 2.3;
const BUMP_NOTICE_MS = 2_200;
const LOCK_COLOR = 0xff4f6d;
/** Uma nuvem de poeira a cada tanto de caminhada; um "Z" a cada tanto de ausência. */
const DUST_EVERY_SECONDS = 0.16;
const ZZZ_EVERY_SECONDS = 1.1;

const EMPTY_CHAT_INPUT: ChatRoomInput = { waiting: [], overflow: 0, serving: [], attendants: [] };

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  // Painéis e listas abertas (editor de salas, seleção) usam o teclado: as teclas não andam com o personagem.
  (target.isContentEditable || target.closest("input, select, textarea, [role=dialog], [role=listbox], [role=menu]") !== null);

function drawSky(canvas: HTMLCanvasElement, width: number, height: number) {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#120a2e";
  context.fillRect(0, 0, width, height);
  ([
    [0.15, 0.35, 0.55, 0.45, "rgba(75,29,143,0.75)"],
    [0.85, 0.75, 0.5, 0.45, "rgba(27,63,143,0.7)"],
    [0.7, 0.1, 0.35, 0.3, "rgba(212,61,240,0.2)"],
  ] as const).forEach(([centerX, centerY, radiusX, radiusY, color]) => {
    context.save();
    context.translate(centerX * width, centerY * height);
    context.scale(radiusX * width, radiusY * height);
    const nebula = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    nebula.addColorStop(0, color);
    nebula.addColorStop(0.7, "rgba(0,0,0,0)");
    context.fillStyle = nebula;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  });
  for (let i = 0; i < 240; i++) {
    context.fillStyle = Math.random() < 0.2 ? "#9ff3ff" : Math.random() < 0.2 ? "#f3a6ff" : "#ffffff";
    context.globalAlpha = 0.3 + Math.random() * 0.6;
    const size = Math.random() < 0.08 ? 2.2 : 1;
    context.fillRect(Math.random() * width, Math.random() * height, size, size);
  }
  context.globalAlpha = 1;
}

/** Colega da mesma empresa na estação. A posição recebida vira alvo e o personagem anda até ela (RF-7). */
interface RemoteAvatar {
  name: string;
  lookKey: string;
  rig: CharacterRig;
  position: THREE.Vector3;
  target: THREE.Vector3;
  facing: number;
  targetFacing: number;
  isWalking: boolean;
  hasPosition: boolean;
  /** O portal de chegada já abriu: antes disso o personagem fica escondido (RF-9). */
  hasArrived: boolean;
  room: RoomLayout | null;
  /** Está com a estação em outra aba: ganha o "Zzz". */
  isAway: boolean;
  dustTimer: number;
  zzzTimer: number;
}

interface Player {
  rig: CharacterRig;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  facing: number;
  isWalking: boolean;
  /** Pontos que o personagem ainda vai percorrer sozinho (clique no mapa). */
  route: THREE.Vector3[];
}

export class StationEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
  /** Visão do avatar (spec 0141): a câmera nos olhos. O mapa usa sempre a vista de cima. */
  private readonly firstPerson = new FirstPersonView();
  private viewMode: StationViewMode = "top";
  private readonly finish: FinishPipeline;
  private readonly environmentTarget: THREE.WebGLRenderTarget;
  private readonly environment: THREE.Texture;
  private readonly sun: THREE.DirectionalLight;
  private readonly skyCanvas = document.createElement("canvas");
  private readonly skyTexture: THREE.CanvasTexture;
  private readonly materials: StationMaterials;
  private readonly sharedMaterials: Set<THREE.Material>;
  private readonly library = new ModelLibrary();
  private readonly resizeObserver: ResizeObserver;
  private readonly keys = new Set<string>();
  private readonly joystick = new THREE.Vector2();
  /** Onde a câmera fica em relação ao foco; muda quando a pessoa gira a vista em 3D. */
  private readonly cameraOffset = CAMERA_OFFSET.clone();
  private cameraYaw = DEFAULT_CAMERA_YAW;
  private cameraPitch = DEFAULT_CAMERA_PITCH;
  /** Ligado pelo botão "Girar em 3D": arrastar gira a câmera em vez de deslizar a vista. */
  private isOrbitMode = false;
  private readonly screenUp = new THREE.Vector3(-CAMERA_OFFSET.x, 0, -CAMERA_OFFSET.z).normalize();
  private readonly screenRight = new THREE.Vector3(-this.screenUp.z, 0, this.screenUp.x);
  private readonly cameraFocus = new THREE.Vector3();
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly timer = new THREE.Timer();

  private layout: StationLayout;
  private built: BuiltStation | null = null;
  private characters: CharacterFactory | null = null;
  private player: Player | null = null;
  private currentRoom: RoomLayout | null | undefined = undefined;
  private viewWidth = 0;
  private viewHeight = 0;
  private visibleHeight = 9;
  private mode: StationMode = "play";
  private isPaused = false;
  private readonly labelPoint = new THREE.Vector3();
  private readonly remotes = new Map<string, RemoteAvatar>();
  private readonly portals: PortalEffects;
  private readonly particles: ParticleEffects;
  /** Criado na primeira miniatura pedida (modo Decorar ou estúdio). */
  private thumbnails: ThumbnailStage | null = null;
  private playerDustTimer = 0;
  /** Colegas que já saíram, esperando o portal abrir para sumir. */
  private readonly leavingRigs = new Set<CharacterRig>();
  private readonly lockMaterial = glowMaterial({ color: LOCK_COLOR });
  /** Tremor da porta trancada, por chave de sala: vai de 1 a 0 depois do esbarrão (RF-3). */
  private readonly doorShake = new Map<string, number>();
  private lastBumpAt = 0;
  private interactionKey: string | null = null;
  private readonly decor: DecorLayer;
  /** Uma cena por sala de NasaChat (spec 0131, RF-7), pela chave da sala; a entrada fica guardada para remontar a estação. */
  private readonly chatScenes = new Map<string, ChatRoomScene>();
  private chatInputs: ReadonlyMap<string, ChatRoomInput> = new Map();
  /** A primeira leitura de cada coisa aparece direto no lugar, sem desfile pela entrada (RF-40, RF-41). */
  private hasChatInputs = false;
  private selection: ProductionTarget | null = null;
  /** Modo mover: o objeto que está sendo levado e a cópia transparente que segue o mouse. */
  /** `isDrag`: veio de segurar e arrastar o veículo; soltar o botão solta a cópia (sem clique a mais). */
  private moving: { target: ProductionTarget; ghost: THREE.Object3D; materials: THREE.Material[]; isDrag: boolean; footprint: Footprint | null } | null = null;
  /** Veículo sob o botão apertado: arrastar além do limite começa a movê-lo, em vez de mexer a câmera. */
  private pressedCar: ProductionTarget | null = null;
  /** Editor da planta do galpão (spec 0138): o rascunho é da interface, aqui só o desenho e o arraste. */
  private areaEditor: { layer: AreaEditorLayer; state: AreaEditorState } | null = null;
  private areaDrag: AreaDrag | null = null;
  private selectionRadius = 2;
  private readonly selectionRing = (() => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 10, 64), new THREE.MeshBasicMaterial({ color: 0x3de0f0, transparent: true, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    return ring;
  })();
  /** Tipo e cor escolhidos no painel do veículo, por cartão (D-8). */
  private vehicleOverrides: Readonly<Record<string, VehicleOverride>> = {};
  private hasProductionInputs = false;
  /** Uma cena por sala de Produção (spec 0131, seção 11), pela chave da sala. */
  /** Todas as salas de Produção juntas: o veículo anda de uma sala para outra (spec 0131). Criado só se houver uma. */
  private productionFloor: ProductionFloor | null = null;
  private nerpWarehouse: NerpWarehouseLayer | null = null;
  private dockTrucks: DockTrucksLayer | null = null;
  /** Operadores dos equipamentos e estoquistas dos postos de separação (spec 0134). */
  private readonly warehouseCrew: WarehouseCrew;
  private readonly taskOperators: TaskOperatorsLayer;
  private nerpWarehouseInput: NerpWarehouseInput | null = null;
  private productionInputs: ReadonlyMap<string, ProductionRoomInput> = new Map();
  /** Car Kit: criado só quando a estação tem sala de Produção, e baixado uma vez. */
  private vehicleLibrary: VehicleLibrary | null = null;
  /** Quem não senta no balcão porque está andando na estação: eu e os colegas ao vivo (RF-8). */
  private selfUserId = "";
  private decorItems: readonly PlacedDecor[] = [];
  private isDecorMode = false;
  /** Toque: a prévia segue o centro da tela, e a pessoa solta pelo botão (RF-12). */
  private isDecorFollowingCenter = false;
  private lastDecorStateKey = "";
  private readonly raycaster = new THREE.Raycaster();
  /** Paredes altas e teto das salas, só nas vistas do avatar. */
  private interiorShell!: InteriorShell;
  /** 3ª pessoa: a câmera chega para perto do avatar quando uma parede ficaria entre os dois. */
  private readonly cameraRay = new THREE.Raycaster();
  private readonly cameraHead = new THREE.Vector3();
  private readonly cameraDirection = new THREE.Vector3();
  /** O que montou a estação, para remontar quando as docas do WMS mudam. */
  private stationInput: { templateKey: string; roomNames: Readonly<Record<string, string>>; rooms: StationRooms | null };
  /** Docas da sala NERP vindas das áreas "Doca" do WMS, pela chave da sala. */
  private warehouseDocks: Record<string, WarehouseDocks> = {};
  private warehouseDocksKey = "";
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_TOP);
  private readonly pointer = new THREE.Vector2();
  private pointerDownAt: { x: number; y: number } | null = null;
  /** Clicar e segurar arrasta a vista; andar ou trocar de modo devolve a câmera ao personagem. */
  private readonly cameraPan = new THREE.Vector3();
  private panFrom: { x: number; y: number } | null = null;
  private isPanning = false;
  private collisionCache: { fixed: readonly Obstacle[]; decor: readonly Obstacle[]; warehouse: readonly Obstacle[]; all: Obstacle[] } | null = null;
  private frameId = 0;
  private elapsed = 0;
  private isDisposed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly options: StationEngineOptions,
  ) {
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      throw new WebGLUnavailableError();
    }
    if (!this.renderer.capabilities.isWebGL2) {
      this.renderer.dispose();
      throw new WebGLUnavailableError();
    }
    // Densidade limitada a 2: acima disso o brilho custa o triplo sem diferença visível (CB-11).
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Sem curva de cinema: ela desbota as cores saturadas do estilo. A luz é calibrada para o branco não estourar.
    this.renderer.toneMapping = THREE.LinearToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    host.appendChild(this.renderer.domElement);

    this.environmentTarget = createEnvironmentTarget(this.renderer);
    this.environment = this.environmentTarget.texture;
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = DEFAULT_ENV_INTENSITY;
    this.skyTexture = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTexture.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = this.skyTexture;

    // Desde a r155 a luz usa unidades físicas: as intensidades do protótipo (r147) são multiplicadas por π.
    this.scene.add(new THREE.HemisphereLight(0xece4ff, 0x2a1b55, 0.28 * Math.PI));
    const sun = (this.sun = new THREE.DirectionalLight(0xfff6ec, 0.68 * Math.PI));
    sun.position.set(-25, 70, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 40, bottom: -40, near: 1, far: 200 });
    sun.shadow.bias = -0.0008;
    this.scene.add(sun);
    this.scene.add(this.selectionRing);

    this.materials = createStationMaterials();
    this.sharedMaterials = new Set(Object.values(this.materials).flatMap((value) => (value instanceof THREE.Material ? [value] : [])));
    this.sharedMaterials.add(this.lockMaterial);
    this.interiorShell = new InteriorShell(this.materials);
    this.scene.add(this.interiorShell.root);
    this.portals = new PortalEffects(this.scene, this.reduceMotion);
    this.particles = new ParticleEffects(this.scene, this.reduceMotion);
    this.warehouseCrew = new WarehouseCrew({ scene: this.scene, sharedMaterials: this.sharedMaterials, bindEnvironment: (root) => this.bindEnvironment(root) });
    this.taskOperators = new TaskOperatorsLayer({ scene: this.scene, sharedMaterials: this.sharedMaterials, bindEnvironment: (root) => this.bindEnvironment(root) });
    this.decor = new DecorLayer(this.scene, this.library, (root) => this.bindEnvironment(root), this.sharedMaterials, (hiddenIds) => {
      this.options.onEvent({ type: "decorHidden", ids: [...hiddenIds] });
      this.productionFloor?.refreshWaitingSpots();
      // Móvel com função mudou de lugar: atendentes e fila vão para os lugares novos (spec 0131, seção 15).
      this.chatScenes.forEach((scene, roomKey) => scene.set(this.chatInputs.get(roomKey) ?? EMPTY_CHAT_INPUT));
      this.warehouseCrew.set(this.decor.roleItems(), this.characters);
    this.applyTaskOperators();
    });
    this.stationInput = { templateKey: options.templateKey, roomNames: options.roomNames, rooms: options.rooms };
    this.layout = resolveLayout(options.templateKey, options.roomNames, options.rooms, this.warehouseDocks);
    this.vehicleOverrides = options.rooms?.vehicleOverrides ?? {};
    this.finish = new FinishPipeline(this.renderer, this.scene, this.camera);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    this.renderer.domElement.addEventListener("wheel", this.handleWheel, { passive: false });
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
  }

  async start(): Promise<void> {
    try {
      await Promise.all([this.library.loadFurniture(), this.library.loadPeople()]);
    } catch (error) {
      if (this.isDisposed) return;
      console.error("[orbita-station] falha ao carregar os modelos 3D", error);
      this.options.onEvent({ type: "error", message: "Não foi possível carregar os modelos 3D da estação." });
      return;
    }
    // Saiu da página durante o carregamento: nada é adicionado a uma cena já liberada (CB-6).
    if (this.isDisposed || !this.library.people) return;
    this.characters = new CharacterFactory(this.library.people);
    this.rebuildStation();
    this.spawnPlayer(this.options.look);
    this.rebuildChatScenes();
    void this.decor.setItems(this.decorItems);
    this.resize();
    this.timer.reset();
    this.options.onEvent({ type: "ready" });
    this.frameId = requestAnimationFrame(this.frame);
  }

  /** Remonta a estação com outro modelo ou outros nomes de sala. Quem fica fora do piso novo volta ao Terminal (RF-3). */
  setStation(templateKey: string, roomNames: Readonly<Record<string, string>>, rooms: StationRooms | null) {
    this.stationInput = { templateKey, roomNames, rooms };
    this.layout = resolveLayout(templateKey, roomNames, rooms, this.warehouseDocks);
    this.vehicleOverrides = rooms?.vehicleOverrides ?? {};
    if (!this.characters) return;
    this.rebuildStation();
    // A sala do chat pode ter mudado de lugar ou sumido: a fila é remontada do zero, sem portal.
    this.rebuildChatScenes();
    if (!this.player || !this.built) return;
    this.player.route = [];
    const { x, z } = this.player.position;
    const isStillOnFloor = isWalkable(this.layout, x, z, this.isRoomOpen) && !hitsObstacle(this.playerObstacles(), x, z, PLAYER_RADIUS);
    if (!isStillOnFloor) {
      const spawn = spawnPoint(this.layout);
      this.player.position.set(spawn.x, 0, spawn.z);
      this.cameraFocus.copy(this.player.position);
    }
    this.currentRoom = undefined;
  }

  setLook(look: AvatarLook) {
    if (!this.characters || !this.player) return;
    const { position, facing } = this.player;
    disposeObject(this.player.rig.root, this.sharedMaterials);
    this.player.rig = this.characters.build(look);
    this.bindEnvironment(this.player.rig.root);
    this.player.rig.root.position.copy(position);
    this.player.rig.root.rotation.y = facing;
    this.scene.add(this.player.rig.root);
  }

  setMode(mode: StationMode) {
    this.mode = mode;
    this.applyInteriorShell();
    this.cameraPan.set(0, 0, 0);
  }

  /** O estúdio cobre a estação: pausar evita desenhar a cena inteira por baixo dele à toa. */
  setPaused(isPaused: boolean) {
    this.isPaused = isPaused;
  }

  /** Sala trancada: o personagem para no corredor, em frente à porta (RF-4). */
  walkToRoom(roomKey: string) {
    const room = this.layout.rooms.find((candidate) => candidate.key === roomKey);
    if (!room || !this.player || !this.built) return;
    const doorRoute = planRouteToRoom(this.layout, this.player.position, room, !this.isRoomOpen(room));
    const target = doorRoute[doorRoute.length - 1];
    // O destino continua o da porta (dentro da sala, ou no corredor se ela está trancada); o caminho desvia dos móveis.
    const path = findPath(this.layout, this.playerObstacles(), this.player.position, target, this.isRoomOpen) ?? doorRoute;
    this.player.route = path.map(toFloorPoint);
  }

  /** Anda até o ponto do piso sob o clique, desviando dos móveis. Sala trancada: para no lugar livre mais perto. */
  private walkToScreenPoint(event: PointerEvent) {
    if (!this.player || !this.built) return;
    const ndc = this.toNdc(event);
    const point = this.floorPointAt(ndc.x, ndc.y);
    if (!point) return;
    const path = findPath(this.layout, this.playerObstacles(), this.player.position, point, this.isRoomOpen);
    if (path) this.player.route = path.map(toFloorPoint);
  }

  /** Anda até perto de um colega, desviando dos móveis. Colega em sala trancada não é alcançável (RF-8). */
  walkToColleague(id: string) {
    const remote = this.remotes.get(id);
    if (!remote?.hasPosition || !this.player || !this.built || (remote.room && !this.isRoomOpen(remote.room))) return;
    const from = this.player.position;
    const path = findPath(this.layout, this.playerObstacles(), from, remote.position, this.isRoomOpen);
    if (!path) return;
    // Para um pouco antes, em vez de entrar no colega.
    this.player.route = stopShortOf(from, path, 1.2).map(toFloorPoint);
  }

  /**
   * Fila, balcão e guichês de cada sala de NasaChat (specs 0121, 0130 e 0131), pela chave da sala. `selfUserId`: quem
   * olha não senta no balcão, anda com o próprio personagem; o mesmo vale para os colegas ao vivo (spec 0130, RF-8).
   */
  setChatRooms(inputs: ReadonlyMap<string, ChatRoomInput>, selfUserId: string) {
    this.chatInputs = inputs;
    this.selfUserId = selfUserId;
    const appearInPlace = !this.hasChatInputs;
    this.hasChatInputs = true;
    this.chatScenes.forEach((scene, roomKey) => scene.set(inputs.get(roomKey) ?? EMPTY_CHAT_INPUT, appearInPlace));
  }

  /** Workspaces das salas de Produção, pela chave da sala: colunas, cartões e quem trabalha em cada elevador. */
  setProductionRooms(inputs: ReadonlyMap<string, ProductionRoomInput>) {
    this.productionInputs = inputs;
    const appearInPlace = !this.hasProductionInputs;
    this.hasProductionInputs = true;
    this.productionFloor?.setInputs(inputs, appearInPlace);
  }

  /** Liga o modo mover: uma cópia transparente do objeto segue o mouse; o clique solta e o Esc cancela. */
  startMove(target: ProductionTarget, isDrag = false) {
    this.cancelMove();
    const object = this.productionFloor?.objectOf(target);
    if (!object) return;
    const ghost = object.clone(true);
    const materials: THREE.Material[] = [];
    ghost.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const list: THREE.Material[] = Array.isArray(child.material) ? child.material : [child.material];
      const copies = list.map((material) => {
        const copy = material.clone();
        copy.transparent = true;
        copy.opacity = 0.45;
        copy.depthWrite = false;
        materials.push(copy);
        return copy;
      });
      child.material = Array.isArray(child.material) ? copies : copies[0];
    });
    ghost.quaternion.copy(object.getWorldQuaternion(new THREE.Quaternion()));
    const position = object.getWorldPosition(new THREE.Vector3());
    ghost.position.set(position.x, position.y, position.z);
    this.scene.add(ghost);
    this.moving = { target, ghost, materials, isDrag, footprint: measureFootprint(object) };
    this.renderer.domElement.style.cursor = "crosshair";
    this.options.onEvent({ type: "moveStart", target, isDrag });
  }

  cancelMove() {
    if (!this.moving) return;
    this.scene.remove(this.moving.ghost);
    this.moving.materials.forEach((material) => material.dispose());
    this.moving = null;
    this.renderer.domElement.style.cursor = "";
    this.options.onEvent({ type: "moveEnd" });
  }

  isMoving(): boolean {
    return this.moving !== null;
  }

  /** Anel do objeto escolhido: acompanha o objeto (o veículo pode estar andando) e pulsa. */
  private updateSelectionRing() {
    const object = this.selection ? this.productionFloor?.objectOf(this.selection) : null;
    if (!object || !object.visible) {
      this.selectionRing.visible = false;
      return;
    }
    const position = object.getWorldPosition(new THREE.Vector3());
    const pulse = this.reduceMotion ? 0.5 : (Math.sin(this.elapsed * 4) + 1) / 2;
    this.selectionRing.visible = true;
    this.selectionRing.position.set(position.x, 0.32, position.z);
    this.selectionRing.scale.setScalar(this.selectionRadius * (1 + pulse * 0.12));
    const material = this.selectionRing.material as THREE.MeshBasicMaterial;
    material.opacity = 0.45 + pulse * 0.55;
    material.color.setHSL(0.52, 1, 0.55 + pulse * 0.2);
  }

  /** Cópia-fonte do objeto escolhido para a prévia 3D do painel (seção 13). `null`: o objeto não está na cena. */
  previewSource(target: ProductionTarget): THREE.Object3D | null {
    return this.productionFloor?.objectOf(target) ?? null;
  }

  /** Objeto escolhido no painel: ganha um anel de luz pulsando em volta, que acompanha o objeto. `null` tira. */
  setSelection(target: ProductionTarget | null) {
    this.selection = target;
    if (!target) {
      this.selectionRing.visible = false;
      return;
    }
    const object = this.productionFloor?.objectOf(target);
    if (!object) return;
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
    this.selectionRadius = Math.max(size.x, size.z) * 0.6 + 0.4;
  }

  /**
   * Tamanho das etiquetas da Produção conforme o zoom: 1 na vista normal do personagem, menor quando a câmera se afasta
   * (mapa ou roda do mouse), para não cobrir os veículos.
   */
  labelScale(): number {
    const metersOnScreen = this.visibleHeight / this.camera.zoom;
    return THREE.MathUtils.clamp(this.playHeight() / metersOnScreen, 0.35, 1);
  }

  carLabels(): CarLabel[] {
    if (this.viewWidth === 0) return [];
    return this.productionFloor?.carLabels() ?? [];
  }

  liftLabels(): LiftLabel[] {
    if (this.viewWidth === 0) return [];
    return this.productionFloor?.liftLabels() ?? [];
  }

  queueLabels(): QueueLabel[] {
    if (this.viewWidth === 0) return [];
    return [...this.chatScenes.values()].flatMap((scene) => scene.queueLabels(this.isRoomOpen(scene.room)));
  }

  counterLabels(): CounterLabel[] {
    if (this.viewWidth === 0) return [];
    return [...this.chatScenes.values()].flatMap((scene) => scene.counterLabels());
  }

  servingLabels(): ServingLabel[] {
    if (this.viewWidth === 0) return [];
    return [...this.chatScenes.values()].flatMap((scene) => scene.servingLabels());
  }

  roomsOfKind(kind: RoomLayout["kind"]): RoomLayout[] {
    return this.layout.rooms.filter((room) => room.kind === kind);
  }

  firstRoomOfKind(kind: RoomLayout["kind"]): RoomLayout | null {
    return this.layout.rooms.find((room) => room.kind === kind) ?? null;
  }

  /** Itens de decoração vindos do servidor (spec 0118). */
  setDecorItems(items: readonly PlacedDecor[]) {
    this.decorItems = items;
    // Antes de os modelos da estação carregarem, a textura compartilhada ainda não existe: espera o `start`.
    if (this.characters) void this.decor.setItems(items);
  }

  /** Liga, atualiza ou desliga o editor da planta do galpão. Sem galpão desenhado, não liga. */
  setAreaEditor(state: AreaEditorState | null) {
    const frame = this.nerpWarehouse?.planFrame ?? null;
    if (!state || !frame) {
      this.areaEditor?.layer.dispose();
      this.areaEditor = null;
      this.areaDrag = null;
      this.nerpWarehouse?.setAreasHidden(false);
      return;
    }
    this.areaEditor ??= { layer: new AreaEditorLayer(frame.root, frame.widthM, frame.lengthM), state };
    this.areaEditor.state = state;
    this.areaEditor.layer.render(state.areas, state.selectedKey);
    this.nerpWarehouse?.setAreasHidden(true);
  }

  /** Ponto do piso sob o ponteiro em metros da planta do galpão. */
  private planPointAt(event: PointerEvent) {
    const ndc = this.toNdc(event);
    const point = this.floorPointAt(ndc.x, ndc.y);
    return point && this.nerpWarehouse ? this.nerpWarehouse.planPointOf(point) : null;
  }

  setDecorMode(isOn: boolean, isFollowingCenter: boolean) {
    this.isDecorMode = isOn;
    this.isDecorFollowingCenter = isFollowingCenter;
    if (!isOn) this.cancelDecorPlacement();
  }

  /** Começa a prévia de um item novo ou de um item colocado (`movingId`), perto do personagem. */
  async startDecorPlacement(itemKey: string, movingId: string | null = null) {
    const at = this.player ? { x: this.player.position.x, z: this.player.position.z + 2 } : { x: 0, z: 0 };
    await this.decor.startPlacement(itemKey, movingId, at);
    this.emitDecorState(this.decor.previewState());
  }

  rotateDecorPlacement() {
    this.emitDecorState(this.decor.rotatePreview());
  }

  cancelDecorPlacement() {
    if (!this.decor.hasPreview()) return;
    this.decor.cancelPlacement();
    this.emitDecorState(null);
  }

  /** "Soltar aqui": só confirma num lugar válido. A gravação é da interface, que encerra a prévia ao terminar. */
  confirmDecorPlacement() {
    const state = this.decor.previewState();
    if (state && !state.problem) this.options.onEvent({ type: "decorConfirm", state });
  }

  colleagues(): ColleagueInfo[] {
    return [...this.remotes.entries()]
      .filter(([, remote]) => remote.hasPosition)
      .map(([id, remote]) => ({ id, name: remote.name, room: remote.room, isRestricted: !!remote.room && !this.isRoomOpen(remote.room) }));
  }

  isRoomOpenForMe(roomKey: string): boolean {
    const room = this.layout.rooms.find((candidate) => candidate.key === roomKey);
    return !room || this.isRoomOpen(room);
  }

  /** Aceno do próprio personagem e, se houver, do colega com quem ele fala (RF-7). */
  wave(colleagueId?: string) {
    this.player?.rig.wave();
    if (colleagueId) this.remoteWave(colleagueId);
  }

  remoteWave(id: string) {
    const remote = this.remotes.get(id);
    if (remote?.hasPosition) remote.rig.wave();
  }

  /** Emote do próprio personagem: o aceno é o braço; os outros são clipes do pacote. */
  playEmote(key: EmoteKey) {
    if (!this.player) return;
    playEmoteOn(this.player.rig, key);
  }

  /** Brilho de quem ganhou pontos (spec 0143): o próprio personagem e, pelo LiveKit, o de um colega. */
  playSparkle() {
    if (this.player) this.particles.sparkle(this.player.position.x, this.player.position.z);
  }

  remoteSparkle(id: string) {
    const remote = this.remotes.get(id);
    if (remote?.hasPosition) this.particles.sparkle(remote.position.x, remote.position.z);
  }

  remoteEmote(id: string, key: EmoteKey) {
    const remote = this.remotes.get(id);
    if (remote?.hasPosition) playEmoteOn(remote.rig, key);
  }

  setRemoteAway(id: string, isAway: boolean) {
    const remote = this.remotes.get(id);
    if (remote) remote.isAway = isAway;
  }

  getPlayerState(): PlayerState | null {
    if (!this.player) return null;
    const { position, facing, isWalking } = this.player;
    return { x: position.x, z: position.z, facing, isWalking };
  }

  /** Cria o colega, ou troca o visual dele. Ele só aparece depois da primeira posição. */
  upsertRemote(id: string, name: string, look: AvatarLook) {
    if (!this.characters) return;
    const lookKey = JSON.stringify(look);
    const existing = this.remotes.get(id);
    if (existing) {
      existing.name = name;
      if (existing.lookKey === lookKey) return;
      disposeObject(existing.rig.root, this.sharedMaterials);
      existing.rig = this.buildRemoteRig(look, existing.position, existing.facing, existing.hasPosition);
      existing.lookKey = lookKey;
      return;
    }
    const position = new THREE.Vector3();
    this.remotes.set(id, {
      name,
      lookKey,
      rig: this.buildRemoteRig(look, position, 0, false),
      position,
      target: new THREE.Vector3(),
      facing: 0,
      targetFacing: 0,
      isWalking: false,
      hasPosition: false,
      hasArrived: false,
      room: null,
      isAway: false,
      dustTimer: 0,
      zzzTimer: 0,
    });
  }

  setRemoteState(id: string, state: PlayerState) {
    const remote = this.remotes.get(id);
    if (!remote) return;
    remote.target.set(state.x, 0, state.z);
    remote.targetFacing = state.facing;
    remote.isWalking = state.isWalking;
    // Primeira posição (ou um salto grande, como a volta ao Terminal): aparece no lugar, sem atravessar a estação.
    const isFirstPosition = !remote.hasPosition;
    if (isFirstPosition || remote.position.distanceTo(remote.target) > 8) {
      remote.position.copy(remote.target);
      remote.facing = state.facing;
      remote.hasPosition = true;
      remote.room = roomAt(this.layout, remote.position.x, remote.position.z);
    }
    // Chega pelo portal: aparece quando o cilindro termina de subir (RF-9). Sem Portal, entra a pé pela porta.
    if (isFirstPosition && !hasArrivalPortal(this.layout)) {
      remote.hasArrived = true;
    } else if (isFirstPosition) {
      this.portals.open(remote.position.x, remote.position.z, {
        onOpen: () => {
          remote.hasArrived = true;
        },
      });
    }
  }

  hasRemote(id: string): boolean {
    return this.remotes.has(id);
  }

  /** Sai pelo portal: o personagem some no clarão e só então é liberado (RF-9). */
  removeRemote(id: string) {
    const remote = this.remotes.get(id);
    if (!remote) return;
    this.remotes.delete(id);
    if (!remote.rig.root.visible || this.isDisposed) {
      disposeObject(remote.rig.root, this.sharedMaterials);
      return;
    }
    this.leavingRigs.add(remote.rig);
    this.portals.open(remote.position.x, remote.position.z, {
      onOpen: () => {
        this.leavingRigs.delete(remote.rig);
        disposeObject(remote.rig.root, this.sharedMaterials);
      },
    });
  }

  private toScreen(x: number, y: number, z: number) {
    // Visão do avatar: rótulo atrás de quem olha ou longe (em outra sala, através da parede) fica fora da tela.
    if (this.isAvatarView && this.firstPerson.camera.position.distanceTo(this.labelPoint.set(x, y, z)) > AVATAR_LABEL_RANGE_M) return OFF_SCREEN;
    this.labelPoint.set(x, y, z).project(this.renderCamera);
    if (this.labelPoint.z > 1) return OFF_SCREEN;
    return { x: ((this.labelPoint.x + 1) / 2) * this.viewWidth, y: ((1 - this.labelPoint.y) / 2) * this.viewHeight };
  }

  /** As salas de chat e de Produção podem ter mudado de lugar, de tamanho ou sumido: são remontadas do zero, sem portal. */
  private rebuildChatScenes() {
    this.chatScenes.forEach((scene) => scene.dispose());
    this.chatScenes.clear();
    if (!this.characters) return;
    const productionRooms = this.layout.rooms.filter((room) => room.kind === "production");
    if (productionRooms.length && !this.productionFloor) {
      this.vehicleLibrary ??= new VehicleLibrary();
      this.productionFloor = new ProductionFloor(this.characters, this.vehicleLibrary, {
        scene: this.scene,
        sharedMaterials: this.sharedMaterials,
        bindEnvironment: (root) => this.bindEnvironment(root),
        toScreen: (x, y, z) => this.toScreen(x, y, z),
        isRoomOpen: (room) => this.isRoomOpen(room),
        findVehicleRoute: (from, to, roomKeys, cardId) => findVehiclePath(this.layout, this.vehicleObstacles(from, to, cardId), from, to, roomKeys),
        vehicleOverride: (cardId) => this.vehicleOverrides[cardId] ?? null,
        vehicleGate: (near) => {
          const gate = nearestGate(this.layout, near, "vehicles");
          return gate ? gateInside(gate) : null;
        },
        isPersonNear: (x, z, radius) => this.peopleObstacles(true).some((person) => Math.hypot(person.x - x, person.z - z) < radius),
        isAreaDecorated: (area) =>
          this.decor.obstacles.some((item) => Math.abs(item.x - area.x) < item.halfWidth + area.halfWidth && Math.abs(item.z - area.z) < item.halfDepth + area.halfDepth),
      });
    }
    this.productionFloor?.setRooms(productionRooms);
    this.productionFloor?.setInputs(this.productionInputs);
    this.applyNerpWarehouse();
    this.warehouseCrew.set(this.decor.roleItems(), this.characters);
      this.applyTaskOperators();
    this.layout.rooms
      .filter((room) => room.kind === "chat")
      .forEach((room) => {
        const scene = new ChatRoomScene(room, this.characters!, {
          scene: this.scene,
          sharedMaterials: this.sharedMaterials,
          bindEnvironment: (root) => this.bindEnvironment(root),
          toScreen: (x, y, z) => this.toScreen(x, y, z),
          openPortal: (x, z, onOpen) => this.portals.open(x, z, { onOpen }),
          retire: (rig, onGone) => {
            this.leavingRigs.add(rig);
            onGone(() => {
              this.leavingRigs.delete(rig);
              disposeObject(rig.root, this.sharedMaterials);
            });
          },
          peopleGate: (near) => {
            const gate = nearestGate(this.layout, near, "people");
            return gate ? gateInside(gate) : null;
          },
          walkRoute: (from, to) => findPath(this.layout, this.collisionObstacles(), from, to, () => true),
          spots: () => this.chatSpotsFor(room),
        });
        scene.set(this.chatInputs.get(room.key) ?? EMPTY_CHAT_INPUT, true);
        this.chatScenes.set(room.key, scene);
      });
  }

  private updateChatRooms(delta: number) {
    const walkingUserIds = new Set([this.selfUserId, ...this.remotes.keys()]);
    this.chatScenes.forEach((scene) => scene.update(delta, this.isRoomOpen(scene.room), walkingUserIds));
    this.productionFloor?.update(delta);
    this.nerpWarehouse?.update(delta, this.reduceMotion);
    this.warehouseCrew.update(delta);
    this.taskOperators.update(delta);
    this.dockTrucks?.update(delta);
    this.updateSelectionRing();
  }

  remoteLabels(): RemoteLabel[] {
    if (this.viewWidth === 0) return [];
    const labels: RemoteLabel[] = [];
    this.remotes.forEach((remote, id) => {
      if (!remote.rig.root.visible) return;
      if (this.isAvatarView && this.firstPerson.camera.position.distanceTo(remote.position) > AVATAR_LABEL_RANGE_M) return;
      this.labelPoint.set(remote.position.x, 2.35, remote.position.z).project(this.renderCamera);
      // Atrás de quem olha (visão do avatar), a projeção cai no lado oposto da tela: sem rótulo.
      if (this.labelPoint.z > 1) return;
      labels.push({
        id,
        name: remote.name,
        x: ((this.labelPoint.x + 1) / 2) * this.viewWidth,
        y: ((1 - this.labelPoint.y) / 2) * this.viewHeight,
      });
    });
    return labels;
  }

  roomLabels(): RoomLabel[] {
    if (this.viewWidth === 0) return [];
    return this.layout.rooms.map((room) => {
      this.labelPoint.set(room.cx, 2.6, room.cz).project(this.renderCamera);
      return {
        key: room.key,
        name: room.name,
        module: room.module,
        color: ROOM_KINDS[room.kind].color,
        isLocked: !this.isRoomOpen(room),
        x: ((this.labelPoint.x + 1) / 2) * this.viewWidth,
        y: ((1 - this.labelPoint.y) / 2) * this.viewHeight,
      };
    });
  }

  /** Miniatura de um item da decoração (spec 0118). `null` se o modelo não carregar. */
  async decorThumbnail(itemKey: string): Promise<string | null> {
    const item = findDecorItem(itemKey);
    if (!item || this.isDisposed) return null;
    const cacheKey = `decor:${itemKey}`;
    const cached = this.thumbnails?.cached(cacheKey);
    if (cached) return cached;
    await this.library.loadDecor([item]);
    if (this.isDisposed) return null;
    const model = this.library.cloneDecor(itemKey);
    if (!model) return null;
    model.scale.setScalar(item.scale);
    this.thumbnails ??= new ThumbnailStage();
    const image = this.thumbnails.photographObject(cacheKey, model);
    disposeObject(model, this.sharedMaterials);
    return image;
  }

  /** Miniatura do personagem com um visual, enquadrada na parte do corpo que a opção do estúdio muda. */
  characterThumbnail(look: AvatarLook, region: CharacterRegion): string | null {
    if (!this.characters || this.isDisposed) return null;
    const cacheKey = `look:${region}:${JSON.stringify(look)}`;
    const cached = this.thumbnails?.cached(cacheKey);
    if (cached) return cached;
    const rig = this.characters.build(look);
    rig.update(0, false);
    this.thumbnails ??= new ThumbnailStage();
    const image = this.thumbnails.photographCharacter(cacheKey, rig.root, region);
    disposeObject(rig.root, this.sharedMaterials);
    return image;
  }

  /** Prévia do estúdio num canvas próprio. Devolve `null` antes de os modelos carregarem. */
  openStudio(host: HTMLElement, look: AvatarLook): StudioPreview | null {
    if (!this.characters) return null;
    return new StudioPreview(host, this.characters, look);
  }

  /** Câmera que desenha e que o clique usa: a do avatar, fora do mapa; senão a de cima. */
  private get renderCamera(): THREE.Camera {
    return this.viewMode !== "top" && this.mode !== "map" && this.player ? this.firstPerson.camera : this.camera;
  }

  /** Câmera presa ao avatar (1ª ou 3ª pessoa): as setas andam e giram com ele. */
  get isAvatarView() {
    return this.viewMode !== "top" && this.mode !== "map";
  }

  /** Docas da sala NERP no lugar das áreas "Doca" da planta do WMS: mudou, remonta a estação. */
  private applyWarehouseDocks() {
    const input = this.nerpWarehouseInput;
    const docks: Record<string, WarehouseDocks> = {};
    if (input) {
      const { widthM, lengthM } = input.snapshot.warehouse;
      const areas = input.snapshot.areas.flatMap((area) => {
        const geometry = area.geometry as { kind?: string; x?: number; y?: number; width?: number; height?: number } | null;
        if (area.type !== "EXIT" || !DOCK_AREA_NAME.test(area.name?.trim() ?? "") || geometry?.kind !== "RECT") return [];
        return [{ areaId: area.id, name: area.name ?? "", centerX: (geometry.x ?? 0) + (geometry.width ?? 0) / 2, centerY: (geometry.y ?? 0) + (geometry.height ?? 0) / 2 }];
      });
      if (areas.length > 0) docks[input.roomKey] = { widthM, lengthM, areas };
    }
    const key = JSON.stringify(docks);
    if (key === this.warehouseDocksKey) return;
    this.warehouseDocksKey = key;
    this.warehouseDocks = docks;
    const { templateKey, roomNames, rooms } = this.stationInput;
    this.setStation(templateKey, roomNames, rooms);
  }

  private applyInteriorShell() {
    this.interiorShell.setVisible(this.isAvatarView);
  }

  /** Pé-direito da sala: o galpão usa o do NERP ou o porta-palete mais alto; as outras, o padrão. */
  private ceilingOf(room: RoomLayout): number {
    const input = this.nerpWarehouseInput;
    if (room.kind !== "nerp" || !input || input.roomKey !== room.key) return ROOM_CEILING_M;
    const tallestRackM = input.snapshot.racks.reduce((tallest, rack) => Math.max(tallest, rack.heightMm / 1000), 0);
    return warehouseCeilingM(input.snapshot.warehouse.ceilingHeightM, tallestRackM);
  }

  private rebuildInteriorShell() {
    this.interiorShell.build(this.layout, (room) => this.ceilingOf(room));
    this.bindEnvironment(this.interiorShell.root);
    this.applyInteriorShell();
  }

  /** Vista de cima ou visão do avatar (spec 0141). */
  setViewMode(viewMode: StationViewMode) {
    this.viewMode = viewMode;
    this.applyInteriorShell();
    this.cameraPan.set(0, 0, 0);
  }

  /** Joystick de toque: x para a direita e y para cima da tela, de -1 a 1. */
  setMoveInput(x: number, y: number) {
    this.joystick.set(x, y);
  }

  /** Galpão do WMS do NERP numa sala NERP (spec 0134). `null`: nenhum galpão desenhado. */
  setNerpWarehouse(input: NerpWarehouseInput | null) {
    this.nerpWarehouseInput = input;
    this.applyWarehouseDocks();
    this.applyNerpWarehouse();
    if (this.built) this.rebuildInteriorShell();
  }

  /** Busca, filtro e seleção: só repinta as caixas e etiquetas. */
  setNerpWarehouseView(view: NerpWarehouseView) {
    if (!this.nerpWarehouseInput) return;
    this.nerpWarehouseInput = { ...this.nerpWarehouseInput, view };
    this.nerpWarehouse?.applyView(this.nerpWarehouseInput.snapshot, view);
  }

  /** Leva a vista até um endereço do galpão (resultado da busca). */
  focusNerpCell(shelfId: string) {
    const point = this.nerpWarehouse?.cellWorldPosition(shelfId);
    if (!point || !this.player) return;
    this.cameraPan.set(point.x - this.player.position.x, 0, point.z - this.player.position.z);
  }

  /** Porta-paletes do galpão que passam da parede da sala NERP (sala menor que o galpão). */
  get nerpOutsideRackCount() {
    return this.nerpWarehouse?.outsideRackCount ?? 0;
  }

  private applyNerpWarehouse() {
    const input = this.nerpWarehouseInput;
    const room = input ? this.layout.rooms.find((candidate) => candidate.key === input.roomKey && candidate.kind === "nerp") : undefined;
    if (!room || !input) {
      this.nerpWarehouse?.set(null, null, { highlightShelfIds: null, selectedShelfId: null, pinnedShelfId: null });
      this.dockTrucks?.set(null, null);
      this.applyTaskOperators();
      return;
    }
    this.nerpWarehouse ??= new NerpWarehouseLayer(this.scene);
    this.nerpWarehouse.set(room, input.snapshot, input.view, input.qrBaseUrl);
    this.applyTaskOperators();
    if (input.snapshot.loads?.length || room.docks?.length || this.dockTrucks) {
      this.dockTrucks ??= new DockTrucksLayer(this.scene, { sharedMaterials: this.sharedMaterials, bindEnvironment: (root) => this.bindEnvironment(root) });
      this.dockTrucks.set(room, input.snapshot, this.characters);
    }
  }

  /** Operador real (spec 0137): quem tem tarefa em andamento fica no endereço da tarefa e some do equipamento. */
  private applyTaskOperators() {
    const input = this.nerpWarehouseInput;
    const placed = this.taskOperators.set(input?.snapshot ?? null, input ? this.nerpWarehouse : null, input?.operatorLooks ?? {}, this.characters);
    this.warehouseCrew.setHiddenUserIds(placed);
  }

  setOrbitMode(isOn: boolean) {
    this.isOrbitMode = isOn;
    this.renderer.domElement.style.cursor = isOn ? "grab" : "";
  }

  resetCameraAngle() {
    this.cameraYaw = DEFAULT_CAMERA_YAW;
    this.cameraPitch = DEFAULT_CAMERA_PITCH;
    this.applyCameraAngle();
  }

  private orbitCamera(deltaX: number, deltaY: number) {
    this.cameraYaw -= deltaX * ORBIT_RADIANS_PER_PX;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + deltaY * ORBIT_RADIANS_PER_PX, MIN_CAMERA_PITCH, MAX_CAMERA_PITCH);
    this.applyCameraAngle();
  }

  // As setas, o joystick e o arraste da vista andam "para cima da tela": acompanham a direção para onde a câmera olha.
  private applyCameraAngle() {
    const horizontal = Math.cos(this.cameraPitch) * CAMERA_DISTANCE;
    this.cameraOffset.set(Math.sin(this.cameraYaw) * horizontal, Math.sin(this.cameraPitch) * CAMERA_DISTANCE, Math.cos(this.cameraYaw) * horizontal);
    this.screenUp.set(-this.cameraOffset.x, 0, -this.cameraOffset.z).normalize();
    this.screenRight.set(-this.screenUp.z, 0, this.screenUp.x);
  }

  zoomBy(factor: number) {
    this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameId);
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.resizeObserver.disconnect();
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener("wheel", this.handleWheel);
    this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.removeEventListener("pointerup", this.handlePointerUp);
    this.decor.dispose();
    if (this.built) disposeObject(this.built.root, this.sharedMaterials);
    this.interiorShell.dispose();
    if (this.player) disposeObject(this.player.rig.root, this.sharedMaterials);
    this.remotes.forEach((remote) => disposeObject(remote.rig.root, this.sharedMaterials));
    this.remotes.clear();
    this.leavingRigs.forEach((rig) => disposeObject(rig.root, this.sharedMaterials));
    this.leavingRigs.clear();
    this.chatScenes.forEach((scene) => scene.dispose());
    this.chatScenes.clear();
    this.productionFloor?.dispose();
    this.nerpWarehouse?.dispose();
    this.dockTrucks?.dispose();
    this.areaEditor?.layer.dispose();
    this.warehouseCrew.dispose();
    this.taskOperators.dispose();
    this.vehicleLibrary?.dispose();
    this.portals.dispose();
    this.particles.dispose();
    this.thumbnails?.dispose();
    this.characters?.dispose();
    this.library.dispose();
    this.sharedMaterials.forEach((material) => material.dispose());
    this.materials.textures.forEach((texture) => texture.dispose());
    this.skyTexture.dispose();
    this.environmentTarget.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    // Devolve o contexto WebGL na hora, sem esperar o coletor de lixo (CA-6).
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private rebuildStation() {
    if (this.built) disposeObject(this.built.root, this.sharedMaterials);
    const built = buildStation(this.layout, this.materials);
    this.built = built;
    // Faixa vermelha no alto da porta das salas trancadas: dá para ver de longe, antes de esbarrar (RF-3).
    this.layout.rooms.forEach((room) => {
      if (this.isRoomOpen(room)) return;
      if (room.isOpenAir) return;
      room.doors.forEach((door) => {
        const isAlongX = door.outX === 0;
        addBox(built.root, isAlongX ? DOOR_WIDTH : 0.72, 0.18, isAlongX ? 0.72 : DOOR_WIDTH, this.lockMaterial, door.x, 2.3, door.z);
      });
    });
    this.doorShake.clear();
    this.bindEnvironment(built.root);
    this.scene.add(built.root);
    this.rebuildInteriorShell();
    this.decor.setStation(this.layout, this.isRoomOpen);
  }

  /**
   * Cadeiras de atendente e lugares da fila de uma sala de Atendimento, pelos móveis com função que estão nela (spec
   * 0131, RF-58 e RF-59). A fila usa primeiro as marcas de fila e depois as cadeiras de espera, do mais perto de uma
   * cadeira de atendente para o mais longe.
   */
  private chatSpotsFor(room: RoomLayout): ChatSpots {
    const inRoom = this.decor.roleItems().filter((item) => roomAt(this.layout, item.x, item.z)?.key === room.key);
    const yawOf = (quarterTurns: number) => (quarterTurns * Math.PI) / 2;
    const seats: AttendantSeat[] = inRoom
      .filter((item) => item.role === "attendant_seat")
      .map((item) => ({ x: item.x, z: item.z, yaw: yawOf(item.quarterTurns), userId: item.roleUserId ?? null }));
    const back = localToWorld(room, 0, -room.towardDoor * (room.depth / 2));
    const nearestSeat = (point: Point2) =>
      seats.reduce<Point2>((best, seat) => (Math.hypot(seat.x - point.x, seat.z - point.z) < Math.hypot(best.x - point.x, best.z - point.z) ? seat : best), seats[0] ?? back);
    const distance = (point: Point2) => {
      const seat = nearestSeat(point);
      return Math.hypot(seat.x - point.x, seat.z - point.z);
    };
    const placesOf = (role: "queue_spot" | "waiting_seat") =>
      inRoom
        .filter((item) => item.role === role)
        .sort((first, second) => distance(first) - distance(second))
        .map((item): QueuePlace => {
          const isSeat = role === "waiting_seat";
          const seat = nearestSeat(item);
          return { x: item.x, z: item.z, yaw: isSeat ? yawOf(item.quarterTurns) : Math.atan2(seat.x - item.x, seat.z - item.z), isSeat };
        });
    return { seats, queue: [...placesOf("queue_spot"), ...placesOf("waiting_seat")] };
  }

  private collisionObstacles(): Obstacle[] {
    const fixed = this.built?.obstacles ?? [];
    const decor = this.decor.obstacles;
    const warehouse = this.nerpWarehouse?.obstacles ?? NO_OBSTACLES;
    const cache = this.collisionCache;
    if (cache && cache.fixed === fixed && cache.decor === decor && cache.warehouse === warehouse) return cache.all;
    const all = [...fixed, ...decor, ...warehouse];
    this.collisionCache = { fixed, decor, warehouse, all };
    return all;
  }

  /**
   * O que um veículo contorna: móveis, decoração, postos e os outros veículos parados. O posto de onde ele sai e o de
   * destino não contam (ele sobe e desce deles), nem o que está colado no ponto de partida ou de chegada.
   */
  private vehicleObstacles(from: Point2, to: Point2, cardId: string): Obstacle[] {
    const production = this.productionFloor?.solidObstacles({ type: "car", cardId }) ?? [];
    return [...this.collisionObstacles(), ...production, ...this.peopleObstacles(true)].filter(
      (obstacle) => !hitsObstacle([obstacle], from.x, from.z, VEHICLE_END_CLEARANCE) && !hitsObstacle([obstacle], to.x, to.z, VEHICLE_END_CLEARANCE),
    );
  }

  /** O que o personagem não atravessa no caminho: móveis, decoração, postos e veículos parados. */
  private playerObstacles(): Obstacle[] {
    const production = this.productionFloor?.solidObstacles();
    return production?.length ? [...this.collisionObstacles(), ...production] : this.collisionObstacles();
  }

  /**
   * Obstáculos de um passo do personagem: os do caminho mais as pessoas (que andam, por isso ficam fora do caminho).
   * O que já está encostado nele não conta: um veículo que estacionou em cima ou alguém que chegou junto não o prendem.
   */
  private stepObstacles(position: THREE.Vector3): Obstacle[] {
    return [...this.playerObstacles(), ...this.peopleObstacles(false)].filter((obstacle) => !hitsObstacle([obstacle], position.x, position.z, PLAYER_RADIUS));
  }

  /** Quem está de pé na estação. `withPlayer`: inclui o próprio personagem (para não soltar um veículo em cima dele). */
  private peopleObstacles(withPlayer: boolean): Obstacle[] {
    const halfSize = withPlayer ? PLAYER_RADIUS : PERSON_HALF_SIZE;
    return [
      ...(withPlayer && this.player ? [this.player.position] : []),
      ...[...this.remotes.values()].filter((remote) => remote.hasPosition && remote.rig.root.visible).map((remote) => remote.position),
      ...[...this.chatScenes.values()].flatMap((scene) => scene.peoplePositions()),
      ...(this.productionFloor?.workerPositions() ?? []),
    ].map((person) => ({ x: person.x, z: person.z, halfWidth: halfSize, halfDepth: halfSize }));
  }

  /** O objeto arrastado, solto neste ponto, ficaria dentro de um móvel, de outro veículo, de um posto ou de alguém. */
  private isMoveBlocked(x: number, z: number): boolean {
    if (!this.moving?.footprint || !this.productionFloor) return false;
    const footprint = footprintObstacles({ ...this.moving.footprint, x, z });
    return obstaclesOverlap(footprint, [...this.collisionObstacles(), ...this.productionFloor.solidObstacles(this.moving.target), ...this.peopleObstacles(true)]);
  }

  private emitDecorState(state: DecorPlacementState | null) {
    const key = state ? `${state.itemKey}:${state.x}:${state.z}:${state.quarterTurns}:${state.problem}` : "";
    if (key === this.lastDecorStateKey) return;
    this.lastDecorStateKey = key;
    this.options.onEvent({ type: "decorPlacement", state });
  }

  /** Ponto do piso sob um ponto da tela (coordenadas normalizadas de -1 a 1). */
  private floorPointAt(ndcX: number, ndcY: number): THREE.Vector3 | null {
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, this.renderCamera);
    return this.raycaster.ray.intersectPlane(this.floorPlane, new THREE.Vector3());
  }

  private toNdc(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: -((event.clientY - rect.top) / rect.height) * 2 + 1 };
  }

  private readonly handlePointerDown = (event: PointerEvent) => {
    this.pointerDownAt = { x: event.clientX, y: event.clientY };
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.pressedCar = null;
    if (this.areaEditor) {
      const point = this.planPointAt(event);
      const hit = point ? this.areaEditor.layer.hit(point.x, point.y, this.areaEditor.state.selectedKey) : null;
      const area = hit ? this.areaEditor.state.areas.find((candidate) => candidate.key === hit.key) : null;
      if (hit && point && area) {
        this.areaDrag = { ...hit, from: point, start: area.rect };
        this.areaEditor.state.onSelect(hit.key);
        this.renderer.domElement.setPointerCapture(event.pointerId);
        return;
      }
    }
    if (!this.moving && !this.isDecorMode && !this.isOrbitMode) {
      const ndc = this.toNdc(event);
      this.pointer.set(ndc.x, ndc.y);
      this.raycaster.setFromCamera(this.pointer, this.renderCamera);
      const picked = this.productionFloor?.pick(this.raycaster);
      if (picked?.type === "car") {
        this.pressedCar = picked;
        return;
      }
    }
    this.panFrom = { x: event.clientX, y: event.clientY };
    this.isPanning = false;
  };

  private readonly handlePointerMove = (event: PointerEvent) => {
    if (this.areaDrag && this.areaEditor) {
      const point = this.planPointAt(event);
      if (point) this.areaEditor.state.onChange(this.areaDrag.key, this.areaEditor.layer.dragTo(this.areaDrag, point.x, point.y));
      this.renderer.domElement.style.cursor = this.areaDrag.mode === "move" ? "grabbing" : "nwse-resize";
      return;
    }
    if (this.pressedCar && this.pointerDownAt) {
      const moved = Math.hypot(event.clientX - this.pointerDownAt.x, event.clientY - this.pointerDownAt.y);
      if (moved <= DRAG_THRESHOLD_PX) return;
      this.startMove(this.pressedCar, true);
      this.pressedCar = null;
      this.renderer.domElement.setPointerCapture(event.pointerId);
      this.renderer.domElement.style.cursor = "grabbing";
    }
    if (this.panFrom && this.pointerDownAt) {
      const moved = Math.hypot(event.clientX - this.pointerDownAt.x, event.clientY - this.pointerDownAt.y);
      if (!this.isPanning && moved > DRAG_THRESHOLD_PX) {
        this.isPanning = true;
        this.renderer.domElement.setPointerCapture(event.pointerId);
        this.renderer.domElement.style.cursor = "grabbing";
      }
      if (this.isPanning && this.isAvatarView && this.player) {
        this.player.facing += FirstPersonView.turnOf(event.clientX - this.panFrom.x);
        this.firstPerson.lookUpDown(event.clientY - this.panFrom.y);
        this.panFrom = { x: event.clientX, y: event.clientY };
        return;
      }
      if (this.isPanning && this.isOrbitMode) {
        this.orbitCamera(event.clientX - this.panFrom.x, event.clientY - this.panFrom.y);
        this.panFrom = { x: event.clientX, y: event.clientY };
        return;
      }
      if (this.isPanning) {
        const unitsPerPixel = this.visibleHeight / Math.max(this.viewHeight, 1) / this.camera.zoom;
        this.cameraPan
          .addScaledVector(this.screenRight, -(event.clientX - this.panFrom.x) * unitsPerPixel)
          .addScaledVector(this.screenUp, (event.clientY - this.panFrom.y) * unitsPerPixel * (CAMERA_DISTANCE / this.cameraOffset.y));
        // Sem limite a vista se perderia no espaço: no máximo até as pontas da estação.
        const { minX, maxX, minZ, maxZ } = this.layout.bounds;
        this.cameraPan.clampLength(0, (this.layout.mode === "rows" ? this.layout.hallLength / 2 : Math.max(maxX - minX, maxZ - minZ) / 2) + 4);
        this.panFrom = { x: event.clientX, y: event.clientY };
        return;
      }
    }
    if (this.moving && !this.isPanning) {
      const ndc = this.toNdc(event);
      const point = this.floorPointAt(ndc.x, ndc.y);
      if (!point) return;
      this.moving.ghost.position.set(point.x, this.moving.ghost.position.y, point.z);
      // Em cima de outro objeto, o cursor avisa que ali não solta (num posto, o veículo sobe nele: pode).
      const station = this.productionFloor?.dropInfo(this.moving.target, point.x, point.z).stationColumnId;
      const isBlocked = !station && this.isMoveBlocked(point.x, point.z);
      this.renderer.domElement.style.cursor = isBlocked ? "not-allowed" : this.moving.isDrag ? "grabbing" : "crosshair";
      return;
    }
    if (this.isOrbitMode && !this.moving && event.pointerType === "mouse" && !this.pointerDownAt) this.renderer.domElement.style.cursor = "grab";
    else if (!this.isDecorMode && !this.moving && event.pointerType === "mouse" && !this.pointerDownAt) this.updateHoverCursor(event);
    if (!this.decor.hasPreview() || this.isDecorFollowingCenter || event.pointerType === "touch") return;
    const ndc = this.toNdc(event);
    const point = this.floorPointAt(ndc.x, ndc.y);
    if (point) this.emitDecorState(this.decor.movePreview(point.x, point.z));
  };

  // Clique, não arraste: com a prévia, solta; sem ela, no modo Decorar, escolhe o item clicado.
  private readonly handlePointerUp = (event: PointerEvent) => {
    const down = this.pointerDownAt;
    this.pointerDownAt = null;
    this.panFrom = null;
    this.pressedCar = null;
    if (this.areaDrag) {
      this.areaDrag = null;
      this.renderer.domElement.style.cursor = "";
      if (this.renderer.domElement.hasPointerCapture(event.pointerId)) this.renderer.domElement.releasePointerCapture(event.pointerId);
      return;
    }
    if (this.moving?.isDrag) {
      if (this.renderer.domElement.hasPointerCapture(event.pointerId)) this.renderer.domElement.releasePointerCapture(event.pointerId);
      return this.dropMoving(event, true);
    }
    if (this.isPanning) {
      this.isPanning = false;
      this.renderer.domElement.style.cursor = "";
      if (this.renderer.domElement.hasPointerCapture(event.pointerId)) this.renderer.domElement.releasePointerCapture(event.pointerId);
      return;
    }
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG_THRESHOLD_PX) return;
    // Fora do modo Decorar, o clique no piso leva o personagem até lá; no Decorar, o clique continua sendo dos itens.
    if (this.moving) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      return this.dropMoving(event, false);
    }
    if (this.areaEditor) {
      // No editor, clique no vazio só tira a seleção: o personagem não anda.
      this.areaEditor.state.onSelect(null);
      return;
    }
    if (!this.isDecorMode) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      // Clique num veículo ou num posto abre o painel dele, em vez de andar até lá.
      const ndc = this.toNdc(event);
      this.pointer.set(ndc.x, ndc.y);
      this.raycaster.setFromCamera(this.pointer, this.renderCamera);
      const picked = this.productionFloor?.pick(this.raycaster);
      if (picked?.type === "car") return this.options.onEvent({ type: "carPick", cardId: picked.cardId });
      const loadId = this.dockTrucks?.pick(this.raycaster);
      if (loadId) return this.options.onEvent({ type: "dockTruckPick", loadId });
      const shelfId = this.nerpWarehouse?.pick(this.raycaster);
      if (shelfId) return this.options.onEvent({ type: "nerpCellPick", shelfId });
      if (picked?.type === "post") return this.options.onEvent({ type: "postPick", roomKey: picked.roomKey, columnId: picked.columnId });
      this.walkToScreenPoint(event);
      return;
    }
    if (this.decor.hasPreview()) {
      if (!this.isDecorFollowingCenter && event.pointerType !== "touch") this.confirmDecorPlacement();
      return;
    }
    const ndc = this.toNdc(event);
    this.pointer.set(ndc.x, ndc.y);
    this.raycaster.setFromCamera(this.pointer, this.renderCamera);
    const id = this.decor.pick(this.raycaster);
    if (id) this.options.onEvent({ type: "decorPick", id });
  };

  /** Mão aberta sobre um veículo: dá para segurar e arrastar. */
  private updateHoverCursor(event: PointerEvent) {
    const ndc = this.toNdc(event);
    this.pointer.set(ndc.x, ndc.y);
    this.raycaster.setFromCamera(this.pointer, this.renderCamera);
    const isOverCar = this.productionFloor?.pick(this.raycaster)?.type === "car";
    this.renderer.domElement.style.cursor = isOverCar ? "grab" : "";
  }

  /**
   * Solta a cópia no ponto do mouse. Fora de uma sala de Produção: no clique, a cópia continua no mouse até um lugar
   * válido ou o Esc; no arraste, o veículo fica onde estava.
   */
  private dropMoving(event: PointerEvent, isDrag: boolean) {
    if (!this.moving) return;
    const ndc = this.toNdc(event);
    const point = this.floorPointAt(ndc.x, ndc.y);
    const { target } = this.moving;
    const info = point ? this.productionFloor?.dropInfo(target, point.x, point.z) : null;
    if (!point || !info?.roomKey) {
      if (isDrag) this.cancelMove();
      return;
    }
    if (!info.stationColumnId && this.isMoveBlocked(point.x, point.z)) {
      if (isDrag) this.cancelMove();
      this.options.onEvent({ type: "moveBlocked" });
      return;
    }
    this.cancelMove();
    this.options.onEvent({ type: "moveDrop", target, x: point.x, z: point.z, ...info });
  }

  private readonly isRoomOpen = (room: RoomLayout) => {
    const accessApp = ROOM_KINDS[room.kind].accessApp;
    if (accessApp !== null && this.options.appAccess[accessApp] !== true) return false;
    const { trackingId, workspaceId } = room.config ?? {};
    if (room.kind === "chat" && trackingId && !this.options.roomAccess.trackingIds.includes(trackingId)) return false;
    if (room.kind === "production" && workspaceId && !this.options.roomAccess.workspaceIds.includes(workspaceId)) return false;
    return true;
  };

  private bumpLockedDoor(room: RoomLayout) {
    this.doorShake.set(room.key, 1);
    const now = performance.now();
    if (now - this.lastBumpAt < BUMP_NOTICE_MS) return;
    this.lastBumpAt = now;
    this.options.onEvent({ type: "lockedDoor", room });
  }

  private spawnPlayer(look: AvatarLook) {
    const spawn = spawnPoint(this.layout);
    const rig = this.characters!.build(look);
    this.bindEnvironment(rig.root);
    this.scene.add(rig.root);
    this.player = { rig, position: new THREE.Vector3(spawn.x, 0, spawn.z), velocity: new THREE.Vector3(), facing: 0, isWalking: false, route: [] };
    this.cameraFocus.copy(this.player.position);
  }

  // Desde a r163, com o reflexo vindo de `scene.environment`, o Three.js usa `scene.environmentIntensity` e ignora
  // o `envMapIntensity` do material. Quem pede outra intensidade (vidro, capacete, visor) recebe o mapa direto,
  // e aí o valor do próprio material volta a valer.
  private bindEnvironment(root: THREE.Object3D) {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (material instanceof THREE.MeshStandardMaterial && material.envMapIntensity !== DEFAULT_ENV_INTENSITY) material.envMap = this.environment;
      });
    });
  }

  // A câmera olha a estação na diagonal: o enquadramento sai dos cantos da estação vistos por ela,
  // não só do comprimento do corredor. Com o celular em pé, as pontas cortavam.
  private mapHeight() {
    const aspect = this.viewWidth / Math.max(this.viewHeight, 1);
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    const halfLength = (maxX - minX) / 2;
    const halfDepth = (maxZ - minZ) / 2;
    const view = new THREE.Matrix4().lookAt(this.cameraOffset, new THREE.Vector3(), THREE.Object3D.DEFAULT_UP).setPosition(this.cameraOffset).invert();
    let maxRight = 0;
    let maxUp = 0;
    const corner = new THREE.Vector3();
    [-halfLength, halfLength].forEach((x) =>
      [-halfDepth, halfDepth].forEach((z) =>
        [-2, 3].forEach((y) => {
          corner.set(x, y, z).applyMatrix4(view);
          maxRight = Math.max(maxRight, Math.abs(corner.x));
          maxUp = Math.max(maxUp, Math.abs(corner.y));
        }),
      ),
    );
    return Math.max(maxUp * 2, (maxRight * 2) / aspect) * 1.08;
  }

  private buildRemoteRig(look: AvatarLook, position: THREE.Vector3, facing: number, isVisible: boolean): CharacterRig {
    const rig = this.characters!.build(look);
    this.bindEnvironment(rig.root);
    rig.root.position.copy(position);
    rig.root.rotation.y = facing;
    rig.root.visible = isVisible;
    this.scene.add(rig.root);
    return rig;
  }

  private updateRemotes(delta: number) {
    this.leavingRigs.forEach((rig) => rig.update(delta, false));
    this.remotes.forEach((remote) => {
      if (!remote.hasPosition) return;
      remote.room = roomAt(this.layout, remote.position.x, remote.position.z);
      // Colega numa sala trancada para mim não é desenhado. É só visual: a posição dele chega igual (spec 0120, D-3).
      remote.rig.root.visible = remote.hasArrived && (!remote.room || this.isRoomOpen(remote.room));
      const distance = remote.position.distanceTo(remote.target);
      // Persegue o alvo um pouco mais rápido que a caminhada: atraso de rede não vira personagem ficando para trás.
      remote.position.lerp(remote.target, 1 - Math.exp(-delta * 10));
      remote.facing += wrapAngle(remote.targetFacing - remote.facing) * Math.min(delta * 12, 1);
      remote.rig.root.position.copy(remote.position);
      remote.rig.root.rotation.y = remote.facing;
      const isWalking = remote.isWalking || distance > 0.08;
      remote.rig.update(delta, isWalking);
      if (!remote.rig.root.visible) return;
      remote.dustTimer = isWalking ? remote.dustTimer + delta : 0;
      if (remote.dustTimer >= DUST_EVERY_SECONDS) {
        remote.dustTimer = 0;
        this.particles.puff(remote.position.x, remote.position.z);
      }
      remote.zzzTimer = remote.isAway ? remote.zzzTimer + delta : 0;
      if (remote.zzzTimer >= ZZZ_EVERY_SECONDS) {
        remote.zzzTimer = 0;
        this.particles.zzz(remote.position.x, remote.position.z);
      }
    });
  }

  private playHeight() {
    const aspect = this.viewWidth / Math.max(this.viewHeight, 1);
    return aspect < 0.8 ? (22 / aspect) * 0.55 : 17;
  }

  private applyCameraSize() {
    const aspect = this.viewWidth / Math.max(this.viewHeight, 1);
    this.camera.left = (-this.visibleHeight * aspect) / 2;
    this.camera.right = (this.visibleHeight * aspect) / 2;
    this.camera.top = this.visibleHeight / 2;
    this.camera.bottom = -this.visibleHeight / 2;
    this.camera.updateProjectionMatrix();
  }

  // Com o canvas em tamanho zero (aba oculta, painel fechado) a proporção vira 0/0 e a projeção vira NaN:
  // a tela ficava preta para sempre no protótipo. Aqui o tamanho zero só é ignorado até o canvas ganhar tamanho (CB-2).
  private resize() {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (width === 0 || height === 0) return;
    this.viewWidth = width;
    this.viewHeight = height;
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.applyCameraSize();
    this.firstPerson.resize(width / height);
    drawSky(this.skyCanvas, width, height);
    this.skyTexture.needsUpdate = true;
  }

  private readonly frame = (timestamp: number) => {
    this.frameId = requestAnimationFrame(this.frame);
    this.timer.update(timestamp);
    const delta = Math.min(this.timer.getDelta(), 0.05);
    this.elapsed += delta;
    if (this.viewWidth === 0 || this.isPaused) return;
    this.updatePlayer(delta);
    if (this.isDecorFollowingCenter && this.decor.hasPreview()) {
      const point = this.floorPointAt(0, 0);
      if (point) this.emitDecorState(this.decor.movePreview(point.x, point.z));
    }
    this.updateRemotes(delta);
    this.updateChatRooms(delta);
    this.updateRoom();
    this.updateInteraction();
    this.animateWorld(delta);
    this.portals.update(delta, this.elapsed);
    this.particles.update(delta);
    this.updateCamera(delta);
    this.finish.setCamera(this.renderCamera);
    this.finish.render();
  };

  private updatePlayer(delta: number) {
    const player = this.player;
    if (!player || !this.built) return;
    const direction = new THREE.Vector3();
    const isAvatarView = this.isAvatarView;
    if (isAvatarView) {
      // Visão do avatar: ↑/↓ andam na direção para onde ele olha; ←/→ giram (spec 0141, RF-4).
      let forward = this.joystick.y;
      let turn = this.joystick.x;
      this.keys.forEach((key) => {
        const [right, up] = MOVE_KEYS[key];
        forward += up;
        turn += right;
      });
      player.facing -= THREE.MathUtils.clamp(turn, -1, 1) * AVATAR_TURN_SPEED * delta;
      direction.set(Math.sin(player.facing), 0, Math.cos(player.facing)).multiplyScalar(THREE.MathUtils.clamp(forward, -1, 1));
      // Só girar não cancela a caminhada pelo clique; andar com a seta, sim.
      if (Math.abs(forward) < 0.1 && player.route.length) direction.set(0, 0, 0);
    } else {
      this.keys.forEach((key) => {
        const [right, up] = MOVE_KEYS[key];
        direction.addScaledVector(this.screenRight, right).addScaledVector(this.screenUp, up);
      });
      direction.addScaledVector(this.screenRight, this.joystick.x).addScaledVector(this.screenUp, this.joystick.y);
    }
    const isSteering = direction.lengthSq() > 0.01;
    if (isSteering) {
      // Mexer no teclado ou no joystick cancela a caminhada automática.
      player.route = [];
    } else if (player.route.length) {
      direction.copy(player.route[0]).sub(player.position).setY(0);
      if (direction.length() < 0.3) {
        player.route.shift();
        direction.set(0, 0, 0);
      }
    }
    if (direction.lengthSq() > 1) direction.normalize();
    player.velocity.lerp(direction.multiplyScalar(WALK_SPEED), 1 - Math.exp(-delta * 14));
    if (player.velocity.lengthSq() > 0.05) {
      const before = player.position.clone();
      const next = moveWithCollision(this.layout, this.stepObstacles(player.position), player.position, player.velocity.x * delta, player.velocity.z * delta, this.isRoomOpen);
      player.position.set(next.x, 0, next.z);
      if (next.lockedRoom) this.bumpLockedDoor(next.lockedRoom);
      // Na visão do avatar com as setas, quem vira é ←/→: andar de ré não pode dar meia-volta.
      if (!(isAvatarView && isSteering)) player.facing += wrapAngle(Math.atan2(player.velocity.x, player.velocity.z) - player.facing) * Math.min(delta * 14, 1);
      const moved = before.distanceTo(player.position);
      player.isWalking = moved > 0.01;
      // Preso num móvel a caminho do ponto: desiste dele e segue para o próximo.
      if (player.route.length && moved < 0.002) player.route.shift();
    } else {
      player.isWalking = false;
    }
    player.rig.root.position.copy(player.position);
    player.rig.root.rotation.y = player.facing;
    // O próprio corpo some só na 1ª pessoa; na 3ª ele é o que se vê.
    player.rig.root.visible = !(isAvatarView && this.viewMode === "avatar");
    player.rig.update(delta, player.isWalking);
    this.playerDustTimer = player.isWalking ? this.playerDustTimer + delta : 0;
    if (this.playerDustTimer >= DUST_EVERY_SECONDS) {
      this.playerDustTimer = 0;
      this.particles.puff(player.position.x, player.position.z);
    }
  }

  private updateRoom() {
    if (!this.player || !this.built) return;
    const room = roomAt(this.layout, this.player.position.x, this.player.position.z);
    if (room?.key === this.currentRoom?.key && this.currentRoom !== undefined) return;
    const isFirst = this.currentRoom === undefined;
    this.currentRoom = room;
    if (room && !isFirst) {
      const visual = this.built.rooms.find((candidate) => candidate.layout.key === room.key);
      if (visual) visual.enterGlow = 1;
    }
    this.options.onEvent({ type: "roomChange", room });
  }

  // Uma ação por vez, na ordem da spec: colega perto, porta trancada à frente, a sala em que está (RF-5).
  private updateInteraction() {
    const player = this.player;
    let next: StationInteraction | null = null;
    if (player && this.mode === "play" && !this.isDecorMode) {
      let nearestDistance = TALK_DISTANCE;
      this.remotes.forEach((remote, id) => {
        if (!remote.rig.root.visible) return;
        const distance = remote.position.distanceTo(player.position);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          next = { kind: "colleague", id, name: remote.name };
        }
      });
      if (!next) {
        this.chatScenes.forEach((scene) => {
          const lead = scene.nearestLead(player.position, nearestDistance);
          if (!lead) return;
          nearestDistance = lead.distance;
          next = { kind: "lead", id: lead.id, name: lead.name };
        });
      }
      if (!next) {
        const lockedRoom = lockedDoorNear(this.layout, player.position.x, player.position.z, this.isRoomOpen);
        if (lockedRoom) next = { kind: "lockedDoor", room: lockedRoom };
        else if (this.currentRoom) next = { kind: "room", room: this.currentRoom };
      }
    }
    const interaction = next as StationInteraction | null;
    const key = interaction ? `${interaction.kind}:${interaction.kind === "colleague" || interaction.kind === "lead" ? `${interaction.id}:${interaction.name}` : `${interaction.room.key}:${interaction.room.name}`}` : null;
    if (key === this.interactionKey) return;
    this.interactionKey = key;
    this.options.onEvent({ type: "interactionChange", interaction });
  }

  private animateWorld(delta: number) {
    if (!this.built) return;
    if (!this.reduceMotion) this.decor.animate(delta, this.elapsed);
    const playerPosition = this.player?.position;
    this.built.rooms.forEach((visual) => {
      const { layout } = visual;
      // Porta trancada para mim fica fechada, mesmo com um colega passando por ela.
      const isOpenForMe = this.isRoomOpen(layout);
      const isNearDoorPoint = (point: THREE.Vector3) => layout.doors.some((door) => Math.hypot(point.x - door.x, point.z - door.z) < 2.8);
      let isNearDoor = isOpenForMe && !!playerPosition && isNearDoorPoint(playerPosition);
      this.remotes.forEach((remote) => {
        if (isOpenForMe && remote.hasPosition && isNearDoorPoint(remote.position)) isNearDoor = true;
      });
      visual.doorOpen += ((isNearDoor ? 1 : 0) - visual.doorOpen) * Math.min(delta * 8, 1);
      const shake = this.doorShake.get(layout.key) ?? 0;
      if (shake > 0) this.doorShake.set(layout.key, Math.max(0, shake - delta * 2.5));
      const shakeOffset = this.reduceMotion ? 0 : Math.sin(this.elapsed * 60) * 0.06 * shake;
      visual.doorPanels.forEach((panel) => {
        panel.position.x = panel.userData.closedX + panel.userData.side * visual.doorOpen * (DOOR_WIDTH / 2 + 0.05) + shakeOffset;
      });
      if (visual.enterGlow > 0) {
        visual.enterGlow = Math.max(0, visual.enterGlow - delta * 1.5);
        visual.floorMaterial.emissive.set(ROOM_KINDS[layout.kind].color);
        visual.floorMaterial.emissiveIntensity = visual.enterGlow * 0.35;
      }
    });
  }

  /** 3ª pessoa: se uma parede ou o teto ficaria entre a cabeça do avatar e a câmera, a câmera chega para a frente dela. */
  private keepCameraInside() {
    if (!this.player || !this.built) return;
    const camera = this.firstPerson.camera;
    this.cameraHead.set(this.player.position.x, 1.6, this.player.position.z);
    this.cameraDirection.subVectors(camera.position, this.cameraHead);
    const distance = this.cameraDirection.length();
    if (distance < 0.01) return;
    this.cameraDirection.divideScalar(distance);
    this.cameraRay.set(this.cameraHead, this.cameraDirection);
    this.cameraRay.far = distance;
    const blockers = [this.built.root, this.interiorShell.root, ...(this.nerpWarehouse?.cameraBlockers ?? [])];
    const hit = this.cameraRay.intersectObjects(blockers, true).find((candidate) => candidate.object.visible);
    if (hit) camera.position.copy(this.cameraHead).addScaledVector(this.cameraDirection, Math.max(0.3, hit.distance - 0.25));
  }

  private updateCamera(delta: number) {
    if (!this.player) return;
    if (this.isAvatarView) this.firstPerson.update(this.player.position, this.player.facing, this.viewMode === "behind");
    if (this.isAvatarView && this.viewMode === "behind") this.keepCameraInside();
    const isMap = this.mode === "map";
    // Andando, a câmera volta aos poucos para o personagem; parado, fica onde o arraste deixou.
    if (!isMap && this.player.isWalking) this.cameraPan.multiplyScalar(Math.exp(-delta * 4));
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    const target = (isMap ? new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2) : this.player.position.clone().addScaledVector(this.player.velocity, 0.25).setY(0)).add(this.cameraPan);
    this.cameraFocus.lerp(target, 1 - Math.exp(-delta * (isMap ? 3 : 5)));
    this.visibleHeight += ((isMap ? this.mapHeight() : this.playHeight()) - this.visibleHeight) * (1 - Math.exp(-delta * 3));
    this.applyCameraSize();
    this.camera.position.copy(this.cameraFocus).add(this.cameraOffset);
    this.camera.lookAt(this.cameraFocus);
  }

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (isTypingTarget(event.target)) return;
    if (event.key === "Escape" && this.moving) {
      event.preventDefault();
      this.cancelMove();
      return;
    }
    const key = event.key.toLowerCase();
    if (!(key in MOVE_KEYS)) return;
    event.preventDefault();
    this.keys.add(key);
  };

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.key.toLowerCase());
  };

  private readonly handleBlur = () => {
    this.keys.clear();
    this.joystick.set(0, 0);
  };

  // Aba escondida: o navegador quase para o loop de quadros. O personagem para na hora, para os colegas não verem
  // alguém "andando parado" até a pessoa voltar (a presença manda a parada no próximo envio).
  private readonly handleVisibilityChange = () => {
    if (!document.hidden || !this.player) return;
    this.handleBlur();
    this.player.route = [];
    this.player.velocity.set(0, 0, 0);
    this.player.isWalking = false;
  };

  private readonly handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    this.zoomByWheel(event);
  };

  /**
   * Roda do mouse e pinça do trackpad. No Mac a pinça chega como roda com Ctrl e passos pequenos: o zoom acompanha o
   * tamanho do gesto, em vez de pular um degrau fixo a cada evento.
   */
  zoomByWheel(event: WheelEvent) {
    const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
    const speed = event.ctrlKey ? PINCH_ZOOM_PER_PX : WHEEL_ZOOM_PER_PX;
    this.zoomBy(THREE.MathUtils.clamp(Math.exp(-pixels * speed), 0.8, 1.25));
  }
}

function toFloorPoint(point: { x: number; z: number }) {
  return new THREE.Vector3(point.x, 0, point.z);
}

function playEmoteOn(rig: CharacterRig, key: EmoteKey) {
  const clip = emoteClip(key);
  if (clip) rig.playOnce(clip);
  else rig.wave();
}
