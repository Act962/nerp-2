// Motor da Loja 3D do catálogo (specs/loja-3d.md, D-4): a loja, os produtos e o avatar do cliente empurrando o carrinho,
// em 3ª pessoa por padrão. Reaproveita os módulos do Station (personagem, câmera, materiais, carrinho e checkout) sem
// carregar o Station inteiro: só a loja, nada de salas, galpão ou colegas (RF-14).
import * as THREE from "three";
import type { CharacterRegion } from "@/features/station/engine/thumbnail-stage";
import {
  CharacterFactory,
  type CharacterRig,
} from "@/features/station/engine/character";
import { createEnvironmentTarget } from "@/features/station/engine/finish";
import { FirstPersonView } from "@/features/station/engine/first-person";
import { DEFAULT_ENV_INTENSITY } from "@/features/station/engine/materials";
import { ModelLibrary } from "@/features/station/engine/model-library";
import { StudioPreview } from "@/features/station/engine/studio-preview";
import { ThumbnailStage } from "@/features/station/engine/thumbnail-stage";
import {
  buildTradeDecor,
  TradeDecorMaterials,
} from "@/features/station/engine/trade-decor";
import {
  type AvatarLook,
  defaultLook,
} from "@/features/station/lib/avatar-look";
import {
  PERSON_MODEL_KEYS,
  personModelOf,
} from "@/features/station/lib/people-models";
import type { LojaV1 } from "../domain/loja-v1";
import {
  createSlotHighlight,
  createWalkMarker,
  markerPulse,
} from "@/features/store-builder/engine/walk-markers";
import {
  buildStore,
  type BuiltStore,
  type CheckoutLine,
  type CheckoutStation,
  drawCheckoutScreen,
  OVERHEAD_LAYER,
  STORE_FLOOR_NAME,
  type ProductSlot,
  type ShelfFace,
} from "./store-scene";
import { StoreProducts } from "./store-products";
import { addCartBrand, CART_MODEL_FILE } from "./store-decor";
import { loadModel } from "@/features/store-builder/engine/editor-models";
import { StoreWalkMap, type Point } from "./store-walk";

const WALK_SPEED_M = 2.0;
/** Velocidade (m/s) em que a animação de caminhar não desliza no chão, com a passada no ritmo do clipe. */
const WALK_CLIP_SPEED_M = 1.35;
/** Até esta distância do lugar do cliente no caixa, parar ali é ser atendido. */
const CHECKOUT_RANGE_M = 1.4;
/** Operador sentado: o quadril já desce até o assento (0,53 m); subir o boneco o deixa flutuando. */
const SEATED_LIFT_M = 0;
/** Folga entre o avatar (ou o carrinho) e o desenho real do móvel. */
const FURNITURE_MARGIN_M = 0.06;
/** Pontos do carrinho que não podem entrar no móvel: meio e frente, à frente do avatar. */
/** Folga das bordas do carrinho na colisão. */
const CART_EDGE_RADIUS_M = 0.05;
/** Caixas e repositores usam outros modelos de pessoa (no máximo estes, para não pesar no celular). */
const STAFF_MODEL_COUNT = 3;
/** Carrinho na frente do avatar: perto o bastante para as mãos alcançarem a manopla com o braço dobrado. */
/** Meia largura do espaço de cada pessoa da equipe (o operador com a cadeira), bloqueado para o avatar. */
const STAFF_HALF_SIZE_M = 0.24;
/** Resolução da foto de cima da loja (lado mais comprido, em pixels). */
const TOP_VIEW_PX = 900;
const TOP_VIEW_FLOOR_COLOR = "#7d8898";
/** Camada do carrinho: na visão dos olhos ele é desenhado numa segunda passada, por cima da loja. */
const CART_LAYER = 1;

function toCartLayer(object: THREE.Object3D) {
  object.traverse((child) => child.layers.set(CART_LAYER));
}

/** Produto pulando para o carrinho: duração (s) e altura do arco (m). */
const FLIGHT_SECONDS = 0.75;
const FLIGHT_ARC_M = 0.6;
/** Produtos no fundo do carrinho: altura e largura máximas de cada um, fileiras e quantos aparecem. */
const PILE_ITEM_HEIGHT_M = 0.24;
const PILE_ITEM_WIDTH_M = 0.15;
/** A pilha fica um pouco acima do fundo, como produtos uns sobre os outros (e aparece por cima da grade). */
const PILE_LIFT_M = 0.08;
const PILE_COLUMNS = 3;
const PILE_ROWS = 3;
const PILE_MAX = 18;
/** Fundo da cesta do carrinho (o do modelo), em relação ao chão. */
const CART_FLOOR_Y_M = 0.6;
const CART_VIEW_EYE_M = 1.65;
const CART_VIEW_TILT = THREE.MathUtils.degToRad(-3);
/** Cliente no caixa: onde a cabeça do operador fica na tela (frações da largura e da altura, do canto de cima). */
const OPERATOR_HEAD_SCREEN_X = 0.8;
const OPERATOR_HEAD_SCREEN_Y = 0.36;
/** O meio da cadeira do operador, atrás do quadril dele. */
const OPERATOR_CHAIR_BACK_M = 0.08;
/** Tamanho do carrinho em relação ao modelo (o original parece pequeno na tela). */
const CART_SCALE = 1.15;
/** A alça fica a 0,46 m do corpo: o meio do carrinho vem depois dela. */
const CART_OFFSET_M = 0.46 + 0.5 * CART_SCALE;
/** Pegada do modelo do carrinho (sem a escala): largura e comprimento. */
const CART_MODEL_WIDTH_M = 0.58;
const CART_MODEL_LENGTH_M = 1.05;
/** Alça do carrinho: quanto atrás do meio dele e a que altura (o tubo laranja do modelo). */
const CART_HANDLE_BACK_M = 0.5 * CART_SCALE;
const CART_HANDLE_Y_M = 1.05 * CART_SCALE;
/** Pontos do retângulo do carrinho conferidos na colisão: ao longo (da alça à frente) e de lado a lado. */
/** Pontos ao longo do carrinho (da alça à frente) conferidos na colisão, para o carrinho a `offset` do cliente. */
const cartSamplesAlong = (offset: number) => {
  const back = offset - (CART_MODEL_LENGTH_M / 2) * CART_SCALE;
  const front = offset + (CART_MODEL_LENGTH_M / 2) * CART_SCALE;
  return Array.from(
    { length: 6 },
    (_, index) => back + ((front - back) * index) / 5,
  );
};
const CART_HALF_WIDTH_M =
  (CART_MODEL_WIDTH_M / 2) * CART_SCALE - CART_EDGE_RADIUS_M;
const CART_SAMPLES_ACROSS = [-CART_HALF_WIDTH_M, 0, CART_HALF_WIDTH_M];
/** Sem avatar (cliente), só o ponto de vista ocupa lugar atrás do carrinho. */
const CUSTOMER_BODY_RADIUS_M = 0.15;
/**
 * Cliente sem avatar: o carrinho fica mais perto de quem empurra (não há corpo entre os dois), e a câmera recua o
 * mesmo tanto, para a tela mostrar o carrinho igual. É o que deixa virar de frente para a prateleira no corredor.
 */
const CUSTOMER_CART_CLOSER_M = 0.21;
const CUSTOMER_VIEW_BACK_M = 0.15;
/** Parado de frente para um caixa aberto por este tempo, o cliente é atendido. */
const FOCUS_AFTER_SECONDS = 0.6;
/** Campo de visão vertical da câmera do avatar (o mesmo do `FirstPersonView`), para a conta do enquadramento. */
const HALF_FOV_TAN = Math.tan(THREE.MathUtils.degToRad(35));
const STAFF_ROLE_LABELS = { caixa: "Caixa", repositor: "Repositor" } as const;
/** Meia distância entre as mãos na manopla. */
const HAND_SPREAD_M = 0.19;
const TURN_SPEED = 2.4;
/** Ré automática ao girar encostado: passo da procura e o máximo por quadro (o giro de um quadro pede pouco). */
const BACK_OFF_STEP_M = 0.02;
const BACK_OFF_MAX_M = 0.3;
const BACK_OFF_ESCAPE_M = 1.8;
/** Giro ao seguir um ponto tocado (rad/s). */
const ROUTE_TURN_SPEED = 6;
/** Folga extra do caminho tocado em relação aos móveis: o carrinho vira sem raspar. */
const ROUTE_CLEARANCE_M = 0.6;
/** Arrastar mais que isso (px) é olhar em volta, não tocar. */
const TAP_SLOP_PX = 8;
const POSITION_EVENT_SECONDS = 0.2;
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

export type StoreViewMode = "behind" | "avatar";

export type StoreEngineEvent =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "productPick"; productId: string }
  /** Chegou ao fim do caminho (mapa ou busca de produto). */
  | { type: "arrived" }
  /** Sendo atendido no caixa (`done`: o operador passou todos os produtos). `active: false` quando sai do caixa. */
  | {
      type: "checkout";
      active: boolean;
      done: boolean;
      /** A tela do PDV do caixa (a mesma desenhada no monitor), para a tela grande do cliente. */
      screen: HTMLCanvasElement | null;
    };

export interface StorePlayerPosition {
  x: number;
  z: number;
  facing: number;
}

export class WebGLUnavailableError extends Error {}

export class StoreEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly firstPerson = new FirstPersonView();
  private readonly library = new ModelLibrary();
  private readonly walkMap: StoreWalkMap;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly keys = new Set<string>();
  private readonly joystick = { x: 0, y: 0 };
  private readonly positionListeners = new Set<
    (position: StorePlayerPosition) => void
  >();
  private readonly tradeMaterials = new TradeDecorMaterials();
  private readonly environmentTarget: THREE.WebGLRenderTarget;
  private readonly resizeObserver: ResizeObserver;
  private store: BuiltStore;
  private products: StoreProducts;
  private characters: CharacterFactory | null = null;
  private thumbnails: ThumbnailStage | null = null;
  private player: {
    rig: CharacterRig;
    cart: THREE.Group | null;
    position: THREE.Vector3;
    facing: number;
    isWalking: boolean;
    route: Point[];
  } | null = null;
  private viewMode: StoreViewMode = "behind";
  /** Operadores da loja (caixas e repositores): bonecos parados no posto, só para dar vida à loja. */
  private staff: {
    rig: CharacterRig;
    tag: THREE.Sprite;
    role: "caixa" | "repositor";
    untilGesture: number;
    checkout: CheckoutStation | null;
  }[] = [];
  /** Carrinho de quem está na loja: o operador passa estes produtos quando o cliente chega no caixa. */
  private cartLines: readonly CheckoutLine[] = [];
  /** Atendimento em andamento: o operador passa um produto por vez pelo leitor e a tela do PDV vai somando. */
  private scan: {
    station: CheckoutStation;
    rig: CharacterRig;
    lines: readonly CheckoutLine[];
    index: number;
    elapsed: number;
    item: THREE.Mesh | null;
    passed: THREE.Mesh[];
    isDone: boolean;
  } | null = null;
  private readonly scanItemGeometry = new THREE.BoxGeometry(0.14, 0.12, 0.1);
  private cartSignResources: { dispose(): void }[] = [];
  /** Produtos dentro do carrinho (os do carrinho do catálogo) e os que estão pulando da prateleira para ele. */
  private readonly cartPile = new THREE.Group();
  private readonly pileGeometry = new THREE.PlaneGeometry(1, 1);
  private pileIds: readonly string[] = [];
  private flights: {
    productId: string;
    mesh: THREE.Mesh;
    from: THREE.Vector3;
    slot: number;
    elapsed: number;
  }[] = [];
  /** Prateleira enquadrada na tela (o avatar some até o joystick mexer de novo). */
  private focus: ShelfFace | null = null;
  /** Caixa onde o cliente está sendo atendido: a câmera vira a vista dele (operador e tela do PDV). */
  private checkoutFocus: CheckoutStation | null = null;
  /** Cliente no caixa: 0 a 1, o quanto a cena já deslizou para pôr a cabeça do operador sob o balão. */
  private checkoutShift = 0;
  private readonly operatorHeads = new Map<CheckoutStation, THREE.Vector3>();
  /** Círculo verde no chão (sob o mouse, ou o destino clicado) e o espaço do produto sob o mouse. */
  private readonly walkMarker = createWalkMarker();
  private readonly slotHighlight = createSlotHighlight();
  private hoverPoint: Point | null = null;
  private destination: Point | null = null;
  private hoverSlot: ProductSlot | null = null;
  /** Loja 3D da equipe (os produtos trazem estoque): mostra o destaque do espaço ao passar o mouse. */
  private readonly isStaff: boolean;
  /** Raio do corpo na colisão: o avatar da equipe; o cliente (sem avatar) só tem o ponto de vista. */
  private readonly bodyRadius: number;
  /** Do cliente ao meio do carrinho, e os pontos do carrinho conferidos na colisão. */
  private readonly cartOffset: number;
  private readonly cartSamples: number[];
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private idleSeconds = 0;
  /** O foco só volta depois de o avatar andar: quem saiu dele arrastando a tela para olhar em volta não é puxado de volta. */
  private isFocusArmed = false;
  private readonly focusPosition = new THREE.Vector3();
  private readonly focusTarget = new THREE.Vector3();
  private frame = 0;
  private lastTime = 0;
  private sincePosition = 0;
  private press: {
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    isDrag: boolean;
    pointerId: number;
  } | null = null;
  private isDisposed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly loja: LojaV1,
    private look: AvatarLook,
    private readonly onEvent: (event: StoreEngineEvent) => void,
  ) {
    this.isStaff = Object.values(loja.products).some(
      (product) => product.staff,
    );
    // Cliente e equipe andam do mesmo jeito: pelos olhos, com o carrinho logo à frente.
    this.bodyRadius = CUSTOMER_BODY_RADIUS_M;
    this.cartOffset = CART_OFFSET_M - CUSTOMER_CART_CLOSER_M;
    this.cartSamples = cartSamplesAlong(this.cartOffset);
    try {
      // Celular: menos pixels por ponto e sem antialias. É o que mais pesa na placa de vídeo.
      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      this.renderer = new THREE.WebGLRenderer({
        antialias: !isTouch,
        powerPreference: "high-performance",
      });
    } catch {
      throw new WebGLUnavailableError("WebGL indisponível");
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Recortes por planos (vão das pernas do operador no caixa).
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.style.display = "block";
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color("#dfe7f1");
    this.environmentTarget = createEnvironmentTarget(this.renderer);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = DEFAULT_ENV_INTENSITY;
    const sky = new THREE.HemisphereLight("#ffffff", "#9aa6b5", 0.85);
    const sun = new THREE.DirectionalLight("#ffffff", 0.9);
    sun.position.set(10, 20, 8);
    // As luzes valem também para a passada do carrinho (visão dos olhos).
    sky.layers.enable(CART_LAYER);
    sun.layers.enable(CART_LAYER);
    this.scene.add(sky, sun);

    // A câmera da loja vê o teto e as placas (a foto de cima para o mapa não).
    this.firstPerson.camera.layers.enable(OVERHEAD_LAYER);
    this.walkMap = StoreWalkMap.fromLoja(loja);
    this.store = buildStore(loja);
    // A equipe também é obstáculo: o avatar não atravessa o repositor nem entra na cadeira do operador (o assento e o
    // encosto ficam um pouco atrás do quadril dele).
    for (const spot of this.staffSpots()) {
      const back = spot.role === "caixa" ? OPERATOR_CHAIR_BACK_M : 0;
      this.walkMap.obstacles.push({
        cx: spot.position.x - Math.sin(spot.yaw) * back,
        cz: spot.position.z - Math.cos(spot.yaw) * back,
        halfLength: STAFF_HALF_SIZE_M,
        halfWidth: STAFF_HALF_SIZE_M,
        angle: -spot.yaw,
      });
    }
    this.watchRealFootprints();
    this.scene.add(this.store.root);
    this.products = new StoreProducts(loja, this.store.slots);
    this.products.onDetailReady = (productId) => {
      if (this.pileIds.includes(productId)) this.rebuildPile();
    };
    this.scene.add(this.products.group, this.walkMarker, this.slotHighlight);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    this.renderer.domElement.addEventListener(
      "pointerleave",
      this.handlePointerLeave,
    );
    this.renderer.domElement.addEventListener(
      "pointerdown",
      this.handlePointerDown,
    );
    this.renderer.domElement.addEventListener(
      "pointermove",
      this.handlePointerMove,
    );
    this.renderer.domElement.addEventListener(
      "pointerup",
      this.handlePointerUp,
    );
    this.renderer.domElement.addEventListener(
      "pointercancel",
      this.handlePointerCancel,
    );
    void this.loadPlayer();
    this.frame = requestAnimationFrame(this.tick);
  }

  /** Joystick da tela: y para frente, x gira. De -1 a 1. */
  setMoveInput(x: number, y: number) {
    this.joystick.x = x;
    this.joystick.y = y;
    if (Math.hypot(x, y) > 0.1 && this.player) {
      this.player.route = [];
      this.destination = null;
    }
  }

  setViewMode(viewMode: StoreViewMode) {
    this.viewMode = viewMode;
  }

  /** Leva o avatar até o ponto da planta (mapa ampliado, RF-11). */
  walkTo(target: Point): boolean {
    if (!this.player) return false;
    const from = { x: this.player.position.x, z: this.player.position.z };
    // Pelo meio do corredor, com folga para o carrinho virar; sem passagem larga, pelo caminho justo.
    const roomy = this.walkMap.path(from, target, ROUTE_CLEARANCE_M);
    const route = roomy ?? this.walkMap.path(from, target);
    if (!route) return false;
    const straight = this.walkMap.straighten(
      route,
      roomy ? ROUTE_CLEARANCE_M : undefined,
    );
    // O caminho com folga termina no meio do corredor: o último trecho vai até o ponto tocado, se dá para chegar reto.
    const last = straight[straight.length - 1];
    if (
      this.walkMap.isWalkable(target.x, target.z) &&
      this.walkMap.isClearLine(last, target)
    )
      straight.push(target);
    this.player.route = straight.slice(1);
    return true;
  }

  /** Busca de produto: anda até a frente da prateleira dele; parado lá, a prateleira entra em foco sozinha. */
  goToProduct(productId: string): boolean {
    const slot = this.store.slots.find(
      (candidate) => candidate.productId === productId,
    );
    if (!slot) return false;
    const front = new THREE.Vector3(Math.sin(slot.yaw), 0, Math.cos(slot.yaw));
    const target = slot.position.clone().addScaledVector(front, 1.3);
    this.focus = null;
    this.checkoutFocus = null;
    this.stopScan();
    return this.walkTo({ x: target.x, z: target.z });
  }

  get playerPosition(): StorePlayerPosition | null {
    return this.player
      ? {
          x: this.player.position.x,
          z: this.player.position.z,
          facing: this.player.facing,
        }
      : null;
  }

  onPosition(listener: (position: StorePlayerPosition) => void): () => void {
    this.positionListeners.add(listener);
    return () => this.positionListeners.delete(listener);
  }

  setLook(look: AvatarLook) {
    this.look = look;
    if (!this.player || !this.characters) return;
    void this.library.loadPeople([personModelOf(look)]).then(() => {
      if (!this.player || !this.characters || this.isDisposed) return;
      const { position, facing, route, cart } = this.player;
      this.scene.remove(this.player.rig.root);
      this.player = {
        ...this.player,
        rig: this.buildRig(look, cart),
        position,
        facing,
        route,
      };
    });
  }

  /** O estúdio mostra todas as roupas: baixa os outros modelos só quando ele abre. */
  async prepareStudio() {
    await this.library.loadPeople();
  }

  openStudio(host: HTMLElement, look: AvatarLook): StudioPreview | null {
    if (!this.characters) return null;
    return new StudioPreview(host, this.characters, look);
  }

  characterThumbnail(look: AvatarLook, region: CharacterRegion): string | null {
    if (!this.characters || this.isDisposed) return null;
    const cacheKey = `look:${region}:${JSON.stringify(look)}`;
    this.thumbnails ??= new ThumbnailStage();
    const cached = this.thumbnails.cached(cacheKey);
    if (cached) return cached;
    const rig = this.characters.build(look);
    rig.update(0, false);
    return this.thumbnails.photographCharacter(cacheKey, rig.root, region);
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    this.renderer.domElement.removeEventListener(
      "pointerleave",
      this.handlePointerLeave,
    );
    this.renderer.domElement.removeEventListener(
      "pointerdown",
      this.handlePointerDown,
    );
    this.renderer.domElement.removeEventListener(
      "pointermove",
      this.handlePointerMove,
    );
    this.renderer.domElement.removeEventListener(
      "pointerup",
      this.handlePointerUp,
    );
    this.renderer.domElement.removeEventListener(
      "pointercancel",
      this.handlePointerCancel,
    );
    this.staff.forEach((member) => {
      member.tag.material.map?.dispose();
      member.tag.material.dispose();
      this.scene.remove(member.rig.root);
    });
    this.stopScan();
    this.scanItemGeometry.dispose();
    for (const resource of this.cartSignResources) resource.dispose();
    for (const flight of this.flights) this.scene.remove(flight.mesh);
    this.pileGeometry.dispose();
    this.products.dispose();
    this.store.dispose();
    this.tradeMaterials.dispose();
    this.thumbnails?.dispose();
    this.library.dispose();
    this.environmentTarget.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.positionListeners.clear();
  }

  private async loadPlayer() {
    try {
      await this.library.loadPeople([personModelOf(this.look)]);
      if (this.isDisposed || !this.library.people) return;
      this.characters = new CharacterFactory(this.library.people);
      const cart = new THREE.Group();
      cart.add(this.cartPile);
      void this.attachCartModel(cart);
      // Entra pela porta, olhando para dentro da loja.
      const { entrance, store } = this.loja;
      const inward = new THREE.Vector2(
        store.widthM / 2 - entrance.x,
        store.lengthM / 2 - entrance.y,
      ).normalize();
      const start = this.findStart();
      this.player = {
        rig: this.buildRig(this.look, cart),
        cart,
        position: new THREE.Vector3(start.x, 0, start.z),
        facing: Math.atan2(inward.x, inward.y),
        isWalking: false,
        route: [],
      };
      void this.loadStaff();
      this.onEvent({ type: "ready" });
    } catch (error) {
      if (!this.isDisposed)
        this.onEvent({
          type: "error",
          message:
            error instanceof Error
              ? error.message
              : "Não foi possível abrir a loja.",
        });
    }
  }

  /** Ponto livre perto da entrada (a porta pode estar rente à parede). */
  private findStart(): Point {
    const { entrance, store } = this.loja;
    const toward = {
      x: store.widthM / 2 - entrance.x,
      z: store.lengthM / 2 - entrance.y,
    };
    const length = Math.hypot(toward.x, toward.z) || 1;
    // Começa uns passos para dentro: rente à porta, a câmera de trás ficaria presa na parede, colada no avatar.
    for (let step = 9; step < 60; step++) {
      const point = {
        x: entrance.x + (toward.x / length) * step * 0.4,
        z: entrance.y + (toward.z / length) * step * 0.4,
      };
      if (this.walkMap.isWalkable(point.x, point.z)) return point;
    }
    return { x: store.widthM / 2, z: store.lengthM / 2 };
  }

  /** Avatar com o carrinho na frente, a alça na mão (RF-2). */
  private buildRig(look: AvatarLook, cart: THREE.Group | null): CharacterRig {
    const rig = this.characters!.build(look);
    if (cart) {
      cart.position.set(0, 0, this.cartOffset);
      cart.scale.setScalar(CART_SCALE);
      rig.root.add(cart);
      // As duas mãos na alça do carrinho.
      const handleZ = this.cartOffset - CART_HANDLE_BACK_M;
      rig.setReach({
        left: new THREE.Vector3(HAND_SPREAD_M, CART_HANDLE_Y_M, handleZ),
        right: new THREE.Vector3(-HAND_SPREAD_M, CART_HANDLE_Y_M, handleZ),
      });
    }
    this.scene.add(rig.root);
    return rig;
  }

  private tick = (time: number) => {
    if (this.isDisposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const delta = Math.min(0.05, (time - (this.lastTime || time)) / 1000);
    this.lastTime = time;
    if (document.hidden) return;
    this.updatePlayer(delta);
    this.updateMarkers(time);
    this.updateStaff(delta);
    this.updateScan(delta);
    const viewer =
      this.player?.position ??
      new THREE.Vector3(this.loja.entrance.x, 0, this.loja.entrance.y);
    this.products.update(delta, viewer);
    this.updateFlights(delta);
    this.render();
  };

  /**
   * Pelos olhos, o carrinho é desenhado por último e por cima de tudo (como a arma num jogo em primeira pessoa):
   * nenhuma prateleira entra na frente dele. De trás, uma passada só, com o carrinho junto da loja.
   */
  private render() {
    const camera = this.firstPerson.camera;
    if (this.viewMode !== "avatar" || this.focus || this.checkoutFocus) {
      camera.layers.enable(CART_LAYER);
      this.renderer.render(this.scene, camera);
      return;
    }
    camera.layers.disable(CART_LAYER);
    this.renderer.render(this.scene, camera);
    // Fundo de cor fixa limpa a tela em toda passada: sai durante a do carrinho, para não apagar a loja.
    const background = this.scene.background;
    this.scene.background = null;
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    camera.layers.set(CART_LAYER);
    this.renderer.render(this.scene, camera);
    this.renderer.autoClear = true;
    camera.layers.set(0);
    camera.layers.enable(OVERHEAD_LAYER);
    this.scene.background = background;
  }

  private updatePlayer(delta: number) {
    const player = this.player;
    if (!player) return;
    let forward = this.joystick.y;
    let turn = this.joystick.x;
    this.keys.forEach((key) => {
      const [right, up] = MOVE_KEYS[key] ?? [0, 0];
      forward += up;
      turn += right;
    });
    forward = THREE.MathUtils.clamp(forward, -1, 1);
    turn = THREE.MathUtils.clamp(turn, -1, 1);
    let moveX = 0;
    let moveZ = 0;
    const isSteering = Math.abs(forward) > 0.05 || Math.abs(turn) > 0.05;
    // Mexeu no joystick (ou nas setas): sai do foco e o avatar volta a aparecer.
    if (isSteering || player.route.length) {
      this.focus = null;
      this.checkoutFocus = null;
      this.stopScan();
      this.idleSeconds = 0;
    } else this.idleSeconds += delta;
    if (isSteering) {
      player.route = [];
      this.destination = null;
      // Girar com o carrinho encostado na gôndola não pode enfiar o carrinho nela: o cliente dá uma ré do tamanho
      // exato que o giro pede e gira no próprio eixo, até ficar de frente para os produtos.
      if (Math.abs(turn) > 0.05)
        this.turnPlayer(player.facing - turn * TURN_SPEED * delta);
      moveX = Math.sin(player.facing) * forward * WALK_SPEED_M * delta;
      moveZ = Math.cos(player.facing) * forward * WALK_SPEED_M * delta;
    } else if (player.route.length) {
      const target = player.route[0];
      const dx = target.x - player.position.x;
      const dz = target.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.15) {
        player.route.shift();
        if (player.route.length === 0) {
          this.destination = null;
          this.onEvent({ type: "arrived" });
        }
      } else {
        // Como uma pessoa: vira para o próximo ponto e anda para a frente, mais devagar enquanto ainda está virando.
        const heading = Math.atan2(dx, dz);
        // O giro do caminho também confere o carrinho: perto da prateleira, dá a ré que precisa em vez de entrar.
        this.turnPlayer(
          turnToward(player.facing, heading, delta * ROUTE_TURN_SPEED),
        );
        const alignment = Math.max(0, Math.cos(heading - player.facing));
        const step = Math.min(distance, WALK_SPEED_M * delta) * alignment;
        moveX = Math.sin(player.facing) * step;
        moveZ = Math.cos(player.facing) * step;
      }
    }
    const before = { x: player.position.x, z: player.position.z };
    // Corpo e carrinho batem em tudo, no joystick e no caminho tocado no mapa.
    const next = this.moveWithCart(before, moveX, moveZ, player.facing);
    // O caminho foi calculado para o corpo: se o carrinho bateu e não dá mais para seguir, para ali.
    if (
      player.route.length &&
      Math.hypot(moveX, moveZ) > 0.001 &&
      Math.hypot(next.x - before.x, next.z - before.z) < 0.0005
    ) {
      player.route = [];
      this.destination = null;
      this.onEvent({ type: "arrived" });
    }
    player.position.set(next.x, 0, next.z);
    const moved = Math.hypot(next.x - before.x, next.z - before.z);
    player.isWalking = moved > 0.001;
    // Passada no ritmo do deslocamento: sem isso as pernas andam devagar e o corpo desliza ("pés amarrados").
    const walkRate = THREE.MathUtils.clamp(
      moved / Math.max(delta, 1e-3) / WALK_CLIP_SPEED_M,
      0.6,
      2.2,
    );
    player.rig.root.position.copy(player.position);
    player.rig.root.rotation.y = player.facing;
    if (player.isWalking) this.isFocusArmed = true;
    if (
      !this.focus &&
      !this.checkoutFocus &&
      this.isFocusArmed &&
      this.idleSeconds >= FOCUS_AFTER_SECONDS
    ) {
      // Parou no lado do cliente de um caixa aberto: é atendido (vale mais que a prateleira ao lado).
      this.checkoutFocus = this.nearestCheckout(player.position);
      if (this.checkoutFocus) this.startScan(this.checkoutFocus);
      if (this.focus || this.checkoutFocus) this.isFocusArmed = false;
    }
    // Na 1ª pessoa o corpo some; o carrinho continua na frente, como quem empurra. Com a prateleira em foco, tudo some.
    player.rig.root.visible = !this.focus && !this.checkoutFocus;
    player.rig.root.children.forEach((child) => {
      if (child !== player.cart) child.visible = this.viewMode === "behind";
    });
    player.rig.update(delta, player.isWalking, walkRate);
    if (!this.checkoutFocus && this.firstPerson.camera.view?.enabled) {
      this.checkoutShift = 0;
      this.firstPerson.camera.clearViewOffset();
    }
    if (this.checkoutFocus) this.frameCheckout(this.checkoutFocus, delta);
    else if (this.focus) this.frameShelf(this.focus, delta);
    else {
      this.firstPerson.update(
        player.position,
        player.facing,
        this.viewMode === "behind",
      );
      if (this.viewMode === "avatar") {
        // Nos olhos, um passo atrás e olhando um pouco para baixo: o carrinho aparece embaixo da tela, como quem empurra.
        const camera = this.firstPerson.camera;
        const viewBack = CUSTOMER_VIEW_BACK_M;
        camera.position.x -= Math.sin(player.facing) * viewBack;
        camera.position.z -= Math.cos(player.facing) * viewBack;
        camera.position.y = CART_VIEW_EYE_M;
        camera.rotation.x += CART_VIEW_TILT;
      }
      this.keepCameraInside();
    }
    this.sincePosition += delta;
    if (this.sincePosition >= POSITION_EVENT_SECONDS) {
      this.sincePosition = 0;
      const position = {
        x: player.position.x,
        z: player.position.z,
        facing: player.facing,
      };
      this.positionListeners.forEach((listener) => {
        listener(position);
      });
    }
  }

  /**
   * Enquadra a prateleira na tela: a câmera vai para a frente dela, na metade da altura, longe o bastante para caber a
   * largura (celular em pé é estreito: a largura é que manda) e a altura.
   */
  /** Caixa aberto mais perto, com o avatar no lado do cliente (até 1,4 m do lugar de ser atendido). */
  private nearestCheckout(position: THREE.Vector3): CheckoutStation | null {
    let best: CheckoutStation | null = null;
    let bestDistance = CHECKOUT_RANGE_M;
    for (const spot of this.store.staffSpots) {
      if (!spot.checkout) continue;
      const distance = Math.hypot(
        position.x - spot.checkout.customer.x,
        position.z - spot.checkout.customer.z,
      );
      if (distance < bestDistance) {
        bestDistance = distance;
        best = spot.checkout;
      }
    }
    return best;
  }

  /**
   * A vista de quem está sendo atendido, à altura dos olhos. A equipe vê o operador e a tela do PDV lado a lado; o
   * cliente olha para a cabeça do operador, deslocada para o alto à direita, logo abaixo do balão de fala e fora da
   * maquininha (a mesma posição na tela em qualquer celular).
   */
  private frameCheckout(station: CheckoutStation, delta: number) {
    const camera = this.firstPerson.camera;
    const blend = 1 - Math.exp(-delta * 5);
    camera.position.lerp(station.eye, blend);
    const target = this.isStaff ? station.target : this.operatorHeadOf(station);
    if (!this.isStaff) {
      this.checkoutShift += (1 - this.checkoutShift) * blend;
      const height = 1000;
      const width = height * camera.aspect;
      camera.setViewOffset(
        width,
        height,
        (0.5 - OPERATOR_HEAD_SCREEN_X) * width * this.checkoutShift,
        (0.5 - OPERATOR_HEAD_SCREEN_Y) * height * this.checkoutShift,
        width,
        height,
      );
    }
    const look = new THREE.Matrix4().lookAt(camera.position, target, camera.up);
    camera.quaternion.slerp(
      new THREE.Quaternion().setFromRotationMatrix(look),
      blend,
    );
  }

  /**
   * Onde fica a cabeça do operador do caixa, medida uma vez (sentado, antes de se mexer): a câmera não acompanha o
   * balanço dele ao passar os produtos. Sem o osso, a altura de uma pessoa sentada.
   */
  private operatorHeadOf(station: CheckoutStation): THREE.Vector3 {
    const cached = this.operatorHeads.get(station);
    if (cached) return cached;
    const member = this.staff.find((item) => item.checkout === station);
    // Operador ainda carregando: olha para o balcão e mede de novo no próximo quadro.
    if (!member) return station.target;
    const head = new THREE.Vector3();
    const bone = member.rig.root.getObjectByName("Head");
    if (bone) bone.getWorldPosition(head);
    else head.copy(member.rig.root.position).add(new THREE.Vector3(0, 1.25, 0));
    this.operatorHeads.set(station, head);
    return head;
  }

  /**
   * "Finalizar compra": o avatar aparece no lugar do cliente do caixa aberto mais perto, olhando para o operador, e
   * já é atendido. Andar até o caixa continua valendo; este é o caminho rápido. `false` se não há caixa aberto.
   */
  /**
   * O carrinho de supermercado de verdade (modelo do 3D Warehouse), com a marca da loja na grade da frente. Chega
   * depois do avatar; sem o arquivo, fica o carrinho desenhado.
   */
  private async attachCartModel(cart: THREE.Group) {
    const { catalog, store } = this.loja;
    try {
      const model = (await loadModel(CART_MODEL_FILE)).clone(true);
      if (this.isDisposed) return;
      // O modelo tem a frente em +x; o carrinho do avatar anda para +z.
      model.rotation.y = -Math.PI / 2;
      cart.add(model);
      this.cartSignResources = addCartBrand(cart, {
        name: catalog.name || store.name,
        color:
          catalog.themeColor && /^#[0-9a-f]{6}$/i.test(catalog.themeColor)
            ? catalog.themeColor
            : "#2563eb",
        logoUrl: catalog.logoUrl,
      });
    } catch {
      const drawn = buildTradeDecor("shopping-cart", this.tradeMaterials);
      if (drawn && !this.isDisposed) cart.add(...drawn.children);
    }
    toCartLayer(cart);
  }

  /**
   * Fotos de cima para o mapa da loja: a loja inteira com os móveis reais (sem teto, luminárias e placas) e o
   * carrinho real. Tiradas uma vez, depois que os móveis carregaram. A do carrinho tem a frente para baixo (+z).
   */
  /** Medida do carrinho no chão (m) e a distância do avatar ao meio dele: para desenhar o carrinho no mapa. */
  get cartFootprint() {
    return {
      widthM: CART_MODEL_WIDTH_M * CART_SCALE,
      lengthM: CART_MODEL_LENGTH_M * CART_SCALE,
      aheadM: this.cartOffset,
    };
  }

  async topView(): Promise<{ store: string; cart: string | null } | null> {
    const pending = this.store.root.children
      .map((group) => group.userData.modelReady as Promise<unknown> | undefined)
      .filter((ready): ready is Promise<unknown> => !!ready);
    await Promise.all(pending);
    if (this.isDisposed) return null;
    const { widthM, lengthM } = this.loja.store;
    // O avatar, as marcas de toque e os crachás da equipe não entram na foto.
    const hidden = [
      this.walkMarker,
      this.slotHighlight,
      ...(this.player ? [this.player.rig.root] : []),
      ...this.staff.map((member) => member.tag),
    ].filter((object) => object.visible);
    for (const object of hidden) object.visible = false;
    // Piso mais escuro só na foto: gôndola branca em piso claro sumia no mapa.
    const floor = this.scene.getObjectByName(STORE_FLOOR_NAME) as
      | THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
      | undefined;
    const floorColor = floor?.material.color.clone();
    floor?.material.color.set(TOP_VIEW_FLOOR_COLOR);
    const store = this.snapshot(this.scene, widthM, lengthM, {
      x: widthM / 2,
      z: lengthM / 2,
    });
    if (floor && floorColor) floor.material.color.copy(floorColor);
    for (const object of hidden) object.visible = true;
    const cart = await this.cartSnapshot();
    return { store, cart };
  }

  private async cartSnapshot(): Promise<string | null> {
    try {
      const model = (await loadModel(CART_MODEL_FILE)).clone(true);
      model.rotation.y = -Math.PI / 2;
      const scene = new THREE.Scene();
      scene.add(model, new THREE.HemisphereLight("#ffffff", "#9aa6b5", 1.6));
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      return this.snapshot(scene, size.x, size.z, center, true);
    } catch {
      return null;
    }
  }

  /** Foto de cima (câmera ortográfica, frente da loja embaixo) de uma área `widthM × lengthM` em volta de `center`. */
  private snapshot(
    scene: THREE.Scene,
    widthM: number,
    lengthM: number,
    center: { x: number; z: number },
    isTransparent = false,
  ): string {
    const longest = Math.max(widthM, lengthM);
    const width = Math.max(8, Math.round((widthM / longest) * TOP_VIEW_PX));
    const height = Math.max(8, Math.round((lengthM / longest) * TOP_VIEW_PX));
    const camera = new THREE.OrthographicCamera(
      -widthM / 2,
      widthM / 2,
      lengthM / 2,
      -lengthM / 2,
      0.1,
      100,
    );
    // Olhando para baixo com o "para cima" da tela em -z: x para a direita e z para baixo, como a planta do mapa.
    camera.up.set(0, 0, -1);
    camera.position.set(center.x, 30, center.z);
    camera.lookAt(center.x, 0, center.z);
    camera.layers.set(0);
    const target = new THREE.WebGLRenderTarget(width, height);
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const background = scene.background;
    if (isTransparent) scene.background = null;
    const clearAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearAlpha(isTransparent ? 0 : 1);
    this.renderer.setRenderTarget(target);
    this.renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearAlpha(clearAlpha);
    scene.background = background;
    target.dispose();
    // O WebGL lê de baixo para cima: vira as linhas para a imagem ficar em pé.
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return "";
    const image = context.createImageData(width, height);
    for (let row = 0; row < height; row++)
      image.data.set(
        pixels.subarray(
          (height - 1 - row) * width * 4,
          (height - row) * width * 4,
        ),
        row * width * 4,
      );
    context.putImageData(image, 0, 0);
    return canvas.toDataURL(isTransparent ? "image/png" : "image/jpeg", 0.88);
  }

  /** Os produtos do carrinho do catálogo: aparecem dentro do carrinho que o avatar empurra. */
  setCartPile(productIds: readonly string[]) {
    this.pileIds = productIds;
    this.rebuildPile();
  }

  /**
   * "Colocar no carrinho": sai da prateleira (a câmera volta para o avatar) e o produto pula da fileira dele, em arco,
   * para dentro do carrinho.
   */
  throwToCart(productId: string): boolean {
    const player = this.player;
    if (!player?.cart) return false;
    const appearance = this.products.appearanceOf(productId, player.position);
    if (!appearance) return false;
    this.focus = null;
    this.isFocusArmed = false;
    const mesh = this.pileMesh(appearance.material, appearance.aspect);
    mesh.position.copy(appearance.from);
    this.scene.add(mesh);
    const landed = this.pileIds.filter(
      (id) => id !== productId && !this.isFlying(id),
    ).length;
    this.flights.push({
      productId,
      mesh,
      from: appearance.from,
      slot: Math.min(landed + this.flights.length, PILE_MAX - 1),
      elapsed: 0,
    });
    this.rebuildPile();
    return true;
  }

  goToCheckout(): boolean {
    const player = this.player;
    if (!player) return false;
    let best: CheckoutStation | null = null;
    let bestDistance = Infinity;
    for (const spot of this.store.staffSpots) {
      if (!spot.checkout) continue;
      const distance = player.position.distanceTo(spot.checkout.customer);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = spot.checkout;
      }
    }
    if (!best) return false;
    player.route = [];
    this.destination = null;
    this.focus = null;
    player.position.set(best.customer.x, 0, best.customer.z);
    // Na fila, o carrinho fica ao longo do balcão; virado para ele, entraria no balcão.
    const laneFacings = [best.laneFacing, best.laneFacing + Math.PI];
    player.facing =
      laneFacings.find((facing) =>
        this.canStand(best.customer.x, best.customer.z, facing),
      ) ?? best.laneFacing;
    player.rig.root.position.copy(player.position);
    player.rig.root.rotation.y = player.facing;
    this.isFocusArmed = false;
    this.idleSeconds = 0;
    this.checkoutFocus = best;
    this.startScan(best);
    // Sem voo de câmera: aparece direto nos olhos do cliente.
    const camera = this.firstPerson.camera;
    camera.position.copy(best.eye);
    camera.lookAt(best.target);
    return true;
  }

  /** Carrinho de quem está na loja: o operador passa estes produtos no caixa (a tela só mostra o que passou). */
  setCheckoutCart(lines: readonly CheckoutLine[]) {
    this.cartLines = lines;
  }

  private drawScreen(station: CheckoutStation, lines: readonly CheckoutLine[]) {
    drawCheckoutScreen(station.screen.canvas, station.label, lines);
    station.screen.texture.needsUpdate = true;
  }

  /** O cliente chegou ao caixa: o operador começa a passar os produtos do carrinho. */
  private startScan(station: CheckoutStation) {
    const member = this.staff.find((item) => item.checkout === station);
    this.stopScan();
    if (!member) return;
    this.drawScreen(station, []);
    this.scan = {
      station,
      rig: member.rig,
      lines: this.cartLines,
      index: 0,
      elapsed: 0,
      item: null,
      passed: [],
      isDone: false,
    };
    this.onEvent({
      type: "checkout",
      active: true,
      done: false,
      screen: station.screen.canvas,
    });
  }

  /** O cliente saiu do caixa: tira os produtos do balcão e a tela volta ao "Bem-vindo". */
  private stopScan() {
    const scan = this.scan;
    if (!scan) return;
    scan.rig.setReach(null);
    for (const mesh of [scan.item, ...scan.passed]) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
    this.drawScreen(scan.station, []);
    this.scan = null;
    this.onEvent({
      type: "checkout",
      active: false,
      done: false,
      screen: null,
    });
  }

  /**
   * Um produto por vez: aparece no balcão do lado direito do operador, ele pega com as duas mãos, passa pelo leitor
   * (a tela soma o item) e deixa do lado esquerdo, empilhando.
   */
  private updateScan(delta: number) {
    const scan = this.scan;
    if (!scan) return;
    if (scan.index >= scan.lines.length) {
      scan.rig.setReach(null);
      if (!scan.isDone) {
        scan.isDone = true;
        this.onEvent({
          type: "checkout",
          active: true,
          done: true,
          screen: scan.station.screen.canvas,
        });
      }
      return;
    }
    const { station } = scan;
    scan.elapsed += delta;
    if (!scan.item) {
      const line = scan.lines[scan.index];
      scan.item = new THREE.Mesh(
        this.scanItemGeometry,
        new THREE.MeshStandardMaterial({
          color: colorOfName(line.name),
          roughness: 0.6,
        }),
      );
      scan.item.position.copy(station.pickup);
      this.scene.add(scan.item);
      scan.elapsed = 0;
    }
    const item = scan.item;
    const t = scan.elapsed;
    // 0–0,8 s: o produto anda pela esteira até o operador; 0,8–1,0 s: ele pega; 1,0–1,4 s: passa no leitor (bipa);
    // 1,4–1,8 s: deixa na área de ensacar, empilhando.
    const restingIndex = scan.passed.length;
    const bagging = station.bagging
      .clone()
      .add(
        new THREE.Vector3(
          ((restingIndex % 2) - 0.5) * 0.16,
          Math.floor(restingIndex / 2) * 0.12,
          0,
        ),
      );
    if (t < 0.8)
      item.position.lerpVectors(station.pickup, station.grab, t / 0.8);
    else if (t < 1.0) item.position.copy(station.grab);
    else if (t < 1.4)
      item.position.lerpVectors(
        station.grab,
        station.scanner,
        smooth((t - 1.0) / 0.4),
      );
    else if (t < 1.8)
      item.position.lerpVectors(
        station.scanner,
        bagging,
        smooth((t - 1.4) / 0.4),
      );
    // Bipou no leitor: a tela soma o produto.
    if (t >= 1.4 && t - delta < 1.4)
      this.drawScreen(station, scan.lines.slice(0, scan.index + 1));
    // As mãos vão ao produto quando ele chega perto (antes disso ficam no colo).
    if (t >= 0.6) {
      const hands = scan.rig.root.worldToLocal(item.position.clone());
      scan.rig.setReach({
        left: hands.clone().add(new THREE.Vector3(0.08, 0.02, -0.04)),
        right: hands.clone().add(new THREE.Vector3(-0.08, 0.02, -0.04)),
      });
    } else scan.rig.setReach(null);
    if (t >= 1.9) {
      item.position.copy(bagging);
      scan.passed.push(item);
      scan.item = null;
      scan.index++;
    }
  }

  private frameShelf(face: ShelfFace, delta: number) {
    const camera = this.firstPerson.camera;
    const fitHeight = (face.height / 2 + 0.15) / HALF_FOV_TAN;
    const fitWidth = (face.width / 2 + 0.15) / (HALF_FOV_TAN * camera.aspect);
    const distance = THREE.MathUtils.clamp(
      Math.max(fitHeight, fitWidth),
      1,
      4.5,
    );
    this.focusTarget.copy(face.center);
    this.focusPosition.set(
      face.center.x + Math.sin(face.yaw) * distance,
      face.center.y,
      face.center.z + Math.cos(face.yaw) * distance,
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

  private isFlying(productId: string): boolean {
    return this.flights.some((flight) => flight.productId === productId);
  }

  /** Um produto no tamanho do carrinho, com o mesmo desenho da prateleira. */
  private pileMesh(material: THREE.Material, aspect: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.pileGeometry, material);
    const height = Math.min(PILE_ITEM_HEIGHT_M, PILE_ITEM_WIDTH_M / aspect);
    mesh.scale.set(height * aspect, height, 1);
    mesh.userData.pileHeight = height;
    return mesh;
  }

  /** Onde o produto `slot` fica no fundo do carrinho (coordenadas do carrinho): fileiras de 3, depois uma camada por cima. */
  private pileSpot(slot: number, height: number): THREE.Vector3 {
    const column = slot % PILE_COLUMNS;
    const row = Math.floor(slot / PILE_COLUMNS) % PILE_ROWS;
    const layer = Math.floor(slot / (PILE_COLUMNS * PILE_ROWS));
    return new THREE.Vector3(
      (column - 1) * 0.14,
      CART_FLOOR_Y_M + PILE_LIFT_M + height / 2 + layer * 0.12,
      -0.02 + row * 0.17,
    );
  }

  /** Redesenha os produtos parados no carrinho (os que estão no ar entram quando pousam). */
  private rebuildPile() {
    this.cartPile.clear();
    const landed = this.pileIds
      .filter((id) => !this.isFlying(id))
      .slice(-PILE_MAX);
    const viewer = this.player?.position ?? new THREE.Vector3();
    landed.forEach((productId, slot) => {
      const appearance = this.products.appearanceOf(productId, viewer);
      if (!appearance) return;
      const mesh = this.pileMesh(appearance.material, appearance.aspect);
      mesh.position.copy(this.pileSpot(slot, mesh.userData.pileHeight));
      // Virado para quem empurra, cada um levemente torto, como jogado no carrinho.
      mesh.rotation.set(-0.35, Math.PI + ((slot % 3) - 1) * 0.25, 0);
      mesh.layers.set(CART_LAYER);
      this.cartPile.add(mesh);
    });
  }

  /** Arco da prateleira até o fundo do carrinho, girando; ao pousar, entra na pilha. */
  private updateFlights(delta: number) {
    const cart = this.player?.cart;
    if (!cart || !this.flights.length) return;
    cart.updateWorldMatrix(true, false);
    let hasLanded = false;
    this.flights = this.flights.filter((flight) => {
      flight.elapsed += delta;
      const progress = Math.min(1, flight.elapsed / FLIGHT_SECONDS);
      const target = cart.localToWorld(
        this.pileSpot(flight.slot, flight.mesh.userData.pileHeight),
      );
      const eased = 1 - (1 - progress) ** 2;
      flight.mesh.position
        .lerpVectors(flight.from, target, eased)
        .setY(
          THREE.MathUtils.lerp(flight.from.y, target.y, eased) +
            Math.sin(progress * Math.PI) * FLIGHT_ARC_M,
        );
      flight.mesh.rotation.set(0, progress * Math.PI * 2, 0);
      if (progress < 1) return true;
      this.scene.remove(flight.mesh);
      hasLanded = true;
      return false;
    });
    if (hasLanded) this.rebuildPile();
  }

  /** Caixas nos checkouts abertos e repositores nas gôndolas, com o crachá da função em cima. */
  /**
   * Equipe com outros modelos de pessoa: o do visitante tem a roupa pintada na textura (trocar a cor não muda nada), e
   * todos ficariam iguais a ele. Baixa depois que a loja abriu, para não atrasar a entrada.
   */
  /** A equipe da cena: o cliente vê só os operadores de caixa (o repositor é coisa da loja da equipe). */
  private staffSpots() {
    return this.isStaff
      ? this.store.staffSpots
      : this.store.staffSpots.filter((spot) => spot.role === "caixa");
  }

  private async loadStaff() {
    if (!this.store.staffSpots.length) return;
    const visitorModel = personModelOf(this.look);
    const staffModels = PERSON_MODEL_KEYS.filter(
      (key) => key !== visitorModel,
    ).slice(0, STAFF_MODEL_COUNT);
    try {
      await this.library.loadPeople(staffModels);
    } catch {
      // Sem os outros modelos, a equipe usa o do visitante (a loja continua).
    }
    if (this.isDisposed) return;
    const loaded = staffModels.filter(
      (key) => this.library.people?.models[key],
    );
    this.buildStaff(loaded.length ? loaded : [visitorModel]);
  }

  private buildStaff(models: readonly (typeof PERSON_MODEL_KEYS)[number][]) {
    if (!this.characters) return;
    this.staffSpots().forEach((spot, index) => {
      const look = {
        ...defaultLook(`loja-staff:${index}`),
        model: models[index % models.length],
      };
      const rig = this.characters!.build(look);
      rig.root.position.copy(spot.position);
      rig.root.rotation.y = spot.yaw;
      // Operador de caixa trabalha sentado no banco atrás do balcão.
      if (spot.role === "caixa") {
        rig.setSeated(true);
        rig.root.position.y = spot.position.y + SEATED_LIFT_M;
      }
      const tag = staffTag(STAFF_ROLE_LABELS[spot.role]);
      tag.position.set(0, 2.15, 0);
      rig.root.add(tag);
      this.scene.add(rig.root);
      this.staff.push({
        rig,
        tag,
        role: spot.role,
        checkout: spot.checkout ?? null,
        untilGesture: 2 + index * 1.7,
      });
    });
  }

  private updateStaff(delta: number) {
    this.staff.forEach((member) => {
      member.untilGesture -= delta;
      // Repositor mexe na prateleira de tempos em tempos; o caixa fica sentado, sem acenar.
      if (member.role === "repositor" && member.untilGesture <= 0) {
        member.rig.playOnce("Interact");
        member.untilGesture = 6 + Math.random() * 6;
      }
      member.rig.update(delta, false);
    });
  }

  /**
   * A menor ré (para trás do carrinho já girado) que deixa o carrinho virar para `facing` sem entrar em nada. `null`
   * quando nem a ré máxima resolve (aí o giro fica parado, como antes).
   */
  /**
   * Gira o cliente para `facing` (joystick, setas, arraste na tela ou caminho tocado) sem enfiar o carrinho em nada:
   * se o carrinho virado não couber, dá a menor ré que resolve; se nem assim, o giro não acontece.
   */
  private turnPlayer(facing: number) {
    const player = this.player;
    if (!player) return;
    if (this.canStand(player.position.x, player.position.z, facing)) {
      player.facing = facing;
      return;
    }
    const backed = this.backOffToTurn(player.position, facing, player.facing);
    if (!backed) return;
    player.position.set(backed.x, 0, backed.z);
    player.facing = facing;
  }

  private backOffToTurn(
    position: THREE.Vector3,
    facing: number,
    currentFacing: number,
  ): Point | null {
    const backX = -Math.sin(facing);
    const backZ = -Math.cos(facing);
    // Já encostado dentro de algo (chegou assim): a ré pode ir até o comprimento do carrinho, para sair.
    const maxDistance = this.canStand(position.x, position.z, currentFacing)
      ? BACK_OFF_MAX_M
      : BACK_OFF_ESCAPE_M;
    for (
      let distance = BACK_OFF_STEP_M;
      distance <= maxDistance + 1e-6;
      distance += BACK_OFF_STEP_M
    ) {
      const x = position.x + backX * distance;
      const z = position.z + backZ * distance;
      if (this.canStand(x, z, facing)) return { x, z };
    }
    return null;
  }

  /** O avatar e o carrinho (meio e frente) cabem neste lugar, olhando para `facing`. */
  private canStand(x: number, z: number, facing: number): boolean {
    if (!this.walkMap.isWalkable(x, z, this.bodyRadius)) return false;
    if (!this.player?.cart) return true;
    // O carrinho é o retângulo real dele (da alça à frente, na largura toda), não círculos folgados: cabe no
    // corredor exatamente onde um carrinho de verdade caberia.
    const forwardX = Math.sin(facing);
    const forwardZ = Math.cos(facing);
    for (const reach of this.cartSamples) {
      for (const side of CART_SAMPLES_ACROSS) {
        const sampleX = x + forwardX * reach + forwardZ * side;
        const sampleZ = z + forwardZ * reach - forwardX * side;
        if (!this.walkMap.isWalkable(sampleX, sampleZ, CART_EDGE_RADIUS_M))
          return false;
      }
    }
    return true;
  }

  /** Anda o que der em cada eixo, contando o carrinho: encostado na gôndola, desliza ao longo dela. */
  private moveWithCart(
    from: Point,
    deltaX: number,
    deltaZ: number,
    facing: number,
  ): Point {
    // Já dentro de um bloqueio (o desenho real carregou com o avatar ali): sai andando, sem ficar preso.
    if (!this.walkMap.isWalkable(from.x, from.z, this.bodyRadius))
      return { x: from.x + deltaX, z: from.z + deltaZ };
    let { x, z } = from;
    if (this.canStand(x + deltaX, z, facing)) x += deltaX;
    if (this.canStand(x, z + deltaZ, facing)) z += deltaZ;
    // Carrinho já encostado em algo (o desenho real carregou depois): só sai de ré, sem entrar mais.
    const isBackingOut =
      deltaX * Math.sin(facing) + deltaZ * Math.cos(facing) < 0;
    if (
      x === from.x &&
      z === from.z &&
      isBackingOut &&
      !this.canStand(x, z, facing)
    )
      return this.walkMap.move(from, deltaX, deltaZ, this.bodyRadius);
    return { x, z };
  }

  /**
   * O mapa da loja tem a pegada do móvel; o desenho real é maior (pontas da gôndola, prateleira da parede que avança).
   * Quando cada modelo carrega, o bloqueio passa a ser o desenho medido.
   */
  private watchRealFootprints() {
    for (const group of this.store.root.children) {
      const ready = group.userData.modelReady as
        | Promise<THREE.Object3D | null>
        | undefined;
      const fixtureIndex = this.loja.fixtures.findIndex(
        (fixture) => fixture.id === group.userData.fixtureId,
      );
      if (!ready || fixtureIndex < 0) continue;
      void ready.then((object) => {
        if (!object || this.isDisposed) return;
        // Medido nas coordenadas do grupo do móvel (centro do retângulo do mapa, já girado).
        const box = new THREE.Box3();
        group.updateWorldMatrix(true, true);
        const toGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
        object.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.visible) return;
          mesh.geometry.computeBoundingBox();
          const part = mesh.geometry.boundingBox;
          if (part)
            box.union(
              part
                .clone()
                .applyMatrix4(
                  new THREE.Matrix4().multiplyMatrices(
                    toGroup,
                    mesh.matrixWorld,
                  ),
                ),
            );
        });
        if (box.isEmpty()) return;
        const fixture = this.loja.fixtures[fixtureIndex];
        const angle = (fixture.rect.rotation * Math.PI) / 180;
        const localX = (box.min.x + box.max.x) / 2;
        const localZ = (box.min.z + box.max.z) / 2;
        this.walkMap.obstacles[fixtureIndex] = {
          cx:
            fixture.rect.x +
            fixture.rect.width / 2 +
            localX * Math.cos(angle) -
            localZ * Math.sin(angle),
          cz:
            fixture.rect.y +
            fixture.rect.height / 2 +
            localX * Math.sin(angle) +
            localZ * Math.cos(angle),
          halfLength: (box.max.x - box.min.x) / 2 + FURNITURE_MARGIN_M,
          halfWidth: (box.max.z - box.min.z) / 2 + FURNITURE_MARGIN_M,
          angle,
        };
      });
    }
  }

  /** A câmera de trás não sai pela parede da loja nem sobe acima do teto. */
  private keepCameraInside() {
    const camera = this.firstPerson.camera.position;
    camera.x = THREE.MathUtils.clamp(
      camera.x,
      0.4,
      this.loja.store.widthM - 0.4,
    );
    camera.z = THREE.MathUtils.clamp(
      camera.z,
      0.4,
      this.loja.store.lengthM - 0.4,
    );
  }

  private resize() {
    const width = this.host.clientWidth || 1;
    const height = this.host.clientHeight || 1;
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.firstPerson.resize(width / height);
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [contenteditable=true]"))
      return;
    const key = event.key.toLowerCase();
    if (!MOVE_KEYS[key]) return;
    event.preventDefault();
    this.keys.add(key);
  };

  private handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.key.toLowerCase());
  };

  private handleBlur = () => {
    this.keys.clear();
    this.joystick.x = 0;
    this.joystick.y = 0;
  };

  private handlePointerDown = (event: PointerEvent) => {
    this.press = {
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      isDrag: false,
      pointerId: event.pointerId,
    };
  };

  /** Arrastar na tela olha em volta: para os lados gira o avatar, para cima e para baixo inclina a vista. */
  /** Mouse parado sobre a loja: o círculo no chão mostra aonde o clique leva; sobre um produto, o espaço dele. */
  private hover(event: PointerEvent) {
    if (event.pointerType !== "mouse") {
      this.hoverPoint = null;
      this.hoverSlot = null;
      return;
    }
    this.setRay(event);
    this.hoverSlot = this.products.pickSlot(this.raycaster);
    this.hoverPoint = this.hoverSlot ? null : this.walkableFloorPoint();
  }

  private setRay(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.firstPerson.camera);
  }

  /** Ponto do chão sob o raio, se der para andar até ele (fora de gôndola, dentro da loja). */
  private walkableFloorPoint(): Point | null {
    const hit = this.raycaster.ray.intersectPlane(
      this.floorPlane,
      new THREE.Vector3(),
    );
    if (!hit || !this.walkMap.isWalkable(hit.x, hit.z)) return null;
    // Uma gôndola entre a câmera e o chão esconde o ponto: não marca o que não se vê.
    const blocker = this.raycaster.intersectObject(this.store.root, true)[0];
    if (
      blocker &&
      blocker.distance < this.raycaster.ray.origin.distanceTo(hit) - 0.05
    )
      return null;
    return { x: hit.x, z: hit.z };
  }

  private updateMarkers(time: number) {
    const point = this.destination ?? this.hoverPoint;
    this.walkMarker.visible = !!point && !this.focus;
    if (point) {
      this.walkMarker.position.set(point.x, 0.02, point.z);
      this.walkMarker.scale.setScalar(markerPulse(time, 0.08));
    }
    // O destaque do espaço é ferramenta da equipe (reposição e planograma); o cliente só toca no produto.
    const slot = this.isStaff ? this.hoverSlot : null;
    const row = slot ? this.products.rowOf(slot) : null;
    this.slotHighlight.visible = !!slot && !!row && row.width > 0;
    if (!slot || !row || row.width <= 0) return;
    // Só a fileira desenhada, no lugar dela (encostada na beira da prateleira).
    const pulse = markerPulse(time, 0.03);
    this.slotHighlight.position.copy(row.center);
    this.slotHighlight.rotation.y = slot.yaw;
    this.slotHighlight.scale.set(
      (row.width + 0.04) * pulse,
      (row.height + 0.03) * pulse,
      0.26,
    );
  }

  private handlePointerLeave = () => {
    this.hoverPoint = null;
    this.hoverSlot = null;
  };

  private handlePointerMove = (event: PointerEvent) => {
    const press = this.press;
    if (!press) {
      this.hover(event);
      return;
    }
    if (press.pointerId !== event.pointerId) return;
    if (
      !press.isDrag &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) > TAP_SLOP_PX
    ) {
      press.isDrag = true;
      // Arrastar para olhar em volta sai do foco da prateleira.
      this.focus = null;
      this.checkoutFocus = null;
      this.stopScan();
      this.renderer.domElement.setPointerCapture(event.pointerId);
    }
    if (!press.isDrag || !this.player) return;
    this.turnPlayer(
      this.player.facing + FirstPersonView.turnOf(event.clientX - press.lastX),
    );
    this.firstPerson.lookUpDown(event.clientY - press.lastY);
    press.lastX = event.clientX;
    press.lastY = event.clientY;
  };

  private handlePointerUp = (event: PointerEvent) => {
    const press = this.press;
    this.press = null;
    if (!press || press.isDrag) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.firstPerson.camera);
    const productId = this.products.pick(this.raycaster);
    if (productId) {
      this.onEvent({ type: "productPick", productId });
      return;
    }
    // Toque no chão livre: o avatar anda até lá.
    const point = this.walkableFloorPoint();
    if (point && this.walkTo(point)) {
      this.focus = null;
      this.checkoutFocus = null;
      this.stopScan();
      this.destination = point;
      this.hoverPoint = null;
    }
  };

  private handlePointerCancel = () => {
    this.press = null;
  };
}

/** Crachá da função acima do operador. */
function staffTag(label: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(15, 23, 42, 0.85)";
  context.beginPath();
  context.roundRect(4, 4, 248, 64, 32);
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = "bold 34px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, 128, 38);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthWrite: false }),
  );
  sprite.scale.set(0.9, 0.25, 1);
  return sprite;
}

/** Gira aos poucos para o ângulo pedido, pelo lado mais curto. */
function turnToward(current: number, target: number, maxStep: number): number {
  let difference = (target - current) % (Math.PI * 2);
  if (difference > Math.PI) difference -= Math.PI * 2;
  if (difference < -Math.PI) difference += Math.PI * 2;
  return current + THREE.MathUtils.clamp(difference, -maxStep, maxStep);
}

/** Suaviza o movimento do produto (sai e chega devagar). */
function smooth(progress: number): number {
  const clamped = THREE.MathUtils.clamp(progress, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

/** Cor estável por produto, para cada caixinha no balcão ter a sua. */
function colorOfName(name: string): string {
  const colors = [
    "#2563eb",
    "#16a34a",
    "#dc2626",
    "#f59e0b",
    "#7c3aed",
    "#0891b2",
  ];
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}
