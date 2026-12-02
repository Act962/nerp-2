// Produtos escolhidos espaço a espaço (specs/loja-3d-montar-loja.md, D-16) em pé na prateleira do móvel, apoiados no
// tampo e cabendo no vão até a prateleira de cima. Com foto, a mesma embalagem sólida da Loja 3D (contorno da foto
// com volume) na altura real do cadastro; sem foto (ou enquanto ela baixa), uma caixa com o nome no rótulo.
import * as THREE from "three";
import { cutOutBackground } from "@/features/store-3d/engine/product-cutout";
import {
  loadProduce,
  moundOf,
  type Produce,
  produceOf,
} from "@/features/store-3d/engine/product-produce";
import {
  drawPriceTag,
  TAG_CANVAS,
  TAG_FRONT_M,
  TAG_HEIGHT_M,
  TAG_WIDTH_M,
  tagDropM,
} from "@/features/store-3d/engine/product-tag";
import {
  DEFAULT_PRODUCT_HEIGHT_M,
  packageOf,
} from "@/features/store-3d/engine/product-volume";
import {
  displayLevelsFor,
  hasGondolaShelves,
  MODEL_BY_KEY,
} from "../domain/catalogo-moveis";
import { type DraftPiece, slotGridOf } from "../domain/rascunho";

export interface SlotProductInfo {
  id: string;
  name: string;
  imageUrl: string | null;
  price?: number | null;
  /** Altura do cadastro, em metros; sem ela, a altura padrão da Loja 3D. */
  heightM?: number | null;
}

export interface ShelfBox {
  box: THREE.Box3;
  side: number;
}

interface LoadedPicture {
  texture: THREE.Texture;
  aspect: number;
  /** Embalagem sólida (altura 1, espessura 1, frente em z = 0); `null` quando a foto não deu contorno. */
  geometry: THREE.BufferGeometry | null;
  /** A foto que envolve a peça 3D e o fundo dela em relação à largura. */
  wrap: THREE.Texture | null;
  depthRatio: number;
}

export interface ShelfLevel {
  /** Tampo da chapa: onde a base do produto apoia. */
  top: number;
  /** Fundo da chapa: o teto do vão da prateleira de baixo. */
  bottom: number;
  minZ: number;
  maxZ: number;
  /** Até onde o produto pode subir (a chapa de cima, o vidro, o degrau). */
  ceiling: number;
  /** Parte do comprimento aproveitável (pontas arredondadas da ilha ficam de fora). */
  lengthRatio: number;
}

/**
 * Os níveis de um lado do móvel, de baixo para cima: na gôndola, as prateleiras do próprio desenho; nos outros (ilha,
 * freezer, geladeira, balcão), os tampos medidos no catálogo. Vazio quando o lado não expõe produto.
 */
export function shelfLevelsOf(
  piece: DraftPiece,
  shelves: readonly ShelfBox[],
  side: number,
): ShelfLevel[] {
  const model = MODEL_BY_KEY.get(piece.modelKey ?? "");
  const grid = slotGridOf(piece);
  if (hasGondolaShelves(model) && shelves.length)
    return levelsOf(shelves, side).slice(0, grid.levels);
  if (side < 0 && model?.displaySides !== 2) return [];
  // Peça pronta esticada para a pegada: o fundo acompanha.
  const depthScale =
    model?.build === "static" ? piece.depthM / model.depthM : 1;
  return displayLevelsFor(model, grid.levels).map((display) => ({
    top: display.topM,
    bottom: display.topM - 0.02,
    minZ: (side > 0 ? display.backM : -display.frontM) * depthScale,
    maxZ: (side > 0 ? display.frontM : -display.backM) * depthScale,
    ceiling: display.ceilingM,
    lengthRatio: display.lengthRatio,
  }));
}

interface Limits {
  /** Largura do espaço inteiro: o produto se repete lado a lado até enchê-lo, como na Loja 3D. */
  slotWidth: number;
  maxWidth: number;
  maxHeight: number;
  maxDepth: number;
}

const LABEL_COLORS = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#f59e0b",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#ea580c",
];
const MAX_PRODUCT_HEIGHT_M = 0.3;
/** Folga entre o topo do produto e a chapa de cima. */
const TOP_GAP_M = 0.03;
/** Recuo da frente do produto até a borda da prateleira (a régua de preço fica na frente). */
const FRONT_GAP_M = 0.03;
/** Espessura da embalagem com foto (fração da largura, com teto, como na Loja 3D) e da caixa sem foto. */
const BOX_DEPTH_M = 0.16;
/** Teto de frutas num monte de hortifruti. */
const MAX_MOUND_UNITS = 90;
/** Frentes do produto no espaço (as mesmas regras da Loja 3D): vão entre as unidades, folga nas pontas e o teto. */
const FACING_GAP_M = 0.012;
const SLOT_MARGIN_M = 0.02;
const MAX_FACINGS = 30;

/** Nome da malha de etiquetas, para achá-la na hora de liberar a memória. */
const PRICE_TAGS_NAME = "price-tags";
/**
 * Etiquetas de preço: metade do desenho da Loja 3D, e todas as de uma prateleira numa textura só (uma chamada de
 * desenho por prateleira), porque a loja tem milhares delas.
 */
const TAG_SCALE = 0.5;
const TAG_ATLAS_COLUMNS = 8;
/** Na gôndola a borda medida já é a régua vermelha: a etiqueta só encosta nela. */
const RAIL_TAG_FRONT_M = 0.01;

const colorOf = (text: string) =>
  LABEL_COLORS[
    [...text].reduce((sum, char) => (sum + char.charCodeAt(0)) % 9973, 0) %
      LABEL_COLORS.length
  ];

export class SlotProductLayer {
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly products = new Map<string, SlotProductInfo>();
  private readonly labels = new Map<string, THREE.Texture>();
  private readonly pictures = new Map<string, Promise<LoadedPicture | null>>();
  private isDisposed = false;

  constructor(private readonly onReady: () => void) {}

  setProducts(products: readonly SlotProductInfo[]) {
    for (const product of products) {
      // Foto trocada (repositor fotografou o produto): a embalagem é refeita com a foto nova.
      const previous = this.products.get(product.id);
      if (previous && previous.imageUrl !== product.imageUrl) {
        void this.pictures.get(product.id)?.then((loaded) => {
          loaded?.texture.dispose();
          loaded?.wrap?.dispose();
        });
        this.pictures.delete(product.id);
      }
      this.products.set(product.id, product);
      // O rótulo feito antes de o nome chegar (com "…") é refeito.
      this.labels.get(product.id)?.dispose();
      this.labels.delete(product.id);
    }
  }

  /** O grupo com os produtos dos espaços, nas coordenadas do móvel (x ao longo, frente em +z). */
  build(piece: DraftPiece, shelves: readonly ShelfBox[]): THREE.Group {
    const group = new THREE.Group();
    group.name = "slot-products";
    if (!piece.slots) return group;
    const grid = slotGridOf(piece);
    for (const side of [1, -1]) {
      const rows = side > 0 ? piece.slots.front : piece.slots.back;
      const levels = shelfLevelsOf(piece, shelves, side);
      rows.forEach((row, level) => {
        const shelf = levels[level];
        if (!shelf) return;
        const span = piece.lengthM * shelf.lengthRatio;
        const slotWidth = span / grid.positions;
        const ceiling = shelf.ceiling;
        const shelfDepth = shelf.maxZ - shelf.minZ;
        const limits: Limits = {
          slotWidth,
          maxWidth: slotWidth * 0.86,
          maxHeight: Math.max(
            0.06,
            Math.min(MAX_PRODUCT_HEIGHT_M, ceiling - shelf.top - TOP_GAP_M),
          ),
          maxDepth: Math.max(0.04, shelfDepth - FRONT_GAP_M * 2),
        };
        // A frente da prateleira é a borda de fora do lado (z positivo na frente, negativo no verso).
        const frontZ = side > 0 ? shelf.maxZ : shelf.minZ;
        row.forEach((productId, position) => {
          if (!productId) return;
          const holder = this.productObject(productId, limits);
          holder.position.set(
            -span / 2 + (position + 0.5) * slotWidth,
            shelf.top,
            frontZ - side * FRONT_GAP_M,
          );
          // O produto olha para o corredor; a frente dele (local +z) recua a partir da borda.
          if (side < 0) holder.rotation.y = Math.PI;
          // O espaço do produto: o clique nele abre a tela da gôndola já nesse espaço.
          holder.userData.slot = {
            side: side > 0 ? "front" : "back",
            level,
            position,
          };
          group.add(holder);
        });
        const tags = this.priceTagsOf(row, {
          span,
          slotWidth,
          top: shelf.top,
          frontZ,
          side,
          piece,
        });
        if (tags) group.add(tags);
      });
    }
    return group;
  }

  /** As etiquetas de preço de uma prateleira, na mesma posição da Loja 3D: do tampo para baixo, na frente da beira. */
  private priceTagsOf(
    row: readonly (string | null)[],
    place: {
      span: number;
      slotWidth: number;
      top: number;
      frontZ: number;
      side: number;
      piece: DraftPiece;
    },
  ): THREE.Mesh | null {
    const cells = row.flatMap((productId, position) => {
      const product = productId ? this.products.get(productId) : undefined;
      return product ? [{ product, position }] : [];
    });
    if (!cells.length) return null;
    const columns = Math.min(TAG_ATLAS_COLUMNS, cells.length);
    const lines = Math.ceil(cells.length / columns);
    const canvas = document.createElement("canvas");
    canvas.width = columns * TAG_CANVAS.width * TAG_SCALE;
    canvas.height = lines * TAG_CANVAS.height * TAG_SCALE;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const model = MODEL_BY_KEY.get(place.piece.modelKey ?? "");
    const centerY = place.top - tagDropM(model?.build !== "static");
    const z =
      place.frontZ +
      place.side * (hasGondolaShelves(model) ? RAIL_TAG_FRONT_M : TAG_FRONT_M);
    const halfWidth = Math.min(TAG_WIDTH_M, place.slotWidth * 0.94) / 2;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    cells.forEach(({ product, position }, index) => {
      const column = index % columns;
      const line = Math.floor(index / columns);
      context.setTransform(
        TAG_SCALE,
        0,
        0,
        TAG_SCALE,
        column * TAG_CANVAS.width * TAG_SCALE,
        line * TAG_CANVAS.height * TAG_SCALE,
      );
      drawPriceTag(context, {
        name: product.name,
        price: product.price ?? 0,
      });
      const x = -place.span / 2 + (position + 0.5) * place.slotWidth;
      const first = positions.length / 3;
      // Visto do corredor, a esquerda é -x na frente do móvel e +x no verso.
      for (const [across, up] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        positions.push(
          x + across * place.side * halfWidth,
          centerY + (up * TAG_HEIGHT_M) / 2,
          z,
        );
        normals.push(0, 0, place.side);
        uvs.push(
          (column + (across + 1) / 2) / columns,
          1 - (line + (1 - up) / 2) / lines,
        );
      }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(normals, 3),
    );
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ map: texture }),
    );
    mesh.name = PRICE_TAGS_NAME;
    // O clique na etiqueta vale para o móvel atrás dela.
    mesh.raycast = () => {};
    return mesh;
  }

  dispose() {
    this.isDisposed = true;
    this.box.dispose();
    this.plane.dispose();
    for (const texture of this.labels.values()) texture.dispose();
    for (const picture of this.pictures.values())
      void picture.then((loaded) => {
        loaded?.texture.dispose();
        loaded?.geometry?.dispose();
        loaded?.wrap?.dispose();
      });
  }

  /**
   * Um produto com a base em y = 0 e a frente em z = 0 (o corpo fica para trás, em -z): embalagem agora, recorte da
   * foto quando ela chegar.
   */
  private productObject(productId: string, limits: Limits): THREE.Group {
    const holder = new THREE.Group();
    const name = this.products.get(productId)?.name ?? "";
    const produce = produceOf(name);
    if (produce) {
      // Hortifruti: o monte de frutas 3D, como na Loja 3D. A fruta desenhada aparece na hora; o modelo real entra
      // no lugar quando o arquivo chega.
      holder.add(this.moundObjectOf(produce, limits));
      void loadProduce(name).then((model) => {
        if (!model?.materials || this.isDisposed || !holder.parent) return;
        disposeMaterials(holder);
        holder.clear();
        holder.add(this.moundObjectOf(model, limits));
        holder.traverse((child) => {
          child.userData.draftId = holder.parent?.userData.draftId;
        });
        this.onReady();
      });
      return holder;
    }
    holder.add(this.packageOf(productId, limits));
    const imageUrl = this.products.get(productId)?.imageUrl;
    if (imageUrl) {
      void this.pictureOf(productId, imageUrl).then((picture) => {
        if (!picture || this.isDisposed || !holder.parent) return;
        disposeMaterials(holder);
        holder.clear();
        holder.add(
          this.pictureObjectOf(
            picture,
            limits,
            this.products.get(productId)?.heightM ?? null,
          ),
        );
        holder.traverse((child) => {
          child.userData.draftId = holder.parent?.userData.draftId;
        });
        this.onReady();
      });
    }
    return holder;
  }

  private moundObjectOf(produce: Produce, limits: Limits): THREE.InstancedMesh {
    const mound = moundOf(
      produce,
      {
        widthM: Math.max(0.06, limits.slotWidth - SLOT_MARGIN_M),
        // Fruta ocupa o degrau inteiro, até a borda (a embalagem recua para a régua de preço).
        depthM: limits.maxDepth + FRONT_GAP_M * 2 - 0.02,
        heightM: limits.maxHeight,
      },
      MAX_MOUND_UNITS,
    );
    const mesh = new THREE.InstancedMesh(
      produce.geometry,
      produce.materials?.map((material) => material.clone()) ??
        new THREE.MeshStandardMaterial({ roughness: 0.6, vertexColors: true }),
      Math.max(1, mound.matrices.length),
    );
    mound.matrices.forEach((matrix, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, mound.colors[index]);
    });
    mesh.count = mound.matrices.length;
    mesh.computeBoundingSphere();
    // Produto não projeta sombra no editor: numa loja com milhares deles, a sombra dobra o trabalho de desenho.
    mesh.castShadow = false;
    return mesh;
  }

  /** Embalagem sem foto: caixa com o rótulo do nome na frente e no verso, laterais na cor do rótulo. */
  private packageOf(productId: string, limits: Limits): THREE.Mesh {
    const color = new THREE.Color(colorOf(productId));
    const label = new THREE.MeshStandardMaterial({
      map: this.labelOf(productId),
      roughness: 0.55,
    });
    const sideMaterial = new THREE.MeshStandardMaterial({
      color: color.clone().multiplyScalar(0.8),
      roughness: 0.6,
    });
    const topMaterial = new THREE.MeshStandardMaterial({
      color: color.clone().lerp(new THREE.Color("#ffffff"), 0.25),
      roughness: 0.6,
    });
    // Ordem das faces da caixa: +x, -x, +y, -y, +z (frente), -z (verso).
    const mesh = new THREE.Mesh(this.box, [
      sideMaterial,
      sideMaterial,
      topMaterial,
      sideMaterial,
      label,
      label,
    ]);
    const width = limits.maxWidth;
    const height = Math.min(limits.maxHeight, width * 1.35);
    const depth = Math.min(limits.maxDepth, BOX_DEPTH_M);
    mesh.scale.set(width, height, depth);
    mesh.position.set(0, height / 2, -depth / 2);
    mesh.castShadow = false;
    return mesh;
  }

  /**
   * Foto recortada com volume, no tamanho real (altura do cadastro ou a padrão, encolhida só se não couber), repetida
   * lado a lado até encher o espaço, como na Loja 3D. Uma peça só para todas as frentes. A frente tem a foto e a
   * lateral a cor da embalagem; sem contorno aproveitável, ficam fotos planas.
   */
  private pictureObjectOf(
    picture: LoadedPicture,
    limits: Limits,
    heightM: number | null,
  ): THREE.InstancedMesh {
    const usableWidth = Math.max(0.04, limits.slotWidth - SLOT_MARGIN_M);
    let height = Math.min(
      heightM ?? DEFAULT_PRODUCT_HEIGHT_M,
      limits.maxHeight,
    );
    let width = height * picture.aspect;
    if (width > usableWidth) {
      width = usableWidth;
      height = width / picture.aspect;
    }
    const facings = THREE.MathUtils.clamp(
      Math.floor(usableWidth / (width + FACING_GAP_M)),
      1,
      MAX_FACINGS,
    );
    const depth = Math.min(limits.maxDepth, width * picture.depthRatio);
    const mesh = picture.geometry
      ? new THREE.InstancedMesh(
          picture.geometry,
          new THREE.MeshStandardMaterial({
            map: picture.wrap,
            roughness: 0.55,
          }),
          facings,
        )
      : new THREE.InstancedMesh(
          this.plane,
          new THREE.MeshStandardMaterial({
            map: picture.texture,
            alphaTest: 0.5,
            side: THREE.DoubleSide,
            roughness: 0.5,
          }),
          facings,
        );
    // A peça sólida tem altura 1 e a largura já na proporção da foto: escala única na altura; a foto plana, largura.
    const scale = picture.geometry
      ? new THREE.Vector3(height, height, depth)
      : new THREE.Vector3(width, height, 1);
    const rowWidth = facings * width + (facings - 1) * FACING_GAP_M;
    const position = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    for (let facing = 0; facing < facings; facing++) {
      position.set(
        -rowWidth / 2 + width / 2 + facing * (width + FACING_GAP_M),
        picture.geometry ? 0 : height / 2,
        0,
      );
      mesh.setMatrixAt(facing, matrix.compose(position, rotation, scale));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = false;
    return mesh;
  }

  private labelOf(productId: string): THREE.Texture {
    const cached = this.labels.get(productId);
    if (cached) return cached;
    const product = this.products.get(productId);
    const texture = new THREE.CanvasTexture(
      labelCanvas(product?.name ?? "…", colorOf(productId)),
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    // Sem as cópias reduzidas (mipmaps): um terço a menos de memória por rótulo.
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    if (product) this.labels.set(productId, texture);
    return texture;
  }

  private pictureOf(
    productId: string,
    imageUrl: string,
  ): Promise<LoadedPicture | null> {
    const pending = this.pictures.get(productId);
    if (pending) return pending;
    const loading = cutOutBackground(imageUrl)
      .then((canvas) => {
        if (!canvas) return null;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const pack = packageOf(
          canvas,
          this.products.get(productId)?.name ?? "",
        );
        const wrap = pack ? new THREE.CanvasTexture(pack.wrap) : null;
        if (wrap) {
          wrap.colorSpace = THREE.SRGBColorSpace;
          wrap.anisotropy = 4;
        }
        return {
          texture,
          aspect: canvas.width / canvas.height,
          geometry: pack?.geometry ?? null,
          wrap,
          depthRatio: pack?.depthRatio ?? 0.45,
        };
      })
      .catch(() => null);
    this.pictures.set(productId, loading);
    return loading;
  }
}

/**
 * Rótulo da embalagem: fundo na cor do produto e o nome numa faixa branca, legível de longe. Pequeno de propósito: uma
 * loja com milhares de produtos sem foto tem um rótulo por produto, e cada ponto a mais pesa na memória do vídeo.
 */
const LABEL_SCALE = 0.5;

function labelCanvas(name: string, color: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 256 * LABEL_SCALE;
  canvas.height = 340 * LABEL_SCALE;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.scale(LABEL_SCALE, LABEL_SCALE);
  context.fillStyle = color;
  context.fillRect(0, 0, 256, 340);
  context.fillStyle = "rgba(255,255,255,0.92)";
  context.beginPath();
  context.roundRect(14, 70, 228, 200, 14);
  context.fill();
  context.fillStyle = "#111827";
  context.font = "bold 30px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lines: string[] = [];
  for (const word of name.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && context.measureText(`${last} ${word}`).width < 208)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const visible = lines.slice(0, 5);
  const firstLineY = 170 - ((visible.length - 1) * 34) / 2;
  for (const [index, line] of visible.entries())
    context.fillText(line, 128, firstLineY + index * 34, 212);
  return canvas;
}

function disposeMaterials(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    const material = mesh.material;
    if (!material) return;
    // As etiquetas são refeitas a cada montagem: a forma e a textura são só delas.
    if (mesh.name === PRICE_TAGS_NAME) {
      mesh.geometry.dispose();
      (material as THREE.MeshBasicMaterial).map?.dispose();
    }
    for (const item of Array.isArray(material) ? material : [material])
      item.dispose();
  });
}

/** Os níveis de um lado, de baixo para cima (os módulos repetem a mesma prateleira: junta por altura). */
export function levelsOf(
  shelves: readonly ShelfBox[],
  side: number,
): ShelfLevel[] {
  const byHeight = new Map<number, ShelfLevel>();
  for (const shelf of shelves) {
    if (shelf.side !== side || shelf.box.isEmpty()) continue;
    const key = Math.round(shelf.box.max.y * 100);
    const current = byHeight.get(key);
    if (current) {
      current.minZ = Math.min(current.minZ, shelf.box.min.z);
      current.maxZ = Math.max(current.maxZ, shelf.box.max.z);
    } else
      byHeight.set(key, {
        top: shelf.box.max.y,
        bottom: shelf.box.min.y,
        minZ: shelf.box.min.z,
        maxZ: shelf.box.max.z,
        ceiling: 0,
        lengthRatio: 1,
      });
  }
  const levels = [...byHeight.values()].sort(
    (first, second) => first.top - second.top,
  );
  for (const [index, level] of levels.entries())
    level.ceiling = levels[index + 1]?.bottom ?? level.top + 0.4;
  return levels;
}

export { disposeMaterials as disposeSlotMaterials };
