// A loja montada pelo mapa (specs/loja-3d.md): piso, paredes com a porta de entrada, teto, gôndolas e ilhas com as
// prateleiras, checkouts com a luz do caixa (verde aberto, vermelha fechado) e as placas dos setores penduradas no teto.
// Devolve onde fica cada produto, para a camada dos produtos.
import * as THREE from "three";
import {
  canvasTexture,
  drawFloorTexture,
  glowMaterial,
  litMaterial,
} from "@/features/station/engine/materials";
import { addBox, addCylinder } from "@/features/station/engine/primitives";
import {
  buildTradeDecor,
  TradeDecorMaterials,
} from "@/features/station/engine/trade-decor";
import {
  type CheckoutLayout,
  displayLevelsFor,
} from "@/features/store-builder/domain/catalogo-moveis";
import {
  addRecessPanels,
  openOperatorRecess,
  scaleRecess,
} from "@/features/store-builder/engine/checkout-recess";
import {
  buildAisleSigns,
  buildDropCeiling,
  buildIndustrialCeiling,
} from "./store-decor";
import { disposeFacade, placeFacade } from "./store-facade";
import { attachRealModel, realModelOf } from "./store-models";
import { StoreWalkMap } from "./store-walk";
import type { LojaFixture, LojaV1 } from "../domain/loja-v1";

export const STORE_CEILING_M = 4;
/** Camada do que fica no alto (teto, luminárias, placas): a foto de cima para o mapa da loja não vê. */
export const OVERHEAD_LAYER = 2;
/** Nome do piso na cena: a foto de cima para o mapa escurece o piso, para móvel branco não sumir nele. */
export const STORE_FLOOR_NAME = "store-floor";
const WALL_THICKNESS_M = 0.25;
const ENTRANCE_WIDTH_M = 4;
const GONDOLA_HEIGHT_M = 1.8;
const ISLAND_HEIGHT_M = 1;
const SHELF_DEPTH_M = 0.42;
/** Gôndola funda o bastante para ter produto dos dois lados. */
const DOUBLE_SIDED_MIN_DEPTH_M = 0.8;
const SIGN_Y_M = 3.1;

/** Lugar de um produto: o centro da caixa no mundo e para onde a frente dele olha. */
export interface ProductSlot {
  productId: string;
  position: THREE.Vector3;
  yaw: number;
  /** Largura disponível na prateleira para o produto e a etiqueta. */
  slotWidth: number;
  /** Lado da gôndola onde ele está (`ShelfFace.key`). */
  faceKey: string;
  /** Altura livre até a chapa de cima (ou o vidro): o produto não passa disso. */
  maxHeight?: number;
  /** Do lugar até a beira da prateleira, para a frente (m): o produto encosta nela e a etiqueta fica nela. */
  edgeM?: number;
  /** Fundo útil da prateleira atrás da beira (m): a embalagem não passa disso. */
  shelfDepthM?: number;
  /** Prateleira com a frente livre: a etiqueta desce do tampo. Em freezer e balcão ela sumiria dentro do móvel. */
  hasOpenFront: boolean;
}

/** Um lado de gôndola com produtos: o que a câmera enquadra quando o cliente para na frente dele. */
export interface ShelfFace {
  key: string;
  /** Meio do lado, na metade da altura, na linha da frente das prateleiras. */
  center: THREE.Vector3;
  /** Para onde a frente olha (o corredor). */
  yaw: number;
  width: number;
  height: number;
}

/** Onde fica o operador (caixa ou repositor) e para onde olha. */
export interface StaffSpot {
  role: "caixa" | "repositor";
  position: THREE.Vector3;
  yaw: number;
  /** Caixa aberto: a tela do PDV virada para o cliente e a vista de quem está sendo atendido. */
  checkout?: CheckoutStation;
}

/** O lado do cliente num caixa aberto (tudo no mundo). */
export interface CheckoutStation {
  label: string;
  /** Tela do PDV voltada para o cliente: a loja redesenha com o carrinho dele. */
  screen: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture };
  /** Onde o cliente fica para ser atendido, e para onde ele olha (o balcão). */
  customer: THREE.Vector3;
  facing: number;
  /** O cliente parado na fila, com o carrinho ao lado do balcão (não dentro dele): olhando para a saída do caixa. */
  laneFacing: number;
  /** Câmera do cliente: olhos dele e o ponto entre o operador e a tela. */
  eye: THREE.Vector3;
  target: THREE.Vector3;
  /** O caminho do produto: entra na esteira (`pickup`), anda até o operador (`grab`), passa no leitor e vai à sacola. */
  pickup: THREE.Vector3;
  grab: THREE.Vector3;
  scanner: THREE.Vector3;
  bagging: THREE.Vector3;
}

/** Tela do PDV para o cliente: cabeçalho do caixa, itens do carrinho e o total. */
export interface CheckoutLine {
  name: string;
  quantity: number;
  total: number;
}

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function drawCheckoutScreen(
  canvas: HTMLCanvasElement,
  label: string,
  lines: readonly CheckoutLine[],
) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const { width, height } = canvas;
  context.fillStyle = "#0b1220";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#1d4ed8";
  context.fillRect(0, 0, width, 64);
  context.fillStyle = "#ffffff";
  context.font = "bold 30px system-ui, sans-serif";
  context.textBaseline = "middle";
  context.fillText(label.toUpperCase(), 20, 33);
  context.textAlign = "right";
  context.font = "22px system-ui, sans-serif";
  context.fillText("PDV", width - 20, 33);
  context.textAlign = "left";
  if (!lines.length) {
    context.fillStyle = "#e2e8f0";
    context.font = "bold 40px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText("Bem-vindo!", width / 2, height / 2 - 20);
    context.font = "24px system-ui, sans-serif";
    context.fillStyle = "#94a3b8";
    context.fillText("Seus produtos aparecem aqui", width / 2, height / 2 + 28);
    context.textAlign = "left";
    return;
  }
  const visible = lines.slice(0, 6);
  context.font = "24px system-ui, sans-serif";
  visible.forEach((line, index) => {
    const y = 100 + index * 40;
    context.fillStyle = "#e2e8f0";
    const name =
      line.name.length > 24 ? `${line.name.slice(0, 23)}…` : line.name;
    context.fillText(`${line.quantity}× ${name}`, 20, y);
    context.textAlign = "right";
    context.fillText(brl(line.total), width - 20, y);
    context.textAlign = "left";
  });
  if (lines.length > visible.length) {
    context.fillStyle = "#94a3b8";
    context.fillText(
      `+ ${lines.length - visible.length} item(ns)`,
      20,
      100 + visible.length * 40,
    );
  }
  context.fillStyle = "#16a34a";
  context.fillRect(0, height - 70, width, 70);
  context.fillStyle = "#ffffff";
  context.font = "bold 34px system-ui, sans-serif";
  context.fillText("TOTAL", 20, height - 35);
  context.textAlign = "right";
  context.fillText(
    brl(lines.reduce((sum, line) => sum + line.total, 0)),
    width - 20,
    height - 35,
  );
  context.textAlign = "left";
}

export interface BuiltStore {
  root: THREE.Group;
  slots: ProductSlot[];
  faces: ShelfFace[];
  staffSpots: StaffSpot[];
  dispose: () => void;
}

function textTexture(
  text: string,
  options: {
    width: number;
    height: number;
    background: string;
    color: string;
    font: string;
  },
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = options.width;
  canvas.height = options.height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = options.background;
  context.beginPath();
  context.roundRect(0, 0, options.width, options.height, options.height * 0.18);
  context.fill();
  context.fillStyle = options.color;
  context.font = options.font;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(
    text.toUpperCase(),
    options.width / 2,
    options.height / 2 + 2,
    options.width - 24,
  );
  const texture = canvasTexture(canvas, false);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildStore(loja: LojaV1): BuiltStore {
  const root = new THREE.Group();
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T) => {
    owned.push(item);
    return item;
  };
  const { widthM, lengthM } = loja.store;
  // Planta com pé-direito: forro modular nessa altura (loja de bairro). Sem ele, o teto de galpão na altura padrão.
  const hasDropCeiling = loja.store.ceilingM !== undefined;
  const ceilingM = loja.store.ceilingM ?? STORE_CEILING_M;
  const trade = own(new TradeDecorMaterials());
  const wallMaterial = own(litMaterial({ color: "#eef1f6", roughness: 0.8 }));
  const themeColor =
    loja.catalog.themeColor && /^#[0-9a-f]{6}$/i.test(loja.catalog.themeColor)
      ? loja.catalog.themeColor
      : "#2563eb";
  const trimMaterial = own(litMaterial({ color: themeColor, roughness: 0.5 }));
  const shelfMaterial = own(
    litMaterial({ color: "#d9dde3", roughness: 0.5, metalness: 0.3 }),
  );
  const backMaterial = own(litMaterial({ color: "#f3f4f6", roughness: 0.7 }));
  const cableMaterial = own(litMaterial({ color: "#6b7280" }));

  // Piso em ladrilho claro, na medida da loja.
  const floorTexture = own(drawFloorTexture(["checker", "#e7ebf0", "#d5dbe3"]));
  floorTexture.repeat.set(widthM / 4, lengthM / 4);
  const floorMaterial = own(
    litMaterial({ map: floorTexture, roughness: 0.55 }),
  );
  const floor = new THREE.Mesh(
    own(new THREE.PlaneGeometry(widthM, lengthM)),
    floorMaterial,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(widthM / 2, 0, lengthM / 2);
  floor.name = STORE_FLOOR_NAME;
  root.add(floor);

  // O que fica no alto (teto, luminárias, placas penduradas) mora numa camada própria: a câmera da loja vê, a foto
  // de cima para o mapa não (senão o mapa seria o teto).
  const overhead = new THREE.Group();
  root.add(overhead);

  // Teto de galpão visto de dentro (só a face de baixo): de fora, por cima, continua aberto.
  if (hasDropCeiling)
    buildDropCeiling(overhead, { widthM, lengthM, ceilingM }, own);
  else buildIndustrialCeiling(overhead, { widthM, lengthM, ceilingM }, own);

  // Paredes, com a porta na parede mais perto da entrada do mapa.
  const entranceSide = (() => {
    const { x, y } = loja.entrance;
    const distances = { n: y, s: lengthM - y, w: x, e: widthM - x };
    return (Object.keys(distances) as (keyof typeof distances)[]).reduce(
      (best, side) => (distances[side] < distances[best] ? side : best),
    );
  })();
  const wall = (side: "n" | "s" | "w" | "e") => {
    const isNorthSouth = side === "n" || side === "s";
    const length = isNorthSouth ? widthM : lengthM;
    const fixed =
      side === "n" ? 0 : side === "s" ? lengthM : side === "w" ? 0 : widthM;
    const door =
      side === entranceSide
        ? isNorthSouth
          ? loja.entrance.x
          : loja.entrance.y
        : null;
    const pieces: [number, number][] =
      door === null
        ? [[0, length]]
        : [
            [0, Math.max(0, door - ENTRANCE_WIDTH_M / 2)],
            [Math.min(length, door + ENTRANCE_WIDTH_M / 2), length],
          ];
    pieces.forEach(([from, to]) => {
      if (to - from < 0.05) return;
      const center = (from + to) / 2;
      const size: [number, number, number] = isNorthSouth
        ? [to - from, ceilingM, WALL_THICKNESS_M]
        : [WALL_THICKNESS_M, ceilingM, to - from];
      const x = isNorthSouth ? center : fixed;
      const z = isNorthSouth ? fixed : center;
      addBox(root, ...size, wallMaterial, x, ceilingM / 2, z);
      // Faixa na cor do catálogo, na altura dos olhos.
      addBox(
        root,
        isNorthSouth ? to - from : WALL_THICKNESS_M + 0.02,
        0.35,
        isNorthSouth ? WALL_THICKNESS_M + 0.02 : to - from,
        trimMaterial,
        x,
        2.6,
        z,
      );
    });
    if (door !== null) {
      const headerX = isNorthSouth ? door : fixed;
      const headerZ = isNorthSouth ? fixed : door;
      addBox(
        root,
        isNorthSouth ? ENTRANCE_WIDTH_M : WALL_THICKNESS_M,
        ceilingM - 2.6,
        isNorthSouth ? WALL_THICKNESS_M : ENTRANCE_WIDTH_M,
        wallMaterial,
        headerX,
        2.6 + (ceilingM - 2.6) / 2,
        headerZ,
      );
    }
  };
  (["n", "s", "w", "e"] as const).forEach(wall);

  // Fachada do lado de fora da parede da entrada: marquise, painel e letreiro com o nome da loja.
  const brandColors = (loja.catalog.brandColors ?? []).filter((color) =>
    /^#[0-9a-f]{6}$/i.test(color),
  );
  const facade = placeFacade(
    { widthM, lengthM },
    { x: loja.entrance.x, z: loja.entrance.y },
    {
      doorWidthM: ENTRANCE_WIDTH_M,
      ceilingM,
      name: loja.catalog.name || loja.store.name,
      mainColor: themeColor,
      accentColor: brandColors[1] ?? themeColor,
      detailColor: brandColors[2] ?? brandColors[1] ?? themeColor,
    },
  );
  root.add(facade);
  owned.push({ dispose: () => disposeFacade(facade) });

  const slots: ProductSlot[] = [];
  const faces: ShelfFace[] = [];
  const staffSpots: StaffSpot[] = [];
  loja.fixtures.forEach((fixture) => {
    const group = new THREE.Group();
    group.position.set(
      fixture.rect.x + fixture.rect.width / 2,
      0,
      fixture.rect.y + fixture.rect.height / 2,
    );
    group.rotation.y = -(fixture.rect.rotation * Math.PI) / 180;
    root.add(group);
    if (fixture.kind === "GONDOLA" || fixture.kind === "ISLAND") {
      const shelving = buildShelving(group, fixture, {
        shelfMaterial,
        backMaterial,
        trimMaterial,
      });
      attachRealModel(group, fixture);
      slots.push(...shelving.slots);
      faces.push(...shelving.faces);
    } else if (fixture.kind === "CHECKOUT") {
      buildCheckout(group, fixture, loja, trade, own);
      // Caixa aberto tem operador atrás do balcão, de frente para o cliente.
      const register =
        fixture.registerIndex !== null
          ? loja.registers[fixture.registerIndex]
          : null;
      if (register?.isOpen) {
        // Medidas do caixa (do modelo, ou as do balcão padrão): operador sentado virado para o cliente, tela do PDV no
        // poste da luz, produtos andando pela esteira até ele, pelo leitor e para a área de ensacar.
        const layout = checkoutLayoutOf(fixture);
        const { seat, flow, belt } = layout;
        const side = layout.customerSide;
        const floorY = layout.floorY ?? 0;
        const behind = (offset: number) => seat.z - side * offset;
        if (!layout.hasChair) {
          // Cadeira do operador: assento, encosto, coluna e base, sob o quadril dele.
          addBox(
            group,
            0.44,
            0.07,
            0.42,
            trade.darkSteel,
            seat.x,
            floorY + 0.5,
            behind(0.06),
          );
          addBox(
            group,
            0.42,
            0.44,
            0.05,
            trade.darkSteel,
            seat.x,
            floorY + 0.78,
            behind(0.28),
          );
          addBox(
            group,
            0.04,
            0.3,
            0.04,
            trade.darkSteel,
            seat.x,
            floorY + 0.62,
            behind(0.27),
          );
          addCylinder(
            group,
            0.03,
            0.03,
            0.44,
            trade.darkSteel,
            seat.x,
            floorY + 0.24,
            behind(0.06),
            8,
          );
          addCylinder(
            group,
            0.24,
            0.24,
            0.03,
            trade.darkSteel,
            seat.x,
            floorY + 0.03,
            behind(0.06),
            20,
          );
        }
        const recess = layout.recess;
        if (recess) {
          // Vão das pernas: o gabinete some ali (recorte no modelo) e painéis fecham o fundo e as pontas.
          addRecessPanels(
            group,
            recess,
            side,
            Math.max(fixture.rect.width, fixture.rect.height) / 2,
            trade.darkSteel,
            own,
          );
          const ready = group.userData.modelReady as
            | Promise<THREE.Object3D | null>
            | undefined;
          void ready?.then((object) => {
            if (object) openOperatorRecess(object, recess, own);
          });
        }
        // Tela do PDV presa ao poste da luz, virada para o cliente.
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 384;
        const label = register.name || fixture.name || "Caixa";
        drawCheckoutScreen(canvas, label, []);
        const texture = own(new THREE.CanvasTexture(canvas));
        texture.colorSpace = THREE.SRGBColorSpace;
        const screenY = floorY + 1.5;
        addBox(
          group,
          0.5,
          0.38,
          0.04,
          trade.darkSteel,
          layout.pole.x,
          screenY,
          layout.pole.z + side * 0.05,
        );
        const screen = new THREE.Mesh(
          own(new THREE.PlaneGeometry(0.46, 0.345)),
          own(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })),
        );
        screen.position.set(
          layout.pole.x,
          screenY,
          layout.pole.z + side * 0.075,
        );
        if (side < 0) screen.rotation.y = Math.PI;
        group.add(screen);
        group.updateMatrixWorld(true);
        const toWorld = (x: number, y: number, z: number) =>
          new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld);
        const beltY = belt.topY + 0.09;
        const customerZ = layout.customerZ ?? side * 1.05;
        const towardOperator = (offset: number) => belt.z - side * offset;
        staffSpots.push({
          role: "caixa",
          position: toWorld(seat.x, floorY, seat.z),
          yaw: group.rotation.y + (side > 0 ? 0 : Math.PI),
          checkout: {
            // O cliente olha para o balcão (o contrário do operador).
            facing: group.rotation.y + (side > 0 ? Math.PI : 0),
            laneFacing:
              group.rotation.y + (flow > 0 ? Math.PI / 2 : -Math.PI / 2),
            label,
            screen: { canvas, texture },
            customer: toWorld(
              layout.customerX ?? seat.x - flow * 0.1,
              0,
              customerZ,
            ),
            pickup: toWorld(belt.startX, beltY, belt.z),
            grab: toWorld(seat.x - flow * 0.15, beltY, towardOperator(0.07)),
            scanner: toWorld(
              layout.scannerX,
              beltY + 0.05,
              towardOperator(0.2),
            ),
            bagging: toWorld(layout.baggingX, beltY, towardOperator(0.4)),
            // Olhos do cliente: o operador e a tela do PDV no poste lado a lado.
            eye: toWorld(
              layout.customerX ?? seat.x + flow * 0.1,
              1.55,
              customerZ,
            ),
            target: toWorld(
              (seat.x + layout.pole.x) / 2,
              floorY + 1.2,
              (seat.z + layout.pole.z) / 2,
            ),
          },
        });
      }
    } else
      addBox(
        group,
        fixture.rect.width,
        fixture.heightM ?? 2.4,
        fixture.rect.height,
        fixture.color && /^#[0-9a-f]{6}$/i.test(fixture.color)
          ? own(litMaterial({ color: fixture.color, roughness: 0.8 }))
          : wallMaterial,
        0,
        (fixture.heightM ?? 2.4) / 2,
        0,
      );
  });

  // Placa de corredor (número e categorias) pendurada no teto, nas pontas das gôndolas.
  buildAisleSigns(overhead, loja.fixtures, themeColor, ceilingM, own);

  // Placas dos setores penduradas no teto, legíveis dos dois lados.
  loja.sectors.forEach((sector) => {
    if (!sector.name.trim()) return;
    const texture = own(
      textTexture(sector.name, {
        width: 512,
        height: 128,
        background: "#111827",
        color: "#ffffff",
        font: "bold 64px system-ui, sans-serif",
      }),
    );
    const material = own(
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
    const sign = new THREE.Mesh(
      own(new THREE.PlaneGeometry(2.4, 0.6)),
      material,
    );
    sign.position.set(sector.x, SIGN_Y_M, sector.y);
    overhead.add(sign);
    [-1, 1].forEach((side) =>
      addCylinder(
        overhead,
        0.01,
        0.01,
        ceilingM - SIGN_Y_M - 0.3,
        cableMaterial,
        sector.x + side * 1,
        SIGN_Y_M + 0.3 + (ceilingM - SIGN_Y_M - 0.3) / 2,
        sector.y,
        6,
      ),
    );
  });
  overhead.traverse((child) => child.layers.set(OVERHEAD_LAYER));

  return {
    root,
    slots,
    faces,
    staffSpots: [
      ...staffSpots,
      ...restockerSpots(faces, StoreWalkMap.fromLoja(loja)),
    ],
    dispose: () => {
      root.traverse((object) => {
        if (object instanceof THREE.Mesh && !object.userData.sharesGeometry)
          object.geometry.dispose();
      });
      owned.forEach((item) => item.dispose());
    },
  };
}

/**
 * Gôndola ou ilha na medida do mapa: prateleiras ao longo do lado mais comprido. Funda (≥ 0,8 m) tem produto dos dois
 * lados: o verso do planograma, ou metade em cada lado; rasa, só na frente. Cada produto ocupa o seu pedaço da prateleira.
 */
function buildShelving(
  group: THREE.Group,
  fixture: LojaFixture,
  materials: {
    shelfMaterial: THREE.Material;
    backMaterial: THREE.Material;
    trimMaterial: THREE.Material;
  },
): { slots: ProductSlot[]; faces: ShelfFace[] } {
  const isAlongX = fixture.rect.width >= fixture.rect.height;
  const length = Math.max(fixture.rect.width, fixture.rect.height);
  const depth = Math.min(fixture.rect.width, fixture.rect.height);
  const holder = new THREE.Group();
  // Sistema da gôndola: comprimento em x, fundo em z.
  if (!isAlongX) holder.rotation.y = Math.PI / 2;
  group.add(holder);
  const realModel = realModelOf(fixture);
  const height =
    realModel?.heightM ??
    fixture.heightM ??
    (fixture.kind === "ISLAND" ? ISLAND_HEIGHT_M : GONDOLA_HEIGHT_M);
  // Modelo real com tampos medidos: os lados com produto vêm do catálogo (geladeira e balcão só na frente).
  const isDoubleSided = realModel?.displayLevels
    ? realModel.displaySides === 2
    : depth >= DOUBLE_SIDED_MIN_DEPTH_M || fixture.kind === "ISLAND";
  // Produtos de cada lado, por prateleira: o verso do planograma quando existe; senão, metade em cada lado.
  const sideLevels: string[][][] = !isDoubleSided
    ? [
        fixture.shelves.map((level, index) => [
          ...level,
          ...(fixture.backShelves?.[index] ?? []),
        ]),
      ]
    : fixture.backShelves
      ? [fixture.shelves, fixture.backShelves]
      : [0, 1].map((sideIndex) =>
          fixture.shelves.map((level) =>
            level.filter((_, index) => index % 2 === sideIndex),
          ),
        );
  const levels = Math.max(1, ...sideLevels.map((side) => side.length));
  // Com modelo real, o móvel vem do arquivo (attachRealModel): aqui só as posições dos produtos.
  if (!realModel)
    addBox(holder, length, 0.12, depth, materials.backMaterial, 0, 0.06, 0);
  if (fixture.kind === "GONDOLA" && !realModel) {
    addBox(
      holder,
      length,
      height,
      0.04,
      materials.backMaterial,
      0,
      height / 2,
      0,
    );
    addBox(
      holder,
      length,
      0.18,
      0.06,
      materials.trimMaterial,
      0,
      height + 0.09,
      0,
    );
  }
  // Modelo real: o produto apoia nos tampos medidos (prateleira, degrau da ilha, fundo do freezer).
  const display = displayLevelsFor(realModel ?? undefined, levels);
  const depthScale =
    realModel?.build === "static" ? depth / realModel.depthM : 1;
  const levelY = (level: number) =>
    display[level]?.topM ?? 0.18 + (level * (height - 0.35)) / levels;
  const sides = isDoubleSided ? [1, -1] : [1];
  for (let level = 0; level < (realModel ? 0 : levels); level++) {
    sides.forEach((side) =>
      addBox(
        holder,
        length - 0.04,
        0.03,
        Math.min(SHELF_DEPTH_M, depth / sides.length),
        materials.shelfMaterial,
        0,
        levelY(level),
        side * (depth / 2 - Math.min(SHELF_DEPTH_M, depth / sides.length) / 2),
      ),
    );
  }
  group.updateMatrixWorld(true);
  const sideYaw = (side: number) =>
    new THREE.Euler().setFromQuaternion(
      holder.getWorldQuaternion(new THREE.Quaternion()),
      "YXZ",
    ).y + (side > 0 ? 0 : Math.PI);
  const faces: ShelfFace[] = sides.flatMap((side, sideIndex) =>
    sideLevels[sideIndex].some((level) => level.length > 0)
      ? [
          {
            key: `${fixture.id}:${side}`,
            center: new THREE.Vector3(
              0,
              height / 2,
              side * (depth / 2),
            ).applyMatrix4(holder.matrixWorld),
            yaw: sideYaw(side),
            width: length,
            height,
          },
        ]
      : [],
  );
  const slots: ProductSlot[] = [];
  // Móvel do editor: cada produto no espaço dele, com os vazios (igual ao editor). Sem a grade, espalha os produtos.
  const gridSides = fixture.slots
    ? sides.map((_, sideIndex) =>
        sideIndex === 0 ? fixture.slots?.front : (fixture.slots?.back ?? []),
      )
    : null;
  for (const [sideIndex, side] of sides.entries()) {
    const rows: (string | null)[][] =
      gridSides?.[sideIndex] ?? sideLevels[sideIndex];
    for (const [level, row] of rows.entries()) {
      if (!row.some(Boolean)) continue;
      const surface = display[level];
      const span = surface ? length * surface.lengthRatio : length - 0.1;
      const slotWidth = span / row.length;
      // Fundo da faixa onde o produto apoia; sem tampo medido, perto da frente como antes.
      const z = surface
        ? (side * (surface.frontM + surface.backM) * depthScale) / 2
        : side * (depth / 2 - 0.16);
      row.forEach((productId, index) => {
        if (!productId) return;
        const local = new THREE.Vector3(
          -span / 2 + slotWidth * (index + 0.5),
          // O espaço guarda o meio de um produto de 30 cm: a base dele fica no tampo.
          levelY(level) + 0.15,
          z,
        );
        const world = local.applyMatrix4(holder.matrixWorld);
        slots.push({
          productId,
          position: world,
          yaw: sideYaw(side),
          slotWidth,
          faceKey: `${fixture.id}:${side}`,
          maxHeight: surface
            ? Math.max(0.08, surface.ceilingM - surface.topM - 0.03)
            : undefined,
          edgeM: surface
            ? ((surface.frontM - surface.backM) * depthScale) / 2
            : 0.16,
          shelfDepthM: surface
            ? (surface.frontM - surface.backM) * depthScale
            : 0.3,
          hasOpenFront: realModel?.build !== "static",
        });
      });
    }
  }
  return { slots, faces };
}

/**
 * Repositores: um a cada quatro lados de gôndola (no máximo três), de frente para a prateleira, um pouco para o lado
 * para não tapar o meio dela. Só onde há chão livre: o lado de um móvel encostado na parede daria fora da loja.
 */
function restockerSpots(
  faces: readonly ShelfFace[],
  walkMap: StoreWalkMap,
): StaffSpot[] {
  const spots = faces.map((face) => {
    const front = new THREE.Vector3(Math.sin(face.yaw), 0, Math.cos(face.yaw));
    const along = new THREE.Vector3(Math.cos(face.yaw), 0, -Math.sin(face.yaw));
    return {
      role: "repositor" as const,
      position: face.center
        .clone()
        .setY(0)
        .addScaledVector(front, 0.75)
        .addScaledVector(along, face.width * 0.3),
      yaw: face.yaw + Math.PI,
    };
  });
  const free = spots.filter((spot) =>
    walkMap.isWalkable(spot.position.x, spot.position.z),
  );
  const step = Math.max(4, Math.floor(free.length / 3));
  return free.filter((_, index) => index % step === 1).slice(0, 3);
}

/** Balcão padrão (sem modelo do catálogo): o checkout do Station, com o operador recuado atrás dele. */
const DEFAULT_CHECKOUT_LAYOUT: CheckoutLayout = {
  seat: { x: -0.2, z: -1.1 },
  customerSide: 1,
  flow: 1,
  pole: { x: -1.05, z: -0.42 },
  belt: { startX: -0.85, z: 0.25, topY: 0.86 },
  scannerX: 0.2,
  baggingX: 0.55,
};

/** As medidas do caixa no tamanho do mapa: o modelo é esticado para caber na pegada, e as posições vão junto. */
function checkoutLayoutOf(fixture: LojaFixture): CheckoutLayout {
  const model = realModelOf(fixture);
  const layout = model?.checkout;
  if (!model || !layout) return DEFAULT_CHECKOUT_LAYOUT;
  const scaleX =
    Math.max(fixture.rect.width, fixture.rect.height) / model.lengthM;
  const scaleZ =
    Math.min(fixture.rect.width, fixture.rect.height) / model.depthM;
  const { recess } = layout;
  return {
    ...layout,
    seat: { x: layout.seat.x * scaleX, z: layout.seat.z * scaleZ },
    pole: { x: layout.pole.x * scaleX, z: layout.pole.z * scaleZ },
    belt: {
      ...layout.belt,
      startX: layout.belt.startX * scaleX,
      z: layout.belt.z * scaleZ,
    },
    scannerX: layout.scannerX * scaleX,
    baggingX: layout.baggingX * scaleX,
    customerZ:
      layout.customerZ === undefined ? undefined : layout.customerZ * scaleZ,
    customerX:
      layout.customerX === undefined ? undefined : layout.customerX * scaleX,
    recess: recess && scaleRecess(recess, scaleX, scaleZ),
  };
}

/** Checkout do Station com a luz do caixa: verde aberto, vermelha fechado; e o nome do caixa. */
function buildCheckout(
  group: THREE.Group,
  fixture: LojaFixture,
  loja: LojaV1,
  trade: TradeDecorMaterials,
  own: <T extends { dispose(): void }>(item: T) => T,
) {
  // Caixa escolhido no editor 3D: o modelo real; senão, o balcão padrão.
  const realModel = realModelOf(fixture);
  if (realModel) attachRealModel(group, fixture);
  else {
    const checkout = buildTradeDecor("checkout", trade);
    if (checkout) group.add(checkout);
  }
  // Poste da luz no lugar medido do caixa (a tela do PDV é presa nele).
  const { pole } = checkoutLayoutOf(fixture);
  const register =
    fixture.registerIndex !== null
      ? loja.registers[fixture.registerIndex]
      : null;
  const isOpen = register?.isOpen === true;
  const lightMaterial = own(
    glowMaterial({ color: isOpen ? "#22c55e" : "#ef4444" }),
  );
  addCylinder(group, 0.03, 0.03, 2.2, trade.darkSteel, pole.x, 1.1, pole.z, 8);
  const lamp = addCylinder(
    group,
    0.16,
    0.16,
    0.22,
    lightMaterial,
    pole.x,
    2.3,
    pole.z,
    16,
  );
  lamp.userData.isRegisterLight = true;
  const label = register?.name ?? fixture.name ?? "Caixa";
  const texture = own(
    textTexture(`${label} · ${isOpen ? "aberto" : "fechado"}`, {
      width: 512,
      height: 96,
      background: isOpen ? "#14532d" : "#7f1d1d",
      color: "#ffffff",
      font: "bold 44px system-ui, sans-serif",
    }),
  );
  const sign = new THREE.Mesh(
    own(new THREE.PlaneGeometry(1.2, 0.22)),
    own(new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })),
  );
  sign.position.set(pole.x, 2.62, pole.z);
  group.add(sign);
}
