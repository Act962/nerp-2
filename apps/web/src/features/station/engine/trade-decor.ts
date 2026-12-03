// Itens de decoração por ramo (spec 0131, seção 14): oficina, depósito e supermercado, montados em código com caixas e
// cilindros, no mesmo estilo dos postos. O pivô é o centro da pegada no piso; a frente do item olha para +z.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PALLET_SIZES, type PalletSize } from "../layout/decor-catalog";
import { glowMaterial, litMaterial } from "./materials";
import { addBox, addCylinder, addTube } from "./primitives";

const PRODUCT_COLORS = ["#d94a3a", "#f2b632", "#2f9e5b", "#2f6fd6", "#f07b2c", "#7b4fd6", "#eef0f2", "#d4568f"] as const;
const LOAD_LEVEL_HEIGHT = 0.36;

/** Materiais dos itens de ramo, divididos por todos (marcados como compartilhados: quem libera é o dono desta classe). */
export class TradeDecorMaterials {
  readonly steel = litMaterial({ color: "#9aa3ad", roughness: 0.4, metalness: 0.6 });
  readonly darkSteel = litMaterial({ color: "#3b4048", roughness: 0.5, metalness: 0.4 });
  readonly red = litMaterial({ color: "#c9302c", roughness: 0.45, metalness: 0.2 });
  readonly yellow = litMaterial({ color: "#f2b632", roughness: 0.5, metalness: 0.1 });
  readonly blue = litMaterial({ color: "#2f6fd6", roughness: 0.5, metalness: 0.2 });
  readonly orange = litMaterial({ color: "#f07b2c", roughness: 0.5 });
  readonly wood = litMaterial({ color: "#c9a06a", roughness: 0.85 });
  readonly darkWood = litMaterial({ color: "#8f6a43", roughness: 0.85 });
  readonly cardboard = litMaterial({ color: "#c49a6c", roughness: 0.9 });
  readonly tape = litMaterial({ color: "#e0c08a", roughness: 0.7 });
  readonly rubber = litMaterial({ color: "#1f2126", roughness: 0.9 });
  readonly white = litMaterial({ color: "#eef0f2", roughness: 0.6 });
  readonly film = litMaterial({ color: "#e8f2ff", roughness: 0.2, transparent: true, opacity: 0.22, depthWrite: false });
  readonly glass = litMaterial({ color: "#bfe6ff", roughness: 0.1, transparent: true, opacity: 0.25, depthWrite: false });
  readonly screen = glowMaterial({ color: "#6fc3ff" });
  readonly sign = glowMaterial({ color: "#3de0f0" });
  readonly fridgeLight = glowMaterial({ color: "#d9f3ff" });
  readonly products = PRODUCT_COLORS.map((color) => litMaterial({ color, roughness: 0.6 }));

  constructor() {
    this.all().forEach((material) => {
      material.userData.shared = true;
    });
  }

  dispose() {
    this.all().forEach((material) => material.dispose());
  }

  private all(): THREE.Material[] {
    return Object.values(this).flatMap((value) => (Array.isArray(value) ? value : value instanceof THREE.Material ? [value] : []));
  }
}

type Builder = (group: THREE.Group, materials: TradeDecorMaterials) => void;

/** Carrinho de ferramentas: usado na decoração e ao lado de cada elevador (RF-47). */
export function addToolCart(group: THREE.Group, materials: TradeDecorMaterials, x = 0, z = 0, rotationY = 0) {
  const cart = new THREE.Group();
  cart.position.set(x, 0, z);
  cart.rotation.y = rotationY;
  addBox(cart, 0.62, 0.78, 0.44, materials.red, 0, 0.5, 0);
  [0.26, 0.42, 0.58, 0.74].forEach((y) => addBox(cart, 0.56, 0.012, 0.006, materials.darkSteel, 0, y, 0.222));
  [0.34, 0.5, 0.66, 0.82].forEach((y) => addBox(cart, 0.16, 0.02, 0.02, materials.steel, 0, y, 0.232));
  addBox(cart, 0.66, 0.03, 0.48, materials.darkSteel, 0, 0.905, 0);
  addTube(cart, 0.5, 0.015, materials.steel, 0, 0.82, -0.27, true);
  [-0.26, 0.26].forEach((wheelX) => [-0.17, 0.17].forEach((wheelZ) => addCylinder(cart, 0.045, 0.045, 0.04, materials.rubber, wheelX, 0.05, wheelZ, 10)));
  addBox(cart, 0.26, 0.012, 0.035, materials.steel, -0.12, 0.928, 0.05, 0.4);
  addBox(cart, 0.03, 0.03, 0.18, materials.red, 0.15, 0.935, -0.05);
  group.add(cart);
  return cart;
}

function addWrench(group: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, length: number) {
  addBox(group, 0.03, length, 0.012, material, x, y, z);
  addBox(group, 0.07, 0.035, 0.012, material, x, y + length / 2, z);
}

/** Palete com carga em níveis de caixas (D-13). */
export function addPallet(group: THREE.Group, materials: TradeDecorMaterials, size: PalletSize, levels: number, x = 0, y = 0, z = 0) {
  const { width, depth } = PALLET_SIZES[size];
  const pallet = new THREE.Group();
  pallet.position.set(x, y, z);
  for (let board = 0; board < 7; board++) addBox(pallet, width, 0.022, 0.1, materials.wood, 0, 0.135, -depth / 2 + 0.05 + (board * (depth - 0.1)) / 6);
  [-width / 2 + 0.05, 0, width / 2 - 0.05].forEach((blockX) => {
    [-depth / 2 + 0.05, 0, depth / 2 - 0.05].forEach((blockZ) => addBox(pallet, 0.1, 0.09, 0.1, materials.darkWood, blockX, 0.07, blockZ));
    addBox(pallet, 0.1, 0.022, depth, materials.wood, blockX, 0.011, 0);
  });
  const across = Math.max(1, Math.floor(width / 0.4));
  const along = Math.max(1, Math.floor(depth / 0.4));
  const boxWidth = width / across - 0.012;
  const boxDepth = depth / along - 0.012;
  for (let level = 0; level < levels; level++) {
    const boxY = 0.146 + level * LOAD_LEVEL_HEIGHT + (LOAD_LEVEL_HEIGHT - 0.01) / 2;
    for (let column = 0; column < across; column++) {
      for (let row = 0; row < along; row++) {
        const boxX = -width / 2 + (column + 0.5) * (width / across);
        const boxZ = -depth / 2 + (row + 0.5) * (depth / along);
        addBox(pallet, boxWidth, LOAD_LEVEL_HEIGHT - 0.01, boxDepth, materials.cardboard, boxX, boxY, boxZ);
        addBox(pallet, boxWidth + 0.002, 0.012, 0.05, materials.tape, boxX, boxY + LOAD_LEVEL_HEIGHT / 2 - 0.004, boxZ);
      }
    }
  }
  if (levels > 0) addBox(pallet, width + 0.02, levels * LOAD_LEVEL_HEIGHT, depth + 0.02, materials.film, 0, 0.146 + (levels * LOAD_LEVEL_HEIGHT) / 2, 0);
  group.add(pallet);
}

/** Prateleira cheia de produtos de cores variadas; `seed` varia as cores de uma prateleira para outra. */
function addStockedShelf(group: THREE.Group, materials: TradeDecorMaterials, width: number, y: number, z: number, depth: number, seed: number) {
  addBox(group, width, 0.03, depth, materials.white, 0, y, z);
  const count = Math.max(1, Math.floor(width / 0.24));
  for (let index = 0; index < count; index++) {
    const pick = (seed * 7 + index * 3) % materials.products.length;
    const height = 0.18 + ((seed + index) % 3) * 0.05;
    addBox(group, 0.2, height, depth * 0.8, materials.products[pick], -width / 2 + (index + 0.5) * (width / count), y + 0.015 + height / 2, z);
  }
}

const BUILDERS: Record<string, Builder> = {
  "tool-wall": (group, materials) => {
    [-0.77, 0.77].forEach((x) => addBox(group, 0.05, 1.85, 0.05, materials.darkSteel, x, 0.925, -0.1));
    addBox(group, 1.6, 1.0, 0.03, materials.darkSteel, 0, 1.35, -0.12);
    addBox(group, 1.6, 0.04, 0.26, materials.darkWood, 0, 0.8, 0);
    for (let index = 0; index < 9; index++) {
      const x = -0.68 + index * 0.17;
      if (index % 3 === 0) {
        addBox(group, 0.025, 0.3, 0.025, materials.darkWood, x, 1.3, -0.09);
        addBox(group, 0.12, 0.05, 0.04, materials.steel, x, 1.47, -0.09);
      } else if (index % 3 === 1) {
        addWrench(group, materials.steel, x, 1.32 + (index % 2) * 0.05, -0.095, 0.24 + (index % 4) * 0.04);
      } else {
        addBox(group, 0.035, 0.12, 0.035, materials.red, x, 1.5, -0.09);
        addBox(group, 0.01, 0.16, 0.01, materials.steel, x, 1.36, -0.09);
      }
    }
    addBox(group, 0.4, 0.18, 0.2, materials.red, -0.45, 0.91, 0);
    addBox(group, 0.3, 0.12, 0.18, materials.blue, 0.4, 0.88, 0);
  },
  "workbench-vise": (group, materials) => {
    addBox(group, 1.8, 0.06, 0.75, materials.darkWood, 0, 0.9, 0);
    [-0.85, 0.85].forEach((x) => [-0.32, 0.32].forEach((z) => addBox(group, 0.06, 0.87, 0.06, materials.darkSteel, x, 0.435, z)));
    addBox(group, 1.7, 0.03, 0.65, materials.darkSteel, 0, 0.2, 0);
    addBox(group, 0.2, 0.08, 0.22, materials.darkSteel, 0.6, 0.97, 0.2);
    addBox(group, 0.22, 0.14, 0.06, materials.blue, 0.6, 1.06, 0.14);
    addBox(group, 0.22, 0.14, 0.06, materials.blue, 0.6, 1.06, 0.3);
    addTube(group, 0.3, 0.012, materials.steel, 0.6, 1.0, 0.4, false);
    addBox(group, 0.45, 0.2, 0.22, materials.red, -0.45, 1.03, -0.15);
    addBox(group, 0.26, 0.012, 0.035, materials.steel, 0.1, 0.936, 0.1, 0.5);
    addBox(group, 0.6, 0.3, 0.4, materials.cardboard, -0.3, 0.37, 0);
  },
  "tool-cart": (group, materials) => {
    addToolCart(group, materials);
  },
  "tire-stack": (group, materials) => {
    for (let level = 0; level < 4; level++) {
      const y = 0.11 + level * 0.22;
      addCylinder(group, 0.34, 0.34, 0.21, materials.rubber, 0, y, 0, 20);
      addCylinder(group, 0.19, 0.19, 0.215, materials.steel, 0, y, 0, 16);
    }
  },
  compressor: (group, materials) => {
    addTube(group, 0.85, 0.2, materials.red, 0, 0.3, 0, true);
    addBox(group, 0.32, 0.22, 0.26, materials.darkSteel, -0.18, 0.61, 0);
    addCylinder(group, 0.07, 0.07, 0.2, materials.steel, 0.15, 0.6, 0, 12);
    addCylinder(group, 0.05, 0.05, 0.02, materials.white, 0.3, 0.55, 0.12, 12).rotation.x = Math.PI / 2;
    [-0.33, 0.33].forEach((x) => {
      addCylinder(group, 0.08, 0.08, 0.05, materials.rubber, x, 0.08, 0.17, 12).rotation.x = Math.PI / 2;
    });
    addBox(group, 0.04, 0.04, 0.4, materials.darkSteel, -0.45, 0.65, 0);
  },
  "floor-jack": (group, materials) => {
    addBox(group, 0.36, 0.14, 0.8, materials.red, 0, 0.11, -0.12);
    const arm = addBox(group, 0.1, 0.07, 0.5, materials.red, 0, 0.22, 0.08);
    arm.rotation.x = -0.25;
    addCylinder(group, 0.07, 0.07, 0.04, materials.darkSteel, 0, 0.3, 0.3, 14);
    const handle = addBox(group, 0.04, 0.04, 0.9, materials.steel, 0, 0.4, -0.75);
    handle.rotation.x = 0.55;
    [-0.17, 0.17].forEach((x) => [-0.45, 0.2].forEach((z) => {
      addCylinder(group, 0.045, 0.045, 0.04, materials.rubber, x, 0.045, z, 10).rotation.z = Math.PI / 2;
    }));
  },
  "pallet-rack": (group, materials) => {
    [-1.36, 0, 1.36].forEach((x) => [-0.58, 0.58].forEach((z) => addBox(group, 0.08, 3.2, 0.08, materials.blue, x, 1.6, z)));
    [-0.68, 0.68].forEach((bayX) =>
      [1.2, 2.3].forEach((beamY) => [-0.58, 0.58].forEach((z) => addBox(group, 1.28, 0.12, 0.06, materials.orange, bayX, beamY, z))),
    );
    [-0.68, 0.68].forEach((bayX, bay) => {
      addPallet(group, materials, "pbr", 2, bayX, 0, 0);
      addPallet(group, materials, "pbr", bay === 0 ? 2 : 1, bayX, 1.26, 0);
      addPallet(group, materials, "pbr", bay === 0 ? 1 : 2, bayX, 2.36, 0);
    });
  },
  forklift: (group, materials) => {
    addBox(group, 1.1, 0.5, 1.6, materials.yellow, 0, 0.45, -0.35);
    addBox(group, 1.1, 0.6, 0.4, materials.darkSteel, 0, 0.55, -1.15);
    addBox(group, 0.45, 0.1, 0.45, materials.darkSteel, 0, 0.76, -0.5);
    addBox(group, 0.45, 0.45, 0.08, materials.darkSteel, 0, 1.0, -0.74);
    [-0.5, 0.5].forEach((x) => [-0.95, 0.2].forEach((z) => addBox(group, 0.05, 1.35, 0.05, materials.darkSteel, x, 1.37, z)));
    addBox(group, 1.06, 0.04, 1.2, materials.darkSteel, 0, 2.06, -0.37);
    addCylinder(group, 0.06, 0.06, 0.08, materials.orange, 0.35, 2.12, -0.8, 10);
    const wheel = addCylinder(group, 0.13, 0.13, 0.02, materials.rubber, 0, 1.0, 0.0, 14);
    wheel.rotation.x = -0.9;
    [-0.32, 0.32].forEach((x) => addBox(group, 0.08, 2.2, 0.1, materials.darkSteel, x, 1.1, 0.5));
    addBox(group, 0.8, 0.5, 0.05, materials.darkSteel, 0, 0.45, 0.58);
    [-0.25, 0.25].forEach((x) => addBox(group, 0.1, 0.04, 1.0, materials.steel, x, 0.08, 1.1));
    [-0.5, 0.5].forEach((x) => {
      addCylinder(group, 0.28, 0.28, 0.2, materials.rubber, x, 0.28, 0.2, 18).rotation.z = Math.PI / 2;
      addCylinder(group, 0.22, 0.22, 0.18, materials.rubber, x, 0.22, -1.0, 18).rotation.z = Math.PI / 2;
    });
  },
  // Empilhadeira retrátil: operador de pé na cabine de trás, mastro que avança sobre as patas da frente.
  "reach-truck": (group, materials) => {
    addBox(group, 1.1, 0.7, 0.9, materials.yellow, 0, 0.45, -0.7);
    addBox(group, 0.9, 0.06, 0.6, materials.darkSteel, 0, 0.12, -0.75);
    [-0.45, 0.45].forEach((x) => addBox(group, 0.05, 1.6, 0.05, materials.darkSteel, x, 1.0, -1.05));
    addBox(group, 1.0, 0.04, 0.7, materials.darkSteel, 0, 1.82, -0.75);
    addBox(group, 0.5, 0.35, 0.06, materials.darkSteel, 0, 1.0, -0.42);
    [-0.45, 0.45].forEach((x) => addBox(group, 0.12, 0.12, 1.3, materials.yellow, x, 0.12, 0.35));
    [-0.3, 0.3].forEach((x) => addBox(group, 0.08, 2.4, 0.1, materials.darkSteel, x, 1.25, 0.15));
    addBox(group, 0.75, 0.45, 0.05, materials.darkSteel, 0, 0.5, 0.25);
    [-0.22, 0.22].forEach((x) => addBox(group, 0.09, 0.04, 0.95, materials.steel, x, 0.1, 0.7));
    [-0.45, 0.45].forEach((x) => addCylinder(group, 0.09, 0.09, 0.08, materials.rubber, x, 0.09, 0.95, 12).rotation.z = Math.PI / 2);
    addCylinder(group, 0.17, 0.17, 0.16, materials.rubber, 0, 0.17, -0.95, 16).rotation.z = Math.PI / 2;
  },
  // Empilhadeira manual (empilhador): o operador anda atrás, segurando o timão.
  "manual-stacker": (group, materials) => {
    addBox(group, 0.8, 0.5, 0.45, materials.blue, 0, 0.35, -0.55);
    [-0.25, 0.25].forEach((x) => addBox(group, 0.07, 1.9, 0.08, materials.darkSteel, x, 1.0, -0.28));
    addBox(group, 0.58, 0.05, 0.08, materials.darkSteel, 0, 1.95, -0.28);
    addBox(group, 0.6, 0.4, 0.04, materials.darkSteel, 0, 0.35, -0.2);
    [-0.2, 0.2].forEach((x) => addBox(group, 0.08, 0.04, 1.05, materials.steel, x, 0.08, 0.35));
    [-0.35, 0.35].forEach((x) => addBox(group, 0.08, 0.08, 1.1, materials.blue, x, 0.06, 0.3));
    const tiller = addBox(group, 0.05, 0.05, 0.7, materials.darkSteel, 0, 0.75, -0.95);
    tiller.rotation.x = 0.85;
    addBox(group, 0.36, 0.06, 0.06, materials.darkSteel, 0, 1.0, -1.2);
    addCylinder(group, 0.11, 0.11, 0.1, materials.rubber, 0, 0.11, -0.62, 14).rotation.z = Math.PI / 2;
  },
  // Transpaleteira: garfos baixos e timão; o operador puxa andando.
  "pallet-jack": (group, materials) => {
    addBox(group, 0.55, 0.32, 0.22, materials.red, 0, 0.24, -0.55);
    [-0.17, 0.17].forEach((x) => addBox(group, 0.16, 0.07, 1.15, materials.red, x, 0.06, 0.2));
    const handle = addBox(group, 0.05, 0.05, 0.95, materials.darkSteel, 0, 0.7, -0.85);
    handle.rotation.x = 0.95;
    addBox(group, 0.3, 0.05, 0.05, materials.darkSteel, 0, 1.08, -1.15);
    addCylinder(group, 0.1, 0.1, 0.12, materials.rubber, 0, 0.1, -0.6, 14).rotation.z = Math.PI / 2;
    [-0.17, 0.17].forEach((x) => addCylinder(group, 0.04, 0.04, 0.1, materials.rubber, x, 0.04, 0.7, 10).rotation.z = Math.PI / 2);
  },
  // Bancada de separação (picking): tampo, prateleira baixa, monitor e caixas montando um pedido.
  "picking-table": (group, materials) => {
    addBox(group, 1.8, 0.05, 0.8, materials.wood, 0, 0.9, 0);
    [-0.85, 0.85].forEach((x) => [-0.35, 0.35].forEach((z) => addBox(group, 0.05, 0.88, 0.05, materials.darkSteel, x, 0.44, z)));
    addBox(group, 1.7, 0.03, 0.7, materials.darkWood, 0, 0.25, 0);
    addBox(group, 0.4, 0.3, 0.03, materials.darkSteel, -0.55, 1.12, -0.3);
    addBox(group, 0.36, 0.26, 0.005, materials.screen, -0.55, 1.12, -0.283);
    addBox(group, 0.4, 0.28, 0.35, materials.cardboard, 0.45, 1.07, -0.05);
    addBox(group, 0.3, 0.2, 0.25, materials.cardboard, 0.0, 1.02, 0.1);
    addBox(group, 0.6, 0.35, 0.5, materials.cardboard, 0.4, 0.45, 0);
    addCylinder(group, 0.05, 0.05, 0.22, materials.darkSteel, -0.2, 0.95, 0.25, 10).rotation.z = Math.PI / 2;
  },
  "office-desk": (group, materials) => {
    addBox(group, 1.4, 0.04, 0.7, materials.white, 0, 0.74, 0);
    [-0.66, 0.66].forEach((x) => addBox(group, 0.04, 0.72, 0.64, materials.darkSteel, x, 0.36, 0));
    addBox(group, 0.4, 0.58, 0.6, materials.darkSteel, 0.42, 0.31, 0);
    [0.15, 0.32, 0.49].forEach((y) => addBox(group, 0.12, 0.02, 0.02, materials.steel, 0.42, y, 0.31));
    addBox(group, 0.06, 0.2, 0.06, materials.darkSteel, -0.1, 0.86, -0.2);
    addBox(group, 0.6, 0.36, 0.03, materials.darkSteel, -0.1, 1.1, -0.2);
    addBox(group, 0.56, 0.32, 0.005, materials.screen, -0.1, 1.1, -0.183);
    addBox(group, 0.42, 0.02, 0.14, materials.darkSteel, -0.1, 0.77, 0.12);
    addBox(group, 0.22, 0.04, 0.3, materials.cardboard, 0.45, 0.78, 0.05);
  },
  "box-stack": (group, materials) => {
    [
      [-0.25, 0.19, -0.2, 0.48, 0.38, 0.4],
      [0.25, 0.19, -0.2, 0.48, 0.38, 0.4],
      [-0.25, 0.19, 0.2, 0.48, 0.38, 0.38],
      [0.25, 0.17, 0.2, 0.46, 0.34, 0.38],
      [-0.2, 0.55, -0.1, 0.5, 0.34, 0.5],
      [0.27, 0.53, 0.05, 0.4, 0.3, 0.4],
      [0, 0.86, -0.05, 0.42, 0.28, 0.36],
    ].forEach(([x, y, z, width, height, depth]) => {
      addBox(group, width, height, depth, materials.cardboard, x, y, z);
      addBox(group, width + 0.002, 0.012, 0.05, materials.tape, x, y + height / 2, z);
    });
  },
  gondola: (group, materials) => {
    addBox(group, 2, 0.12, 0.95, materials.darkSteel, 0, 0.06, 0);
    addBox(group, 2, 1.6, 0.04, materials.white, 0, 0.92, 0);
    [-1, 1].forEach((side, sideIndex) =>
      [0.2, 0.55, 0.9, 1.25].forEach((y, level) => addStockedShelf(group, materials, 1.96, y, side * 0.25, 0.42, level + sideIndex * 4)),
    );
    addBox(group, 2, 0.22, 0.06, materials.sign, 0, 1.84, 0);
  },
  "gondola-end": (group, materials) => {
    addBox(group, 1, 0.12, 0.6, materials.darkSteel, 0, 0.06, 0);
    addBox(group, 1, 1.6, 0.04, materials.white, 0, 0.92, -0.28);
    [0.2, 0.55, 0.9, 1.25].forEach((y, level) => addStockedShelf(group, materials, 0.96, y, 0.03, 0.5, level + 2));
    addBox(group, 1, 0.22, 0.06, materials.sign, 0, 1.84, -0.28);
  },
  checkout: (group, materials) => {
    addBox(group, 2.2, 0.85, 0.6, materials.white, 0, 0.425, -0.17);
    addBox(group, 1.4, 0.03, 0.46, materials.rubber, -0.35, 0.865, -0.17);
    [-1.07, 0.37].forEach((x) => addTube(group, 0.46, 0.03, materials.steel, x, 0.87, -0.17, false));
    addBox(group, 0.6, 0.04, 0.6, materials.steel, 0.78, 0.87, -0.17);
    addBox(group, 0.06, 0.3, 0.06, materials.darkSteel, 0.95, 1.02, -0.32);
    addBox(group, 0.34, 0.24, 0.03, materials.darkSteel, 0.95, 1.25, -0.3);
    addBox(group, 0.3, 0.2, 0.005, materials.screen, 0.95, 1.25, -0.284);
    addBox(group, 0.08, 0.03, 0.14, materials.darkSteel, 0.65, 0.905, 0.0);
    addBox(group, 0.04, 1.2, 0.04, materials.darkSteel, 1.06, 1.45, -0.42);
    addBox(group, 0.3, 0.2, 0.06, materials.sign, 1.06, 2.1, -0.42);
    addBox(group, 2.2, 0.06, 0.3, materials.darkSteel, 0, 0.03, 0.3);
  },
  "shopping-cart": (group, materials) => {
    addBox(group, 0.5, 0.02, 0.72, materials.steel, 0, 0.5, 0.05);
    [-0.25, 0.25].forEach((x) => addBox(group, 0.015, 0.34, 0.72, materials.steel, x, 0.67, 0.05));
    addBox(group, 0.5, 0.34, 0.015, materials.steel, 0, 0.67, 0.41);
    addBox(group, 0.5, 0.38, 0.015, materials.steel, 0, 0.69, -0.31);
    addTube(group, 0.54, 0.02, materials.red, 0, 0.98, -0.42, true);
    [-0.24, 0.24].forEach((x) => addBox(group, 0.015, 0.13, 0.13, materials.steel, x, 0.92, -0.37));
    [-0.2, 0.2].forEach((x) => {
      addBox(group, 0.02, 0.45, 0.02, materials.steel, x, 0.26, -0.3);
      addBox(group, 0.02, 0.45, 0.02, materials.steel, x, 0.26, 0.38);
      addBox(group, 0.02, 0.02, 0.7, materials.steel, x, 0.06, 0.04);
      [-0.3, 0.38].forEach((z) => {
      addCylinder(group, 0.04, 0.04, 0.03, materials.rubber, x, 0.04, z, 10).rotation.z = Math.PI / 2;
    });
    });
  },
  basket: (group, materials) => {
    addBox(group, 0.42, 0.02, 0.32, materials.red, 0, 0.01, 0);
    [-0.2, 0.2].forEach((x) => addBox(group, 0.02, 0.22, 0.32, materials.red, x, 0.11, 0));
    [-0.15, 0.15].forEach((z) => addBox(group, 0.42, 0.22, 0.02, materials.red, 0, 0.11, z));
    [-0.12, 0.12].forEach((x) => addBox(group, 0.02, 0.18, 0.02, materials.rubber, x, 0.31, 0));
    addBox(group, 0.26, 0.02, 0.02, materials.rubber, 0, 0.4, 0);
    addBox(group, 0.14, 0.1, 0.1, materials.products[1], -0.08, 0.07, 0.03);
    addBox(group, 0.1, 0.14, 0.08, materials.products[3], 0.1, 0.09, -0.04);
  },
  fridge: (group, materials) => {
    // Caixa oca: fundo, laterais, teto e base, para os produtos aparecerem pelo vidro.
    addBox(group, 1.4, 2, 0.05, materials.white, 0, 1, -0.375);
    [-0.68, 0.68].forEach((x) => addBox(group, 0.04, 2, 0.8, materials.white, x, 1, 0));
    addBox(group, 1.4, 0.25, 0.8, materials.white, 0, 1.875, 0);
    addBox(group, 1.4, 0.18, 0.8, materials.white, 0, 0.09, 0);
    addBox(group, 1.3, 1.75, 0.01, materials.fridgeLight, 0, 1.05, -0.3);
    [0.4, 0.8, 1.2, 1.6].forEach((y, level) => {
      addBox(group, 1.3, 0.02, 0.6, materials.steel, 0, y, 0.05);
      for (let index = 0; index < 10; index++) {
        const pick = (level * 3 + index) % materials.products.length;
        addCylinder(group, 0.045, 0.045, 0.24, materials.products[pick], -0.58 + index * 0.13, y + 0.13, 0.12, 8);
      }
    });
    [-0.34, 0.34].forEach((x) => {
      addBox(group, 0.66, 1.78, 0.03, materials.glass, x, 1.05, 0.41);
      addBox(group, 0.03, 0.5, 0.04, materials.steel, x + (x < 0 ? 0.28 : -0.28), 1.1, 0.44);
    });
    addBox(group, 1.4, 0.2, 0.05, materials.sign, 0, 2.1, 0.41);
  },
};

const PALLET_KEY = /^pallet-(pbr|square|half)-(\d)$/;

/** Item de ramo pela chave do catálogo; `null` = a chave não é de um item montado. */
export function buildTradeDecor(itemKey: string, materials: TradeDecorMaterials): THREE.Group | null {
  const group = new THREE.Group();
  const pallet = PALLET_KEY.exec(itemKey);
  if (pallet) addPallet(group, materials, pallet[1] as PalletSize, Number(pallet[2]));
  else {
    const build = BUILDERS[itemKey];
    if (!build) return null;
    build(group, materials);
  }
  return bakeByMaterial(group);
}

/**
 * Junta as peças que dividem material numa malha só: um item cheio de produtos vira poucos desenhos por quadro, em vez
 * de dezenas (RNF-5 da estação).
 */
function bakeByMaterial(source: THREE.Group): THREE.Group {
  source.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = (object.geometry as THREE.BufferGeometry).clone().applyMatrix4(object.matrixWorld);
    (object.geometry as THREE.BufferGeometry).dispose();
    const material = object.material as THREE.Material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), geometry]);
  });
  const baked = new THREE.Group();
  byMaterial.forEach((geometries, material) => {
    const merged = mergeGeometries(geometries, false);
    geometries.forEach((geometry) => geometry.dispose());
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = !(material as THREE.MeshStandardMaterial).transparent;
    mesh.receiveShadow = true;
    baked.add(mesh);
  });
  return baked;
}
