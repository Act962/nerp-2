// Produtos nas prateleiras da Loja 3D (specs/loja-3d.md, RF-6 a RF-8): a foto do produto recortada (sem o fundo), em
// pé na prateleira, repetida lado a lado até encher o espaço dele (como uma prateleira abastecida), com a etiqueta de
// preço embaixo. As unidades repetidas são um InstancedMesh: uma chamada de desenho por produto. Esgotado fica avermelhado; oferta ganha uma
// estrela girando. Foto e etiqueta carregam perto do avatar: com centenas de produtos, tudo de uma vez travaria o
// celular. De longe, cada produto é só uma silhueta clara.
import * as THREE from "three";
import { glowMaterial } from "@/features/station/engine/materials";
import type { LojaProduto, LojaV1 } from "../domain/loja-v1";
import { cutOutBackground, nameCardCanvas } from "./product-cutout";
import {
  DEFAULT_PRODUCT_HEIGHT_M as PRODUCT_HEIGHT_M,
  packageOf,
} from "./product-volume";
import {
  loadProduce,
  moundOf,
  type Produce,
  produceOf,
} from "./product-produce";
import {
  drawPriceTag,
  TAG_CANVAS,
  TAG_FRONT_M,
  TAG_HEIGHT_M,
  TAG_WIDTH_M,
  tagDropM,
} from "./product-tag";
import type { ProductSlot } from "./store-scene";

const DETAIL_RADIUS_M = 14;
const DETAIL_CHECK_SECONDS = 0.4;
/** Metade da altura da antiga caixa: o `slot.position` é o centro dela, logo acima da prateleira. */
const SLOT_HALF_HEIGHT_M = 0.15;
/**
 * Unidades lado a lado no espaço do produto (frentes), e o vão entre elas. Alto de propósito: um produto com a
 * prateleira inteira vira um bloco cheio, e as unidades dividem a mesma foto (nenhuma imagem a mais).
 */
const MAX_FACINGS = 30;
const FACING_GAP_M = 0.012;
/** Fundo da embalagem sem peça 3D (foto plana ou cartão): fração da largura. */
const FLAT_DEPTH_RATIO = 0.45;
/** Fileiras para trás (prateleira abastecida no fundo também), o vão entre elas e o teto de unidades por espaço. */
const MAX_DEPTH_ROWS = 3;
const ROW_GAP_M = 0.01;
const MAX_UNITS = 90;
/** Folga entre a frente da embalagem e a beira da prateleira. */
const EDGE_GAP_M = 0.02;
/** Distância entre as etiquetas repetidas de um mesmo produto ao longo da prateleira. */
const TAG_SPACING_M = 1.2;
/** Etiqueta da loja: verde quando o produto está em promoção, branca no preço normal. */
const OFFER_TAG_COLOR = "#16a34a";
/** Estrela da oferta ao lado da etiqueta, menor que a original (que ficava em cima do produto). */
const STAR_SCALE = 0.55;
const SOLD_OUT_TINT = "#ff8a8a";
const SOLD_OUT_COLOR = "#dc2626";
/** Perto da ruptura (só na Loja 3D da equipe, que tem o estoque): âmbar. */
const NEAR_RUPTURE_TINT = "#ffd28a";
const NEAR_RUPTURE_COLOR = "#f59e0b";

/** Desenho de um produto: o material, a proporção da foto e a peça 3D, se houver. */
interface ProductFace {
  material: THREE.Material;
  /** Fundo da embalagem em relação à largura (lata: igual à largura). */
  depthRatio: number;
  /** A foto plana recortada (pilha do carrinho e o produto pulando para ele). */
  flat: THREE.Material;
  aspect: number;
  geometry: THREE.BufferGeometry | null;
}

interface ProductItem {
  slot: ProductSlot;
  product: LojaProduto;
  /** As frentes do produto (unidades lado a lado), todas com a mesma foto. */
  mesh: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.Material | THREE.Material[]
  >;
  /** Topo da fileira, no meio: onde a estrela de oferta fica. */
  top: THREE.Vector3;
  /** Proporção (largura ÷ altura) do desenho atual: foto, cartão ou silhueta. */
  aspect: number;
  /** A fileira desenhada: largura de todas as unidades e altura de uma (o destaque do espaço cobre só isso). */
  row: { width: number; height: number };
  /** Embalagem sólida (peça em unidades da altura, base na origem, frente em z = 0); sem ela, foto plana centrada. */
  isSolid: boolean;
  depthRatio: number;
  /** Hortifruti a granel: a fruta 3D, exposta em monte (sem foto nem embalagem). */
  produce: Produce | null;
  /** Foto plana do produto (igual à da prateleira quando não há peça sólida). */
  flatMaterial: THREE.Material | null;
  /** Etiquetas de preço ao longo da fileira (só depois que o produto carregou o detalhe). */
  tags: THREE.Mesh[];
  star: THREE.Mesh | null;
  hasDetail: boolean;
}

function starGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let point = 0; point < 10; point++) {
    const radius = point % 2 === 0 ? 0.09 : 0.04;
    const angle = (point / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.025,
    bevelEnabled: false,
  });
  geometry.center();
  return geometry;
}

/**
 * Etiqueta de gôndola: o nome do produto, o preço (R$ 0,00 quando não há preço) e, quando é o caso, o aviso de
 * esgotado, ruptura ou reposição numa linha embaixo. A cor do fundo diz a situação (verde oferta, vermelho esgotado,
 * âmbar perto da ruptura).
 */
function priceTagTexture(product: LojaProduto): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = TAG_CANVAS.width;
  canvas.height = TAG_CANVAS.height;
  const context = canvas.getContext("2d")!;
  const isNearRupture = product.staff?.isNearRupture === true;
  drawPriceTag(context, {
    name: product.name,
    price: product.price,
    color: product.isSoldOut
      ? SOLD_OUT_COLOR
      : isNearRupture
        ? NEAR_RUPTURE_COLOR
        : product.hasOffer
          ? OFFER_TAG_COLOR
          : null,
    status: product.isSoldOut
      ? product.staff
        ? "RUPTURA"
        : "ESGOTADO"
      : isNearRupture
        ? "REPOR"
        : product.hasOffer
          ? "OFERTA"
          : null,
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Tamanho do produto na prateleira: a altura REAL da embalagem quando o cadastro tem a medida (pão de forma alto,
 * margarina baixa), senão a altura padrão; a largura segue a proporção da foto. Só encolhe se não couber no vão da
 * prateleira ou no espaço dele.
 */
function sizeFor(
  aspect: number,
  slot: Pick<ProductSlot, "slotWidth" | "maxHeight">,
  product: Pick<LojaProduto, "size">,
): { width: number; height: number } {
  const maxWidth = Math.max(0.08, slot.slotWidth - 0.03);
  let height = Math.min(
    product.size?.heightM ?? PRODUCT_HEIGHT_M,
    slot.maxHeight ?? Number.POSITIVE_INFINITY,
  );
  let width = height * aspect;
  if (width > maxWidth) {
    width = maxWidth;
    height = width / aspect;
  }
  return { width, height };
}

/**
 * Meio da etiqueta: o topo dela fica no tampo, que é o topo da régua vermelha, e ela desce pela frente da prateleira
 * sem cobrir o produto. Em freezer e balcão continua centrada no tampo.
 */
const tagCenterY = (slot: ProductSlot) =>
  slot.position.y - SLOT_HALF_HEIGHT_M - tagDropM(slot.hasOpenFront);

export class StoreProducts {
  readonly group = new THREE.Group();
  private readonly items: ProductItem[] = [];
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly tagGeometry = new THREE.PlaneGeometry(
    TAG_WIDTH_M,
    TAG_HEIGHT_M,
  );
  private readonly starGeometry = starGeometry();
  private readonly starMaterial = glowMaterial({ color: "#facc15" });
  /** De longe: silhueta clara no lugar do produto, para a prateleira não parecer vazia. */
  private readonly silhouetteMaterial = new THREE.MeshBasicMaterial({
    color: "#e5e7eb",
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  private readonly nearRuptureSilhouette = new THREE.MeshBasicMaterial({
    color: NEAR_RUPTURE_TINT,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  private readonly soldOutSilhouette = new THREE.MeshBasicMaterial({
    color: SOLD_OUT_TINT,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  /** Frutas e legumes: a cor vem de cada unidade (tons um pouco diferentes no monte). */
  private readonly produceMaterial = new THREE.MeshLambertMaterial({
    color: "#ffffff",
    vertexColors: true,
    emissive: "#ffffff",
    emissiveIntensity: 0.12,
  });
  private readonly ownedTextures = new Set<THREE.Texture>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly faceByProduct = new Map<string, Promise<ProductFace>>();
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly tagByProduct = new Map<string, THREE.Material>();
  private sinceCheck = DETAIL_CHECK_SECONDS;
  /** Chamado quando a foto (ou o cartão) de um produto fica pronta: o carrinho troca a silhueta pelo desenho. */
  onDetailReady: ((productId: string) => void) | null = null;
  private isDisposed = false;

  constructor(loja: LojaV1, slots: readonly ProductSlot[]) {
    slots.forEach((slot) => {
      const product = loja.products[slot.productId];
      if (!product) return;
      const produce = product.isSoldOut ? null : produceOf(product.name);
      // Material único na criação; o modelo real da fruta chega depois com vários (casca, folha…).
      const mesh = new THREE.InstancedMesh<
        THREE.BufferGeometry,
        THREE.Material | THREE.Material[]
      >(
        produce?.geometry ?? this.plane,
        produce
          ? this.produceMaterial
          : product.isSoldOut
            ? this.soldOutSilhouette
            : product.staff?.isNearRupture
              ? this.nearRuptureSilhouette
              : (this.silhouetteMaterial as THREE.Material),
        MAX_UNITS,
      );
      mesh.userData.productId = product.id;
      this.group.add(mesh);
      let star: THREE.Mesh | null = null;
      if (product.hasOffer && !product.isSoldOut) {
        star = new THREE.Mesh(this.starGeometry, this.starMaterial);
        star.userData.productId = product.id;
        this.group.add(star);
      }
      const item: ProductItem = {
        slot,
        product,
        mesh,
        top: new THREE.Vector3(),
        aspect: 0.75,
        row: { width: 0, height: 0 },
        isSolid: false,
        depthRatio: FLAT_DEPTH_RATIO,
        produce,
        flatMaterial: null,
        tags: [],
        star,
        hasDetail: false,
      };
      this.place(item, sizeFor(0.75, slot, product));
      this.items.push(item);
      if (produce)
        // A fruta desenhada aparece na hora; o modelo real entra no lugar quando o arquivo chega.
        void loadProduce(product.name).then((model) => {
          if (!model?.materials || this.isDisposed) return;
          mesh.geometry = model.geometry;
          mesh.material = model.materials;
          item.produce = model;
          this.placeProduce(item, model);
        });
    });
  }

  /** Estrelas girando e, de tempos em tempos, foto e etiqueta dos produtos perto do avatar. */
  update(delta: number, viewer: THREE.Vector3) {
    this.items.forEach((item) => {
      if (item.star) item.star.rotation.y += delta * 2.2;
    });
    this.sinceCheck += delta;
    if (this.sinceCheck < DETAIL_CHECK_SECONDS) return;
    this.sinceCheck = 0;
    this.items.forEach((item) => {
      if (
        item.hasDetail ||
        item.slot.position.distanceTo(viewer) > DETAIL_RADIUS_M
      )
        return;
      item.hasDetail = true;
      this.addDetail(item);
    });
  }

  /** Produto tocado: a foto, a etiqueta ou a estrela dele. */
  /** O lugar do produto sob o raio (para o destaque verde do espaço). */
  pickSlot(raycaster: THREE.Raycaster): ProductSlot | null {
    const hit = raycaster.intersectObjects(this.group.children, false)[0];
    if (!hit) return null;
    return (
      this.items.find(
        (item) => item.mesh === hit.object || item.star === hit.object,
      )?.slot ?? null
    );
  }

  /**
   * Como o produto aparece (o mesmo material da prateleira: foto, cartão ou silhueta) e de onde ele sai: a fileira dele
   * mais perto de `near`. Usado para o produto pular da prateleira para o carrinho.
   */
  appearanceOf(
    productId: string,
    near: THREE.Vector3,
  ): { material: THREE.Material; aspect: number; from: THREE.Vector3 } | null {
    let best: ProductItem | null = null;
    for (const item of this.items)
      if (
        item.product.id === productId &&
        (!best || item.top.distanceTo(near) < best.top.distanceTo(near))
      )
        best = item;
    if (!best) return null;
    // Ainda é a silhueta de longe: carrega a foto (ou o cartão) agora; quem pediu é avisado quando ela chegar.
    if (!best.hasDetail) {
      best.hasDetail = true;
      this.addDetail(best);
    }
    return {
      material: best.flatMaterial ?? (best.mesh.material as THREE.Material),
      aspect: best.aspect,
      from: best.top.clone(),
    };
  }

  /** A fileira desenhada do produto naquele espaço (para o destaque não passar das embalagens). */
  rowOf(
    slot: ProductSlot,
  ): { width: number; height: number; center: THREE.Vector3 } | null {
    const item = this.items.find((candidate) => candidate.slot === slot);
    if (!item) return null;
    return {
      ...item.row,
      center: item.top.clone().setY(item.top.y - item.row.height / 2),
    };
  }

  pick(raycaster: THREE.Raycaster): string | null {
    const hit = raycaster.intersectObjects(this.group.children, false)[0];
    return (hit?.object.userData.productId as string | undefined) ?? null;
  }

  dispose() {
    this.isDisposed = true;
    this.plane.dispose();
    this.tagGeometry.dispose();
    this.starGeometry.dispose();
    this.starMaterial.dispose();
    this.silhouetteMaterial.dispose();
    this.soldOutSilhouette.dispose();
    this.nearRuptureSilhouette.dispose();
    this.produceMaterial.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    for (const texture of this.ownedTextures) texture.dispose();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    this.group.clear();
  }

  /**
   * Em pé na prateleira, de frente para o corredor, com a base apoiada nela: quantas unidades couberem lado a lado no
   * espaço do produto, centradas nele. Com foto, cada unidade é a embalagem sólida (frente na beira da prateleira e
   * espessura para trás); sem ela, a silhueta ou o cartão plano.
   */
  private place(item: ProductItem, size: { width: number; height: number }) {
    if (item.produce) {
      this.placeProduce(item, item.produce);
      return;
    }
    const { slot, mesh } = item;
    const facings = THREE.MathUtils.clamp(
      Math.floor((slot.slotWidth - 0.02) / (size.width + FACING_GAP_M)),
      1,
      MAX_FACINGS,
    );
    const along = new THREE.Vector3(Math.cos(slot.yaw), 0, -Math.sin(slot.yaw));
    const rowWidth = facings * size.width + (facings - 1) * FACING_GAP_M;
    const baseY = slot.position.y - SLOT_HALF_HEIGHT_M;
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      slot.yaw,
    );
    // A peça sólida tem altura 1 e largura = proporção: escala pela altura; a espessura vai em z.
    const depth = Math.min(
      size.width * item.depthRatio,
      Math.max(0.03, (slot.shelfDepthM ?? 0.3) - EDGE_GAP_M),
    );
    const scale = item.isSolid
      ? new THREE.Vector3(size.height, size.height, depth)
      : new THREE.Vector3(size.width, size.height, 1);
    // A frente da embalagem encosta na beira da prateleira, como num mercado arrumado.
    const toEdge = Math.max(0, (slot.edgeM ?? 0) - EDGE_GAP_M);
    const front = new THREE.Vector3(Math.sin(slot.yaw), 0, Math.cos(slot.yaw));
    const position = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    // Só a embalagem sólida ganha fileiras para trás: a foto plana repetida no fundo não acrescenta nada.
    const roomBehind = (slot.shelfDepthM ?? 0.3) - EDGE_GAP_M;
    const depthRows = item.isSolid
      ? THREE.MathUtils.clamp(
          Math.floor((roomBehind + ROW_GAP_M) / (depth + ROW_GAP_M)),
          1,
          Math.min(MAX_DEPTH_ROWS, Math.floor(MAX_UNITS / facings)),
        )
      : 1;
    let unit = 0;
    for (let row = 0; row < depthRows; row++)
      for (let facing = 0; facing < facings; facing++) {
        const offset =
          -rowWidth / 2 + size.width / 2 + facing * (size.width + FACING_GAP_M);
        position
          .copy(slot.position)
          .setY(item.isSolid ? baseY : baseY + size.height / 2)
          .addScaledVector(along, offset)
          .addScaledVector(front, toEdge - row * (depth + ROW_GAP_M));
        mesh.setMatrixAt(unit++, matrix.compose(position, rotation, scale));
      }
    mesh.count = unit;
    item.aspect = size.width / size.height;
    item.row = { width: rowWidth, height: size.height };
    mesh.instanceMatrix.needsUpdate = true;
    // O volume de corte e de toque muda com as frentes: recalcula (senão some da tela ou não responde ao toque).
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
    mesh.computeBoundingSphere();
    if (item.hasDetail) this.placeTags(item);
    item.top
      .copy(slot.position)
      .addScaledVector(front, toEdge)
      .setY(baseY + size.height);
    this.placeStar(item);
  }

  /** Hortifruti: o monte de frutas no espaço do produto, da beira da prateleira para o fundo. */
  private placeProduce(item: ProductItem, produce: Produce) {
    const { slot, mesh } = item;
    const room = {
      widthM: Math.max(0.06, slot.slotWidth - 0.02),
      depthM: Math.max(0.06, (slot.shelfDepthM ?? 0.3) - EDGE_GAP_M),
      heightM: slot.maxHeight ?? 0.3,
    };
    const mound = moundOf(produce, room, MAX_UNITS);
    const front = new THREE.Vector3(Math.sin(slot.yaw), 0, Math.cos(slot.yaw));
    const toEdge = Math.max(0, (slot.edgeM ?? 0) - EDGE_GAP_M);
    const baseY = slot.position.y - SLOT_HALF_HEIGHT_M;
    const origin = slot.position
      .clone()
      .addScaledVector(front, toEdge)
      .setY(baseY);
    const toWorld = new THREE.Matrix4().compose(
      origin,
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        slot.yaw,
      ),
      new THREE.Vector3(1, 1, 1),
    );
    const matrix = new THREE.Matrix4();
    mound.matrices.forEach((local, index) => {
      mesh.setMatrixAt(index, matrix.multiplyMatrices(toWorld, local));
      mesh.setColorAt(index, mound.colors[index]);
    });
    mesh.count = mound.matrices.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
    mesh.computeBoundingSphere();
    item.row = { width: room.widthM, height: mound.heightM };
    item.top.copy(origin).setY(baseY + mound.heightM);
    if (item.hasDetail) this.placeTags(item);
    this.placeStar(item);
  }

  /**
   * Estrela da oferta ao lado da etiqueta, na beira da prateleira: em cima do produto ela batia na prateleira de cima.
   */
  private placeStar(item: ProductItem) {
    if (!item.star) return;
    const { slot } = item;
    const front = new THREE.Vector3(Math.sin(slot.yaw), 0, Math.cos(slot.yaw));
    const along = new THREE.Vector3(Math.cos(slot.yaw), 0, -Math.sin(slot.yaw));
    item.star.position
      .copy(slot.position)
      .addScaledVector(front, (slot.edgeM ?? 0.14) + TAG_FRONT_M + 0.01)
      .addScaledVector(along, TAG_WIDTH_M / 2 + 0.05)
      .setY(tagCenterY(slot));
    item.star.scale.setScalar(STAR_SCALE);
  }

  /**
   * A etiqueta de preço do produto, uma por produto: as fileiras repetidas do mesmo produto usam a mesma textura.
   */
  private tagMaterialOf(product: LojaProduto): THREE.Material {
    let material = this.tagByProduct.get(product.id);
    if (!material) {
      const texture = priceTagTexture(product);
      this.ownedTextures.add(texture);
      material = new THREE.MeshBasicMaterial({ map: texture });
      this.ownedMaterials.add(material);
      this.tagByProduct.set(product.id, material);
    }
    return material;
  }

  /**
   * O desenho do produto, feito uma vez por produto (o mesmo produto em vários espaços baixa e recorta a foto uma vez
   * só): com foto, a embalagem sólida com a foto na frente e a lateral na cor dela; sem foto, o cartão com o nome.
   */
  private faceOf(product: LojaProduto): Promise<ProductFace> {
    let pending = this.faceByProduct.get(product.id);
    if (!pending) {
      pending = (
        product.imageUrl
          ? cutOutBackground(product.imageUrl)
          : Promise.resolve(null)
      ).then((photo) => {
        const canvas =
          photo ??
          nameCardCanvas(
            product.name,
            product.isSoldOut ? SOLD_OUT_COLOR : "#334155",
          );
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        // Nitidez de lado: o cliente quase sempre vê a prateleira em ângulo.
        texture.anisotropy = 8;
        this.ownedTextures.add(texture);
        const tint = product.isSoldOut
          ? SOLD_OUT_TINT
          : product.staff?.isNearRupture
            ? NEAR_RUPTURE_TINT
            : "#ffffff";
        // `alphaTest`: o fundo recortado some de verdade, sem borda clara nem briga de transparência com o que está atrás.
        const material = new THREE.MeshBasicMaterial({
          map: texture,
          alphaTest: 0.5,
          side: THREE.DoubleSide,
          color: tint,
        });
        this.ownedMaterials.add(material);
        const aspect = canvas.width / canvas.height;
        const pack = photo ? packageOf(photo, product.name) : null;
        if (!pack)
          return {
            material,
            flat: material,
            aspect,
            geometry: null,
            depthRatio: FLAT_DEPTH_RATIO,
          };
        this.ownedGeometries.add(pack.geometry);
        const wrap = new THREE.CanvasTexture(pack.wrap);
        wrap.colorSpace = THREE.SRGBColorSpace;
        wrap.anisotropy = 8;
        this.ownedTextures.add(wrap);
        // A foto envolve a peça. A luz da loja dá o sombreado da curva e das faces; um pouco de brilho próprio
        // mantém a embalagem legível debaixo da prateleira de cima.
        const solid = new THREE.MeshLambertMaterial({
          map: wrap,
          color: tint,
          emissive: "#ffffff",
          emissiveMap: wrap,
          emissiveIntensity: 0.35,
        });
        this.ownedMaterials.add(solid);
        return {
          material: solid,
          flat: material,
          aspect,
          geometry: pack.geometry,
          depthRatio: pack.depthRatio,
        };
      });
      this.faceByProduct.set(product.id, pending);
    }
    return pending;
  }

  /**
   * Etiquetas de preço do produto por cima da faixa da prateleira, como as de gôndola: uma a cada ~1,2 m ao longo da
   * fileira (num bloco largo o cliente acha o preço em qualquer ponto), todas com a mesma textura do produto.
   */
  private placeTags(item: ProductItem) {
    const { slot } = item;
    const width = item.row.width || slot.slotWidth;
    const count = Math.max(1, Math.round(width / TAG_SPACING_M));
    while (item.tags.length < count) {
      const tag = new THREE.Mesh(
        this.tagGeometry,
        this.tagMaterialOf(item.product),
      );
      tag.userData.productId = item.product.id;
      this.group.add(tag);
      item.tags.push(tag);
    }
    while (item.tags.length > count) {
      const extra = item.tags.pop();
      if (extra) this.group.remove(extra);
    }
    const front = new THREE.Vector3(Math.sin(slot.yaw), 0, Math.cos(slot.yaw));
    const along = new THREE.Vector3(Math.cos(slot.yaw), 0, -Math.sin(slot.yaw));
    item.tags.forEach((tag, index) => {
      tag.position
        .copy(slot.position)
        .addScaledVector(front, (slot.edgeM ?? 0.14) + TAG_FRONT_M)
        .addScaledVector(along, -width / 2 + (width / count) * (index + 0.5))
        .setY(tagCenterY(slot));
      tag.rotation.y = slot.yaw;
    });
  }

  private addDetail(item: ProductItem) {
    this.placeTags(item);
    if (item.produce) {
      this.onDetailReady?.(item.product.id);
      return;
    }
    void this.faceOf(item.product).then(
      ({ material, flat, aspect, geometry, depthRatio }) => {
        if (this.isDisposed) return;
        item.flatMaterial = flat;
        item.depthRatio = depthRatio;
        item.mesh.material = material;
        item.mesh.geometry = geometry ?? this.plane;
        item.isSolid = !!geometry;
        this.place(item, sizeFor(aspect, item.slot, item.product));
        this.onDetailReady?.(item.product.id);
      },
    );
  }
}
