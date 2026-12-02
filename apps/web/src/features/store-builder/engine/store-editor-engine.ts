// Editor 3D da loja (specs/loja-3d-montar-loja.md, D-11 a D-13): a loja de cima ou em perspectiva, com os móveis reais.
// Clicou num móvel: seleciona e mostra as alças — arrastar o móvel move no chão (de 10 em 10 cm), a bola nas pontas
// estica de módulo em módulo (gôndola e geladeira) e o anel na frente gira (de 15 em 15 graus; com Shift, livre).
// O motor só mostra e devolve as mudanças: quem guarda o rascunho é a tela.
// Vista "andar": o avatar da Loja 3D caminha pelo rascunho (joystick, setas ou WASD; arrastar a tela olha em volta),
// em 3ª pessoa ou pelos olhos dele, e tocar num móvel abre as prateleiras.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  CharacterFactory,
  type CharacterRig,
} from "@/features/station/engine/character";
import {
  BEHIND_PRESETS,
  FirstPersonView,
} from "@/features/station/engine/first-person";
import { ModelLibrary } from "@/features/station/engine/model-library";
import type { AvatarLook } from "@/features/station/lib/avatar-look";
import { personModelOf } from "@/features/station/lib/people-models";
import {
  disposeFacade,
  facadeTopOf,
  placeFacade,
} from "@/features/store-3d/engine/store-facade";
import {
  type Point,
  StoreWalkMap,
} from "@/features/store-3d/engine/store-walk";
import { MODEL_BY_KEY } from "../domain/catalogo-moveis";
import { createsOverlap, overlapPairs, rotateAround } from "../domain/colisao";
import { PIECES } from "../domain/pecas";
import { type DraftPiece, slotGridOf } from "../domain/rascunho";
import {
  addRecessPanels,
  openOperatorRecess,
  scaleRecess,
  updateRecessPlanes,
} from "./checkout-recess";
import { buildPieceObject, placeholderOf, shapeKeyOf } from "./editor-models";
import { createSlotHighlight, createWalkMarker } from "./walk-markers";
import {
  disposeSlotMaterials,
  type ShelfBox,
  shelfLevelsOf,
  SlotProductLayer,
  type SlotProductInfo,
} from "./editor-slot-products";

export type EditorView = "3d" | "planta" | "andar";
/** Na vista "andar": atrás do avatar (longe, por cima do ombro ou de cima) ou pelos olhos dele. */
export type WalkCamera = "behind" | "close" | "high" | "avatar";
/** Lado de um móvel com produtos que o avatar parou de frente (a câmera enquadra as prateleiras). */
export interface ShelfFocus {
  draftId: string;
  side: "front" | "back";
}

interface PieceFace extends ShelfFocus {
  center: THREE.Vector3;
  yaw: number;
  width: number;
  height: number;
}
export type PiecePatch = Partial<
  Pick<DraftPiece, "centerX" | "centerY" | "rotation" | "lengthM">
>;

export interface EditorCallbacks {
  onSelect: (draftId: string | null) => void;
  /** Mudança vinda das alças; `isFinal` no soltar o mouse (é aí que vale para o rascunho). */
  onChange: (draftId: string, patch: PiecePatch, isFinal: boolean) => void;
  /** A câmera ou um móvel mexeu: a barra flutuante reposiciona. */
  onFrame: () => void;
  /** Shift+clique mudou os outros móveis escolhidos (além do principal). */
  onExtraSelection?: (draftIds: string[]) => void;
  /** Vários móveis arrastados ou girados juntos (seleção múltipla ou grupo): onde cada um ficou. */
  onChangeMany?: (
    changes: {
      draftId: string;
      centerX: number;
      centerY: number;
      rotation: number;
    }[],
  ) => void;
  /** Clique (sem arrastar) num móvel: abre o móvel em foco. */
  onActivate?: (draftId: string, slot?: SlotRef) => void;
  /** Andando, o avatar parou de frente para um móvel com produtos (ou saiu dele: `null`). */
  onShelfFocus?: (focus: ShelfFocus | null) => void;
}

/** Tira os produtos e as etiquetas do móvel e libera o que é só deles (o móvel refeito ou apagado). */
function disposeSlotLayer(object: THREE.Object3D) {
  const layer = object.getObjectByName("slot-products");
  if (!layer) return;
  disposeSlotMaterials(layer);
  layer.removeFromParent();
}

/** O espaço do produto atingido pelo clique (o produto guarda o dele no grupo que o segura). */
function slotOfHit(object: THREE.Object3D): SlotRef | null {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    const slot = node.userData.slot as SlotRef | undefined;
    if (slot) return slot;
  }
  return null;
}

const MOVE_SNAP_M = 0.1;
const ROTATE_SNAP_DEG = 15;
const WALK_SPEED_M = 2.6;
const TURN_SPEED = 2.4;
/** Parado perto de um móvel por este tempo, a câmera enquadra a face dele (como na Loja 3D). */
const FOCUS_AFTER_SECONDS = 0.6;
const FOCUS_RANGE_M = 2.4;
/** Câmera de trás: acima disto passa por cima dos móveis (gôndola tem 2 m). */
const CAMERA_ABOVE_FURNITURE_M = 2.3;
const CAMERA_STEP_M = 0.05;
const CAMERA_RADIUS_M = 0.08;
const AVATAR_HIDE_DISTANCE_M = 0.6;
const HALF_FOV_TAN = Math.tan(THREE.MathUtils.degToRad(35));
/** Arrastar mais que isso (px) é olhar em volta, não tocar. */
const TAP_SLOP_PX = 8;
const MOVE_KEYS: Record<string, [number, number]> = {
  arrowup: [0, 1],
  w: [0, 1],
  arrowdown: [0, -1],
  s: [0, -1],
  arrowleft: [-1, 0],
  a: [-1, 0],
  arrowright: [1, 0],
  d: [1, 0],
};
const WALL_HEIGHT_M = 2.8;
const HANDLE_COLOR = "#f59e0b";
/** Contorno dos outros móveis escolhidos (Shift+clique) ou do mesmo grupo. */
const COMPANION_COLOR = "#2563eb";

type Drag =
  | { kind: "move"; draftId: string; pointerId: number; offset: THREE.Vector2 }
  | { kind: "rotate"; draftId: string; pointerId: number }
  | {
      kind: "resize";
      draftId: string;
      pointerId: number;
      end: 1 | -1;
      fixedEnd: THREE.Vector2;
      moduleM: number;
    };

/** Fachada: nome no letreiro, cores da marca e pé-direito da planta (nulo = altura padrão). */
export interface EditorFacade {
  name: string;
  themeColor: string | null;
  brandColors: string[];
  ceilingM: number | null;
}

const DEFAULT_FACADE_COLOR = "#2563eb";
/** Pé-direito e portão padrão da Loja 3D, para a fachada do editor sair igual à dela. */
const DEFAULT_CEILING_M = 4;
const FACADE_DOOR_M = 4;

interface PieceEntry {
  piece: DraftPiece;
  root: THREE.Group;
  shapeKey: string;
  /** O que está em cada espaço: mudou, redesenha só os produtos. */
  slotsKey: string;
  buildId: number;
  /** Pegada real do desenho (com pontas e prateleiras), nas coordenadas do móvel: é o que o avatar não atravessa. */
  footprint: THREE.Box3 | null;
}

/** Folga entre o avatar e o móvel, além do raio dele (braço balançando não entra na prateleira). */
const FURNITURE_MARGIN_M = 0.06;
/** Onde o avatar para na frente de um móvel clicado: distância da frente da prateleira. */
const STAND_OFF_M = 0.75;

function turnToward(current: number, target: number, maxStep: number) {
  let difference = (target - current) % (Math.PI * 2);
  if (difference > Math.PI) difference -= Math.PI * 2;
  if (difference < -Math.PI) difference += Math.PI * 2;
  return current + THREE.MathUtils.clamp(difference, -maxStep, maxStep);
}

/** Um espaço de produto: lado, prateleira (de baixo para cima) e posição na prateleira. */
export interface SlotRef {
  side: "front" | "back";
  level: number;
  position: number;
}

/** O espaço sob o mouse, com a caixa dele nas coordenadas do móvel (para o destaque verde). */
interface SlotHit extends SlotRef {
  draftId: string;
  along: number;
  width: number;
  bottom: number;
  height: number;
  minZ: number;
  maxZ: number;
}

interface WalkTarget {
  point: Point;
  /** Clicou num móvel: o avatar chega olhando para ele. */
  facing: number | null;
  draftId: string | null;
  slot: SlotHit | null;
}

const slotsKeyOf = (piece: DraftPiece) =>
  piece.slots ? JSON.stringify(piece.slots) : "";

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const snapTo = (value: number, step: number) => Math.round(value / step) * step;

export class StoreEditorEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly storeGroup = new THREE.Group();
  private facade: EditorFacade | null = null;
  private facadeGroup: THREE.Group | null = null;
  private facadeKey = "";
  private builtWallHeightM = 0;
  private readonly piecesGroup = new THREE.Group();
  private readonly handlesGroup = new THREE.Group();
  private readonly entries = new Map<string, PieceEntry>();
  private readonly resizeObserver: ResizeObserver;
  private widthM = 10;
  private heightM = 30;
  private view: EditorView = "3d";
  private selectedId: string | null = null;
  /** Outros móveis escolhidos com Shift+clique, além do principal. */
  private extraIds = new Set<string>();
  /**
   * Começo do arrasto: como estavam o móvel e os que vão junto, e os pares que já se sobrepunham (esses não travam o
   * movimento; sobreposição nova, sim).
   */
  private dragStart: {
    pieces: Map<string, DraftPiece>;
    allowed: Set<string>;
  } | null = null;
  private drag: Drag | null = null;
  private downAt: { x: number; y: number } | null = null;
  /** Espaço do produto onde o clique começou (para abrir a tela da gôndola nele, se for só um clique). */
  private downSlot: SlotRef | null = null;
  private buildSeq = 0;
  private isDisposed = false;
  private frameRequested = false;
  private flight: {
    fromPosition: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPosition: THREE.Vector3;
    toTarget: THREE.Vector3;
    startedAt: number;
  } | null = null;
  private savedView: { position: THREE.Vector3; target: THREE.Vector3 } | null =
    null;
  private readonly firstPerson = new FirstPersonView();
  private readonly slotLayer = new SlotProductLayer(() => this.requestFrame());
  private readonly library = new ModelLibrary();
  private readonly joystick = { x: 0, y: 0 };
  private readonly keys = new Set<string>();
  private characters: CharacterFactory | null = null;
  private player: {
    rig: CharacterRig;
    position: THREE.Vector3;
    facing: number;
    route: Point[];
    /** Ao chegar, vira para cá (o móvel clicado). */
    arriveFacing: number | null;
    /** Velocidade atual no caminho clicado (acelera e freia, em vez de saltar de 0 a cheia). */
    speed: number;
    /** Tempo sem avançar rumo ao ponto: preso numa quina, desiste dele. */
    stuckSeconds: number;
  } | null = null;
  /** Para onde a câmera de trás olha: segue o giro do avatar com atraso, sem tranco. */
  private cameraFacing: number | null = null;
  private readonly walkMarker = createWalkMarker();
  /** Painéis que fecham o vão do operador nos caixas (o mesmo aço escuro do balcão da Loja 3D). */
  private readonly recessPanelMaterial = new THREE.MeshStandardMaterial({
    color: "#3b4048",
    roughness: 0.5,
    metalness: 0.4,
  });
  private readonly slotHighlight = createSlotHighlight();
  private hoverSlot: SlotHit | null = null;
  /** Espaço clicado: fica destacado enquanto o avatar vai até ele e na prateleira em foco. */
  private pinnedSlot: SlotHit | null = null;
  private hoverTarget: Point | null = null;
  private destination: Point | null = null;
  private look: AvatarLook | null = null;
  private loadingLook: AvatarLook | null = null;
  private walkCamera: WalkCamera = "behind";
  private shelfFocus: PieceFace | null = null;
  private idleSeconds = 0;
  /** O foco só volta depois de o avatar andar: quem saiu dele arrastando a tela não é puxado de volta. */
  private isFocusArmed = false;
  private readonly focusPosition = new THREE.Vector3();
  private readonly focusTarget = new THREE.Vector3();
  private walkMap: StoreWalkMap | null = null;
  private pieces: readonly DraftPiece[] = [];
  private press: {
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    isDrag: boolean;
    pointerId: number;
  } | null = null;
  private lastTime = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: EditorCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // O vão do operador nos caixas é um recorte por planos.
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color("#e9edf2");
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#9aa3ae", 0.9));
    const sun = new THREE.DirectionalLight("#ffffff", 1.6);
    sun.name = "sun";
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    this.scene.add(sun, sun.target);
    this.scene.add(
      this.storeGroup,
      this.piecesGroup,
      this.handlesGroup,
      this.walkMarker,
    );

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2.15;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener("change", () => {
      this.callbacks.onFrame();
      this.requestHandleRefresh();
    });

    const element = this.renderer.domElement;
    element.addEventListener("pointerdown", this.handlePointerDown);
    element.addEventListener("pointermove", this.handlePointerMove);
    element.addEventListener("pointerup", this.handlePointerUp);
    element.addEventListener("pointercancel", this.handlePointerUp);
    element.addEventListener("pointerleave", this.handlePointerLeave);
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.renderer.setAnimationLoop((time) => {
      const delta = Math.min(0.05, (time - (this.lastTime || time)) / 1000);
      this.lastTime = time;
      this.updateRecessClips();
      if (this.view === "andar") {
        this.updatePlayer(delta);
        this.updateWalkMarker(time);
        this.updateSlotHighlight(time);
        this.renderer.render(this.scene, this.firstPerson.camera);
        return;
      }
      this.walkMarker.visible = false;
      this.slotHighlight.visible = false;
      this.stepFlight();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  /** Visual do avatar que anda pela loja (o mesmo da Loja 3D). */
  setLook(look: AvatarLook) {
    if (this.look === look) return;
    this.look = look;
    if (this.player) {
      this.scene.remove(this.player.rig.root);
      this.player = null;
    }
    if (this.view === "andar") void this.ensurePlayer();
  }

  /** Nome e foto dos produtos escolhidos nos espaços (a tela busca; o motor desenha). */
  setProducts(products: readonly SlotProductInfo[]) {
    this.slotLayer.setProducts(products);
    for (const entry of this.entries.values()) this.refreshSlotProducts(entry);
    this.requestFrame();
  }

  setWalkCamera(walkCamera: WalkCamera) {
    this.walkCamera = walkCamera;
  }

  /** Joystick da tela: y para frente, x gira. De -1 a 1. */
  setMoveInput(x: number, y: number) {
    this.joystick.x = x;
    this.joystick.y = y;
  }

  setFacade(facade: EditorFacade | null) {
    this.facade = facade;
    this.refreshFacade();
    // As paredes de fora acompanham a altura da fachada.
    this.setStore(this.widthM, this.heightM);
  }

  /** Paredes de fora da loja: até o topo da fachada; sem os dados dela, a altura padrão. */
  private wallHeightM() {
    return this.facade
      ? facadeTopOf(this.facade.ceilingM ?? DEFAULT_CEILING_M)
      : WALL_HEIGHT_M;
  }

  /** A fachada fica na parede mais perto da entrada: refaz quando a entrada, a planta ou a marca mudam. */
  private refreshFacade() {
    const entrance = this.pieces.find((piece) => piece.role === "ENTRADA");
    const key =
      this.facade && entrance
        ? JSON.stringify([
            this.facade,
            this.widthM,
            this.heightM,
            entrance.centerX,
            entrance.centerY,
          ])
        : "";
    if (key === this.facadeKey) return;
    this.facadeKey = key;
    if (this.facadeGroup) {
      this.scene.remove(this.facadeGroup);
      disposeFacade(this.facadeGroup);
      this.facadeGroup = null;
    }
    if (!this.facade || !entrance) return;
    const colors = this.facade.brandColors.filter((color) =>
      /^#[0-9a-f]{6}$/i.test(color),
    );
    const mainColor = this.facade.themeColor ?? DEFAULT_FACADE_COLOR;
    this.facadeGroup = placeFacade(
      { widthM: this.widthM, lengthM: this.heightM },
      { x: entrance.centerX, z: entrance.centerY },
      {
        doorWidthM: FACADE_DOOR_M,
        ceilingM: this.facade.ceilingM ?? DEFAULT_CEILING_M,
        name: this.facade.name,
        mainColor,
        accentColor: colors[1] ?? mainColor,
        detailColor: colors[2] ?? colors[1] ?? mainColor,
      },
    );
    this.scene.add(this.facadeGroup);
  }

  setStore(widthM: number, heightM: number) {
    const changed =
      widthM !== this.widthM ||
      heightM !== this.heightM ||
      this.storeGroup.children.length === 0 ||
      this.builtWallHeightM !== this.wallHeightM();
    this.widthM = widthM;
    this.heightM = heightM;
    this.rebuildWalkMap();
    this.refreshFacade();
    if (!changed) return;
    this.storeGroup.clear();
    const wallHeight = this.wallHeightM();
    this.builtWallHeightM = wallHeight;
    // piso de fora, piso da loja (lajota) e paredes translúcidas
    const outside = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: "#d6dbe2", roughness: 1 }),
    );
    outside.rotation.x = -Math.PI / 2;
    outside.position.set(widthM / 2, -0.01, heightM / 2);
    outside.receiveShadow = true;
    const tile = document.createElement("canvas");
    tile.width = 128;
    tile.height = 128;
    const context = tile.getContext("2d");
    if (context) {
      context.fillStyle = "#f4f1ea";
      context.fillRect(0, 0, 128, 128);
      context.strokeStyle = "#ddd6c8";
      context.lineWidth = 3;
      context.strokeRect(0, 0, 128, 128);
    }
    const tileTexture = new THREE.CanvasTexture(tile);
    tileTexture.wrapS = tileTexture.wrapT = THREE.RepeatWrapping;
    tileTexture.repeat.set(widthM / 0.6, heightM / 0.6);
    tileTexture.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(widthM, heightM),
      new THREE.MeshStandardMaterial({ map: tileTexture, roughness: 0.8 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(widthM / 2, 0, heightM / 2);
    floor.receiveShadow = true;
    floor.name = "floor";
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: "#cbd5e1",
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const edgeMaterial = new THREE.LineBasicMaterial({ color: "#64748b" });
    const walls = new THREE.Group();
    for (const [x, z, length, turn] of [
      [widthM / 2, 0, widthM, 0],
      [widthM / 2, heightM, widthM, 0],
      [0, heightM / 2, heightM, Math.PI / 2],
      [widthM, heightM / 2, heightM, Math.PI / 2],
    ] as const) {
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(length, wallHeight),
        wallMaterial,
      );
      wall.position.set(x, wallHeight / 2, z);
      wall.rotation.y = turn;
      walls.add(wall);
    }
    const outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.02, 0),
        new THREE.Vector3(widthM, 0.02, 0),
        new THREE.Vector3(widthM, 0.02, heightM),
        new THREE.Vector3(0, 0.02, heightM),
      ]),
      edgeMaterial,
    );
    // Arestas do volume da loja (topo e cantos): as paredes são translúcidas e sem elas a altura não se lê.
    const corners: [number, number][] = [
      [0, 0],
      [widthM, 0],
      [widthM, heightM],
      [0, heightM],
    ];
    const frame = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(
        corners.flatMap(([x, z], index) => {
          const [nextX, nextZ] = corners[(index + 1) % corners.length];
          return [
            new THREE.Vector3(x, 0.02, z),
            new THREE.Vector3(x, wallHeight, z),
            new THREE.Vector3(x, wallHeight, z),
            new THREE.Vector3(nextX, wallHeight, nextZ),
          ];
        }),
      ),
      edgeMaterial,
    );
    this.storeGroup.add(outside, floor, walls, outline, frame);
    const sun = this.scene.getObjectByName("sun") as THREE.DirectionalLight;
    const span = Math.max(widthM, heightM) / 2 + 4;
    sun.position.set(widthM / 2 - 8, 18, heightM / 2 + 10);
    sun.target.position.set(widthM / 2, 0, heightM / 2);
    Object.assign(sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      near: 1,
      far: 80,
    });
    sun.shadow.camera.updateProjectionMatrix();
    this.setView(this.view);
  }

  setView(view: EditorView) {
    this.view = view;
    if (view === "andar") {
      this.controls.enabled = false;
      this.handlesGroup.visible = false;
      this.flight = null;
      this.savedView = null;
      this.firstPerson.resize(this.camera.aspect);
      void this.ensurePlayer();
      this.callbacks.onFrame();
      return;
    }
    this.controls.enabled = true;
    this.handlesGroup.visible = true;
    if (this.player) this.player.rig.root.visible = false;
    const center = new THREE.Vector3(this.widthM / 2, 0, this.heightM / 2);
    // Distância para a loja inteira caber na tela, pelo lado que aperta mais (altura ou largura da tela).
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitDistance =
      Math.max(
        this.heightM / 2 / Math.tan(halfFov),
        this.widthM / 2 / (Math.tan(halfFov) * this.camera.aspect),
      ) * 1.12;
    this.controls.target.copy(center);
    if (view === "planta") {
      this.camera.position.set(center.x, fitDistance, center.z + 0.001);
      this.controls.enableRotate = false;
    } else {
      const direction = new THREE.Vector3(0.55, 0.85, 0.75).normalize();
      this.camera.position
        .copy(center)
        .addScaledVector(direction, fitDistance * 0.95);
      this.controls.enableRotate = true;
    }
    this.controls.update();
    this.callbacks.onFrame();
  }

  /** Atualiza a cena com o rascunho: só remonta o móvel cujo desenho mudou; o resto só anda ou gira. */
  setPieces(pieces: readonly DraftPiece[]) {
    this.pieces = pieces;
    this.rebuildWalkMap();
    this.refreshFacade();
    if (
      this.shelfFocus &&
      !pieces.some((piece) => piece.draftId === this.shelfFocus?.draftId)
    )
      this.setShelfFocus(null);
    const seen = new Set<string>();
    for (const piece of pieces) {
      seen.add(piece.draftId);
      const entry = this.entries.get(piece.draftId);
      const shapeKey = shapeKeyOf(piece);
      if (!entry) {
        const root = new THREE.Group();
        root.userData.draftId = piece.draftId;
        this.piecesGroup.add(root);
        const created: PieceEntry = {
          piece,
          root,
          shapeKey: "",
          slotsKey: "",
          buildId: 0,
          footprint: null,
        };
        this.entries.set(piece.draftId, created);
        this.rebuild(created, piece, shapeKey);
      } else if (entry.shapeKey !== shapeKey) {
        this.rebuild(entry, piece, shapeKey);
      }
      const current = this.entries.get(piece.draftId);
      if (current) {
        current.piece = piece;
        this.place(current.root, piece);
        if (current.slotsKey !== slotsKeyOf(piece))
          this.refreshSlotProducts(current);
      }
    }
    for (const [draftId, entry] of this.entries) {
      if (seen.has(draftId)) continue;
      disposeSlotLayer(entry.root);
      this.piecesGroup.remove(entry.root);
      this.entries.delete(draftId);
    }
    this.refreshHandles();
    this.callbacks.onFrame();
  }

  setSelected(draftId: string | null) {
    this.selectedId = draftId;
    if (!draftId && this.extraIds.size) {
      this.extraIds.clear();
      this.callbacks.onExtraSelection?.([]);
    }
    this.refreshHandles();
    this.callbacks.onFrame();
  }

  setExtraSelected(draftIds: readonly string[]) {
    this.extraIds = new Set(draftIds);
    this.refreshHandles();
  }

  /**
   * Quem anda junto com o móvel: os escolhidos (se ele é um deles) e os do mesmo grupo de cada um. Sem o próprio.
   */
  private companionsOf(draftId: string): string[] {
    const chosen = new Set([draftId]);
    if (draftId === this.selectedId || this.extraIds.has(draftId)) {
      if (this.selectedId) chosen.add(this.selectedId);
      for (const id of this.extraIds) chosen.add(id);
    }
    const groups = new Set(
      this.pieces
        .filter((piece) => chosen.has(piece.draftId) && piece.groupId)
        .map((piece) => piece.groupId),
    );
    for (const piece of this.pieces)
      if (piece.groupId && groups.has(piece.groupId)) chosen.add(piece.draftId);
    chosen.delete(draftId);
    // A entrada fica na parede: não vai junto.
    return [...chosen].filter(
      (id) => this.entries.get(id)?.piece.role !== "ENTRADA",
    );
  }

  /** Posição na tela (px, dentro do container) logo acima do móvel: onde a barra flutuante fica. */
  anchorOf(draftId: string): { x: number; y: number } | null {
    const entry = this.entries.get(draftId);
    if (!entry) return null;
    const height =
      entry.piece.heightM ??
      MODEL_BY_KEY.get(entry.piece.modelKey ?? "")?.heightM ??
      1;
    const point = new THREE.Vector3(
      entry.piece.centerX,
      height + 0.4,
      entry.piece.centerY,
    ).project(this.activeCamera());
    if (point.z > 1) return null;
    const { clientWidth, clientHeight } = this.container;
    return {
      x: ((point.x + 1) / 2) * clientWidth,
      y: ((1 - point.y) / 2) * clientHeight,
    };
  }

  /**
   * Posição na tela (px) da ponta do móvel que fica mais à direita, na meia altura dele: onde os ícones ficam, ao
   * lado do móvel e sem tapar o nome.
   */
  sideAnchorOf(draftId: string): { x: number; y: number } | null {
    const entry = this.entries.get(draftId);
    if (!entry) return null;
    const { piece } = entry;
    const height =
      piece.heightM ?? MODEL_BY_KEY.get(piece.modelKey ?? "")?.heightM ?? 1;
    const angle = -toRadians(piece.rotation);
    const halfLength = piece.lengthM / 2;
    const camera = this.activeCamera();
    const { clientWidth, clientHeight } = this.container;
    const ends = [1, -1].flatMap((end) => {
      const point = new THREE.Vector3(
        piece.centerX + end * halfLength * Math.cos(angle),
        height / 2,
        piece.centerY - end * halfLength * Math.sin(angle),
      ).project(camera);
      return point.z > 1
        ? []
        : [
            {
              x: ((point.x + 1) / 2) * clientWidth,
              y: ((1 - point.y) / 2) * clientHeight,
            },
          ];
    });
    if (!ends.length) return null;
    return ends.reduce((right, end) => (end.x > right.x ? end : right));
  }

  /** Centro da tela no chão da loja: onde um móvel novo aparece. */
  viewCenter(): { x: number; y: number } {
    if (this.view === "andar" && this.player) {
      // Na frente do avatar, a um passo.
      return {
        x: THREE.MathUtils.clamp(
          this.player.position.x + Math.sin(this.player.facing) * 1.5,
          1,
          this.widthM - 1,
        ),
        y: THREE.MathUtils.clamp(
          this.player.position.z + Math.cos(this.player.facing) * 1.5,
          1,
          this.heightM - 1,
        ),
      };
    }
    return {
      x: THREE.MathUtils.clamp(this.controls.target.x, 1, this.widthM - 1),
      y: THREE.MathUtils.clamp(this.controls.target.z, 1, this.heightM - 1),
    };
  }

  /** Câmera de frente para o móvel (`side`: frente ou verso), guardando a vista para voltar depois. */
  focusOn(draftId: string, side: "front" | "back" = "front") {
    // Andando, a tela do móvel cobre a cena: a câmera do avatar fica onde está.
    if (this.view === "andar") return;
    const entry = this.entries.get(draftId);
    if (!entry) return;
    const { piece } = entry;
    if (!this.savedView)
      this.savedView = {
        position: this.camera.position.clone(),
        target: this.controls.target.clone(),
      };
    const angle = -toRadians(piece.rotation);
    const facing = new THREE.Vector3(
      Math.sin(angle),
      0,
      Math.cos(angle),
    ).multiplyScalar(side === "front" ? 1 : -1);
    const height = MODEL_BY_KEY.get(piece.modelKey ?? "")?.heightM ?? 1.5;
    const target = new THREE.Vector3(
      piece.centerX,
      height * 0.55,
      piece.centerY,
    );
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const distance = Math.max(
      (piece.lengthM / 2 + 0.6) / (Math.tan(halfFov) * this.camera.aspect),
      (height / 2 + 0.6) / Math.tan(halfFov),
    );
    this.flyTo(
      target
        .clone()
        .addScaledVector(facing, distance)
        .setY(target.y + 0.3),
      target,
    );
  }

  /** Volta para a vista de antes do foco. */
  leaveFocus() {
    if (!this.savedView) return;
    this.flyTo(this.savedView.position, this.savedView.target);
    this.savedView = null;
  }

  private flyTo(position: THREE.Vector3, target: THREE.Vector3) {
    this.flight = {
      fromPosition: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPosition: position.clone(),
      toTarget: target.clone(),
      startedAt: performance.now(),
    };
  }

  private stepFlight() {
    if (!this.flight) return;
    const progress = Math.min(
      1,
      (performance.now() - this.flight.startedAt) / 650,
    );
    const eased = 1 - (1 - progress) ** 3;
    this.camera.position.lerpVectors(
      this.flight.fromPosition,
      this.flight.toPosition,
      eased,
    );
    this.controls.target.lerpVectors(
      this.flight.fromTarget,
      this.flight.toTarget,
      eased,
    );
    if (progress >= 1) this.flight = null;
    this.callbacks.onFrame();
  }

  dispose() {
    this.isDisposed = true;
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    const element = this.renderer.domElement;
    element.removeEventListener("pointerdown", this.handlePointerDown);
    element.removeEventListener("pointermove", this.handlePointerMove);
    element.removeEventListener("pointerup", this.handlePointerUp);
    element.removeEventListener("pointercancel", this.handlePointerUp);
    element.removeEventListener("pointerleave", this.handlePointerLeave);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    this.library.dispose();
    this.slotLayer.dispose();
    this.recessPanelMaterial.dispose();
    if (this.facadeGroup) disposeFacade(this.facadeGroup);
    this.controls.dispose();
    this.renderer.dispose();
    element.remove();
  }

  private resize() {
    const { clientWidth, clientHeight } = this.container;
    if (!clientWidth || !clientHeight) return;
    this.renderer.setSize(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.firstPerson.resize(this.camera.aspect);
    this.callbacks.onFrame();
  }

  private activeCamera(): THREE.PerspectiveCamera {
    return this.view === "andar" ? this.firstPerson.camera : this.camera;
  }

  /** Onde dá para andar: dentro da loja e fora dos móveis do rascunho (mesma conta da Loja 3D). */
  private rebuildWalkMap() {
    this.walkMap = new StoreWalkMap(
      { widthM: this.widthM, lengthM: this.heightM },
      this.pieces
        // A entrada é um tapete no chão: passa por cima.
        .filter((piece) => piece.role !== "ENTRADA")
        .map((piece) => {
          const angle = toRadians(piece.rotation);
          const footprint = this.footprintOf(piece);
          const localX = (footprint.min.x + footprint.max.x) / 2;
          const localZ = (footprint.min.z + footprint.max.z) / 2;
          return {
            cx:
              piece.centerX +
              localX * Math.cos(angle) -
              localZ * Math.sin(angle),
            cz:
              piece.centerY +
              localX * Math.sin(angle) +
              localZ * Math.cos(angle),
            halfLength:
              (footprint.max.x - footprint.min.x) / 2 + FURNITURE_MARGIN_M,
            halfWidth:
              (footprint.max.z - footprint.min.z) / 2 + FURNITURE_MARGIN_M,
            angle,
          };
        }),
    );
  }

  /** Pegada do móvel nas coordenadas dele: a do desenho carregado ou, antes disso, a medida do rascunho. */
  private footprintOf(piece: DraftPiece): THREE.Box3 {
    const measured = this.entries.get(piece.draftId)?.footprint;
    if (measured && !measured.isEmpty()) return measured;
    return new THREE.Box3(
      new THREE.Vector3(-piece.lengthM / 2, 0, -piece.depthM / 2),
      new THREE.Vector3(piece.lengthM / 2, 1, piece.depthM / 2),
    );
  }

  /** Para onde o avatar vai ao clicar neste ponto da tela: o chão ou a frente do trecho do móvel clicado. */
  private walkTargetAt(event: PointerEvent): WalkTarget | null {
    this.setPointer(event);
    const pieceHit = this.raycaster
      .intersectObjects(this.piecesGroup.children, true)
      .find((hit) => hit.object.userData.draftId);
    const entry = pieceHit
      ? this.entries.get(pieceHit.object.userData.draftId as string)
      : null;
    if (pieceHit && entry && entry.piece.role !== "ENTRADA") {
      const { piece } = entry;
      const angle = toRadians(piece.rotation);
      const footprint = this.footprintOf(piece);
      const dx = pieceHit.point.x - piece.centerX;
      const dz = pieceHit.point.z - piece.centerY;
      const hitAlong = dx * Math.cos(angle) + dz * Math.sin(angle);
      const across = -dx * Math.sin(angle) + dz * Math.cos(angle);
      const slot = this.slotAt(entry, hitAlong, pieceHit.point.y, across);
      // No espaço: para bem na frente dele.
      const along = THREE.MathUtils.clamp(
        slot?.along ?? hitAlong,
        footprint.min.x + 0.2,
        footprint.max.x - 0.2,
      );
      const sign = across >= 0 ? 1 : -1;
      const offset =
        (sign > 0 ? footprint.max.z : -footprint.min.z) + STAND_OFF_M;
      return {
        point: {
          x:
            piece.centerX +
            along * Math.cos(angle) -
            sign * offset * Math.sin(angle),
          z:
            piece.centerY +
            along * Math.sin(angle) +
            sign * offset * Math.cos(angle),
        },
        facing: Math.atan2(sign * Math.sin(angle), -sign * Math.cos(angle)),
        draftId: piece.draftId,
        slot,
      };
    }
    const floor = this.floorPoint();
    if (
      !floor ||
      floor.x < 0 ||
      floor.y < 0 ||
      floor.x > this.widthM ||
      floor.y > this.heightM ||
      (this.walkMap && !this.walkMap.isWalkable(floor.x, floor.y))
    )
      return null;
    return {
      point: { x: floor.x, z: floor.y },
      facing: null,
      draftId: null,
      slot: null,
    };
  }

  /** Qual espaço de produto fica neste ponto do móvel (coordenadas do móvel), ou nenhum (ponta, estrutura, chão). */
  private slotAt(
    entry: PieceEntry,
    along: number,
    height: number,
    across: number,
  ): SlotHit | null {
    const { piece } = entry;
    if (!PIECES[piece.role].hasProducts) return null;
    const shelves = (entry.root.children.find((child) => child.userData.shelves)
      ?.userData.shelves ?? []) as ShelfBox[];
    const sign = across >= 0 ? 1 : -1;
    const levels = shelfLevelsOf(piece, shelves, sign);
    const grid = slotGridOf(piece);
    if (!levels.length) return null;
    let level = -1;
    for (let index = levels.length - 1; index >= 0; index--) {
      if (height >= levels[index].top - 0.06) {
        level = index;
        break;
      }
    }
    if (level < 0 || level >= grid.levels) return null;
    const shelf = levels[level];
    const ceiling = shelf.ceiling;
    const span = piece.lengthM * shelf.lengthRatio;
    if (Math.abs(along) > span / 2) return null;
    const width = span / grid.positions;
    const position = THREE.MathUtils.clamp(
      Math.floor((along + span / 2) / width),
      0,
      grid.positions - 1,
    );
    return {
      draftId: piece.draftId,
      side: sign > 0 ? "front" : "back",
      level,
      position,
      along: -span / 2 + (position + 0.5) * width,
      width,
      bottom: shelf.top,
      height: Math.max(0.08, Math.min(0.34, ceiling - shelf.top - 0.02)),
      minZ: shelf.minZ,
      maxZ: shelf.maxZ,
    };
  }

  /** Mostra o espaço sob o mouse (ou o clicado) dentro do móvel dele. */
  private updateSlotHighlight(time: number) {
    const slot = this.hoverSlot ?? this.pinnedSlot;
    const entry = slot ? this.entries.get(slot.draftId) : null;
    if (!slot || !entry) {
      this.slotHighlight.visible = false;
      return;
    }
    if (this.slotHighlight.parent !== entry.root)
      entry.root.add(this.slotHighlight);
    this.slotHighlight.visible = true;
    this.slotHighlight.position.set(
      slot.along,
      slot.bottom + slot.height / 2,
      (slot.minZ + slot.maxZ) / 2,
    );
    const pulse = 1 + Math.sin(time * 0.006) * 0.03;
    this.slotHighlight.scale.set(
      slot.width * 0.94 * pulse,
      slot.height * pulse,
      (slot.maxZ - slot.minZ) * 0.92,
    );
  }

  /** Leva o avatar pelo corredor (A* na planta) até o alvo. */
  private walkTo(target: WalkTarget): boolean {
    const player = this.player;
    if (!player || !this.walkMap) return false;
    const route = this.walkMap.path(
      { x: player.position.x, z: player.position.z },
      target.point,
    );
    if (!route) return false;
    // A grade dá degraus de 40 cm: vira retas enquanto não houver móvel no meio, e termina no ponto clicado.
    const end =
      this.walkMap.isWalkable(target.point.x, target.point.z) || !route.length
        ? target.point
        : route[route.length - 1];
    player.route = this.straighten(
      { x: player.position.x, z: player.position.z },
      [...route.slice(1, -1), end],
    );
    player.arriveFacing = target.facing;
    player.stuckSeconds = 0;
    this.pinnedSlot = target.slot;
    this.destination = end;
    this.setShelfFocus(null);
    return true;
  }

  /** Do ponto onde está, pula direto para o ponto mais longe do caminho que dá para ver sem móvel no meio. */
  private straighten(start: Point, route: Point[]): Point[] {
    const result: Point[] = [];
    let from = start;
    let index = 0;
    while (index < route.length) {
      let farthest = index;
      for (let next = route.length - 1; next > index; next--) {
        if (this.isClearLine(from, route[next])) {
          farthest = next;
          break;
        }
      }
      result.push(route[farthest]);
      from = route[farthest];
      index = farthest + 1;
    }
    return result;
  }

  private isClearLine(from: Point, to: Point): boolean {
    if (!this.walkMap) return true;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.ceil(length / 0.1);
    for (let step = 1; step <= steps; step++) {
      const ratio = step / steps;
      if (
        !this.walkMap.isWalkable(
          from.x + (to.x - from.x) * ratio,
          from.z + (to.z - from.z) * ratio,
        )
      )
        return false;
    }
    return true;
  }

  private updateWalkMarker(time: number) {
    const point = this.destination ?? this.hoverTarget;
    this.walkMarker.visible = !!point && !this.shelfFocus;
    if (!point) return;
    this.walkMarker.position.set(point.x, 0.02, point.z);
    this.walkMarker.scale.setScalar(1 + Math.sin(time * 0.006) * 0.08);
  }

  /** Baixa só o modelo do visual escolhido e põe o avatar na entrada (a frente da loja, embaixo no mapa). */
  private async ensurePlayer() {
    if (this.player) {
      this.player.rig.root.visible = this.walkCamera !== "avatar";
      return;
    }
    const look = this.look;
    if (!look || this.loadingLook === look) return;
    this.loadingLook = look;
    try {
      await this.library.loadPeople([personModelOf(look)]);
      if (this.isDisposed || this.look !== look || !this.library.people) return;
      this.characters ??= new CharacterFactory(this.library.people);
      const rig = this.characters.build(look);
      rig.root.traverse((object) => {
        object.castShadow = true;
      });
      const start = this.findStart();
      const facing = Math.PI;
      rig.root.position.set(start.x, 0, start.z);
      rig.root.rotation.y = facing;
      rig.root.visible = this.view === "andar" && this.walkCamera !== "avatar";
      this.scene.add(rig.root);
      this.player = {
        rig,
        position: new THREE.Vector3(start.x, 0, start.z),
        facing,
        route: [],
        arriveFacing: null,
        speed: 0,
        stuckSeconds: 0,
      };
    } catch (error) {
      // Tela fechada (ou visual trocado) no meio do download: o cancelamento é esperado.
      if (!this.isDisposed && this.look === look) throw error;
    } finally {
      if (this.loadingLook === look) this.loadingLook = null;
    }
  }

  private findStart(): Point {
    const x = this.widthM / 2;
    for (let step = 0; step < 80; step++) {
      const z = this.heightM - 1.2 - step * 0.4;
      if (z < 0.8) break;
      if (!this.walkMap || this.walkMap.isWalkable(x, z)) return { x, z };
    }
    return { x, z: this.heightM / 2 };
  }

  private updatePlayer(delta: number) {
    const player = this.player;
    if (!player) return;
    let forward = this.joystick.y;
    let turn = this.joystick.x;
    for (const key of this.keys) {
      const [right, up] = MOVE_KEYS[key] ?? [0, 0];
      forward += up;
      turn += right;
    }
    forward = THREE.MathUtils.clamp(forward, -1, 1);
    turn = THREE.MathUtils.clamp(turn, -1, 1);
    let moveX = 0;
    let moveZ = 0;
    const isSteering = Math.abs(forward) > 0.05 || Math.abs(turn) > 0.05;
    // Mexeu no joystick (ou nas setas), ou está indo até um ponto: sai do foco e o avatar volta a aparecer.
    if (isSteering || player.route.length) {
      this.setShelfFocus(null);
      this.idleSeconds = 0;
    } else this.idleSeconds += delta;
    if (isSteering) {
      // O joystick manda: desiste do caminho clicado.
      this.pinnedSlot = null;
      player.route = [];
      player.arriveFacing = null;
      this.destination = null;
      player.facing -= turn * TURN_SPEED * delta;
      moveX = Math.sin(player.facing) * forward * WALK_SPEED_M * delta;
      moveZ = Math.cos(player.facing) * forward * WALK_SPEED_M * delta;
    } else if (player.route.length) {
      const waypoint = player.route[0];
      const isLast = player.route.length === 1;
      const dx = waypoint.x - player.position.x;
      const dz = waypoint.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      // Pontos do meio passam com folga (faz a curva antes); o último, no lugar.
      if (distance < (isLast ? 0.08 : 0.35) || player.stuckSeconds > 0.5) {
        player.route.shift();
        player.stuckSeconds = 0;
        if (!player.route.length) {
          this.destination = null;
          player.speed = 0;
        }
      } else {
        const heading = Math.atan2(dx, dz);
        player.facing = turnToward(player.facing, heading, delta * 5);
        const misalignment = Math.abs(
          turnToward(player.facing, heading, Math.PI) - player.facing,
        );
        // Devagar nas curvas fechadas e chegando ao fim; acelera e freia aos poucos.
        const remaining = player.route.reduce(
          (total, point, index) =>
            total +
            (index === 0
              ? distance
              : Math.hypot(
                  point.x - player.route[index - 1].x,
                  point.z - player.route[index - 1].z,
                )),
          0,
        );
        const desired =
          WALK_SPEED_M *
          THREE.MathUtils.clamp(1 - misalignment / 1.4, 0.15, 1) *
          THREE.MathUtils.clamp(remaining / 0.9, 0.3, 1);
        player.speed = THREE.MathUtils.lerp(
          player.speed,
          desired,
          1 - Math.exp(-delta * 6),
        );
        // Anda para onde está olhando (curva natural); muito torto, quase só gira.
        const step = Math.min(distance, player.speed * delta);
        moveX = Math.sin(player.facing) * step;
        moveZ = Math.cos(player.facing) * step;
      }
    } else if (player.arriveFacing !== null) {
      // Chegou: vira de frente para o móvel clicado (o foco da prateleira vem logo depois).
      player.facing = turnToward(player.facing, player.arriveFacing, delta * 6);
      if (
        Math.abs(
          turnToward(player.facing, player.arriveFacing, Math.PI) -
            player.facing,
        ) < 0.02
      )
        player.arriveFacing = null;
    }
    const before = { x: player.position.x, z: player.position.z };
    const next = this.walkMap?.move(before, moveX, moveZ) ?? {
      x: before.x + moveX,
      z: before.z + moveZ,
    };
    player.position.set(next.x, 0, next.z);
    const moved = Math.hypot(next.x - before.x, next.z - before.z);
    // Empurrou e quase não saiu do lugar (quina de móvel): conta para desistir desse ponto.
    if (player.route.length && moved < Math.hypot(moveX, moveZ) * 0.3)
      player.stuckSeconds += delta;
    else player.stuckSeconds = 0;
    // A animação de andar segue a velocidade de verdade (sem piscar entre andar e parar).
    const isWalking = moved / Math.max(delta, 1e-3) > 0.25;
    player.rig.root.position.copy(player.position);
    player.rig.root.rotation.y = player.facing;
    if (isWalking) this.isFocusArmed = true;
    if (
      !this.shelfFocus &&
      this.isFocusArmed &&
      this.idleSeconds >= FOCUS_AFTER_SECONDS
    ) {
      const face = this.nearestFace(player.position);
      if (face) {
        this.setShelfFocus(face);
        this.isFocusArmed = false;
      }
    }
    // Com a prateleira em foco o avatar some, para não tapar os produtos.
    player.rig.root.visible = this.walkCamera !== "avatar" && !this.shelfFocus;
    player.rig.update(delta, isWalking);
    if (this.shelfFocus) this.frameShelf(this.shelfFocus, delta);
    else {
      // A câmera de trás alcança o giro do avatar aos poucos; pelos olhos, segue na hora.
      this.cameraFacing =
        this.cameraFacing === null || this.walkCamera === "avatar"
          ? player.facing
          : turnToward(
              this.cameraFacing,
              player.facing,
              Math.abs(
                turnToward(this.cameraFacing, player.facing, Math.PI) -
                  this.cameraFacing,
              ) *
                (1 - Math.exp(-delta * 5)),
            );
      this.firstPerson.update(
        player.position,
        this.cameraFacing,
        this.walkCamera !== "avatar",
        this.walkCamera === "avatar"
          ? undefined
          : BEHIND_PRESETS[this.walkCamera],
      );
      if (this.walkCamera !== "avatar") {
        const distance = this.pullCameraIn(player.position);
        // Encostada no avatar, a câmera de trás veria só as costas dele: some, como na 1ª pessoa.
        if (distance < AVATAR_HIDE_DISTANCE_M) player.rig.root.visible = false;
      }
      this.keepCameraInside();
    }
    if (this.selectedId && isSteering) this.callbacks.onFrame();
  }

  /**
   * Câmera de trás com móvel ou parede no caminho: chega mais perto do avatar até a vista ficar livre, em vez de
   * atravessar a gôndola. Câmera mais alta que os móveis (de cima) passa por cima. Devolve a distância no chão.
   */
  private pullCameraIn(position: THREE.Vector3): number {
    const camera = this.firstPerson.camera.position;
    const dx = camera.x - position.x;
    const dz = camera.z - position.z;
    const distance = Math.hypot(dx, dz);
    if (!this.walkMap || distance < 0.01 || camera.y > CAMERA_ABOVE_FURNITURE_M)
      return distance;
    for (let along = CAMERA_STEP_M; along <= distance; along += CAMERA_STEP_M) {
      const x = position.x + (dx / distance) * along;
      const z = position.z + (dz / distance) * along;
      if (this.walkMap.isWalkable(x, z, CAMERA_RADIUS_M)) continue;
      const free = Math.max(0, along - CAMERA_STEP_M * 2);
      camera.x = position.x + (dx / distance) * free;
      camera.z = position.z + (dz / distance) * free;
      return free;
    }
    return distance;
  }

  /** A câmera de trás não sai pela parede da loja. */
  private keepCameraInside() {
    const camera = this.firstPerson.camera.position;
    camera.x = THREE.MathUtils.clamp(camera.x, 0.4, this.widthM - 0.4);
    camera.z = THREE.MathUtils.clamp(camera.z, 0.4, this.heightM - 0.4);
  }

  private setShelfFocus(face: PieceFace | null) {
    const was = this.shelfFocus;
    if (was === face) return;
    if (was && face && was.draftId === face.draftId && was.side === face.side) {
      this.shelfFocus = face;
      return;
    }
    this.shelfFocus = face;
    this.callbacks.onShelfFocus?.(
      face ? { draftId: face.draftId, side: face.side } : null,
    );
  }

  /** Os lados com produtos de cada móvel do rascunho: frente (eixo z local) e, nos de dois lados, o verso. */
  private pieceFaces(): PieceFace[] {
    const faces: PieceFace[] = [];
    for (const piece of this.pieces) {
      const spec = PIECES[piece.role];
      if (!spec.hasProducts) continue;
      const height = MODEL_BY_KEY.get(piece.modelKey ?? "")?.heightM ?? 1.5;
      const yaw = -toRadians(piece.rotation);
      const facingX = Math.sin(yaw);
      const facingZ = Math.cos(yaw);
      const sides: ("front" | "back")[] = spec.hasBack
        ? ["front", "back"]
        : ["front"];
      for (const side of sides) {
        const sign = side === "front" ? 1 : -1;
        faces.push({
          draftId: piece.draftId,
          side,
          center: new THREE.Vector3(
            piece.centerX + (facingX * sign * piece.depthM) / 2,
            height / 2,
            piece.centerY + (facingZ * sign * piece.depthM) / 2,
          ),
          yaw: side === "front" ? yaw : yaw + Math.PI,
          width: piece.lengthM,
          height,
        });
      }
    }
    return faces;
  }

  /** Lado de móvel mais perto, virado para o avatar, ao alcance do foco (mesma conta da Loja 3D). */
  private nearestFace(position: THREE.Vector3): PieceFace | null {
    let best: PieceFace | null = null;
    let bestDistance = FOCUS_RANGE_M;
    for (const face of this.pieceFaces()) {
      const toPlayerX = position.x - face.center.x;
      const toPlayerZ = position.z - face.center.z;
      // Só o lado de frente para o avatar: o de trás do móvel não conta.
      if (toPlayerX * Math.sin(face.yaw) + toPlayerZ * Math.cos(face.yaw) <= 0)
        continue;
      const alongX = Math.cos(face.yaw);
      const alongZ = -Math.sin(face.yaw);
      const along = THREE.MathUtils.clamp(
        toPlayerX * alongX + toPlayerZ * alongZ,
        -face.width / 2,
        face.width / 2,
      );
      const distance = Math.hypot(
        toPlayerX - along * alongX,
        toPlayerZ - along * alongZ,
      );
      if (distance < bestDistance) {
        bestDistance = distance;
        best = face;
      }
    }
    return best;
  }

  /** Enquadra a face do móvel: a câmera na frente dela, na metade da altura, longe o bastante para caber. */
  private frameShelf(face: PieceFace, delta: number) {
    const camera = this.firstPerson.camera;
    const fitHeight = (face.height / 2 + 0.15) / HALF_FOV_TAN;
    const fitWidth = (face.width / 2 + 0.15) / (HALF_FOV_TAN * camera.aspect);
    // Mira o trecho da face onde o avatar está (gôndola comprida não cabe inteira num corredor estreito).
    const alongX = Math.cos(face.yaw);
    const alongZ = -Math.sin(face.yaw);
    const player = this.player?.position ?? face.center;
    const along = THREE.MathUtils.clamp(
      (player.x - face.center.x) * alongX + (player.z - face.center.z) * alongZ,
      -face.width / 2,
      face.width / 2,
    );
    this.focusTarget.set(
      face.center.x + alongX * along,
      face.center.y,
      face.center.z + alongZ * along,
    );
    // Recua até caber, sem entrar no móvel do outro lado do corredor.
    const facingX = Math.sin(face.yaw);
    const facingZ = Math.cos(face.yaw);
    let free = 0;
    while (
      free < 4.5 &&
      (this.walkMap?.isWalkable(
        this.focusTarget.x + facingX * (free + 0.1),
        this.focusTarget.z + facingZ * (free + 0.1),
        0.2,
      ) ??
        true)
    )
      free += 0.1;
    const distance = THREE.MathUtils.clamp(
      Math.min(Math.max(fitHeight, fitWidth), free),
      0.9,
      4.5,
    );
    this.focusPosition.set(
      this.focusTarget.x + facingX * distance,
      face.center.y,
      this.focusTarget.z + facingZ * distance,
    );
    const blend = 1 - Math.exp(-delta * 6);
    camera.position.lerp(this.focusPosition, blend);
    this.keepCameraInside();
    const look = new THREE.Matrix4().lookAt(
      camera.position,
      this.focusTarget,
      camera.up,
    );
    camera.quaternion.slerp(
      new THREE.Quaternion().setFromRotationMatrix(look),
      blend,
    );
  }

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (this.view !== "andar") return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [contenteditable=true]"))
      return;
    const key = event.key.toLowerCase();
    if (!MOVE_KEYS[key]) return;
    event.preventDefault();
    this.keys.add(key);
  };

  private readonly handlePointerLeave = () => {
    this.hoverTarget = null;
    this.hoverSlot = null;
  };

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.key.toLowerCase());
  };

  private readonly handleBlur = () => {
    this.keys.clear();
    this.joystick.x = 0;
    this.joystick.y = 0;
  };

  /** O vão das pernas do operador, igual ao da Loja 3D, no caixa que tem o vão no catálogo. */
  private openCheckoutRecess(object: THREE.Object3D, piece: DraftPiece) {
    const model = MODEL_BY_KEY.get(piece.modelKey ?? "");
    const recess = model?.checkout?.recess;
    if (!model || !recess) return;
    const scaled = scaleRecess(
      recess,
      piece.lengthM / model.lengthM,
      piece.depthM / model.depthM,
    );
    openOperatorRecess(object, scaled);
    addRecessPanels(
      object,
      scaled,
      model.checkout?.customerSide ?? 1,
      piece.lengthM / 2,
      this.recessPanelMaterial,
    );
  }

  /** O recorte é em planos do mundo: acompanha o caixa quando ele é arrastado ou girado. */
  private updateRecessClips() {
    for (const entry of this.entries.values()) {
      const object = entry.root.children[0];
      if (object?.userData.recessClip) updateRecessPlanes(object);
    }
  }

  private place(root: THREE.Object3D, piece: DraftPiece) {
    root.position.set(piece.centerX, 0, piece.centerY);
    root.rotation.y = -toRadians(piece.rotation);
  }

  private rebuild(entry: PieceEntry, piece: DraftPiece, shapeKey: string) {
    entry.shapeKey = shapeKey;
    const buildId = ++this.buildSeq;
    entry.buildId = buildId;
    // Bloco provisório enquanto o modelo baixa (só na primeira vez; depois mantém o desenho anterior).
    if (entry.root.children.length === 0) entry.root.add(placeholderOf(piece));
    buildPieceObject(piece)
      .then((object) => {
        if (this.isDisposed || entry.buildId !== buildId) return;
        disposeSlotLayer(entry.root);
        entry.root.clear();
        object.traverse((child) => {
          child.userData.draftId = piece.draftId;
        });
        this.openCheckoutRecess(object, piece);
        // Medido antes de entrar na cena: fica nas coordenadas do próprio móvel.
        entry.footprint = new THREE.Box3().setFromObject(object);
        entry.root.add(object);
        this.rebuildWalkMap();
        this.refreshSlotProducts(entry);
        this.refreshHandles();
      })
      .catch(() => {
        if (this.isDisposed || entry.buildId !== buildId) return;
        disposeSlotLayer(entry.root);
        entry.root.clear();
        entry.root.add(placeholderOf(piece));
      });
  }

  /** Redesenha os produtos dos espaços do móvel (sobre as prateleiras que o modelo expôs). */
  private refreshSlotProducts(entry: PieceEntry) {
    const object = entry.root.children[0];
    if (!object) return;
    entry.slotsKey = slotsKeyOf(entry.piece);
    disposeSlotLayer(object);
    const shelves = (object.userData.shelves ?? []) as ShelfBox[];
    if (!entry.piece.slots) return;
    const layer = this.slotLayer.build(entry.piece, shelves);
    layer.traverse((child) => {
      child.userData.draftId = entry.piece.draftId;
    });
    object.add(layer);
  }

  private refreshHandles() {
    this.handlesGroup.clear();
    const entry = this.selectedId ? this.entries.get(this.selectedId) : null;
    if (!entry) return;
    // Os outros escolhidos e os do grupo: só o contorno (as alças são do móvel principal).
    const companionMaterial = new THREE.LineBasicMaterial({
      color: COMPANION_COLOR,
    });
    for (const id of new Set([
      ...this.extraIds,
      ...this.companionsOf(entry.piece.draftId),
    ])) {
      const other = this.entries.get(id)?.piece;
      if (!other || id === entry.piece.draftId) continue;
      const outline = new THREE.Group();
      this.place(outline, other);
      const halfX = other.lengthM / 2 + 0.06;
      const halfZ = other.depthM / 2 + 0.06;
      outline.add(
        new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-halfX, 0.03, -halfZ),
            new THREE.Vector3(halfX, 0.03, -halfZ),
            new THREE.Vector3(halfX, 0.03, halfZ),
            new THREE.Vector3(-halfX, 0.03, halfZ),
          ]),
          companionMaterial,
        ),
      );
      this.handlesGroup.add(outline);
    }
    const { piece } = entry;
    const group = new THREE.Group();
    this.place(group, piece);
    const material = new THREE.LineBasicMaterial({ color: HANDLE_COLOR });
    const halfLength = piece.lengthM / 2 + (piece.endCaps ? 0.5 : 0) + 0.06;
    const halfDepth = piece.depthM / 2 + 0.06;
    group.add(
      new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-halfLength, 0.03, -halfDepth),
          new THREE.Vector3(halfLength, 0.03, -halfDepth),
          new THREE.Vector3(halfLength, 0.03, halfDepth),
          new THREE.Vector3(-halfLength, 0.03, halfDepth),
        ]),
        material,
      ),
    );
    const handleMaterial = new THREE.MeshBasicMaterial({
      color: HANDLE_COLOR,
      depthTest: false,
    });
    // girar: seta circular (3/4 de volta com ponta), deitada na frente do móvel, num disco claro para destacar
    const ring = new THREE.Group();
    ring.position.set(0, 0.06, halfDepth + 0.5);
    ring.userData.handle = "rotate";
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 32),
      new THREE.MeshBasicMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      }),
    );
    disc.rotation.x = -Math.PI / 2;
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.045, 10, 40, Math.PI * 1.5),
      handleMaterial,
    );
    arc.rotation.x = -Math.PI / 2;
    // ponta da seta no fim do arco (ângulo 1,5π no plano do chão), apontando no sentido do giro
    const arrowHead = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.18, 16),
      handleMaterial,
    );
    arrowHead.position.set(0, 0.01, 0.22);
    arrowHead.rotation.set(0, 0, -Math.PI / 2);
    for (const part of [disc, arc, arrowHead]) {
      part.userData.handle = "rotate";
      part.renderOrder = 10;
      ring.add(part);
    }
    group.add(ring);
    // esticar: bolas nas pontas (só o que é por módulo)
    const model = MODEL_BY_KEY.get(piece.modelKey ?? "");
    if (model && (model.build === "gondola" || model.build === "modular")) {
      for (const end of [-1, 1] as const) {
        const ball = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 20, 14),
          handleMaterial,
        );
        ball.position.set(end * (piece.lengthM / 2), 0.25, 0);
        ball.userData.handle = end > 0 ? "resize+" : "resize-";
        ball.renderOrder = 10;
        group.add(ball);
      }
    }
    // Alças do mesmo tamanho na tela, perto ou longe.
    const distance = this.camera.position.distanceTo(
      new THREE.Vector3(piece.centerX, 0, piece.centerY),
    );
    const handleScale = THREE.MathUtils.clamp(distance / 14, 0.7, 4);
    for (const child of group.children) {
      if (child.userData.handle) child.scale.setScalar(handleScale);
    }
    this.handlesGroup.add(group);
  }

  private setPointer(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.activeCamera());
  }

  private floorPoint(): THREE.Vector2 | null {
    const hit = this.raycaster.ray.intersectPlane(
      this.floorPlane,
      new THREE.Vector3(),
    );
    return hit ? new THREE.Vector2(hit.x, hit.z) : null;
  }

  private readonly handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (this.view === "andar") {
      this.press = {
        x: event.clientX,
        y: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        isDrag: false,
        pointerId: event.pointerId,
      };
      return;
    }
    this.setPointer(event);
    this.downAt = { x: event.clientX, y: event.clientY };
    const handleHit = this.raycaster
      .intersectObjects(this.handlesGroup.children, true)
      .find((hit) => hit.object.userData.handle);
    const selected = this.selectedId ? this.entries.get(this.selectedId) : null;
    if (handleHit && selected) {
      const handle = handleHit.object.userData.handle as string;
      if (handle === "rotate") {
        this.drag = {
          kind: "rotate",
          draftId: selected.piece.draftId,
          pointerId: event.pointerId,
        };
      } else {
        const end = handle === "resize+" ? 1 : -1;
        const angle = -toRadians(selected.piece.rotation);
        const axis = new THREE.Vector2(Math.cos(angle), -Math.sin(angle));
        const fixedEnd = new THREE.Vector2(
          selected.piece.centerX,
          selected.piece.centerY,
        ).addScaledVector(axis, (-end * selected.piece.lengthM) / 2);
        const moduleM =
          MODEL_BY_KEY.get(selected.piece.modelKey ?? "")?.lengthM ??
          // Bloco não tem módulo: estica de 5 em 5 cm.
          (selected.piece.role === "BLOCO" ? 0.05 : 1);
        this.drag = {
          kind: "resize",
          draftId: selected.piece.draftId,
          pointerId: event.pointerId,
          end,
          fixedEnd,
          moduleM,
        };
      }
    } else {
      const pieceHit = this.raycaster
        .intersectObjects(this.piecesGroup.children, true)
        .find((hit) => hit.object.userData.draftId);
      if (!pieceHit) return;
      const draftId = pieceHit.object.userData.draftId as string;
      const entry = this.entries.get(draftId);
      const point = this.floorPoint();
      if (!entry || !point) return;
      this.downSlot = slotOfHit(pieceHit.object);
      // Shift+clique junta (ou tira) o móvel da seleção, sem arrastar.
      if (event.shiftKey && this.selectedId) {
        if (draftId !== this.selectedId) {
          if (this.extraIds.has(draftId)) this.extraIds.delete(draftId);
          else this.extraIds.add(draftId);
          this.callbacks.onExtraSelection?.([...this.extraIds]);
          this.refreshHandles();
        }
        this.downAt = null;
        return;
      }
      if (draftId !== this.selectedId && !this.extraIds.has(draftId)) {
        if (this.extraIds.size) {
          this.extraIds.clear();
          this.callbacks.onExtraSelection?.([]);
        }
        this.selectedId = draftId;
        this.callbacks.onSelect(draftId);
        this.refreshHandles();
      }
      this.drag = {
        kind: "move",
        draftId,
        pointerId: event.pointerId,
        offset: point.sub(
          new THREE.Vector2(entry.piece.centerX, entry.piece.centerY),
        ),
      };
    }
    if (!this.drag) return;
    // Girar e mover levam o conjunto (seleção múltipla ou grupo); esticar é só do móvel.
    const movingIds = [
      this.drag.draftId,
      ...(this.drag.kind === "resize"
        ? []
        : this.companionsOf(this.drag.draftId)),
    ];
    const startPieces = new Map(
      movingIds.flatMap((id): [string, DraftPiece][] => {
        const piece = this.entries.get(id)?.piece;
        return piece ? [[id, piece]] : [];
      }),
    );
    this.dragStart = {
      pieces: startPieces,
      allowed: overlapPairs([...startPieces.values()], this.livePieces()),
    };
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(event.pointerId);
  };

  /** Andando, arrastar a tela olha em volta: para os lados gira o avatar, para cima e para baixo inclina a vista. */
  private readonly handlePointerMove = (event: PointerEvent) => {
    if (this.view === "andar") {
      const press = this.press;
      // Mouse sem botão apertado: o marcador verde mostra aonde o clique leva.
      if (!press) {
        const target =
          event.pointerType === "mouse" ? this.walkTargetAt(event) : null;
        // Na prateleira o marcador é o próprio espaço do produto; no chão, o círculo.
        this.hoverSlot = target?.slot ?? null;
        this.hoverTarget = target && !target.slot ? target.point : null;
        return;
      }
      if (press.pointerId !== event.pointerId) return;
      if (
        !press.isDrag &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >
          TAP_SLOP_PX
      ) {
        press.isDrag = true;
        // Arrastar para olhar em volta sai do foco da prateleira.
        this.setShelfFocus(null);
        this.renderer.domElement.setPointerCapture(event.pointerId);
      }
      if (!press.isDrag || !this.player) return;
      this.player.arriveFacing = null;
      this.player.facing += FirstPersonView.turnOf(event.clientX - press.lastX);
      this.firstPerson.lookUpDown(event.clientY - press.lastY);
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      if (this.selectedId) this.callbacks.onFrame();
      return;
    }
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    this.setPointer(event);
    const patch = this.patchFromPointer(event);
    if (!patch) return;
    const entry = this.entries.get(this.drag.draftId);
    if (!entry) return;
    const candidates = this.unblockedCandidates({ ...entry.piece, ...patch });
    // Bateu em outro móvel: fica onde estava.
    if (!candidates) return;
    for (const candidate of candidates) {
      const moved = this.entries.get(candidate.draftId);
      if (!moved) continue;
      const isResized = candidate.lengthM !== moved.piece.lengthM;
      moved.piece = candidate;
      if (isResized) this.rebuild(moved, candidate, shapeKeyOf(candidate));
      this.place(moved.root, candidate);
    }
    this.refreshHandles();
    this.callbacks.onChange(this.drag.draftId, patch, false);
    this.requestFrame();
  };

  private readonly handlePointerUp = (event: PointerEvent) => {
    if (this.view === "andar") {
      const press = this.press;
      this.press = null;
      if (!press || press.isDrag) return;
      // Toque leva o avatar até lá; tocar de novo no móvel que já está em foco abre as prateleiras dele.
      const target = this.walkTargetAt(event);
      if (!target) return;
      if (target.draftId && this.shelfFocus?.draftId === target.draftId) {
        this.callbacks.onActivate?.(
          target.draftId,
          target.slot
            ? {
                side: target.slot.side,
                level: target.slot.level,
                position: target.slot.position,
              }
            : undefined,
        );
        return;
      }
      this.hoverTarget = null;
      this.walkTo(target);
      return;
    }
    const wasClick =
      this.downAt &&
      Math.hypot(event.clientX - this.downAt.x, event.clientY - this.downAt.y) <
        5;
    this.downAt = null;
    if (this.drag && event.pointerId === this.drag.pointerId) {
      const entry = this.entries.get(this.drag.draftId);
      if (entry && wasClick && this.drag.kind === "move")
        this.callbacks.onActivate?.(
          this.drag.draftId,
          this.downSlot ?? undefined,
        );
      this.downSlot = null;
      if (entry && !wasClick) {
        const { centerX, centerY, rotation, lengthM } = entry.piece;
        const movedIds = [...(this.dragStart?.pieces.keys() ?? [])];
        if (movedIds.length > 1) {
          // Um passo só no rascunho (e no "Desfazer") para o conjunto inteiro.
          this.callbacks.onChangeMany?.(
            movedIds.flatMap((id) => {
              const moved = this.entries.get(id)?.piece;
              return moved
                ? [
                    {
                      draftId: id,
                      centerX: moved.centerX,
                      centerY: moved.centerY,
                      rotation: moved.rotation,
                    },
                  ]
                : [];
            }),
          );
        } else
          this.callbacks.onChange(
            this.drag.draftId,
            { centerX, centerY, rotation, lengthM },
            true,
          );
      }
      this.drag = null;
      this.dragStart = null;
      this.controls.enabled = true;
      return;
    }
    // Clique no vazio (sem arrastar a câmera): tira a seleção.
    if (wasClick && event.button === 0) {
      this.setPointer(event);
      const hit = this.raycaster
        .intersectObjects(this.piecesGroup.children, true)
        .some((item) => item.object.userData.draftId);
      if (!hit && this.selectedId) {
        this.selectedId = null;
        this.extraIds.clear();
        this.callbacks.onExtraSelection?.([]);
        this.callbacks.onSelect(null);
        this.refreshHandles();
      }
    }
  };

  /** Os móveis como estão agora na cena (durante o arrasto, já com o movimento aplicado). */
  private livePieces(): DraftPiece[] {
    return [...this.entries.values()].map((entry) => entry.piece);
  }

  /**
   * Para onde o conjunto vai se o móvel arrastado ficar como `primary`: os que vão junto andam (ou giram em torno
   * dele) o mesmo tanto. `null` quando isso faria um móvel entrar em outro; no arrasto, tenta antes deslizar só de
   * lado ou só para a frente, para o móvel escorregar encostado no obstáculo.
   */
  private unblockedCandidates(primary: DraftPiece): DraftPiece[] | null {
    const start = this.dragStart;
    const origin = start?.pieces.get(primary.draftId);
    const current = this.entries.get(primary.draftId)?.piece;
    if (!start || !origin || !current) return [primary];
    const others = this.livePieces();
    const candidatesFor = (target: DraftPiece): DraftPiece[] => {
      const companions = [...start.pieces.values()].filter(
        (piece) => piece.draftId !== target.draftId,
      );
      if (this.drag?.kind === "rotate")
        return [
          target,
          ...rotateAround(
            companions,
            { x: origin.centerX, y: origin.centerY },
            target.rotation - origin.rotation,
          ),
        ];
      const deltaX = target.centerX - origin.centerX;
      const deltaY = target.centerY - origin.centerY;
      return [
        target,
        ...companions.map((piece) => ({
          ...piece,
          centerX: piece.centerX + deltaX,
          centerY: piece.centerY + deltaY,
        })),
      ];
    };
    const attempts =
      this.drag?.kind === "move"
        ? [
            primary,
            { ...primary, centerY: current.centerY },
            { ...primary, centerX: current.centerX },
          ]
        : [primary];
    for (const attempt of attempts) {
      const candidates = candidatesFor(attempt);
      if (!createsOverlap(candidates, others, start.allowed)) return candidates;
    }
    return null;
  }

  private patchFromPointer(event: PointerEvent): PiecePatch | null {
    const drag = this.drag;
    const point = this.floorPoint();
    const entry = drag ? this.entries.get(drag.draftId) : null;
    if (!drag || !point || !entry) return null;
    const { piece } = entry;
    if (drag.kind === "move") {
      const target = point.sub(drag.offset);
      return {
        centerX: THREE.MathUtils.clamp(
          snapTo(target.x, MOVE_SNAP_M),
          0,
          this.widthM,
        ),
        centerY: THREE.MathUtils.clamp(
          snapTo(target.y, MOVE_SNAP_M),
          0,
          this.heightM,
        ),
      };
    }
    if (drag.kind === "rotate") {
      const direction = point.sub(
        new THREE.Vector2(piece.centerX, piece.centerY),
      );
      // O anel fica na frente (eixo z local): o móvel olha para onde o ponteiro está.
      const degrees = -THREE.MathUtils.radToDeg(
        Math.atan2(direction.x, direction.y),
      );
      const rotation = event.shiftKey
        ? Math.round(degrees)
        : snapTo(degrees, ROTATE_SNAP_DEG);
      return { rotation: ((rotation % 360) + 360) % 360 };
    }
    const angle = -toRadians(piece.rotation);
    const axis = new THREE.Vector2(Math.cos(angle), -Math.sin(angle));
    const along = point.clone().sub(drag.fixedEnd).dot(axis) * drag.end;
    const lengthM = Math.max(drag.moduleM, snapTo(along, drag.moduleM));
    const center = drag.fixedEnd
      .clone()
      .addScaledVector(axis, (drag.end * lengthM) / 2);
    return { lengthM, centerX: center.x, centerY: center.y };
  }

  private handleRefreshRequested = false;
  /** Zoom mudou: as alças acompanham (uma vez por quadro). */
  private requestHandleRefresh() {
    if (this.handleRefreshRequested || this.drag) return;
    this.handleRefreshRequested = true;
    requestAnimationFrame(() => {
      this.handleRefreshRequested = false;
      this.refreshHandles();
    });
  }

  private requestFrame() {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.callbacks.onFrame();
    });
  }
}
