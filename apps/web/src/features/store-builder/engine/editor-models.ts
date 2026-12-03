// Móveis do editor 3D a partir dos modelos do catálogo (GLB em /store-models): gôndola montada por módulos de 1 m (com
// pontas, prateleiras e cores escolhidas), geladeira por módulos, o resto como peça pronta. Cada modelo é baixado uma
// vez e clonado por móvel.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  type FurnitureModel,
  MODEL_BASE_URL,
  MODEL_BY_KEY,
} from "../domain/catalogo-moveis";
import { PIECES } from "../domain/pecas";
import {
  DEFAULT_BLOCK_COLOR,
  DEFAULT_BLOCK_HEIGHT_M,
  DEFAULT_GONDOLA_ACCENT,
  DEFAULT_GONDOLA_COLOR,
  DEFAULT_SHELVES,
  type DraftPiece,
} from "../domain/rascunho";
import { drawnPieceOf } from "./moveis-desenhados";

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group>>();

export function loadModel(file: string): Promise<THREE.Group> {
  let pending = cache.get(file);
  if (!pending) {
    pending = loader.loadAsync(`${MODEL_BASE_URL}/${file}`).then((gltf) => {
      gltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      return gltf.scene;
    });
    cache.set(file, pending);
  }
  return pending;
}

const partOf = (scene: THREE.Group, name: string) =>
  scene.getObjectByName(name) ?? scene;

/** Unidades de um módulo da gôndola (corpo de cada lado e cada prateleira), com o lado e a altura. */
function unitsOf(module: THREE.Object3D) {
  module.updateMatrixWorld(true);
  const units: {
    node: THREE.Object3D;
    side: number;
    minY: number;
    isShelf: boolean;
    box: THREE.Box3;
  }[] = [];
  module.traverse((child) => {
    if (
      child === module ||
      !child.children.some((part) => (part as THREE.Mesh).isMesh)
    )
      return;
    const box = new THREE.Box3().setFromObject(child);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    units.push({
      node: child,
      side: center.z >= 0 ? 1 : -1,
      minY: box.min.y,
      isShelf: size.y < 0.25,
      box,
    });
  });
  return units;
}

/** A grade de arame que o modelo põe em cima de cada prateleira: some (só atrapalha ver o produto). */
const WIRE_MATERIAL = "Metal_Silver";

function hideShelfWires(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (
      mesh.isMesh &&
      !Array.isArray(mesh.material) &&
      mesh.material.name === WIRE_MATERIAL
    )
      mesh.visible = false;
  });
}

/** Caixa só das partes visíveis (o `setFromObject` conta também as escondidas, como a grade de arame). */
function visibleBoxOf(node: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  node.updateMatrixWorld(true);
  node.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    mesh.geometry.computeBoundingBox();
    const part = mesh.geometry.boundingBox;
    if (part) box.union(part.clone().applyMatrix4(mesh.matrixWorld));
  });
  return box;
}

const isRed = (hsl: { h: number; s: number; l: number }) =>
  (hsl.h < 0.05 || hsl.h > 0.93) && hsl.s > 0.4 && hsl.l > 0.15;
const isDark = (hsl: { l: number }) => hsl.l < 0.22;

/** Materiais próprios do móvel, com a estrutura escura na cor escolhida e o detalhe vermelho na cor da régua. */
function recolor(object: THREE.Object3D, color: string, accent: string) {
  const hsl = { h: 0, s: 0, l: 0 };
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (material: THREE.Material) => {
      const next = material.clone() as THREE.MeshStandardMaterial;
      next.color.getHSL(hsl);
      if (isRed(hsl)) next.color.set(accent);
      else if (isDark(hsl)) next.color.set(color);
      return next;
    };
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(swap)
      : swap(mesh.material);
  });
}

const PRODUCT_COLORS = [
  "#ef4444",
  "#f97316",
  "#facc15",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f8fafc",
  "#0ea5e9",
];
const productGeometry = new THREE.BoxGeometry(1, 1, 1);
const productMaterial = new THREE.MeshStandardMaterial({ roughness: 0.6 });

/** Produtos genéricos (caixinhas coloridas) nas prateleiras de um lado: mostram que a categoria foi escolhida. */
function stockShelves(
  group: THREE.Group,
  shelves: { box: THREE.Box3; side: number }[],
  sides: Set<number>,
  seed: number,
) {
  let state = seed || 7;
  const random = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  const matrices: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  for (const shelf of shelves) {
    if (!sides.has(shelf.side)) continue;
    const { min, max } = shelf.box;
    const depth = Math.abs(max.z - min.z) - 0.08;
    let x = min.x + 0.04;
    while (x < max.x - 0.12) {
      const width = 0.08 + random() * 0.08;
      const height = 0.12 + random() * 0.08;
      const color = new THREE.Color(
        PRODUCT_COLORS[Math.floor(random() * PRODUCT_COLORS.length)],
      );
      const facings = 1 + Math.floor(random() * 3);
      for (
        let facing = 0;
        facing < facings && x + width < max.x - 0.04;
        facing++
      ) {
        matrices.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(
              x + width / 2,
              max.y + 0.002 + height / 2,
              (min.z + max.z) / 2 + shelf.side * 0.02,
            ),
            new THREE.Quaternion(),
            new THREE.Vector3(width, height, Math.max(0.1, depth * 0.8)),
          ),
        );
        colors.push(color);
        x += width + 0.01;
      }
      x += 0.015;
    }
  }
  if (!matrices.length) return;
  const products = new THREE.InstancedMesh(
    productGeometry,
    productMaterial,
    matrices.length,
  );
  products.name = "products";
  products.castShadow = true;
  matrices.forEach((matrix, index) => {
    products.setMatrixAt(index, matrix);
    products.setColorAt(index, colors[index]);
  });
  group.add(products);
}

const hashOf = (text: string) =>
  [...text].reduce(
    (sum, char) => (sum * 31 + char.charCodeAt(0)) % 2147483647,
    7,
  );

/** Entrada: tapete verde no chão com a palavra. */
function entranceMat(piece: DraftPiece): THREE.Group {
  const group = new THREE.Group();
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#16a34a";
    context.fillRect(0, 0, 512, 96);
    context.fillStyle = "#ffffff";
    context.font = "bold 56px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("ENTRADA", 256, 50);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(piece.lengthM, piece.depthM),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }),
  );
  mat.rotation.x = -Math.PI / 2;
  mat.position.y = 0.01;
  mat.receiveShadow = true;
  group.add(mat);
  return group;
}

/** Peça sem modelo carregado ainda (ou que não abriu): bloco na cor do tipo. */
/** Bloco liso (parede, divisória, porta, balcão): caixa cheia na medida, altura e cor do móvel. */
function blockOf(piece: DraftPiece): THREE.Group {
  const group = new THREE.Group();
  const height = piece.heightM ?? DEFAULT_BLOCK_HEIGHT_M;
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(piece.lengthM, height, piece.depthM),
    new THREE.MeshStandardMaterial({
      color: piece.color ?? DEFAULT_BLOCK_COLOR,
      roughness: 0.85,
    }),
  );
  block.position.y = height / 2;
  block.castShadow = true;
  block.receiveShadow = true;
  group.add(block);
  group.userData.shelves = [];
  return group;
}

export function placeholderOf(piece: DraftPiece): THREE.Group {
  if (piece.role === "ENTRADA") return entranceMat(piece);
  const group = new THREE.Group();
  const height = MODEL_BY_KEY.get(piece.modelKey ?? "")?.heightM ?? 1.2;
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(piece.lengthM, height, piece.depthM),
    new THREE.MeshStandardMaterial({
      color: PIECES[piece.role].color,
      transparent: true,
      opacity: 0.35,
    }),
  );
  block.position.y = height / 2;
  group.add(block);
  return group;
}

async function gondolaOf(
  piece: DraftPiece,
  model: FurnitureModel,
): Promise<THREE.Group> {
  const scene = await loadModel(model.file);
  const moduleTemplate = partOf(scene, "module");
  const endTemplate = scene.getObjectByName("end");
  const isWall = piece.role === "PAREDE";
  const modules = Math.max(1, Math.round(piece.lengthM / model.lengthM));
  const shelfCount = Math.min(5, Math.max(1, piece.shelves ?? DEFAULT_SHELVES));
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const total = modules * model.lengthM;
  const shelvesToStock: { box: THREE.Box3; side: number }[] = [];
  for (let index = 0; index < modules; index++) {
    const module = moduleTemplate.clone(true);
    module.position.set(-total / 2 + model.lengthM * (index + 0.5), 0, 0);
    body.add(module);
  }
  if (piece.endCaps && !isWall && endTemplate) {
    for (const end of [-1, 1]) {
      const cap = endTemplate.clone(true);
      cap.position.x = end * (total / 2 + 0.25);
      // No arquivo, a ponta tem o fundo em +x e as prateleiras abertas para -x: a da direita gira para abrir para fora.
      if (end > 0) cap.rotation.y = Math.PI;
      body.add(cap);
    }
  }
  recolor(
    body,
    piece.color ?? DEFAULT_GONDOLA_COLOR,
    piece.accent ?? DEFAULT_GONDOLA_ACCENT,
  );
  hideShelfWires(body);
  body.updateMatrixWorld(true);
  for (const module of body.children) {
    const units = unitsOf(module);
    for (const side of [-1, 1]) {
      const sideUnits = units.filter((unit) => unit.side === side);
      if (isWall && side < 0) {
        for (const unit of sideUnits) unit.node.visible = false;
        continue;
      }
      sideUnits
        .filter((unit) => unit.isShelf)
        .sort((first, second) => first.minY - second.minY)
        .forEach((unit, level) => {
          unit.node.visible = level < shelfCount;
          // A chapa sem a grade: o topo da caixa é o tampo onde o produto apoia.
          if (unit.node.visible)
            shelvesToStock.push({ box: visibleBoxOf(unit.node), side });
        });
    }
  }
  // Parede: só um lado. No modelo esse lado olha para -z; meia-volta para a frente do móvel ser +z (como em todo o
  // editor), recuado para a pegada (0,5 m) ficar centrada.
  if (isWall) {
    body.rotation.y = Math.PI;
    body.position.z = model.depthM / 4;
  }
  body.updateMatrixWorld(true);
  const local = shelvesToStock.map((shelf) => ({
    box: shelf.box.clone().applyMatrix4(body.matrix),
    side: isWall ? 1 : shelf.side,
  }));
  // As prateleiras (nas coordenadas do móvel) ficam no grupo: é nelas que os produtos dos espaços são desenhados.
  group.userData.shelves = local;
  // Caixas genéricas só no lado com categoria e sem nenhum espaço escolhido: lado com produtos escolhidos mostra eles.
  const stockSides = new Set<number>();
  if (piece.frontCategoryId && !hasFilledSlots(piece.slots?.front))
    stockSides.add(1);
  if (piece.backCategoryId && !isWall && !hasFilledSlots(piece.slots?.back))
    stockSides.add(-1);
  if (stockSides.size)
    stockShelves(group, local, stockSides, hashOf(piece.draftId));
  return group;
}

/**
 * Ponta de gôndola como móvel próprio: a ponta do arquivo da gôndola, virada para a frente do móvel (+z), com as
 * prateleiras e as cores escolhidas e os produtos dela.
 */
async function endCapOf(
  piece: DraftPiece,
  model: FurnitureModel,
): Promise<THREE.Group> {
  const scene = await loadModel(model.file);
  const template = scene.getObjectByName("end");
  if (!template) return placeholderOf(piece);
  const shelfCount = Math.min(5, Math.max(1, piece.shelves ?? DEFAULT_SHELVES));
  const group = new THREE.Group();
  const cap = template.clone(true);
  // No arquivo, a ponta tem o fundo em +x e as prateleiras abertas para -x: um quarto de volta abre para +z.
  cap.rotation.y = Math.PI / 2;
  group.add(cap);
  recolor(
    cap,
    piece.color ?? DEFAULT_GONDOLA_COLOR,
    piece.accent ?? DEFAULT_GONDOLA_ACCENT,
  );
  hideShelfWires(cap);
  group.updateMatrixWorld(true);
  const shelves = unitsOf(cap)
    .filter((unit) => unit.isShelf)
    .sort((first, second) => first.minY - second.minY)
    .flatMap((unit, level) => {
      unit.node.visible = level < shelfCount;
      return unit.node.visible
        ? [{ box: visibleBoxOf(unit.node), side: 1 }]
        : [];
    });
  group.userData.shelves = shelves;
  if (piece.frontCategoryId && !hasFilledSlots(piece.slots?.front))
    stockShelves(group, shelves, new Set([1]), hashOf(piece.draftId));
  return group;
}

export const hasFilledSlots = (rows: (string | null)[][] | undefined) =>
  !!rows?.some((row) => row.some(Boolean));

async function modularOf(
  piece: DraftPiece,
  model: FurnitureModel,
): Promise<THREE.Group> {
  const scene = await loadModel(model.file);
  const template = partOf(scene, "module");
  const modules = Math.max(1, Math.round(piece.lengthM / model.lengthM));
  const group = new THREE.Group();
  const total = modules * model.lengthM;
  for (let index = 0; index < modules; index++) {
    const module = template.clone(true);
    module.position.x = -total / 2 + model.lengthM * (index + 0.5);
    group.add(module);
  }
  return group;
}

async function staticOf(
  piece: DraftPiece,
  model: FurnitureModel,
): Promise<THREE.Group> {
  const scene = await loadModel(model.file);
  const group = new THREE.Group();
  const copy = partOf(scene, "model").clone(true);
  // Desenho antigo com outra medida: estica para caber na pegada.
  copy.scale.set(piece.lengthM / model.lengthM, 1, piece.depthM / model.depthM);
  group.add(copy);
  return group;
}

/** O móvel pronto para a cena, com o comprimento em x local e a base no chão. */
export async function buildPieceObject(
  piece: DraftPiece,
): Promise<THREE.Group> {
  if (piece.role === "BLOCO") return blockOf(piece);
  const model = piece.modelKey ? MODEL_BY_KEY.get(piece.modelKey) : undefined;
  if (!model || piece.role === "ENTRADA") return placeholderOf(piece);
  const object =
    model.build === "gondola"
      ? await gondolaOf(piece, model)
      : model.build === "endcap"
        ? await endCapOf(piece, model)
        : model.build === "modular"
          ? await modularOf(piece, model)
          : model.build === "drawn"
            ? drawnPieceOf(piece, model)
            : await staticOf(piece, model);
  const flat = flattenByMaterial(object);
  flat.userData.shelves = object.userData.shelves ?? [];
  return flat;
}

type FlatBucket = {
  material: THREE.Material;
  geometries: THREE.BufferGeometry[];
};

/**
 * Junta as malhas visíveis do móvel por material: uma gôndola de 12 módulos vira ~10 desenhos em vez de centenas
 * (com sombra, o dobro). É o que deixa a loja leve no celular. Os produtos (instanciados) ficam como estão.
 */
function flattenByMaterial(object: THREE.Group): THREE.Group {
  object.updateMatrixWorld(true);
  const inverse = object.matrixWorld.clone().invert();
  const buckets = new Map<string, FlatBucket>();
  const keep: THREE.Object3D[] = [];
  object.traverse((child) => {
    if ((child as THREE.InstancedMesh).isInstancedMesh) {
      keep.push(child);
      return;
    }
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    let isVisible = true;
    for (
      let node: THREE.Object3D | null = mesh;
      node && node !== object;
      node = node.parent
    )
      if (!node.visible) isVisible = false;
    if (!isVisible || Array.isArray(mesh.material)) {
      if (isVisible) keep.push(mesh);
      return;
    }
    const material = mesh.material as THREE.MeshStandardMaterial;
    const key = `${material.color?.getHexString() ?? ""}|${material.map?.uuid ?? ""}|${material.opacity}|${material.transparent}`;
    const geometry = mesh.geometry.index
      ? mesh.geometry.toNonIndexed()
      : mesh.geometry.clone();
    for (const name of Object.keys(geometry.attributes))
      if (!["position", "normal", "uv"].includes(name))
        geometry.deleteAttribute(name);
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    if (!geometry.getAttribute("uv"))
      geometry.setAttribute(
        "uv",
        new THREE.BufferAttribute(
          new Float32Array(geometry.getAttribute("position").count * 2),
          2,
        ),
      );
    geometry.applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld),
    );
    const bucket = buckets.get(key) ?? { material, geometries: [] };
    bucket.geometries.push(geometry);
    buckets.set(key, bucket);
  });
  const flat = new THREE.Group();
  for (const { material, geometries } of buckets.values()) {
    const merged = mergeGeometries(geometries, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    flat.add(mesh);
  }
  for (const child of keep) {
    child.updateMatrixWorld(true);
    const copy = child.clone();
    copy.matrixAutoUpdate = false;
    copy.matrix.multiplyMatrices(inverse, child.matrixWorld);
    flat.add(copy);
  }
  return flat;
}

/** O que muda o desenho do móvel (o resto é só posição/giro). */
export const shapeKeyOf = (piece: DraftPiece) =>
  [
    piece.role,
    piece.modelKey,
    piece.lengthM.toFixed(2),
    piece.depthM.toFixed(2),
    piece.shelves,
    piece.color,
    piece.accent,
    piece.heightM,
    piece.endCaps,
    !!piece.frontCategoryId && !hasFilledSlots(piece.slots?.front),
    !!piece.backCategoryId && !hasFilledSlots(piece.slots?.back),
  ].join("|");
