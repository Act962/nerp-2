// Embalagem 3D do produto na Loja 3D e no editor, feita a partir da foto: o contorno da foto diz a forma e o nome do
// produto ajuda a escolher o tipo. Lata, garrafa, pote e fruta são peças redondas (torneadas, com a tampa); caixa é
// caixa de verdade; pacote e pão de forma são um saco estufado, fino nas pontas. A foto envolve a peça e a luz da loja
// dá o sombreado. Uma peça por produto, usada por todas as unidades dele na prateleira.
import * as THREE from "three";

/** Altura do produto sem medida cadastrada (Loja 3D e editor da loja); a largura segue a proporção da foto. */
export const DEFAULT_PRODUCT_HEIGHT_M = 0.22;

/** Resolução do contorno (altura em pontos): suficiente para a silhueta, leve para o celular. */
const OUTLINE_HEIGHT_PX = 128;
/** Pixel com mais opacidade que isso é produto. */
const SOLID_ALPHA = 128;
/** Linhas vizinhas que entram na média da borda: tira o serrilhado sem perder o gargalo da garrafa. */
const SMOOTH_ROWS = 2;
/** Fatias na altura e gomos em volta das peças redondas e dos sacos: o bastante para a curva, leve para o celular. */
const ROWS = 18;
const SEGMENTS = 14;
/** A foto envolve a peça até quase a borda (na borda mesmo fica o recorte). */
const WRAP_INSET = 0.96;

export type PackageKind = "round" | "box" | "bag";

export interface ProductPackage {
  /** Altura 1, largura = proporção da foto, frente em z = 0 e fundo em z = -1 (quem desenha escala). */
  geometry: THREE.BufferGeometry;
  kind: PackageKind;
  /** Fundo da embalagem em relação à largura (lata: igual à largura). */
  depthRatio: number;
  /** A foto para envolver a peça: sem transparência (o que era recorte leva a cor da embalagem ao lado). */
  wrap: HTMLCanvasElement;
}

type Grid = { mask: Uint8Array; width: number; height: number };

function maskOf(canvas: HTMLCanvasElement): Grid | null {
  const height = OUTLINE_HEIGHT_PX;
  const width = Math.max(
    4,
    Math.round((canvas.width / canvas.height) * height),
  );
  const small = document.createElement("canvas");
  small.width = width;
  small.height = height;
  const context = small.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(canvas, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  for (let index = 0; index < mask.length; index++)
    mask[index] = pixels[index * 4 + 3] >= SOLID_ALPHA ? 1 : 0;
  return { mask, width, height };
}

/**
 * O produto como um bloco só: engrossa a silhueta em 1 ponto (o laço do saco de pão, separado do corpo na grade
 * pequena, volta a encostar) e fica com o maior pedaço (sobras soltas do recorte saem).
 */
function mainBodyOf({ mask, width, height }: Grid): Grid {
  const grown = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let isNear = false;
      for (let dy = -1; dy <= 1 && !isNear; dy++)
        for (let dx = -1; dx <= 1 && !isNear; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (
            nx >= 0 &&
            ny >= 0 &&
            nx < width &&
            ny < height &&
            mask[ny * width + nx]
          )
            isNear = true;
        }
      grown[y * width + x] = isNear ? 1 : 0;
    }
  const label = new Int32Array(mask.length).fill(-1);
  let largest = -1;
  let largestSize = 0;
  let next = 0;
  for (let start = 0; start < grown.length; start++) {
    if (!grown[start] || label[start] >= 0) continue;
    const stack = [start];
    label[start] = next;
    let size = 0;
    while (stack.length) {
      const index = stack.pop() as number;
      size++;
      const x = index % width;
      const y = Math.floor(index / width);
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const neighbor = ny * width + nx;
        if (grown[neighbor] && label[neighbor] < 0) {
          label[neighbor] = next;
          stack.push(neighbor);
        }
      }
    }
    if (size > largestSize) {
      largestSize = size;
      largest = next;
    }
    next++;
  }
  const body = new Uint8Array(mask.length);
  for (let index = 0; index < body.length; index++)
    body[index] = label[index] === largest ? 1 : 0;
  return { mask: body, width, height };
}

type Row = { y: number; left: number; right: number };

/**
 * Borda esquerda e direita do produto em cada linha da grade, alisadas, em frações da foto (x de 0 a 1, y de 0
 * embaixo a 1 em cima).
 */
function rowsOf({ mask, width, height }: Grid): Row[] {
  const raw: { y: number; left: number; right: number }[] = [];
  for (let y = 0; y < height; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++)
      if (mask[y * width + x]) {
        if (left < 0) left = x;
        right = x + 1;
      }
    if (left >= 0) raw.push({ y, left, right });
  }
  const smooth = (
    pick: (row: (typeof raw)[number]) => number,
    index: number,
  ) => {
    let total = 0;
    let count = 0;
    for (let near = index - SMOOTH_ROWS; near <= index + SMOOTH_ROWS; near++)
      if (raw[near]) {
        total += pick(raw[near]);
        count++;
      }
    return total / count;
  };
  return raw.map((row, index) => ({
    y: 1 - (row.y + 0.5) / height,
    left: smooth((near) => near.left, index) / width,
    right: smooth((near) => near.right, index) / width,
  }));
}

const ROUND_NAMES =
  /\b(lata|latinha|garrafa|pet|long neck|vidro|pote|frasco|squeeze|refrigerante|cerveja|suco|agua|oleo|azeite|vinagre|leite condensado|creme de leite|molho|maionese|mostarda|ketchup|catchup|iogurte|shampoo|condicionador|amaciante|detergente|desinfetante|formula infantil|achocolatado em po|maca|banana|laranja|limao|tomate|cebola|batata|manga|uva|mamao|melancia|melao|abacaxi|pera|abacate|goiaba|morango|cenoura|pimentao|repolho|alface|abobora|coco)\b/;
const BOX_NAMES =
  /\b(caixa|cx|cereal|aveia|sucrilhos|gelatina|cha|sabao em po|creme dental|tetra|longa vida|uht|nectar|caixinha|bombom|sabonete)\b/;
const BAG_NAMES =
  /\b(pao|bisnaguinha|arroz|feijao|acucar|farinha|macarrao|cafe|sal|biscoito|bolacha|salgadinho|pacote|sache|refil|pipoca|granola|racao)\b/;

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/**
 * Tipo da embalagem: o nome do produto primeiro ("lata", "pão", "caixa"…); sem pista no nome, o contorno. Contorno
 * retangular de canto vivo é caixa, de canto arredondado é lata ou pote; gargalo estreito é garrafa; o resto é saco.
 */
function kindOf(rows: readonly Row[], name: string): PackageKind {
  const text = plain(name);
  if (BOX_NAMES.test(text)) return "box";
  if (BAG_NAMES.test(text)) return "bag";
  if (ROUND_NAMES.test(text)) return "round";
  const widths = rows.map((row) => row.right - row.left);
  const widest = Math.max(...widths);
  const mean = (values: number[]) =>
    values.reduce((total, value) => total + value, 0) / (values.length || 1);
  const ends = Math.max(1, Math.round(rows.length * 0.04));
  const cornerFill =
    mean([...widths.slice(0, ends), ...widths.slice(-ends)]) / widest;
  if (mean(widths) / widest > 0.93) return cornerFill > 0.9 ? "box" : "round";
  const neck = mean(widths.slice(0, Math.round(rows.length * 0.15))) / widest;
  return neck < 0.6 ? "round" : "bag";
}

const DEPTH_RATIO: Record<PackageKind, number> = {
  round: 1,
  box: 0.4,
  bag: 0.42,
};

/** Caixa de verdade: seis faces de canto vivo, a foto na frente e a cor da borda dela nas outras. */
function boxGeometry(aspect: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(aspect, 1, 1);
  geometry.translate(0, 0.5, -0.5);
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let index = 0; index < position.count; index++)
    uv.setXY(
      index,
      0.5 + (position.getX(index) / aspect) * WRAP_INSET,
      0.5 + (position.getY(index) - 0.5) * WRAP_INSET,
    );
  return geometry;
}

/**
 * Peça torneada pelo contorno: cada fatia é uma elipse da largura do produto naquela altura. Redonda (lata, garrafa,
 * fruta): a fatia é um círculo, e a tampa sai do próprio contorno. Saco (pacote, pão): fatia achatada, mais cheia
 * no meio e fina em cima e embaixo, onde o saco é fechado.
 */
function turnedGeometry(
  rows: readonly Row[],
  aspect: number,
  kind: PackageKind,
): THREE.BufferGeometry {
  const widest = Math.max(...rows.map((row) => row.right - row.left)) / 2;
  const slices = Array.from({ length: ROWS }, (_, index) => {
    const row = rows[Math.round((index / (ROWS - 1)) * (rows.length - 1))];
    const y = index === 0 ? 1 : index === ROWS - 1 ? 0 : row.y;
    const half = (row.right - row.left) / 2;
    const fromEnd = Math.min(y, 1 - y);
    const depth =
      kind === "round"
        ? half / widest
        : Math.sqrt(half / widest) *
          Math.max(0.1, Math.min(1, Math.sqrt(fromEnd / 0.14)));
    return { y, center: (row.left + row.right) / 2, half, depth };
  });
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ring = SEGMENTS + 1;
  for (const slice of slices)
    for (let segment = 0; segment <= SEGMENTS; segment++) {
      const angle = (segment / SEGMENTS) * Math.PI * 2;
      const across = slice.half * Math.cos(angle);
      positions.push(
        (slice.center - 0.5 + across) * aspect,
        slice.y,
        -0.5 + 0.5 * slice.depth * Math.sin(angle),
      );
      uvs.push(slice.center + across * WRAP_INSET, slice.y);
    }
  for (let slice = 0; slice < ROWS - 1; slice++)
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const a = slice * ring + segment;
      const b = a + ring;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  // Tampa e fundo: um leque até o meio da fatia.
  for (const [slice, isTop] of [
    [0, true],
    [ROWS - 1, false],
  ] as const) {
    const { center, y } = slices[slice];
    const hub = positions.length / 3;
    positions.push((center - 0.5) * aspect, y, -0.5);
    uvs.push(center, y);
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const a = slice * ring + segment;
      if (isTop) indices.push(hub, a + 1, a);
      else indices.push(hub, a, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** O que conta como ponto da embalagem na foto que envolve a peça (borda meio transparente não). */
const OPAQUE_ALPHA = 200;

/**
 * A foto para envolver a peça: o que é transparente leva a cor da embalagem mais perto, na mesma linha. A lateral e
 * a tampa buscam a cor na borda da foto, e ali o recorte é transparente (sem isso, sairia preto ou branco).
 */
function wrapCanvasOf(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return source;
  context.drawImage(source, 0, 0);
  const { width, height } = canvas;
  const image = context.getImageData(0, 0, width, height);
  const { data } = image;
  const paint = (pixel: number, from: number) => {
    data[pixel * 4] = data[from * 4];
    data[pixel * 4 + 1] = data[from * 4 + 1];
    data[pixel * 4 + 2] = data[from * 4 + 2];
    data[pixel * 4 + 3] = 255;
  };
  const copyRow = (to: number, from: number) => {
    for (let x = 0; x < width; x++) paint(to * width + x, from * width + x);
  };
  let lastFilledRow = -1;
  const emptyRows: number[] = [];
  for (let y = 0; y < height; y++) {
    const rowStart = y * width;
    let first = -1;
    for (let x = 0; x < width && first < 0; x++)
      if (data[(rowStart + x) * 4 + 3] >= OPAQUE_ALPHA) first = x;
    if (first < 0) {
      emptyRows.push(y);
      continue;
    }
    let nearest = rowStart + first;
    for (let x = 0; x < width; x++) {
      const pixel = rowStart + x;
      if (data[pixel * 4 + 3] >= OPAQUE_ALPHA) nearest = pixel;
      else paint(pixel, nearest);
    }
    // Linhas sem embalagem copiam a linha com embalagem mais perto, já pintada.
    for (const empty of emptyRows)
      copyRow(empty, lastFilledRow < 0 ? y : lastFilledRow);
    emptyRows.length = 0;
    lastFilledRow = y;
  }
  if (lastFilledRow >= 0)
    for (const empty of emptyRows) copyRow(empty, lastFilledRow);
  context.putImageData(image, 0, 0);
  return canvas;
}

/**
 * A embalagem 3D do produto a partir da foto recortada e do nome. `null` quando a foto não tem um contorno
 * aproveitável (aí fica a foto plana).
 */
export function packageOf(
  canvas: HTMLCanvasElement,
  name: string,
): ProductPackage | null {
  const grid = maskOf(canvas);
  if (!grid) return null;
  const rows = rowsOf(mainBodyOf(grid));
  if (rows.length < 6) return null;
  const aspect = canvas.width / canvas.height;
  const kind = kindOf(rows, name);
  return {
    geometry:
      kind === "box" ? boxGeometry(aspect) : turnedGeometry(rows, aspect, kind),
    kind,
    depthRatio: DEPTH_RATIO[kind],
    wrap: wrapCanvasOf(canvas),
  };
}
