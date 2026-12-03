// Hortifruti em 3D na Loja 3D e no editor: fruta, legume e verdura vendidos a granel não têm embalagem nem foto que
// sirva de rótulo, então a peça é desenhada pelo nome do produto (laranja, tomate, banana, cenoura…) e exposta em
// monte, como na banca do mercado. Produto que só tem o sabor no nome (suco de laranja, bala de banana) não entra.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadModel } from "@/features/store-builder/engine/editor-models";

type Shape = "ball" | "lumpy" | "banana" | "carrot" | "pineapple";

interface Kind {
  words: RegExp;
  shape: Shape;
  color: string;
  /** Diâmetro (bola), ou comprimento (banana e cenoura), em metros. */
  sizeM: number;
  /** Bola alongada (batata, mamão) ou achatada (tomate, cebola): altura ÷ largura. */
  stretch?: number;
  /**
   * Modelo real da fruta (GLB em `/store-models/frutas`, do 3D Warehouse: ver CREDITOS.md) e a maior medida dela em
   * metros. Sem ele, a fruta é a peça desenhada em código.
   */
  model?: { file: string; sizeM: number };
}

const KINDS: Kind[] = [
  {
    words: /^maca verde\b/,
    shape: "ball",
    color: "#7fb82a",
    sizeM: 0.074,
    model: { file: "maca-verde", sizeM: 0.078 },
  },
  {
    words: /^pimentao\b/,
    shape: "ball",
    color: "#3f9b3a",
    sizeM: 0.085,
    model: { file: "pimentao", sizeM: 0.095 },
  },
  {
    words: /^manga\b/,
    shape: "ball",
    color: "#e3a02c",
    sizeM: 0.1,
    stretch: 0.7,
    model: { file: "manga", sizeM: 0.12 },
  },
  {
    words: /^melancia\b/,
    shape: "ball",
    color: "#2f7d32",
    sizeM: 0.2,
    stretch: 0.85,
    model: { file: "melancia", sizeM: 0.24 },
  },
  {
    words: /^banana\b/,
    shape: "banana",
    color: "#f1cd3b",
    sizeM: 0.17,
    model: { file: "banana", sizeM: 0.2 },
  },
  {
    words: /^cenoura\b/,
    shape: "carrot",
    color: "#ee7a22",
    sizeM: 0.16,
  },
  {
    words: /^(laranja|tangerina|mexerica)\b/,
    shape: "ball",
    color: "#f28c1e",
    sizeM: 0.078,
    model: { file: "laranja", sizeM: 0.08 },
  },
  {
    words: /^tomate\b/,
    shape: "ball",
    color: "#d62a1e",
    sizeM: 0.072,
    stretch: 0.85,
  },
  {
    words: /^maca\b/,
    shape: "ball",
    color: "#c8102e",
    sizeM: 0.074,
    stretch: 0.92,
    model: { file: "maca", sizeM: 0.078 },
  },
  { words: /^limao\b/, shape: "ball", color: "#7fb82a", sizeM: 0.055 },
  {
    words: /^cebola\b/,
    shape: "ball",
    color: "#c9995a",
    sizeM: 0.076,
    stretch: 0.9,
  },
  {
    words: /^batata\b/,
    shape: "lumpy",
    color: "#c8a165",
    sizeM: 0.07,
    stretch: 0.72,
    model: { file: "batata", sizeM: 0.1 },
  },
  {
    words: /^(manga|mamao|abacate)\b/,
    shape: "ball",
    color: "#e3a02c",
    sizeM: 0.1,
    stretch: 0.7,
  },
  {
    words: /^(melancia|melao)\b/,
    shape: "ball",
    color: "#2f7d32",
    sizeM: 0.2,
    stretch: 0.85,
  },
  {
    words: /^(pera|goiaba)\b/,
    shape: "ball",
    color: "#b9c63f",
    sizeM: 0.07,
    stretch: 1.15,
  },
  {
    words: /^(uva|morango|beterraba)\b/,
    shape: "ball",
    color: "#7a1f4d",
    sizeM: 0.07,
  },
  {
    words: /^(alface|repolho|couve|brocolis)\b/,
    shape: "lumpy",
    color: "#6fae3d",
    sizeM: 0.15,
    stretch: 0.85,
  },
  {
    words: /^(pimentao|pepino|abobrinha|chuchu)\b/,
    shape: "ball",
    color: "#3f9b3a",
    sizeM: 0.085,
    stretch: 0.7,
  },
  {
    words: /^abacaxi\b/,
    shape: "pineapple",
    color: "#c58a2a",
    sizeM: 0.13,
    model: { file: "abacaxi", sizeM: 0.3 },
  },
  {
    words: /^(abobora|coco)\b/,
    shape: "ball",
    color: "#c9962b",
    sizeM: 0.14,
    stretch: 1.2,
  },
];

/** Fruta industrializada: o nome começa com a fruta, mas é outra coisa. */
const NOT_FRESH =
  /\b(frita|palha|chips|suco|polpa|molho|extrato|doce|geleia|bala|balas|chicle|refresco|lata|sache|pct|pc|dp|ml|un)\b/;

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    // Prefixo de setor dos cadastros de mercado ("H.BANANA", "HF LARANJA", "FLV TOMATE").
    .replace(/^\s*(h|hf|flv)[.\s-]+/, "")
    .trim();

export interface Produce {
  /** A peça em metros, apoiada no chão (y = 0), centrada em x e z. */
  geometry: THREE.BufferGeometry;
  color: THREE.Color;
  /** Quanto uma unidade ocupa no monte: ao longo da prateleira, para o fundo e para cima. */
  footprint: { widthM: number; depthM: number; heightM: number };
  /** Modelo real: os materiais dele, um por grupo da peça. Sem isso, um material só com a cor de cada unidade. */
  materials?: THREE.Material[];
}

const cache = new Map<string, Produce>();

/** Cor de cada parte da peça, multiplicada pela cor da fruta: o corpo fica na cor dela, o talo e as folhas não. */
const BODY: [number, number, number] = [1, 1, 1];
const STEM: [number, number, number] = [0.32, 0.3, 0.16];
const LEAF: [number, number, number] = [0.35, 1.05, 0.3];

function part(
  geometry: THREE.BufferGeometry,
  tone: [number, number, number],
): THREE.BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) colors.set(tone, index * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute("uv");
  return geometry;
}

/** Calombos fixos na superfície (batata, repolho): cada ponto sai um pouco para fora ou para dentro. */
function lumpy(geometry: THREE.BufferGeometry, amount: number) {
  const position = geometry.getAttribute("position");
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index);
    // Pela posição arredondada: pontos repetidos na emenda da esfera andam juntos.
    const seed =
      Math.round(point.x * 500) * 12.9898 +
      Math.round(point.y * 500) * 78.233 +
      Math.round(point.z * 500) * 37.719;
    const wave = Math.sin(seed) * 43758.5453;
    point.multiplyScalar(1 + (wave - Math.floor(wave) - 0.5) * amount);
    position.setXYZ(index, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
}

function bananaOf(length: number): THREE.BufferGeometry {
  const arc = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-length / 2, 0, 0),
    new THREE.Vector3(0, length * 0.36, 0),
    new THREE.Vector3(length / 2, 0, 0),
  );
  return new THREE.TubeGeometry(arc, 7, 0.016, 6, false);
}

function geometryOf(kind: Kind): {
  geometry: THREE.BufferGeometry;
  footprint: Produce["footprint"];
} {
  const size = kind.sizeM;
  if (kind.shape === "banana") {
    // Penca deitada: cinco bananas abertas em leque a partir do talo.
    const parts: THREE.BufferGeometry[] = [];
    for (let finger = 0; finger < 5; finger++) {
      const banana = bananaOf(size);
      banana.translate(size / 2, 0, 0);
      banana.rotateX(-0.25);
      banana.rotateY((finger - 2) * 0.24);
      banana.translate(0, 0.02 + (finger % 2) * 0.012, 0);
      parts.push(part(banana, BODY));
    }
    const stem = new THREE.CylinderGeometry(0.014, 0.018, 0.04, 6);
    stem.rotateZ(Math.PI / 2);
    stem.translate(-0.012, 0.022, 0);
    parts.push(part(stem, STEM));
    const geometry = mergeGeometries(parts);
    geometry.translate(-size / 2, 0, 0);
    return {
      geometry,
      footprint: { widthM: size + 0.02, depthM: 0.15, heightM: 0.05 },
    };
  }
  if (kind.shape === "carrot") {
    // Cenoura torneada: ombro arredondado, corpo afinando até a ponta, e a rama verde.
    const profile = [0, 0.55, 0.92, 1, 0.9, 0.7, 0.45, 0.2, 0].map(
      (radius, index, all) =>
        new THREE.Vector2(
          radius * 0.019,
          size * (1 - (index / (all.length - 1)) ** 1.25),
        ),
    );
    const root = new THREE.LatheGeometry(profile.reverse(), 14);
    root.translate(0, -size / 2, 0);
    // Deitada, com a ponta para a frente e a rama para o fundo.
    root.rotateX(-Math.PI / 2);
    const parts = [part(root, BODY)];
    for (let leaf = 0; leaf < 5; leaf++) {
      const blade = new THREE.ConeGeometry(0.006, 0.07, 5);
      blade.translate(0, 0.035, 0);
      blade.rotateX(-Math.PI / 2 + (leaf - 2) * 0.16);
      blade.rotateY((leaf - 2) * 0.3);
      blade.translate(0, 0, -size / 2);
      parts.push(part(blade, LEAF));
    }
    const geometry = mergeGeometries(parts);
    geometry.translate(0, 0.019, 0);
    return {
      geometry,
      footprint: { widthM: 0.036, depthM: size + 0.05, heightM: 0.027 },
    };
  }
  if (kind.shape === "pineapple") {
    const height = size * 1.25;
    const body = new THREE.SphereGeometry(size / 2, 18, 12);
    body.scale(1, height / size, 1);
    lumpy(body, 0.08);
    body.translate(0, height / 2, 0);
    const parts = [part(body, BODY)];
    // Coroa: folhas pontudas abertas para cima.
    for (let leaf = 0; leaf < 9; leaf++) {
      const blade = new THREE.ConeGeometry(0.014, size * 0.9, 4);
      blade.translate(0, size * 0.45, 0);
      blade.rotateZ(leaf === 0 ? 0 : 0.5);
      blade.rotateY((leaf / 8) * Math.PI * 2);
      blade.translate(0, height - 0.01, 0);
      parts.push(part(blade, LEAF));
    }
    return {
      geometry: mergeGeometries(parts),
      footprint: {
        widthM: size + 0.01,
        depthM: size + 0.01,
        heightM: height + size * 0.8,
      },
    };
  }
  const stretch = kind.stretch ?? 1;
  const body = new THREE.SphereGeometry(size / 2, 18, 12);
  // Alongada: deitada ao longo da prateleira. Achatada: baixa.
  if (stretch < 0.8) body.scale(1 / stretch, 1, 1);
  else body.scale(1, stretch, 1);
  if (kind.shape === "lumpy") lumpy(body, 0.14);
  const height = stretch < 0.8 ? size : size * stretch;
  body.translate(0, height / 2, 0);
  const parts = [part(body, BODY)];
  if (kind.shape === "ball") {
    // Talo no topo: é o que faz a bola virar fruta.
    const stem = new THREE.CylinderGeometry(
      size * 0.035,
      size * 0.05,
      size * 0.12,
      5,
    );
    stem.translate(0, height + size * 0.02, 0);
    parts.push(part(stem, STEM));
  }
  return {
    geometry: mergeGeometries(parts),
    footprint: {
      widthM: stretch < 0.8 ? size / stretch : size,
      depthM: size,
      heightM: height * 0.78,
    },
  };
}

/** A fruta, o legume ou a verdura do produto, pelo nome; `null` quando não é hortifruti a granel. */
export function produceOf(name: string): Produce | null {
  const text = plain(name);
  const kind = KINDS.find((candidate) => candidate.words.test(text));
  if (!kind || NOT_FRESH.test(text)) return null;
  const key = String(KINDS.indexOf(kind));
  let produce = cache.get(key);
  if (!produce) {
    produce = { ...geometryOf(kind), color: new THREE.Color(kind.color) };
    cache.set(key, produce);
  }
  return produce;
}

/** Dobra acima disso é quina de verdade (o corte da melancia, o cabo da maçã): não é alisada. */
const CREASE_COS = Math.cos((62 * Math.PI) / 180);

/**
 * Normais contínuas: cada ponto leva a média das faces que se encontram ali (menos as que fazem quina). É o que tira
 * o sombreamento "em facetas" de um modelo de poucos triângulos. Espera a peça sem índice (três pontos por face).
 */
function smoothNormals(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const faces = position.count / 3;
  const keyOf = (index: number) =>
    `${Math.round(position.getX(index) * 1e5)}|${Math.round(position.getY(index) * 1e5)}|${Math.round(position.getZ(index) * 1e5)}`;
  const corner = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const faceNormals: THREE.Vector3[] = [];
  const facesAt = new Map<string, number[]>();
  for (let face = 0; face < faces; face++) {
    corner.forEach((point, offset) => {
      point.fromBufferAttribute(position, face * 3 + offset);
    });
    // Sem normalizar: a face maior pesa mais na média.
    faceNormals.push(
      new THREE.Vector3()
        .subVectors(corner[1], corner[0])
        .cross(new THREE.Vector3().subVectors(corner[2], corner[0])),
    );
    for (let offset = 0; offset < 3; offset++) {
      const key = keyOf(face * 3 + offset);
      const list = facesAt.get(key);
      if (list) list.push(face);
      else facesAt.set(key, [face]);
    }
  }
  const normals = new Float32Array(position.count * 3);
  const own = new THREE.Vector3();
  const other = new THREE.Vector3();
  const sum = new THREE.Vector3();
  for (let face = 0; face < faces; face++) {
    own.copy(faceNormals[face]).normalize();
    for (let offset = 0; offset < 3; offset++) {
      sum.set(0, 0, 0);
      for (const near of facesAt.get(keyOf(face * 3 + offset)) ?? [])
        if (other.copy(faceNormals[near]).normalize().dot(own) > CREASE_COS)
          sum.add(faceNormals[near]);
      sum.normalize();
      normals.set([sum.x, sum.y, sum.z], (face * 3 + offset) * 3);
    }
  }
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
}

/**
 * Arredonda a malha: cada face vira quatro, e os pontos novos saem para a curva que as normais descrevem (tesselação
 * de Phong). O contorno deixa de ser um polígono. Espera a peça sem índice, com as normais já contínuas.
 */
function rounded(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uvAttribute = geometry.getAttribute("uv");
  // Só o atributo simples tem leitura por índice no Vector2; o intercalado fica sem UV.
  const uv = uvAttribute instanceof THREE.BufferAttribute ? uvAttribute : null;
  const points: number[] = [];
  const uvs: number[] = [];
  type Corner = {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    uv: THREE.Vector2;
  };
  const read = (index: number): Corner => ({
    point: new THREE.Vector3().fromBufferAttribute(position, index),
    normal: new THREE.Vector3().fromBufferAttribute(normal, index),
    uv: uv
      ? new THREE.Vector2().fromBufferAttribute(uv, index)
      : new THREE.Vector2(),
  });
  const onPlane = (point: THREE.Vector3, corner: Corner) =>
    point
      .clone()
      .addScaledVector(
        corner.normal,
        -point.clone().sub(corner.point).dot(corner.normal),
      );
  const middle = (first: Corner, second: Corner): Corner => {
    const flat = first.point.clone().add(second.point).multiplyScalar(0.5);
    const curved = onPlane(flat, first)
      .add(onPlane(flat, second))
      .multiplyScalar(0.5);
    return {
      point: flat.lerp(curved, 0.75),
      normal: first.normal.clone().add(second.normal).normalize(),
      uv: first.uv.clone().add(second.uv).multiplyScalar(0.5),
    };
  };
  const push = (...corners: Corner[]) => {
    for (const corner of corners) {
      points.push(corner.point.x, corner.point.y, corner.point.z);
      uvs.push(corner.uv.x, corner.uv.y);
    }
  };
  for (let index = 0; index < position.count; index += 3) {
    const a = read(index);
    const b = read(index + 1);
    const c = read(index + 2);
    const ab = middle(a, b);
    const bc = middle(b, c);
    const ca = middle(c, a);
    push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  result.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  smoothNormals(result);
  return result;
}

/** Modelo com mais triângulos que isso já é liso o bastante: só ganha as normais contínuas. */
const ROUNDING_LIMIT = 700;

const models = new Map<string, Promise<Produce | null>>();

/**
 * O modelo real da fruta do produto, quando existe: carregado uma vez, juntado numa peça só (um grupo por material)
 * e posto na medida da fruta. `null` para produto que não é hortifruti, fruta sem modelo ou arquivo que não abriu
 * (aí fica a peça desenhada de `produceOf`).
 */
export function loadProduce(name: string): Promise<Produce | null> {
  const text = plain(name);
  const kind = KINDS.find((candidate) => candidate.words.test(text));
  const model = kind?.model;
  if (!model || NOT_FRESH.test(text)) return Promise.resolve(null);
  let pending = models.get(model.file);
  if (!pending) {
    pending = loadModel(`frutas/${model.file}.glb`)
      .then((scene) => {
        scene.updateMatrixWorld(true);
        const geometries: THREE.BufferGeometry[] = [];
        const materials: THREE.Material[] = [];
        scene.traverse((child) => {
          const mesh = child as THREE.Mesh<
            THREE.BufferGeometry,
            THREE.MeshStandardMaterial
          >;
          if (!mesh.isMesh) return;
          const flat = mesh.geometry.index
            ? mesh.geometry.toNonIndexed()
            : mesh.geometry.clone();
          flat.applyMatrix4(mesh.matrixWorld);
          for (const attribute of Object.keys(flat.attributes))
            if (!["position", "normal", "uv"].includes(attribute))
              flat.deleteAttribute(attribute);
          // Modelo do 3D Warehouse: poucos triângulos e sombra por face. Aqui ele é alisado e arredondado.
          smoothNormals(flat);
          geometries.push(
            flat.getAttribute("position").count / 3 <= ROUNDING_LIMIT
              ? rounded(flat)
              : flat,
          );
          materials.push(
            new THREE.MeshLambertMaterial({
              map: mesh.material.map,
              color: mesh.material.color,
              side: THREE.DoubleSide,
              // Um pouco de brilho próprio: as texturas do modelo são escuras e a fruta ficava apagada na banca.
              emissive: mesh.material.map ? "#ffffff" : mesh.material.color,
              emissiveMap: mesh.material.map,
              emissiveIntensity: 0.3,
            }),
          );
        });
        const geometry = mergeGeometries(geometries, true);
        geometry.computeBoundingBox();
        const size = new THREE.Vector3();
        geometry.boundingBox?.getSize(size);
        const scale = model.sizeM / Math.max(size.x, size.y, size.z);
        geometry.scale(scale, scale, scale);
        return {
          geometry,
          materials,
          color: new THREE.Color("#ffffff"),
          footprint: {
            widthM: size.x * scale,
            depthM: size.z * scale,
            heightM: size.y * scale * 0.78,
          },
        };
      })
      .catch(() => null);
    models.set(model.file, pending);
  }
  return pending;
}

/** Camadas do monte. */
const MOUND_LAYERS = 5;
/** Aperto do monte: as frutas se encaixam um pouco umas nas outras. */
const PACKING = 1.1;

/** Variação fixa por unidade (a mesma loja desenha sempre o mesmo monte). */
const jitter = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value) - 0.5;
};

/**
 * O monte num espaço, como na banca: a camada de baixo cobre o espaço inteiro (da beira ao fundo e de lado a lado,
 * encostando no monte vizinho) e as de cima recuam só no fundo e na frente, formando a pilha. Cada unidade fica um
 * pouco girada, tombada e com o tom um pouco diferente. Coordenadas do espaço: x ao longo da prateleira (0 no meio),
 * y para cima a partir do tampo, z = 0 na frente e negativo para o fundo.
 */
export function moundOf(
  produce: Produce,
  room: { widthM: number; depthM: number; heightM: number },
  maxUnits: number,
): { matrices: THREE.Matrix4[]; colors: THREE.Color[]; heightM: number } {
  const { widthM, depthM, heightM } = produce.footprint;
  const matrices: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const tilt = new THREE.Euler();
  const scale = new THREE.Vector3();
  const across = Math.max(1, Math.round((room.widthM * PACKING) / widthM));
  const stepX = room.widthM / across;
  const firstDeep = Math.max(1, Math.floor((room.depthM * PACKING) / depthM));
  const stepZ = Math.min(depthM, room.depthM / firstDeep);
  let top = 0;
  for (let layer = 0; layer < MOUND_LAYERS; layer++) {
    const deep = firstDeep - layer;
    const baseY = layer * heightM;
    if (deep < 1 || baseY + heightM / 0.78 > room.heightM) break;
    for (let row = 0; row < deep; row++)
      for (let column = 0; column < across; column++) {
        if (matrices.length >= maxUnits) break;
        const seed = matrices.length + 1;
        position.set(
          // Camada ímpar encaixa nos vãos da de baixo.
          (column - (across - 1) / 2 + (layer % 2) * 0.5 - 0.25 * (layer % 2)) *
            stepX +
            jitter(seed) * stepX * 0.12,
          baseY,
          -room.depthM / 2 +
            ((deep - 1) / 2 - row) * stepZ +
            jitter(seed + 7) * stepZ * 0.1,
        );
        tilt.set(
          jitter(seed + 13) * 0.5,
          jitter(seed + 3) * 1.2,
          jitter(seed + 17) * 0.5,
        );
        rotation.setFromEuler(tilt);
        scale.setScalar(1 + jitter(seed + 5) * 0.14);
        matrices.push(new THREE.Matrix4().compose(position, rotation, scale));
        colors.push(
          produce.color.clone().offsetHSL(0, 0, jitter(seed + 11) * 0.08),
        );
      }
    top = baseY + heightM / 0.78;
  }
  return { matrices, colors, heightM: top };
}
