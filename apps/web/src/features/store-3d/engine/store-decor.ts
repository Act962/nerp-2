// Acabamento de supermercado na Loja 3D: teto de galpão (treliças, terças e luminárias em faixa) e as placas de seção
// dos corredores na ponta de cada gôndola. Tudo repetido vai em InstancedMesh: centenas de barras, poucas chamadas de
// desenho, para o celular aguentar.
import * as THREE from "three";
import {
  canvasTexture,
  glowMaterial,
  litMaterial,
} from "@/features/station/engine/materials";
import type { LojaFixture } from "../domain/loja-v1";

type Own = <T extends { dispose(): void }>(item: T) => T;

/** Distância entre as treliças (ao longo do comprimento da loja) e a altura delas. */
const TRUSS_SPACING_M = 3;
const TRUSS_DEPTH_M = 0.45;
const CHORD_SIZE_M = 0.06;
const WEB_SPACING_M = 0.6;
/** Terças: as vigas finas que correm no comprimento, apoiadas nas treliças. */
const PURLIN_SPACING_M = 1.5;
/** Luminárias em faixa, penduradas abaixo das treliças. */
const LIGHT_ROW_SPACING_M = 2.5;
const LIGHT_LENGTH_M = 2.2;
const LIGHT_GAP_M = 0.8;
const LIGHT_DROP_M = 0.7;

function corrugatedTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 8;
  const context = canvas.getContext("2d");
  if (!context) return canvasTexture(canvas);
  const gradient = context.createLinearGradient(0, 0, 64, 0);
  gradient.addColorStop(0, "#c3c8cf");
  gradient.addColorStop(0.5, "#e4e7eb");
  gradient.addColorStop(1, "#c3c8cf");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 8);
  return canvasTexture(canvas);
}

/** Forro modular: placa de 1,25 × 0,625 m e painel de LED de 62 × 62 cm embutido, um a cada 2,5 m. */
const CEILING_TILE_LONG_M = 1.25;
const CEILING_TILE_SHORT_M = 0.625;
const LED_PANEL_M = 0.62;
const LED_SPACING_M = 2.5;
/** Distância entre as fileiras de painéis, na largura da loja. */
const LED_ROW_SPACING_M = 2;

function ceilingTileTexture(isLongAlongX: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = isLongAlongX ? 128 : 64;
  canvas.height = isLongAlongX ? 64 : 128;
  const context = canvas.getContext("2d");
  if (!context) return canvasTexture(canvas);
  context.fillStyle = "#f7f7f5";
  context.fillRect(0, 0, canvas.width, canvas.height);
  // O perfil "T" da estrutura, à vista entre as placas.
  context.strokeStyle = "#c9ccd1";
  context.lineWidth = 3;
  context.strokeRect(0, 0, canvas.width, canvas.height);
  return canvasTexture(canvas);
}

/**
 * Forro removível branco com painéis de LED embutidos em grade, como numa loja com forro: placas ao longo do lado
 * maior da loja, painéis a cada 2,5 m nesse sentido e em fileiras a cada ~2 m na largura.
 */
export function buildDropCeiling(
  root: THREE.Group,
  size: { widthM: number; lengthM: number; ceilingM: number },
  own: Own,
) {
  const { widthM, lengthM, ceilingM } = size;
  const isLongAlongX = widthM >= lengthM;
  const texture = own(ceilingTileTexture(isLongAlongX));
  texture.repeat.set(
    widthM / (isLongAlongX ? CEILING_TILE_LONG_M : CEILING_TILE_SHORT_M),
    lengthM / (isLongAlongX ? CEILING_TILE_SHORT_M : CEILING_TILE_LONG_M),
  );
  const ceiling = new THREE.Mesh(
    own(new THREE.PlaneGeometry(widthM, lengthM)),
    own(litMaterial({ map: texture, roughness: 0.9, side: THREE.BackSide })),
  );
  ceiling.rotation.x = -Math.PI / 2;
  ceiling.position.set(widthM / 2, ceilingM, lengthM / 2);
  root.add(ceiling);

  const spread = (total: number, spacing: number) => {
    const count = Math.max(1, Math.round(total / spacing));
    return Array.from(
      { length: count },
      (_, index) => (total / count) * (index + 0.5),
    );
  };
  const alongX = spread(
    widthM,
    isLongAlongX ? LED_SPACING_M : LED_ROW_SPACING_M,
  );
  const alongZ = spread(
    lengthM,
    isLongAlongX ? LED_ROW_SPACING_M : LED_SPACING_M,
  );
  const panels = alongX.flatMap((x) =>
    alongZ.map((z) => ({
      center: new THREE.Vector3(x, ceilingM - 0.015, z),
      size: new THREE.Vector3(LED_PANEL_M, 0.02, LED_PANEL_M),
    })),
  );
  root.add(instancedBars(panels, own(glowMaterial({ color: "#ffffff" })), own));
}

/** Barras iguais num só desenho: cada entrada é o centro, o tamanho e (opcional) o giro em z. */
function instancedBars(
  bars: { center: THREE.Vector3; size: THREE.Vector3; tilt?: number }[],
  material: THREE.Material,
  own: Own,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    own(new THREE.BoxGeometry(1, 1, 1)),
    material,
    bars.length,
  );
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  bars.forEach((bar, index) => {
    rotation.setFromAxisAngle(zAxis, bar.tilt ?? 0);
    matrix.compose(bar.center, rotation, bar.size);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/**
 * Teto de galpão, como num supermercado de verdade: telha metálica, treliças atravessando a largura, terças ao longo
 * do comprimento e luminárias em faixa. Substitui o teto liso.
 */
export function buildIndustrialCeiling(
  root: THREE.Group,
  size: { widthM: number; lengthM: number; ceilingM: number },
  own: Own,
) {
  const { widthM, lengthM, ceilingM } = size;
  const deckTexture = own(corrugatedTexture());
  deckTexture.repeat.set(widthM / 0.25, 1);
  const deck = new THREE.Mesh(
    own(new THREE.PlaneGeometry(widthM, lengthM)),
    own(
      litMaterial({
        map: deckTexture,
        roughness: 0.6,
        metalness: 0.3,
        side: THREE.BackSide,
      }),
    ),
  );
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(widthM / 2, ceilingM, lengthM / 2);
  root.add(deck);

  const steel = own(
    litMaterial({ color: "#9aa3ae", roughness: 0.45, metalness: 0.6 }),
  );
  const bars: { center: THREE.Vector3; size: THREE.Vector3; tilt?: number }[] =
    [];
  const topY = ceilingM - CHORD_SIZE_M;
  const bottomY = ceilingM - TRUSS_DEPTH_M;
  for (let z = TRUSS_SPACING_M / 2; z < lengthM; z += TRUSS_SPACING_M) {
    // Banzo de cima e de baixo, na largura toda.
    for (const y of [topY, bottomY])
      bars.push({
        center: new THREE.Vector3(widthM / 2, y, z),
        size: new THREE.Vector3(widthM, CHORD_SIZE_M, CHORD_SIZE_M),
      });
    // Diagonais em zigue-zague entre os banzos.
    const webs = Math.max(1, Math.floor(widthM / WEB_SPACING_M));
    const step = widthM / webs;
    const height = topY - bottomY;
    const length = Math.hypot(step, height);
    const angle = Math.atan2(height, step);
    for (let web = 0; web < webs; web++)
      bars.push({
        center: new THREE.Vector3(step * (web + 0.5), (topY + bottomY) / 2, z),
        size: new THREE.Vector3(length, 0.03, 0.03),
        tilt: web % 2 === 0 ? angle : -angle,
      });
  }
  for (let x = PURLIN_SPACING_M / 2; x < widthM; x += PURLIN_SPACING_M)
    bars.push({
      center: new THREE.Vector3(x, topY - 0.05, lengthM / 2),
      size: new THREE.Vector3(0.05, 0.1, lengthM),
    });
  root.add(instancedBars(bars, steel, own));

  // Luminárias em faixa (brilho próprio) com a calha escura em cima, penduradas por dois cabos.
  const lights: { center: THREE.Vector3; size: THREE.Vector3 }[] = [];
  const housings: { center: THREE.Vector3; size: THREE.Vector3 }[] = [];
  const lightY = ceilingM - LIGHT_DROP_M;
  for (let x = LIGHT_ROW_SPACING_M / 2; x < widthM; x += LIGHT_ROW_SPACING_M)
    for (
      let z = LIGHT_GAP_M;
      z + LIGHT_LENGTH_M < lengthM;
      z += LIGHT_LENGTH_M + LIGHT_GAP_M
    ) {
      const centerZ = z + LIGHT_LENGTH_M / 2;
      lights.push({
        center: new THREE.Vector3(x, lightY, centerZ),
        size: new THREE.Vector3(0.12, 0.02, LIGHT_LENGTH_M),
      });
      housings.push({
        center: new THREE.Vector3(x, lightY + 0.04, centerZ),
        size: new THREE.Vector3(0.18, 0.06, LIGHT_LENGTH_M + 0.04),
      });
      for (const end of [-1, 1])
        housings.push({
          center: new THREE.Vector3(
            x,
            (lightY + ceilingM) / 2,
            centerZ + end * (LIGHT_LENGTH_M / 2 - 0.2),
          ),
          size: new THREE.Vector3(0.01, ceilingM - lightY, 0.01),
        });
    }
  root.add(
    instancedBars(lights, own(glowMaterial({ color: "#ffffff" })), own),
    instancedBars(
      housings,
      own(litMaterial({ color: "#4b5563", roughness: 0.5 })),
      own,
    ),
  );
}

/** Escreve as linhas centradas, na maior letra que cabe na largura e na altura dadas. */
function fillLines(
  context: CanvasRenderingContext2D,
  lines: readonly string[],
  box: { centerX: number; centerY: number; width: number; height: number },
  maxSize: number,
) {
  const sizeFor = (size: number) => {
    context.font = `bold ${size}px system-ui, sans-serif`;
    return Math.max(...lines.map((line) => context.measureText(line).width));
  };
  let size = Math.min(maxSize, box.height / (lines.length * 1.15));
  size = Math.min(size, (size * box.width) / sizeFor(size));
  context.font = `bold ${size}px system-ui, sans-serif`;
  const step = size * 1.15;
  lines.forEach((line, index) => {
    context.fillText(
      line,
      box.centerX,
      box.centerY + (index - (lines.length - 1) / 2) * step,
    );
  });
}

/** Placa de corredor (m): largura, cabeçalho "CORREDOR" e cada faixa de categoria. */
const AISLE_SIGN_WIDTH_M = 1.1;
const AISLE_HEADER_M = 0.26;
const AISLE_STRIP_M = 0.2;
const AISLE_BOARD_COLOR = "#1f2430";
const AISLE_SIGN_PX_PER_M = 440;
/** Base da placa: acima da cabeça e acima do móvel. */
const AISLE_SIGN_MIN_BOTTOM_M = 2.55;

/**
 * Placa de corredor: tábua escura com "CORREDOR" e o número numa bolinha, e uma faixa na cor da loja por categoria.
 * Sem número no nome do móvel, o cabeçalho é o próprio nome.
 */
function aisleSignTexture(
  number: string | null,
  name: string,
  sections: readonly string[],
  color: string,
): THREE.CanvasTexture {
  const scale = AISLE_SIGN_PX_PER_M;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(AISLE_SIGN_WIDTH_M * scale);
  canvas.height = Math.round(
    (AISLE_HEADER_M + sections.length * AISLE_STRIP_M) * scale,
  );
  const context = canvas.getContext("2d");
  if (!context) return canvasTexture(canvas);
  const { width } = canvas;
  const header = AISLE_HEADER_M * scale;
  const strip = AISLE_STRIP_M * scale;
  context.fillStyle = AISLE_BOARD_COLOR;
  context.fillRect(0, 0, width, canvas.height);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#ffffff";
  if (number) {
    const radius = header * 0.36;
    const badgeX = width - width * 0.08 - radius;
    fillLines(
      context,
      ["CORREDOR"],
      {
        centerX: (badgeX - radius) / 2 + width * 0.02,
        centerY: header / 2,
        width: badgeX - radius - width * 0.14,
        height: header * 0.5,
      },
      header * 0.42,
    );
    context.beginPath();
    context.arc(badgeX, header / 2, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = color;
    context.beginPath();
    context.arc(badgeX, header / 2, radius * 0.84, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#ffffff";
    fillLines(
      context,
      [number],
      {
        centerX: badgeX,
        centerY: header / 2 + radius * 0.06,
        width: radius * 1.15,
        height: radius * 1.3,
      },
      radius * 1.1,
    );
  } else
    fillLines(
      context,
      [name.toUpperCase()],
      {
        centerX: width / 2,
        centerY: header / 2,
        width: width * 0.86,
        height: header * 0.5,
      },
      header * 0.42,
    );
  sections.forEach((section, index) => {
    const top = header + index * strip;
    context.fillStyle = color;
    context.fillRect(
      width * 0.05,
      top + strip * 0.06,
      width * 0.9,
      strip * 0.84,
    );
    context.fillStyle = "#ffffff";
    fillLines(
      context,
      [section],
      {
        centerX: width / 2,
        centerY: top + strip * 0.5,
        width: width * 0.82,
        height: strip * 0.62,
      },
      strip * 0.56,
    );
  });
  const texture = canvasTexture(canvas, false);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Placa de corredor pendurada no teto por dois cabos, nas duas pontas de cada gôndola e legível dos dois lados, como
 * no supermercado: "CORREDOR" com o número do móvel e as categorias dele, para o cliente achar cada item. Ponta de
 * gôndola não ganha placa (a da gôndola já cobre), nem móvel sem número e sem categoria.
 */
export function buildAisleSigns(
  root: THREE.Group,
  fixtures: readonly LojaFixture[],
  color: string,
  ceilingM: number,
  own: Own,
) {
  const boardMaterial = own(
    litMaterial({ color: AISLE_BOARD_COLOR, roughness: 0.6 }),
  );
  const cableMaterial = own(
    litMaterial({ color: "#9ca3af", metalness: 0.5, roughness: 0.4 }),
  );
  const cable = own(new THREE.CylinderGeometry(0.006, 0.006, 1, 5));
  fixtures
    .filter(
      (fixture) =>
        fixture.kind === "GONDOLA" && fixture.model?.key !== "ponta-gondola",
    )
    .forEach((fixture) => {
      // O número que o usuário deu no mapa ("Gôndola 02" → 02): contar na ordem misturaria as gôndolas de parede.
      const digits = fixture.name.match(/\d+/)?.[0];
      const number = digits ? digits.padStart(2, "0") : null;
      const sections = fixture.sections ?? [];
      if (!number && !sections.length) return;
      const boardHeight = AISLE_HEADER_M + sections.length * AISLE_STRIP_M;
      const face = own(
        new THREE.PlaneGeometry(AISLE_SIGN_WIDTH_M, boardHeight),
      );
      const board = own(
        new THREE.BoxGeometry(
          AISLE_SIGN_WIDTH_M + 0.04,
          boardHeight + 0.04,
          0.03,
        ),
      );
      const material = own(
        new THREE.MeshBasicMaterial({
          map: own(aisleSignTexture(number, fixture.name, sections, color)),
        }),
      );
      const { rect } = fixture;
      const isAlongX = rect.width >= rect.height;
      const halfLength = Math.max(rect.width, rect.height) / 2;
      const bottom = Math.min(
        Math.max(AISLE_SIGN_MIN_BOTTOM_M, (fixture.heightM ?? 2) + 0.3),
        ceilingM - boardHeight - 0.25,
      );
      const centerY = bottom + boardHeight / 2;
      const group = new THREE.Group();
      group.position.set(rect.x + rect.width / 2, 0, rect.y + rect.height / 2);
      group.rotation.y = -(rect.rotation * Math.PI) / 180;
      root.add(group);
      for (const end of [-1, 1]) {
        const outward = new THREE.Vector3(
          isAlongX ? end : 0,
          0,
          isAlongX ? 0 : end,
        );
        const holder = new THREE.Group();
        holder.position.copy(outward).multiplyScalar(halfLength - 0.05);
        // Plano olha para +z: gira para olhar para fora da ponta.
        holder.rotation.y = Math.atan2(outward.x, outward.z);
        group.add(holder);
        const plate = new THREE.Mesh(board, boardMaterial);
        plate.position.set(0, centerY, 0);
        holder.add(plate);
        for (const side of [1, -1]) {
          const front = new THREE.Mesh(face, material);
          front.position.set(0, centerY, side * 0.017);
          if (side < 0) front.rotation.y = Math.PI;
          holder.add(front);
        }
        // Dois cabos da placa até o teto.
        const cableLength = ceilingM - (centerY + boardHeight / 2);
        for (const side of [-1, 1]) {
          const line = new THREE.Mesh(cable, cableMaterial);
          line.scale.y = cableLength;
          line.position.set(
            side * AISLE_SIGN_WIDTH_M * 0.38,
            ceilingM - cableLength / 2,
            0,
          );
          holder.add(line);
        }
      }
    });
}

/** Carrinho de supermercado do 3D Warehouse (Cengiz Durmaz), convertido em GLB: frente em +x, alça em -x. */
export const CART_MODEL_FILE = "carrinho.glb";

/**
 * Marca da loja na grade da frente do carrinho, do lado de dentro, virada para quem empurra: é o que aparece embaixo da
 * tela na visão dos olhos. Logo do catálogo quando há; senão, o nome. Devolve o que precisa ser descartado depois.
 */
export function addCartBrand(
  cart: THREE.Group,
  brand: { name: string; color: string; logoUrl: string | null },
): { dispose(): void }[] {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 196;
  const texture = canvasTexture(canvas, false);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (logo: HTMLImageElement | null) => {
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = brand.color;
    context.beginPath();
    context.roundRect(0, 0, 512, 196, 24);
    context.fill();
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    if (logo) {
      // A logo inteira (símbolo, nome e fundo dela), centrada na placa sem cortar.
      const scale = Math.min(496 / logo.width, 180 / logo.height);
      const width = logo.width * scale;
      const height = logo.height * scale;
      context.save();
      context.clip();
      context.drawImage(
        logo,
        (512 - width) / 2,
        (196 - height) / 2,
        width,
        height,
      );
      context.restore();
    } else {
      context.font = "bold 68px system-ui, sans-serif";
      context.fillText(brand.name, 256, 98, 480);
    }
    texture.needsUpdate = true;
  };
  draw(null);
  if (brand.logoUrl) {
    const logo = new Image();
    logo.crossOrigin = "anonymous";
    logo.onload = () => draw(logo);
    logo.src = brand.logoUrl;
  }
  // Cabe dentro da grade da frente, com folga dos lados.
  const geometry = new THREE.PlaneGeometry(0.32, 0.122);
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const sign = new THREE.Mesh(geometry, material);
  // Grade da frente do carrinho (z +0,55 depois de girar o modelo), por dentro, olhando para quem empurra (-z).
  sign.position.set(0, 0.84, 0.5);
  sign.rotation.y = Math.PI;
  cart.add(sign);
  return [texture, geometry, material];
}
