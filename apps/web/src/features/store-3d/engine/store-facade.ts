// Fachada da loja, do lado de fora da parede da entrada: parede pintada na cor da marca, marquise, painel de telha
// metálica branca com moldura e o letreiro com o nome da loja. As medidas seguem uma fachada comercial comum
// (marquise a 3,90 m, com 0,60 m de testeira e 3,00 m de avanço; painel de 4,05 m). Usada pela Loja 3D e pelo editor.
import * as THREE from "three";

export interface FacadeSpec {
  /** Comprimento da parede da entrada (m) e onde fica o meio do portão nela. */
  wallLengthM: number;
  doorCenterM: number;
  doorWidthM: number;
  /** Pé-direito da loja: a marquise desce em loja baixa. */
  ceilingM: number;
  name: string;
  /** Cor principal da marca (letreiro), a da fachada (marquise, moldura, parede) e a de detalhe (ícone). */
  mainColor: string;
  accentColor: string;
  detailColor: string;
}

const MARQUISE_BOTTOM_M = 3.9;
const MARQUISE_THICKNESS_M = 0.6;
const MARQUISE_REACH_M = 3;
const PANEL_HEIGHT_M = 4.05;
const FRAME_M = 0.1;
/** A parede da loja tem 0,25 m, centrada na linha da planta: a fachada começa logo depois da face de fora. */
const WALL_FACE_M = 0.13;
/** Letreiro: largura máxima e proporção (ícone + nome), como no detalhe de um letreiro de 7,35 × 1,40 m. */
const SIGN_MAX_WIDTH_M = 7.35;
const SIGN_ASPECT = 5.25;

function corrugatedTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 8;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 32, 0);
    gradient.addColorStop(0, "#d9dce0");
    gradient.addColorStop(0.5, "#fbfbfb");
    gradient.addColorStop(1, "#d9dce0");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Letreiro: sacolas e carrinho à esquerda, o nome à direita (a última palavra na cor da fachada). */
function signTexture(spec: FacadeSpec): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1344;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context) {
    const bag = (
      x: number,
      y: number,
      width: number,
      height: number,
      color: string,
    ) => {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(x + width * 0.08, y);
      context.lineTo(x + width * 0.92, y);
      context.lineTo(x + width, y + height);
      context.lineTo(x, y + height);
      context.closePath();
      context.fill();
      context.strokeStyle = color;
      context.lineWidth = 9;
      context.beginPath();
      context.arc(x + width / 2, y, width * 0.22, Math.PI, 0);
      context.stroke();
    };
    bag(24, 70, 130, 160, spec.mainColor);
    bag(150, 96, 104, 134, spec.accentColor);
    // Carrinho na cor de detalhe, na frente das sacolas.
    context.strokeStyle = spec.detailColor;
    context.fillStyle = "#ffffff";
    context.lineWidth = 10;
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(60, 120);
    context.lineTo(92, 120);
    context.lineTo(110, 196);
    context.lineTo(206, 196);
    context.lineTo(222, 134);
    context.lineTo(96, 134);
    context.fill();
    context.stroke();
    for (const wheelX of [124, 196]) {
      context.beginPath();
      context.arc(wheelX, 222, 11, 0, Math.PI * 2);
      context.fillStyle = spec.detailColor;
      context.fill();
    }
    const words = spec.name.trim().toUpperCase().split(/\s+/);
    const last = words.length > 1 ? words.pop() : undefined;
    const first = words.join(" ");
    context.font = "900 168px 'Arial Black', Arial, sans-serif";
    context.textBaseline = "middle";
    context.lineWidth = 6;
    context.strokeStyle = "rgba(15, 23, 42, 0.55)";
    const room = canvas.width - 300;
    const full = context.measureText(last ? `${first} ${last}` : first).width;
    const scale = Math.min(1, room / full);
    context.save();
    context.translate(286, 140);
    context.scale(scale, 1);
    context.fillStyle = spec.mainColor;
    context.fillText(first, 0, 0);
    context.strokeText(first, 0, 0);
    if (last) {
      const offset = context.measureText(`${first} `).width;
      context.fillStyle = spec.accentColor;
      context.fillText(last, offset, 0);
      context.strokeText(last, offset, 0);
    }
    context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const marquiseBottomOf = (ceilingM: number) =>
  Math.min(MARQUISE_BOTTOM_M, Math.max(2.6, ceilingM - 1.6));

/** Altura do topo da fachada (moldura de cima do painel): as paredes de fora da loja sobem até aqui. */
export const facadeTopOf = (ceilingM: number) =>
  marquiseBottomOf(ceilingM) + MARQUISE_THICKNESS_M + PANEL_HEIGHT_M + FRAME_M;

/**
 * A fachada num grupo: x ao longo da parede da entrada (0 a `wallLengthM`), y para cima, z para fora (a rua). Quem usa
 * posiciona e gira o grupo na parede certa e chama `disposeFacade` ao trocar.
 */
export function buildFacade(spec: FacadeSpec): THREE.Group {
  const group = new THREE.Group();
  group.name = "facade";
  const width = spec.wallLengthM + 0.3;
  const centerX = spec.wallLengthM / 2;
  const marquiseBottom = marquiseBottomOf(spec.ceilingM);
  const accent = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.6,
  });
  const box = (
    sizeX: number,
    sizeY: number,
    sizeZ: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(sizeX, sizeY, sizeZ),
      material,
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // Parede pintada dos dois lados do portão.
  const doorLeft = Math.max(0, spec.doorCenterM - spec.doorWidthM / 2);
  const doorRight = Math.min(
    spec.wallLengthM,
    spec.doorCenterM + spec.doorWidthM / 2,
  );
  if (doorLeft > 0.05)
    box(
      doorLeft + 0.15,
      marquiseBottom,
      0.06,
      (doorLeft - 0.15) / 2,
      marquiseBottom / 2,
      WALL_FACE_M + 0.03,
      accent,
    );
  if (spec.wallLengthM - doorRight > 0.05)
    box(
      spec.wallLengthM - doorRight + 0.15,
      marquiseBottom,
      0.06,
      (doorRight + spec.wallLengthM + 0.15) / 2,
      marquiseBottom / 2,
      WALL_FACE_M + 0.03,
      accent,
    );

  // Marquise.
  box(
    width,
    MARQUISE_THICKNESS_M,
    MARQUISE_REACH_M,
    centerX,
    marquiseBottom + MARQUISE_THICKNESS_M / 2,
    WALL_FACE_M + MARQUISE_REACH_M / 2,
    accent,
  );

  // Painel de telha metálica branca, com a moldura na cor da fachada.
  const panelBottom = marquiseBottom + MARQUISE_THICKNESS_M;
  const panelCenterY = panelBottom + PANEL_HEIGHT_M / 2;
  const ribs = corrugatedTexture();
  ribs.repeat.set(width / 0.25, 1);
  box(
    width,
    PANEL_HEIGHT_M,
    0.1,
    centerX,
    panelCenterY,
    WALL_FACE_M + 0.05,
    new THREE.MeshStandardMaterial({
      map: ribs,
      roughness: 0.5,
      metalness: 0.2,
    }),
  );
  const frameZ = WALL_FACE_M + 0.1;
  box(
    width,
    FRAME_M,
    0.14,
    centerX,
    panelBottom + PANEL_HEIGHT_M + FRAME_M / 2,
    frameZ,
    accent,
  );
  for (const side of [-1, 1])
    box(
      FRAME_M,
      PANEL_HEIGHT_M + FRAME_M,
      0.14,
      centerX + side * (width / 2 - FRAME_M / 2),
      panelCenterY + FRAME_M / 2,
      frameZ,
      accent,
    );

  // Letreiro.
  const signWidth = Math.min(SIGN_MAX_WIDTH_M, width * 0.87);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(signWidth, signWidth / SIGN_ASPECT),
    new THREE.MeshBasicMaterial({
      map: signTexture(spec),
      transparent: true,
      toneMapped: false,
    }),
  );
  sign.position.set(centerX, panelCenterY, WALL_FACE_M + 0.12);
  group.add(sign);
  return group;
}

export function disposeFacade(group: THREE.Object3D) {
  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
  });
}

type Side = "n" | "s" | "w" | "e";

/**
 * Põe a fachada na parede da planta mais perto da entrada. Planta em metros: x para a direita, z para baixo
 * (`lengthM`). Devolve o grupo já posicionado.
 */
export function placeFacade(
  plan: { widthM: number; lengthM: number },
  entrance: { x: number; z: number },
  spec: Omit<FacadeSpec, "wallLengthM" | "doorCenterM">,
): THREE.Group {
  const distances: Record<Side, number> = {
    n: entrance.z,
    s: plan.lengthM - entrance.z,
    w: entrance.x,
    e: plan.widthM - entrance.x,
  };
  const side = (Object.keys(distances) as Side[]).reduce((best, current) =>
    distances[current] < distances[best] ? current : best,
  );
  const isNorthSouth = side === "n" || side === "s";
  const wallLengthM = isNorthSouth ? plan.widthM : plan.lengthM;
  const doorCenterM =
    side === "s"
      ? entrance.x
      : side === "n"
        ? plan.widthM - entrance.x
        : side === "w"
          ? entrance.z
          : plan.lengthM - entrance.z;
  const group = buildFacade({ ...spec, wallLengthM, doorCenterM });
  // O z do grupo (para fora) vira: s → +z, n → -z, e → +x, w → -x.
  if (side === "s") group.position.set(0, 0, plan.lengthM);
  else if (side === "n") {
    group.position.set(plan.widthM, 0, 0);
    group.rotation.y = Math.PI;
  } else if (side === "e") {
    group.position.set(plan.widthM, 0, plan.lengthM);
    group.rotation.y = Math.PI / 2;
  } else {
    group.position.set(0, 0, 0);
    group.rotation.y = -Math.PI / 2;
  }
  return group;
}
