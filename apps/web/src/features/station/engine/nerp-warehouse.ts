// Galpão da sala NERP (spec 0134): porta-paletes, paletes e caixas do WMS do NERP, em escala real. Milhares de caixas
// cabem porque cada tipo de peça é um InstancedMesh só; a cor de cada endereço (validade) e o destaque da busca são
// cores por instância, sem remontar nada.
import * as THREE from "three";
import { firstLevelNumber, type GalpaoV1 } from "../domain/galpao-v1";
import { addressLabelTexture } from "./address-label-texture";
import { footprintObstacles } from "./footprint";
import { FLOOR_TOP, type Obstacle, type RoomLayout } from "../layout/station-layout";
import { expiryBandOf, worstExpiryBand, EXPIRY_COLORS } from "../lib/nerp-expiry";
import { productVolume } from "../lib/nerp-box";
import { DOCK_AREA_NAME } from "./dock-trucks";
import { WarehouseSigns } from "./warehouse-signs";
import {
  CONNECTOR_EXTRA_HEIGHT_M,
  CONNECTOR_THICKNESS_M,
  CONNECTOR_WIDTH_M,
  STEP_BEAM_DEPTH_M,
  STEP_BEAM_HEIGHT_M,
  UPRIGHT_FACE_M,
  UPRIGHT_SIDE_M,
  UPRIGHT_SLOT_PITCH_M,
  createStepBeamGeometry,
  createUprightGeometry,
  createUprightTexture,
} from "./pallet-rack-parts";

const MM = 0.001;
/** Largura do montante ao longo da longarina (a frente do perfil "C"). */
const UPRIGHT_SIZE = UPRIGHT_FACE_M;
const BEAM_HEIGHT = STEP_BEAM_HEIGHT_M;
const BEAM_DEPTH = STEP_BEAM_DEPTH_M;
/** Quanto a frente da longarina fica recuada da frente do montante, como no porta-palete real. */
const BEAM_RECESS = 0.015;
/**
 * Centro da longarina na profundidade: dentro da largura do montante, com a frente 1,5 cm recuada. A longarina vai de
 * um montante ao outro (encaixe na lateral dele); nenhuma face fica no mesmo plano, então as emendas não chuviscam.
 */
const beamZOf = (depth: number) => depth / 2 - BEAM_RECESS - BEAM_DEPTH / 2;
/** A longarina entra 1 mm no montante: sem fresta visível na emenda. */
const BEAM_SEAT = 0.001;
const TAG_DEPTH = 0.01;
/** Etiqueta de longarina no tamanho real (20 × 8 cm). Acima disso, só a faixa de validade: textura por endereço pesa. */
// Só a etiqueta é maior que a real (1,6 × 20 × 8 cm), para ler na cena; longarina, palete e caixas são do tamanho real.
// A impressa pelo NERP continua 20 × 8 cm.
const LABEL_WIDTH_M = 0.32;
const LABEL_HEIGHT_M = 0.128;
const MAX_ADDRESS_LABELS = 600;
const LABEL_LIT = new THREE.Color("#ffffff");
/** Trilho do nível do chão. */
const BASE_RAIL_HEIGHT = 0.1;
const PALLET_HEIGHT = 0.14;
/** Espaço entre o topo da carga e a longarina de cima (o garfo precisa passar). */
const LOAD_CLEARANCE = 0.12;
/** Teto de caixas desenhadas por endereço: um palete cheio de caixinhas viraria milhares de instâncias. */
const MAX_BOXES_PER_CELL = 160;
const UNPLACED_GAP_M = 1.5;
/** Folga para um porta-palete encostado na parede ainda contar como dentro da sala. */
const FIT_TOLERANCE_M = 0.05;

/** Aço galvanizado do montante, da treliça e da sapata (foto de referência de 06/11/2026). */
const STEEL_COLOR = new THREE.Color("#9aa1a8");
const BRACE_COLOR = new THREE.Color("#8a9198");
/** Chapa de encaixe da longarina, um tom mais escuro que a longarina. */
const CONNECTOR_COLOR = new THREE.Color("#d9561a");
const BEAM_COLOR = new THREE.Color("#f26b1d");
/** Spec 0139: no galpão misto, a longarina do pulmão é mais escura que a do picking. */
const RESERVE_BEAM_COLOR = new THREE.Color("#9a3f0c");
const PALLET_COLOR = new THREE.Color("#c8a26b");
const BOX_COLOR = new THREE.Color("#c69a64");
// Fora da busca ou do filtro, a carga e a etiqueta ficam desbotadas, não pretas: continuam lá, só saem do destaque.
const BOX_FADED = new THREE.Color("#e4ddd2");
const LABEL_FADED = new THREE.Color("#9ea3aa");
/** Opacidade do que fica fora da busca ou do filtro. */
const FADED_OPACITY = 0.18;
/** Vaga de palete no chão das áreas do processo: as mesmas medidas do WMS do NERP (`features/wms/lib/floor-areas.ts`). */
const FLOOR_SLOT_WIDTH_M = 1.3;
const FLOOR_SLOT_DEPTH_M = 1.2;
/** Altura da carga num palete no chão. */
const FLOOR_SLOT_LOAD_HEIGHT = 1.6;
const FLOOR_LINE_WIDTH = 0.05;
/** Sapata do montante. */
const FOOT_PLATE_WIDTH = 0.16;
const FOOT_PLATE_HEIGHT = 0.012;
const FOOT_PLATE_DEPTH = 0.13;
/** Travessa de apoio entre a longarina da frente e a do fundo: três por vão, como no porta-palete leve. */
const CROSSBARS_PER_BAY = 3;
const CROSSBAR_WIDTH = 0.04;
const CROSSBAR_HEIGHT = 0.03;
/** Último nível a menos disso do topo está na longarina do topo: não há outra longarina acima dele. */
const TOP_BEAM_ZONE = 0.3;
/** Altura da carga sobre a longarina do topo. */
const TOP_LOAD_HEIGHT = 1.2;
/** Folga entre a longarina do topo e a ponta dos montantes. */
const TOP_BEAM_GAP = 0.04;
const FOCUS_GROW = new THREE.Matrix4().makeScale(1.03, 1.03, 1.03);
const TAG_FADED = new THREE.Color("#c9ccd1");
const HIGHLIGHT = new THREE.Color("#ffe14d");
const PULSE_LIGHT = new THREE.Color("#ffffff");
const PIN_COLOR = "#e5322d";
/** Altura do pino acima do topo do porta-palete. */
const PIN_LIFT = 0.9;
const PULSE_SPEED = 4;
const BOB_SPEED = 3;
const BOB_HEIGHT = 0.15;

/** Nome pintado no piso quando a área da planta não tem nome. */
const AREA_DEFAULT_NAMES: Record<string, string> = {
  AISLE: "",
  ENTRANCE: "RECEBIMENTO",
  EXIT: "EXPEDIÇÃO",
  DEPOSIT: "ARMAZENAGEM",
  SECTOR: "SEPARAÇÃO",
  RESTRICTED_AREA: "ÁREA RESTRITA",
};
/** Pixels de textura por metro de piso na marcação (com teto, para área grande não pesar). */
const MARKING_PX_PER_M = 48;
const MARKING_MAX_PX = 1536;

/**
 * Pintura de piso de uma área: fundo translúcido na cor do tipo, faixa de borda, nome em letras grandes, zebrado na área
 * restrita e chevrons de fluxo nos corredores (`flowSign` diz para que lado do comprimento a seta aponta).
 */
function floorMarkingTexture(type: string, name: string, widthM: number, heightM: number, flowSign: number): THREE.CanvasTexture {
  const scale = Math.min(MARKING_PX_PER_M, MARKING_MAX_PX / Math.max(widthM, heightM));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(32, Math.round(widthM * scale));
  canvas.height = Math.max(32, Math.round(heightM * scale));
  const context = canvas.getContext("2d")!;
  const color = AREA_COLORS[type] ?? "#ffd23f";
  const border = Math.max(4, 0.1 * scale);

  context.globalAlpha = type === "AISLE" ? 0.12 : 0.22;
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalAlpha = 1;

  if (type === "RESTRICTED_AREA") {
    context.save();
    context.beginPath();
    context.rect(0, 0, canvas.width, canvas.height);
    context.clip();
    context.strokeStyle = "rgba(20,20,20,0.55)";
    context.lineWidth = 0.25 * scale;
    for (let offset = -canvas.height; offset < canvas.width; offset += 0.7 * scale) {
      context.beginPath();
      context.moveTo(offset, canvas.height);
      context.lineTo(offset + canvas.height, 0);
      context.stroke();
    }
    context.restore();
  }

  // Faixa de demarcação: amarela no corredor, na cor da área nas demais.
  context.strokeStyle = type === "AISLE" ? "#ffd23f" : color;
  context.lineWidth = border;
  if (type === "AISLE") {
    const isAlongX = widthM >= heightM;
    context.beginPath();
    if (isAlongX) {
      context.moveTo(0, border / 2);
      context.lineTo(canvas.width, border / 2);
      context.moveTo(0, canvas.height - border / 2);
      context.lineTo(canvas.width, canvas.height - border / 2);
    } else {
      context.moveTo(border / 2, 0);
      context.lineTo(border / 2, canvas.height);
      context.moveTo(canvas.width - border / 2, 0);
      context.lineTo(canvas.width - border / 2, canvas.height);
    }
    context.stroke();
    // Chevrons do fluxo, a cada 3 m, apontando para a expedição.
    context.fillStyle = "rgba(255, 210, 63, 0.9)";
    const length = isAlongX ? canvas.width : canvas.height;
    const across = isAlongX ? canvas.height : canvas.width;
    const size = Math.min(across * 0.35, 0.9 * scale);
    for (let along = 1.5 * scale; along < length; along += 3 * scale) {
      context.save();
      context.translate(isAlongX ? along : across / 2, isAlongX ? across / 2 : along);
      context.rotate(isAlongX ? (flowSign > 0 ? 0 : Math.PI) : flowSign > 0 ? Math.PI / 2 : -Math.PI / 2);
      context.beginPath();
      context.moveTo(-size / 2, -size / 2);
      context.lineTo(size / 2, 0);
      context.lineTo(-size / 2, size / 2);
      context.lineTo(-size / 4, 0);
      context.closePath();
      context.fill();
      context.restore();
    }
  } else {
    context.strokeRect(border / 2, border / 2, canvas.width - border, canvas.height - border);
  }

  if (name) {
    const fontPx = Math.min(1.1 * scale, (canvas.width * 0.85) / Math.max(name.length * 0.62, 1), canvas.height * 0.35);
    context.font = `900 ${fontPx}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "rgba(255,255,255,0.9)";
    context.strokeStyle = "rgba(0,0,0,0.35)";
    context.lineWidth = Math.max(2, fontPx * 0.06);
    context.strokeText(name.toUpperCase(), canvas.width / 2, canvas.height / 2);
    context.fillText(name.toUpperCase(), canvas.width / 2, canvas.height / 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export const AREA_COLORS: Record<string, string> = {
  AISLE: "#ffd23f",
  ENTRANCE: "#22c55e",
  EXIT: "#ef4444",
  DEPOSIT: "#38bdf8",
  SECTOR: "#a78bfa",
  RESTRICTED_AREA: "#f43f5e",
};

/** Distância da frente do endereço até onde a pessoa da tarefa fica, no corredor. */
const OPERATOR_AISLE_OFFSET_M = 0.7;

export interface NerpWarehouseView {
  /** Endereços que ficam acesos (busca ou filtro). `null`: todos. */
  highlightShelfIds: ReadonlySet<string> | null;
  selectedShelfId: string | null;
  /** Endereço achado pela busca: só ele ganha o pino de localização. */
  pinnedShelfId: string | null;
  /** Cor que manda no endereço no lugar da validade: a da ocorrência aberta (spec 0136). */
  colorByShelfId?: ReadonlyMap<string, string> | null;
}

interface CellPlacement {
  shelfId: string;
  /** Centro do chão do endereço, no sistema do galpão (antes de ir para o mundo). */
  local: THREE.Vector3;
  width: number;
  depth: number;
  height: number;
  yaw: number;
  /** Topo do porta-palete do endereço: o pino flutua acima dele, visível de cima. */
  rackTop: number;
}

/** Altura de cada "X" da treliça na lateral do porta-palete. */
const BRACE_STEP_M = 0.9;
const BRACE_SIZE = 0.035;

/**
 * Treliça de uma lateral (o par de montantes da frente e do fundo, no mesmo `x`): travessa embaixo e em cima e
 * diagonais em zigue-zague entre elas, como no porta-palete de verdade.
 */
/** Tábua de cima e de baixo e longarina de madeira do palete, em metros (PBR: ~22 mm de tábua, 14 cm no total). */
const DECK_BOARD_THICKNESS = 0.022;
const DECK_BOARD_WIDTH = 0.1;
const TOP_DECK_BOARDS = 7;
const PALLET_STRINGER_WIDTH = 0.1;

/**
 * Palete de madeira montado peça por peça: tábuas de cima com fresta entre elas, três longarinas da frente ao fundo
 * (deixam as duas aberturas do garfo) e três tábuas na base. `x`/`y` são o centro e o piso do palete no porta-palete.
 */
function palletParts(x: number, y: number, width: number, depth: number, frame: THREE.Matrix4): THREE.Matrix4[] {
  const part = (centerX: number, centerY: number, centerZ: number, sizeX: number, sizeY: number, sizeZ: number) =>
    new THREE.Matrix4().multiplyMatrices(frame, new THREE.Matrix4().compose(new THREE.Vector3(centerX, centerY, centerZ), new THREE.Quaternion(), new THREE.Vector3(sizeX, sizeY, sizeZ)));
  const stringerHeight = PALLET_HEIGHT - DECK_BOARD_THICKNESS * 2;
  const parts: THREE.Matrix4[] = [];
  // Base: três tábuas ao longo da largura (frente, meio e fundo).
  [-1, 0, 1].forEach((row) => parts.push(part(x, y + DECK_BOARD_THICKNESS / 2, (row * (depth - DECK_BOARD_WIDTH)) / 2, width, DECK_BOARD_THICKNESS, DECK_BOARD_WIDTH)));
  // Longarinas: esquerda, meio e direita, da frente ao fundo.
  [-1, 0, 1].forEach((column) =>
    parts.push(part(x + (column * (width - PALLET_STRINGER_WIDTH)) / 2, y + DECK_BOARD_THICKNESS + stringerHeight / 2, 0, PALLET_STRINGER_WIDTH, stringerHeight, depth)),
  );
  // Tampo: tábuas ao longo da largura, espalhadas da frente ao fundo com fresta entre elas.
  const step = (depth - DECK_BOARD_WIDTH) / (TOP_DECK_BOARDS - 1);
  for (let board = 0; board < TOP_DECK_BOARDS; board++) {
    parts.push(part(x, y + PALLET_HEIGHT - DECK_BOARD_THICKNESS / 2, -depth / 2 + DECK_BOARD_WIDTH / 2 + board * step, width, DECK_BOARD_THICKNESS, DECK_BOARD_WIDTH));
  }
  return parts;
}

function frameBraces(x: number, span: number, height: number, frame: THREE.Matrix4): THREE.Matrix4[] {
  const bar = (fromY: number, fromZ: number, toY: number, toZ: number) => {
    const deltaY = toY - fromY;
    const deltaZ = toZ - fromZ;
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan2(deltaZ, deltaY));
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, (fromY + toY) / 2, (fromZ + toZ) / 2),
      rotation,
      new THREE.Vector3(BRACE_SIZE, Math.hypot(deltaY, deltaZ), BRACE_SIZE),
    );
    return new THREE.Matrix4().multiplyMatrices(frame, local);
  };
  const bottom = 0.12;
  const top = height - 0.1;
  const steps = Math.max(1, Math.round((top - bottom) / BRACE_STEP_M));
  const step = (top - bottom) / steps;
  const bars = [bar(bottom, -span / 2, bottom, span / 2), bar(top, -span / 2, top, span / 2)];
  for (let index = 0; index < steps; index++) {
    const side = index % 2 === 0 ? 1 : -1;
    bars.push(bar(bottom + index * step, (-side * span) / 2, bottom + (index + 1) * step, (side * span) / 2));
  }
  return bars;
}

type RectGeometry = { kind?: string; x?: number; y?: number; width?: number; height?: number; rotation?: number };

export class NerpWarehouseLayer {
  private readonly root = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private cellMesh: THREE.InstancedMesh | null = null;
  /** Textura dos furos do montante: uma por galpão; cada altura usa uma cópia com a repetição dela. */
  private uprightTexture: THREE.CanvasTexture | null = null;
  private boxMesh: THREE.InstancedMesh | null = null;
  private tagMesh: THREE.InstancedMesh | null = null;
  private readonly cells: CellPlacement[] = [];
  private readonly boxShelf: string[] = [];
  private boxMatrices: THREE.Matrix4[] = [];
  /** Estrutura, paletes e caixas: ficam translúcidos com busca ou filtro ligado. */
  private fadeableMaterials: THREE.MeshStandardMaterial[] = [];
  /** Caixas dos endereços da busca ou do filtro, na cor da validade e pulsando, por cima do resto translúcido. */
  private focusMesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> | null = null;
  private readonly tagShelf: string[] = [];
  private readonly selectionBox: THREE.LineSegments;
  private readonly selectionMaterial: THREE.LineBasicMaterial;
  /** Volume translúcido da caixa escolhida: pulsa junto com o contorno. */
  private readonly selectionFill: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  /** Pino de localização sobre o endereço escolhido, com a linha que desce até a carga. */
  private readonly pin = new THREE.Group();
  private readonly pinStem: THREE.Mesh;
  private readonly selectionColor = new THREE.Color(HIGHLIGHT);
  private pinBaseY = 0;
  private readonly labels: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly labelGeometry = new THREE.PlaneGeometry(1, 1);
  private qrBaseUrl: string | null = null;
  private pulseTime = 0;
  private room: RoomLayout | null = null;
  obstacles: Obstacle[] = [];
  /** Porta-paletes que passam da parede da sala (sala menor que o galpão): continuam desenhados, a sala avisa. */
  outsideRackCount = 0;

  /** Peças do galpão que a câmera em 3ª pessoa não atravessa (porta-paletes, paletes e caixas). */
  get cameraBlockers(): readonly THREE.Object3D[] {
    return this.meshes;
  }
  /** No editor da planta (spec 0138) a pintura das áreas some: o editor desenha o rascunho por cima. */
  private areAreasHidden = false;
  /** Placas de rua, prédio e nível, refeitas a cada montagem do galpão. */
  private signs: WarehouseSigns | null = null;
  private planSize = { widthM: 0, lengthM: 0 };

  constructor(private readonly scene: THREE.Scene) {
    this.scene.add(this.root);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const edges = new THREE.EdgesGeometry(unitBox);
    this.selectionMaterial = new THREE.LineBasicMaterial({ color: HIGHLIGHT });
    this.selectionBox = new THREE.LineSegments(edges, this.selectionMaterial);
    this.selectionBox.visible = false;
    const fillMaterial = new THREE.MeshBasicMaterial({ color: HIGHLIGHT, transparent: true, opacity: 0.15, depthWrite: false });
    this.selectionFill = new THREE.Mesh(unitBox, fillMaterial);
    this.selectionFill.visible = false;
    this.disposables.push(unitBox, edges, this.selectionMaterial, fillMaterial);
    this.root.add(this.selectionBox, this.selectionFill);
    this.pinStem = this.buildPin();
    this.disposables.push(this.labelGeometry);
    this.root.add(this.pin);
  }

  get roomKey() {
    return this.room?.key ?? null;
  }

  /** Raiz do galpão (origem no centro da planta) e o tamanho da planta, para o editor desenhar no mesmo lugar. */
  get planFrame() {
    return this.room ? { root: this.root as THREE.Object3D, ...this.planSize } : null;
  }

  /** Ponto do mundo em metros da planta do NERP (x na largura, y no comprimento). */
  planPointOf(world: THREE.Vector3) {
    const local = this.root.worldToLocal(world.clone());
    return { x: local.x + this.planSize.widthM / 2, y: local.z + this.planSize.lengthM / 2 };
  }

  setAreasHidden(isHidden: boolean) {
    this.areAreasHidden = isHidden;
    this.root.children.forEach((child) => {
      if (child.userData.isArea) child.visible = !isHidden;
    });
  }

  set(room: RoomLayout | null, snapshot: GalpaoV1 | null, view: NerpWarehouseView, qrBaseUrl: string | null = null) {
    this.clear();
    this.room = room;
    if (!room || !snapshot) return;
    // A planta do NERP segue os eixos do mapa (largura em x, comprimento em z), como no editor da estação, e fica sempre
    // em escala real: porta-palete tem medida fixa. Nada some nem encolhe; o que passa da parede é contado (`outsideRackCount`).
    this.root.position.set(room.cx, FLOOR_TOP, room.cz);
    this.planSize = { widthM: snapshot.warehouse.widthM, lengthM: snapshot.warehouse.lengthM };
    this.buildAreas(snapshot);
    this.qrBaseUrl = qrBaseUrl;
    this.buildRacks(snapshot);
    this.applyView(snapshot, view);
  }

  /** Muda só as cores (busca, filtro, seleção), sem remontar as peças. */
  applyView(snapshot: GalpaoV1, view: NerpWarehouseView) {
    const now = new Date();
    const bandByShelf = new Map<string, ReturnType<typeof worstExpiryBand>>();
    const itemsByShelf = new Map<string, GalpaoV1["items"]>();
    snapshot.items.forEach((item) => itemsByShelf.set(item.shelfId, [...(itemsByShelf.get(item.shelfId) ?? []), item]));
    itemsByShelf.forEach((items, shelfId) => bandByShelf.set(shelfId, worstExpiryBand(items.map((item) => expiryBandOf(item.expiresAt, now)))));
    const isLit = (shelfId: string) => !view.highlightShelfIds || view.highlightShelfIds.has(shelfId);

    const color = new THREE.Color();
    const overrideOf = (shelfId: string) => view.colorByShelfId?.get(shelfId) ?? null;
    this.applyFocus(view.highlightShelfIds, bandByShelf, overrideOf);
    if (this.boxMesh) {
      this.boxShelf.forEach((shelfId, index) => this.boxMesh!.setColorAt(index, isLit(shelfId) ? BOX_COLOR : BOX_FADED));
      if (this.boxMesh.instanceColor) this.boxMesh.instanceColor.needsUpdate = true;
    }
    this.labels.forEach((label) => {
      const isLabelLit = isLit(label.userData.shelfId as string);
      label.material.color.copy(isLabelLit ? LABEL_LIT : LABEL_FADED);
      label.material.transparent = !isLabelLit;
      label.material.opacity = isLabelLit ? 1 : FADED_OPACITY;
    });
    if (this.tagMesh) {
      this.tagShelf.forEach((shelfId, index) => {
        const band = bandByShelf.get(shelfId);
        color.set(overrideOf(shelfId) ?? (band ? EXPIRY_COLORS[band] : "#5b6472"));
        this.tagMesh!.setColorAt(index, isLit(shelfId) ? color : TAG_FADED);
      });
      if (this.tagMesh.instanceColor) this.tagMesh.instanceColor.needsUpdate = true;
    }
    const selected = this.cells.find((cell) => cell.shelfId === view.selectedShelfId);
    this.selectionBox.visible = this.selectionFill.visible = !!selected;
    this.pin.visible = !!selected && selected.shelfId === view.pinnedShelfId;
    if (selected) {
      // O contorno pulsa na cor da validade do endereço; sem lote, no amarelo da seleção.
      const band = bandByShelf.get(selected.shelfId);
      this.selectionColor.set(overrideOf(selected.shelfId) ?? (band ? EXPIRY_COLORS[band] : HIGHLIGHT));
      [this.selectionBox, this.selectionFill].forEach((object) => {
        object.position.set(selected.local.x, selected.local.y + selected.height / 2, selected.local.z);
        object.rotation.y = selected.yaw;
        object.scale.set(selected.width + 0.06, selected.height, selected.depth + 0.06);
      });
      this.pinBaseY = Math.max(selected.rackTop, selected.local.y + selected.height) + PIN_LIFT;
      this.pin.position.set(selected.local.x, this.pinBaseY, selected.local.z);
      // A haste vai do pino até o topo da carga do endereço.
      const stemLength = Math.max(0.1, this.pinBaseY - (selected.local.y + selected.height));
      this.pinStem.scale.set(1, stemLength, 1);
      this.pinStem.position.y = -stemLength / 2;
    }
  }

  /** Pulso do contorno e balanço do pino. `isStill`: a pessoa pediu menos movimento; o pino fica parado. */
  update(delta: number, isStill: boolean) {
    if (!this.selectionBox.visible && !this.focusMesh) return;
    this.pulseTime += delta;
    const pulse = (Math.sin(this.pulseTime * PULSE_SPEED) + 1) / 2;
    if (this.focusMesh) this.focusMesh.material.emissiveIntensity = 0.08 + pulse * 0.5;
    if (!this.selectionBox.visible) return;
    this.selectionMaterial.color.copy(this.selectionColor).lerp(PULSE_LIGHT, pulse * 0.6);
    this.selectionFill.material.color.copy(this.selectionColor);
    this.selectionFill.material.opacity = 0.1 + pulse * 0.25;
    if (isStill || !this.pin.visible) return;
    this.pin.position.y = this.pinBaseY + Math.sin(this.pulseTime * BOB_SPEED) * BOB_HEIGHT;
    this.pin.children[0].rotation.y += delta * 1.5;
  }

  /** Pino de mapa: gota vermelha com anel branco, apontando para baixo. Devolve a haste, esticada por endereço. */
  private buildPin() {
    const marker = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: PIN_COLOR, emissive: PIN_COLOR, emissiveIntensity: 0.35, roughness: 0.4 });
    const white = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.3 });
    const head = new THREE.SphereGeometry(0.42, 24, 16);
    const tip = new THREE.ConeGeometry(0.36, 0.75, 24);
    const ring = new THREE.TorusGeometry(0.22, 0.07, 12, 32);
    const stem = new THREE.CylinderGeometry(0.025, 0.025, 1, 8);
    const headMesh = new THREE.Mesh(head, red);
    headMesh.position.y = 0.95;
    const tipMesh = new THREE.Mesh(tip, red);
    tipMesh.rotation.x = Math.PI;
    tipMesh.position.y = 0.42;
    // Anel nas duas faces da cabeça: aparece de qualquer lado enquanto o pino gira.
    [0.4, -0.4].forEach((offset) => {
      const ringMesh = new THREE.Mesh(ring, white);
      ringMesh.position.set(0, 0.95, offset);
      marker.add(ringMesh);
    });
    marker.add(headMesh, tipMesh);
    const stemMesh = new THREE.Mesh(stem, red);
    this.pin.add(marker, stemMesh);
    this.pin.visible = false;
    this.disposables.push(red, white, head, tip, ring, stem);
    return stemMesh;
  }

  /**
   * Busca ou filtro ligado: porta-paletes, paletes e o resto da carga ficam translúcidos, e as caixas dos endereços
   * encontrados aparecem por cima, na cor da validade do endereço (sem lote, papelão), pulsando.
   */
  private applyFocus(
    highlightShelfIds: ReadonlySet<string> | null,
    bandByShelf: Map<string, ReturnType<typeof worstExpiryBand>>,
    overrideOf: (shelfId: string) => string | null,
  ) {
    const isFocus = highlightShelfIds !== null;
    this.fadeableMaterials.forEach((material) => {
      if (material.transparent !== isFocus) material.needsUpdate = true;
      material.transparent = isFocus;
      material.opacity = isFocus ? FADED_OPACITY : 1;
      material.depthWrite = !isFocus;
    });
    this.disposeFocus();
    if (!highlightShelfIds) return;
    const focused = this.boxShelf.flatMap((shelfId, index) => (highlightShelfIds.has(shelfId) ? [{ shelfId, matrix: this.boxMatrices[index] }] : []));
    if (!focused.length) return;
    const material = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.2, roughness: 0.6 });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, focused.length);
    const color = new THREE.Color();
    focused.forEach(({ shelfId, matrix }, index) => {
      // Um pouco maior que a caixa translúcida de baixo: na mesma medida, as faces das duas brigariam e chuviscariam.
      mesh.setMatrixAt(index, matrix.clone().multiply(FOCUS_GROW));
      const band = bandByShelf.get(shelfId);
      const override = overrideOf(shelfId);
      mesh.setColorAt(index, override ? color.set(override) : band ? color.set(EXPIRY_COLORS[band]) : BOX_COLOR);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    this.root.add(mesh);
    this.focusMesh = mesh;
  }

  private disposeFocus() {
    if (!this.focusMesh) return;
    this.root.remove(this.focusMesh);
    this.focusMesh.geometry.dispose();
    this.focusMesh.material.dispose();
    this.focusMesh.dispose();
    this.focusMesh = null;
  }

  /** Endereço sob o raio (clique), pela caixa invisível de cada endereço. */
  pick(raycaster: THREE.Raycaster): string | null {
    if (!this.cellMesh) return null;
    const hit = raycaster.intersectObject(this.cellMesh, false)[0];
    return hit?.instanceId !== undefined ? (this.cells[hit.instanceId]?.shelfId ?? null) : null;
  }

  /** Ponto do piso no corredor, em frente ao endereço, e o giro de quem olha para ele: onde fica a pessoa da tarefa. */
  cellFloorFront(shelfId: string): { position: THREE.Vector3; facing: number } | null {
    const cell = this.cells.find((candidate) => candidate.shelfId === shelfId);
    if (!cell) return null;
    const offset = cell.depth / 2 + OPERATOR_AISLE_OFFSET_M;
    this.root.updateMatrixWorld(true);
    const position = this.root.localToWorld(new THREE.Vector3(cell.local.x + Math.sin(cell.yaw) * offset, 0, cell.local.z + Math.cos(cell.yaw) * offset));
    position.y = FLOOR_TOP;
    return { position, facing: cell.yaw + Math.PI };
  }

  /** Ponto do mundo na frente de um endereço: a câmera vai até ele na busca. */
  cellWorldPosition(shelfId: string): THREE.Vector3 | null {
    const cell = this.cells.find((candidate) => candidate.shelfId === shelfId);
    if (!cell) return null;
    this.root.updateMatrixWorld(true);
    return this.root.localToWorld(new THREE.Vector3(cell.local.x, cell.local.y, cell.local.z));
  }

  dispose() {
    this.clear();
    this.disposables.forEach((item) => item.dispose());
    this.scene.remove(this.root);
  }

  private clear() {
    this.meshes.forEach((mesh) => {
      this.root.remove(mesh);
      mesh.geometry.dispose();
      // A cópia da textura do montante é desta montagem: sai junto com o material.
      (mesh.material as THREE.MeshStandardMaterial).map?.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    });
    this.meshes.length = 0;
    this.root.children.filter((child) => child.userData.isArea).forEach((child) => {
      this.root.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.MeshBasicMaterial).map?.dispose();
        (child.material as THREE.Material).dispose();
      }
    });
    this.labels.forEach((label) => {
      this.root.remove(label);
      label.material.map?.dispose();
      label.material.dispose();
    });
    this.labels.length = 0;
    this.signs?.dispose();
    this.signs = null;
    this.cells.length = 0;
    this.boxShelf.length = 0;
    this.boxMatrices = [];
    this.fadeableMaterials = [];
    this.disposeFocus();
    this.tagShelf.length = 0;
    this.cellMesh = this.boxMesh = this.tagMesh = null;
    this.obstacles = [];
    this.outsideRackCount = 0;
    this.selectionBox.visible = this.selectionFill.visible = this.pin.visible = false;
  }

  /**
   * Marcações do piso pelas áreas da planta do NERP: faixa na borda, nome pintado no chão (recebimento, separação,
   * expedição), zebrado na área restrita e setas do fluxo nos corredores, apontando para a expedição.
   */
  private buildAreas(snapshot: GalpaoV1) {
    const { widthM, lengthM } = snapshot.warehouse;
    const rects = snapshot.areas.flatMap((area) => {
      const geometry = area.geometry as RectGeometry | null;
      if (!AREA_COLORS[area.type] || geometry?.kind !== "RECT" || !geometry.width || !geometry.height) return [];
      return [{ area, x: geometry.x ?? 0, y: geometry.y ?? 0, width: geometry.width, height: geometry.height, rotation: geometry.rotation ?? 0 }];
    });
    // O fluxo do galpão termina na expedição: as setas dos corredores apontam para a saída mais próxima.
    const exits = rects.filter((rect) => rect.area.type === "EXIT").map((rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }));
    rects.forEach((rect) => {
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      const nearestExit = exits.sort((first, second) => Math.hypot(first.x - centerX, first.y - centerY) - Math.hypot(second.x - centerX, second.y - centerY))[0];
      const isAlongX = rect.width >= rect.height;
      const flowSign = nearestExit ? Math.sign(isAlongX ? nearestExit.x - centerX : nearestExit.y - centerY) || 1 : 1;
      // O nome da doca vai na placa da viga da doca (dock-trucks.ts), não no piso.
      const isDock = rect.area.type === "EXIT" && DOCK_AREA_NAME.test(rect.area.name?.trim() ?? "");
      const texture = floorMarkingTexture(rect.area.type, isDock ? "" : (rect.area.name ?? AREA_DEFAULT_NAMES[rect.area.type] ?? ""), rect.width, rect.height, flowSign);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(rect.width, rect.height), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
      plane.rotation.x = -Math.PI / 2;
      plane.rotation.z = -THREE.MathUtils.degToRad(rect.rotation);
      plane.position.set(centerX - widthM / 2, 0.012, centerY - lengthM / 2);
      plane.renderOrder = 1;
      plane.userData.isArea = true;
      plane.visible = !this.areAreasHidden;
      this.root.add(plane);
    });
  }


  /** Etiqueta de endereço na frente da longarina, com o QR que abre o endereço no WMS do NERP. */
  private addLabel(shelfId: string, address: string, local: THREE.Vector3, frame: THREE.Matrix4) {
    const qrText = this.qrBaseUrl ? `${this.qrBaseUrl}?endereco=${encodeURIComponent(address)}` : null;
    const label = new THREE.Mesh(this.labelGeometry, new THREE.MeshBasicMaterial({ map: addressLabelTexture(address, qrText) }));
    label.applyMatrix4(new THREE.Matrix4().multiplyMatrices(frame, new THREE.Matrix4().compose(local, new THREE.Quaternion(), new THREE.Vector3(LABEL_WIDTH_M, LABEL_HEIGHT_M, 1))));
    label.userData.shelfId = shelfId;
    this.root.add(label);
    this.labels.push(label);
  }

  private buildRacks(snapshot: GalpaoV1) {
    const { widthM, lengthM } = snapshot.warehouse;
    const productsById = new Map(snapshot.products.map((product) => [product.id, product]));
    const itemsByShelf = new Map<string, GalpaoV1["items"]>();
    snapshot.items.forEach((item) => itemsByShelf.set(item.shelfId, [...(itemsByShelf.get(item.shelfId) ?? []), item]));
    const cellsByRack = new Map<string, GalpaoV1["cells"]>();
    snapshot.cells.forEach((cell) => cellsByRack.set(cell.rackId, [...(cellsByRack.get(cell.rackId) ?? []), cell]));

    /** Montantes por altura: cada altura tem a textura dos furos repetida na medida certa. */
    const uprightsByHeight = new Map<number, THREE.Matrix4[]>();
    const steel: THREE.Matrix4[] = [];
    const connectors: THREE.Matrix4[] = [];
    const crossbars: THREE.Matrix4[] = [];
    const floorLines: THREE.Matrix4[] = [];
    const braces: THREE.Matrix4[] = [];
    const beams: THREE.Matrix4[] = [];
    const reserveBeams: THREE.Matrix4[] = [];
    const isMixed = snapshot.warehouse.addressingMode === "MISTO";
    const pickingMaxLevel = snapshot.warehouse.pickingMaxLevel ?? 1;
    const firstLevel = firstLevelNumber(snapshot.warehouse.addressMask);
    const pallets: THREE.Matrix4[] = [];
    const boxes: THREE.Matrix4[] = [];
    const tags: THREE.Matrix4[] = [];
    const cellBoxes: THREE.Matrix4[] = [];
    const matrix = (x: number, y: number, z: number, sx: number, sy: number, sz: number, frame: THREE.Matrix4) =>
      new THREE.Matrix4().multiplyMatrices(frame, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)));
    const halfTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    /** Peça do lado de trás do quadro: girada 180°, para a abertura do "C" e o degrau da longarina ficarem para dentro. */
    const sideMatrix = (side: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, frame: THREE.Matrix4) =>
      new THREE.Matrix4().multiplyMatrices(
        frame,
        new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), side > 0 ? new THREE.Quaternion() : halfTurn, new THREE.Vector3(sx, sy, sz)),
      );
    /** Longarina com degrau entre `from` e `to`, com a chapa de encaixe dobrada em cada ponta. */
    const pushBeam = (target: THREE.Matrix4[], side: number, from: number, to: number, top: number, beamHeight: number, depth: number, frame: THREE.Matrix4) => {
      const beamZ = side * beamZOf(depth);
      target.push(sideMatrix(side, (from + to) / 2, top - beamHeight / 2, beamZ, to - from, beamHeight / STEP_BEAM_HEIGHT_M, 1, frame));
      const plateHeight = beamHeight + CONNECTOR_EXTRA_HEIGHT_M;
      const plateY = top - beamHeight / 2;
      const outerFaceZ = side * (depth / 2 + CONNECTOR_THICKNESS_M / 2);
      [
        { end: from, inward: 1 },
        { end: to, inward: -1 },
      ].forEach(({ end, inward }) => {
        // Chapa colada na lateral do montante (onde os ganchos entram nos furos)...
        connectors.push(matrix(end + (inward * CONNECTOR_THICKNESS_M) / 2, plateY, beamZ, CONNECTOR_THICKNESS_M, plateHeight, BEAM_DEPTH + 0.012, frame));
        // ...e a dobra que abraça a frente do montante.
        connectors.push(matrix(end - (inward * CONNECTOR_WIDTH_M) / 4, plateY, outerFaceZ, CONNECTOR_WIDTH_M / 2, plateHeight, CONNECTOR_THICKNESS_M, frame));
      });
    };

    const signs = new WarehouseSigns();
    this.signs = signs;
    this.root.add(signs.group);
    let unplacedX = 0;
    snapshot.racks.forEach((rack) => {
      const width = rack.widthMm * MM;
      const depth = rack.depthMm * MM;
      const height = rack.heightMm * MM;
      // Porta-palete sem lugar na planta do NERP: fila ao longo do fundo do galpão, até alguém posicionar.
      const placement = rack.placement ?? { x: unplacedX, y: 0.5, width, height: depth, rotation: 0 };
      if (!rack.placement) unplacedX += width + UNPLACED_GAP_M;
      const yaw = -THREE.MathUtils.degToRad(placement.rotation);
      const centerX = placement.x + placement.width / 2 - widthM / 2;
      const centerZ = placement.y + placement.height / 2 - lengthM / 2;
      // Porta-palete nunca some nem encolhe. Passando da parede (sala antiga menor que o galpão), só conta, para a sala avisar.
      const halfSpanX = (Math.abs(Math.cos(yaw)) * width + Math.abs(Math.sin(yaw)) * depth) / 2;
      const halfSpanZ = (Math.abs(Math.sin(yaw)) * width + Math.abs(Math.cos(yaw)) * depth) / 2;
      if (!rack.floorArea && this.room && (Math.abs(centerX) + halfSpanX > this.room.halfX + FIT_TOLERANCE_M || Math.abs(centerZ) + halfSpanZ > this.room.halfZ + FIT_TOLERANCE_M)) {
        this.outsideRackCount++;
      }
      const frame = new THREE.Matrix4().compose(new THREE.Vector3(centerX, 0, centerZ), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));

      // Área do processo (recebimento, separação, expedição, avarias, vencidos): vagas de palete pintadas no chão, sem
      // estrutura. As vagas se espalham em grade dentro do retângulo da área.
      if (rack.floorArea) {
        const slotCells = (cellsByRack.get(rack.id) ?? []).sort((first, second) => first.position - second.position);
        const columns = Math.max(1, Math.floor(placement.width / FLOOR_SLOT_WIDTH_M));
        const rows = Math.ceil(slotCells.length / columns);
        const offsetX = -placement.width / 2 + (placement.width - columns * FLOOR_SLOT_WIDTH_M) / 2;
        const offsetZ = -placement.height / 2 + (placement.height - rows * FLOOR_SLOT_DEPTH_M) / 2;
        slotCells.forEach((cell, index) => {
          const slotX = offsetX + FLOOR_SLOT_WIDTH_M * ((index % columns) + 0.5);
          const slotZ = offsetZ + FLOOR_SLOT_DEPTH_M * (Math.floor(index / columns) + 0.5);
          const slotWidth = FLOOR_SLOT_WIDTH_M - 0.1;
          const slotDepth = FLOOR_SLOT_DEPTH_M - 0.1;
          // Contorno branco da vaga no piso.
          [-1, 1].forEach((side) => {
            floorLines.push(matrix(slotX, 0.006, slotZ + (side * slotDepth) / 2, slotWidth, 0.004, FLOOR_LINE_WIDTH, frame));
            floorLines.push(matrix(slotX + (side * slotWidth) / 2, 0.006, slotZ, FLOOR_LINE_WIDTH, 0.004, slotDepth, frame));
          });
          const local = new THREE.Vector3(slotX, 0, slotZ).applyMatrix4(frame);
          this.cells.push({ shelfId: cell.shelfId, local, width: slotWidth, depth: slotDepth, height: FLOOR_SLOT_LOAD_HEIGHT, yaw, rackTop: FLOOR_SLOT_LOAD_HEIGHT });
          cellBoxes.push(matrix(slotX, FLOOR_SLOT_LOAD_HEIGHT / 2, slotZ, slotWidth, FLOOR_SLOT_LOAD_HEIGHT, slotDepth, frame));
          const items = itemsByShelf.get(cell.shelfId) ?? [];
          if (!items.length) return;
          // Faixa da validade no chão, na frente da vaga.
          tags.push(matrix(slotX, 0.01, slotZ + slotDepth / 2 - 0.05, slotWidth * 0.6, 0.008, 0.06, frame));
          this.tagShelf.push(cell.shelfId);
          const palletWidth = Math.min(slotWidth - 0.05, 1.2);
          const palletDepth = Math.min(slotDepth - 0.05, 1.0);
          pallets.push(...palletParts(slotX, 0, palletWidth, palletDepth, frame));
          this.stackBoxes(items, productsById, { x: slotX, y: PALLET_HEIGHT, width: palletWidth, depth: palletDepth, height: FLOOR_SLOT_LOAD_HEIGHT - PALLET_HEIGHT }, frame, boxes, cell.shelfId, matrix);
        });
        return;
      }
      this.addObstacle(centerX, centerZ, width, depth, yaw);

      // Montantes: um par (frente e fundo) em cada divisa de apartamento.
      let edgeX = -width / 2;
      const edges = [edgeX, ...rack.positionWidthsMm.map((positionWidth) => (edgeX += positionWidth * MM))];
      signs.addRack(
        { streetId: rack.streetId, streetCode: rack.streetCode, building: rack.building, width, depth, height, levelYs: rack.levelHeightsMm.map((levelMm) => levelMm * MM), leftUprightX: edges[0], firstLevel },
        frame,
      );
      // Montante em perfil "C": a frente para o corredor, a abertura com as abas para o outro montante do quadro.
      const heightKey = Math.round(height * 1000);
      const sameHeight = uprightsByHeight.get(heightKey) ?? [];
      uprightsByHeight.set(heightKey, sameHeight);
      edges.forEach((x) => [-1, 1].forEach((side) => sameHeight.push(sideMatrix(side, x, 0, (side * (depth - UPRIGHT_SIDE_M)) / 2, 1, height, 1, frame))));
      edges.forEach((x) => braces.push(...frameBraces(x, depth - UPRIGHT_SIDE_M * 2, height, frame)));
      // Sapata na base de cada montante, chumbada no piso.
      edges.forEach((x) => [-1, 1].forEach((side) => steel.push(matrix(x, FOOT_PLATE_HEIGHT / 2, (side * (depth - UPRIGHT_SIDE_M)) / 2, FOOT_PLATE_WIDTH, FOOT_PLATE_HEIGHT, FOOT_PLATE_DEPTH, frame))));

      const rackCells = cellsByRack.get(rack.id) ?? [];
      rack.levelHeightsMm.forEach((levelMm, levelIndex) => {
        const levelY = levelMm * MM;
        const nextY = (rack.levelHeightsMm[levelIndex + 1] ?? rack.heightMm) * MM;
        // Longarinas: o nível 1 é o piso; os de cima ficam numa viga laranja na frente e no fundo.
        // No nível do chão, um trilho baixo na frente e no fundo: é onde fica a etiqueta (no piso, parecia afundar).
        const beamTop = levelMm > 0 ? levelY : BASE_RAIL_HEIGHT;
        const beamHeight = levelMm > 0 ? BEAM_HEIGHT : BASE_RAIL_HEIGHT;
        const levelBeams = isMixed && levelIndex + 1 > pickingMaxLevel ? reserveBeams : beams;
        // Uma longarina por vão, de lado a lado entre os dois montantes, na frente e no fundo.
        rack.positionWidthsMm.forEach((_, positionIndex) => {
          const from = edges[positionIndex] + UPRIGHT_SIZE / 2 - BEAM_SEAT;
          const to = edges[positionIndex + 1] - UPRIGHT_SIZE / 2 + BEAM_SEAT;
          [-1, 1].forEach((side) => pushBeam(levelBeams, side, from, to, beamTop, beamHeight, depth, frame));
          // Travessas de apoio do palete, de uma longarina à outra, logo abaixo da face de cima delas.
          const span = 2 * (beamZOf(depth) - BEAM_DEPTH / 2) + 2 * BEAM_SEAT;
          for (let bar = 1; bar <= CROSSBARS_PER_BAY; bar++) {
            const barX = from + ((to - from) * bar) / (CROSSBARS_PER_BAY + 1);
            crossbars.push(matrix(barX, beamTop - CROSSBAR_HEIGHT / 2 - 0.022, 0, CROSSBAR_WIDTH, CROSSBAR_HEIGHT, span, frame));
          }
        });
        // Endereços do nível: pelo vão, ou pela largura e posição que vêm do NERP quando o nível é dividido
        // (picking no chão com mais aptos que vãos de palete).
        const levelCells = rackCells.filter((candidate) => candidate.level === levelIndex + 1);
        const isDivided = levelCells.length > rack.positionWidthsMm.length || levelCells.some((candidate) => candidate.position > rack.positionWidthsMm.length);
        levelCells.forEach((cell) => {
          const positionIndex = cell.position - 1;
          const cellWidth = isDivided && cell.widthMm ? cell.widthMm * MM : (rack.positionWidthsMm[positionIndex] ?? 0) * MM;
          if (!cellWidth) return;
          const cellX = isDivided && cell.xMm !== undefined ? -width / 2 + cell.xMm * MM + cellWidth / 2 : edges[positionIndex] + cellWidth / 2;
          const isTopLevel = levelIndex === rack.levelHeightsMm.length - 1 && height - levelY < TOP_BEAM_ZONE;
          // Nível na longarina do topo (porta-palete leve): a carga fica por cima da estrutura, sem teto.
          // O palete apoia em cima da longarina do nível; no chão, em cima do trilho baixo (no piso, ficava afundado atrás dele).
          const loadBaseY = levelMm > 0 ? levelY : BASE_RAIL_HEIGHT;
          const clearHeight = isTopLevel ? TOP_LOAD_HEIGHT : Math.max(0.3, nextY - loadBaseY - BEAM_HEIGHT - LOAD_CLEARANCE);
          const local = new THREE.Vector3(cellX, loadBaseY, 0).applyMatrix4(frame);
          this.cells.push({ shelfId: cell.shelfId, local, width: cellWidth - UPRIGHT_SIZE, depth, height: clearHeight, yaw, rackTop: height });
          cellBoxes.push(matrix(cellX, loadBaseY + clearHeight / 2, 0, cellWidth - UPRIGHT_SIZE, clearHeight, depth, frame));
          // Etiqueta do endereço na frente da longarina, pintada com a validade.
          // Faixa da validade à esquerda; a etiqueta de endereço (20 × 8 cm, como a impressa) ao lado dela.
          const faceZ = beamZOf(depth) + BEAM_DEPTH / 2;
          // Endereço vazio não tem validade: sem faixa (cinza, parecia peça solta).
          if (itemsByShelf.get(cell.shelfId)?.length) {
            tags.push(matrix(cellX - cellWidth * 0.22, beamTop - beamHeight / 2, faceZ + TAG_DEPTH / 2, cellWidth * 0.3, Math.min(0.06, beamHeight * 0.6), TAG_DEPTH, frame));
            this.tagShelf.push(cell.shelfId);
          }
          if (this.labels.length < MAX_ADDRESS_LABELS) this.addLabel(cell.shelfId, cell.address, new THREE.Vector3(cellX + cellWidth * 0.12, beamTop - beamHeight / 2, faceZ + 0.004), frame);
          // Picking (spec 0139): faixa azul com o produto fixo logo acima da longarina, como a placa do picking real.
          if (cell.role === "PICKING") {
            const fixedName = cell.fixedProductId ? productsById.get(cell.fixedProductId)?.name : null;
            signs.addPickingTag(fixedName ?? "Picking livre", Math.min(cellWidth - 0.15, 0.9), new THREE.Vector3(cellX, beamTop + 0.08, faceZ + 0.006), frame);
          }

          const items = itemsByShelf.get(cell.shelfId) ?? [];
          if (!items.length) return;
          const palletWidth = Math.min(cellWidth - UPRIGHT_SIZE - 0.08, 1.2);
          const palletDepth = Math.min(depth - 0.05, 1.0);
          pallets.push(...palletParts(cellX, loadBaseY, palletWidth, palletDepth, frame));
          this.stackBoxes(items, productsById, { x: cellX, y: loadBaseY + PALLET_HEIGHT, width: palletWidth, depth: palletDepth, height: clearHeight - PALLET_HEIGHT }, frame, boxes, cell.shelfId, matrix);
        });
      });

      // Longarina do topo, como no porta-palete real: fecha a estrutura em cima, logo abaixo da ponta dos montantes.
      // Se o último nível já está no topo, a longarina dele é a do topo.
      const lastLevelY = (rack.levelHeightsMm.at(-1) ?? 0) * MM;
      if (height - lastLevelY >= TOP_BEAM_ZONE) rack.positionWidthsMm.forEach((_, positionIndex) => {
        const from = edges[positionIndex] + UPRIGHT_SIZE / 2 - BEAM_SEAT;
        const to = edges[positionIndex + 1] - UPRIGHT_SIZE / 2 + BEAM_SEAT;
        [-1, 1].forEach((side) => pushBeam(beams, side, from, to, height - TOP_BEAM_GAP, BEAM_HEIGHT, depth, frame));
      });
    });

    signs.finish();
    // Montante: um InstancedMesh por altura, com os furos repetidos a cada 5 cm na altura dele.
    if (!this.uprightTexture) {
      this.uprightTexture = createUprightTexture();
      this.disposables.push(this.uprightTexture);
    }
    const uprightTexture = this.uprightTexture;
    const uprightMaterials: THREE.MeshStandardMaterial[] = [];
    const uprightGeometry = createUprightGeometry();
    uprightsByHeight.forEach((matrices, heightKey) => {
      const map = uprightTexture.clone();
      map.repeat.set(uprightTexture.repeat.x, heightKey / 1000 / UPRIGHT_SLOT_PITCH_M);
      map.needsUpdate = true;
      const material = new THREE.MeshStandardMaterial({ map, metalness: 0.55, roughness: 0.45, side: THREE.DoubleSide });
      uprightMaterials.push(material);
      this.addInstanced(uprightGeometry.clone(), material, matrices);
    });
    uprightGeometry.dispose();
    const beamGeometry = createStepBeamGeometry();
    const structure = [
      new THREE.MeshStandardMaterial({ color: STEEL_COLOR, metalness: 0.55, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: BRACE_COLOR, metalness: 0.5, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: BEAM_COLOR, metalness: 0.3, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: PALLET_COLOR, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: CONNECTOR_COLOR, metalness: 0.35, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: STEEL_COLOR, metalness: 0.5, roughness: 0.5 }),
    ];
    this.addInstanced(new THREE.BoxGeometry(1, 1, 1), structure[0], steel);
    this.addInstanced(new THREE.BoxGeometry(1, 1, 1), structure[1], braces);
    this.addInstanced(beamGeometry, structure[2], beams);
    this.addInstanced(new THREE.BoxGeometry(1, 1, 1), structure[3], pallets);
    this.addInstanced(new THREE.BoxGeometry(1, 1, 1), structure[4], connectors);
    this.addInstanced(new THREE.BoxGeometry(1, 1, 1), structure[5], crossbars);
    structure.push(...uprightMaterials);
    const reserveBeamMaterial = new THREE.MeshStandardMaterial({ color: RESERVE_BEAM_COLOR, metalness: 0.3, roughness: 0.55 });
    if (reserveBeams.length) {
      this.addInstanced(beamGeometry.clone(), reserveBeamMaterial, reserveBeams);
      structure.push(reserveBeamMaterial);
    } else reserveBeamMaterial.dispose();
    this.addInstanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#f2f2f2", roughness: 0.9 }), floorLines);
    const boxMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85 });
    this.boxMesh = this.addInstanced(new THREE.BoxGeometry(1, 1, 1), boxMaterial, boxes);
    const tagMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#222222" });
    this.tagMesh = this.addInstanced(new THREE.BoxGeometry(1, 1, 1), tagMaterial, tags);
    this.fadeableMaterials = [...structure, boxMaterial];
    this.boxMatrices = boxes;
    // Caixa invisível de cada endereço: é o que o clique acerta.
    this.cellMesh = this.addInstanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ visible: false }), cellBoxes);
  }

  /** Empilha os volumes reais do produto no palete (caixa, ou unidade sem medida da caixa), até a altura livre. */
  private stackBoxes(
    items: GalpaoV1["items"],
    productsById: Map<string, GalpaoV1["products"][number]>,
    space: { x: number; y: number; width: number; depth: number; height: number },
    frame: THREE.Matrix4,
    boxes: THREE.Matrix4[],
    shelfId: string,
    matrix: (x: number, y: number, z: number, sx: number, sy: number, sz: number, frame: THREE.Matrix4) => THREE.Matrix4,
  ) {
    let layerY = 0;
    let drawn = 0;
    for (const item of items) {
      const volume = productVolume(productsById.get(item.productId));
      // Caixa maior que o endereço (medida real numa estante rasa): gira se couber melhor e nunca passa do espaço.
      const isOverflowing = volume.width > space.width || volume.depth > space.depth;
      const isTurned = isOverflowing && volume.depth <= space.width && volume.width <= space.depth;
      const boxWidth = Math.min(isTurned ? volume.depth : volume.width, space.width);
      const boxDepth = Math.min(isTurned ? volume.width : volume.depth, space.depth);
      const boxHeight = Math.min(volume.height, space.height);
      const boxCount = Math.ceil(item.quantity / volume.unitsPerVolume);
      const perRow = Math.max(1, Math.floor(space.width / boxWidth));
      const perColumn = Math.max(1, Math.floor(space.depth / boxDepth));
      const perLayer = perRow * perColumn;
      for (let index = 0; index < boxCount && drawn < MAX_BOXES_PER_CELL; index++) {
        const slot = index % perLayer;
        if (index > 0 && slot === 0) layerY += boxHeight;
        if (layerY + boxHeight > space.height) return;
        const x = space.x - space.width / 2 + boxWidth * ((slot % perRow) + 0.5);
        const z = -space.depth / 2 + boxDepth * (Math.floor(slot / perRow) + 0.5);
        boxes.push(matrix(x, space.y + layerY + boxHeight / 2, z, boxWidth * 0.97, boxHeight * 0.97, boxDepth * 0.97, frame));
        this.boxShelf.push(shelfId);
        drawn++;
      }
      // O próximo lote começa numa camada nova.
      layerY += boxHeight;
    }
  }

  private addInstanced(geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[]) {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(matrices.length, 1));
    mesh.count = matrices.length;
    matrices.forEach((instanceMatrix, index) => mesh.setMatrixAt(index, instanceMatrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.root.add(mesh);
    this.meshes.push(mesh);
    return mesh;
  }

  /** Base do porta-palete no mundo, para o personagem contornar. */
  private addObstacle(localX: number, localZ: number, width: number, depth: number, yaw: number) {
    if (!this.room) return;
    this.obstacles.push(
      ...footprintObstacles(
        { x: this.room.cx + localX, z: this.room.cz + localZ, halfX: width / 2, halfZ: depth / 2, yaw },
        0.05,
      ),
    );
  }
}
