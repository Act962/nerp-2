// O móvel real visto de cima, como imagem: o mapa da loja (2D) desenha cada gôndola, ilha, caixa ou geladeira com o
// modelo de verdade no lugar do retângulo, igual ao mapa da Loja 3D. Um renderizador só para todas as fotos, uma de
// cada vez, e a mesma foto para móveis iguais (mesmo modelo, medida, prateleiras e cores).
import * as THREE from "three";
import type { DraftPiece } from "../domain/rascunho";
import { buildPieceObject } from "./editor-models";

/** Resolução da foto: pontos por metro, com teto no lado maior (memória do celular). */
const PIXELS_PER_METER = 120;
const MAX_SIDE_PX = 1536;
/** Altura da câmera acima do chão: acima do móvel mais alto. */
const CAMERA_HEIGHT_M = 10;

export type TopViewPiece = Pick<
  DraftPiece,
  | "role"
  | "modelKey"
  | "lengthM"
  | "depthM"
  | "shelves"
  | "color"
  | "accent"
  | "endCaps"
>;

let renderer: THREE.WebGLRenderer | null = null;
let queue: Promise<unknown> = Promise.resolve();
const cache = new Map<string, Promise<string | null>>();

const keyOf = (piece: TopViewPiece) =>
  [
    piece.role,
    piece.modelKey,
    piece.lengthM.toFixed(2),
    piece.depthM.toFixed(2),
    piece.shelves,
    piece.color,
    piece.accent,
    piece.endCaps,
  ].join("|");

/**
 * A foto de cima do móvel (PNG com fundo transparente), com o comprimento na largura da imagem e a frente embaixo:
 * a mesma orientação do retângulo do mapa. `null` sem WebGL ou sem o arquivo do modelo.
 */
export function furnitureTopView(piece: TopViewPiece): Promise<string | null> {
  const key = keyOf(piece);
  const cached = cache.get(key);
  if (cached) return cached;
  const pending = queue.then(() => render(piece)).catch(() => null);
  queue = pending;
  cache.set(key, pending);
  return pending;
}

async function render(piece: TopViewPiece): Promise<string | null> {
  const object = await buildPieceObject({
    ...piece,
    id: null,
    draftId: "top-view",
    name: "",
    centerX: 0,
    centerY: 0,
    rotation: 0,
    heightM: null,
    groupId: null,
    frontCategoryId: null,
    backCategoryId: null,
    productCount: 0,
    slots: null,
    slotsEdited: false,
  });
  const scale = Math.min(
    PIXELS_PER_METER,
    MAX_SIDE_PX / Math.max(piece.lengthM, piece.depthM),
  );
  const width = Math.max(8, Math.round(piece.lengthM * scale));
  const height = Math.max(8, Math.round(piece.depthM * scale));
  const active = rendererOf();
  if (!active) return null;
  active.setSize(width, height, false);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a8f99", 2.2));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(2, CAMERA_HEIGHT_M, 3);
  scene.add(sun);
  scene.add(object);

  // De cima, com a frente do móvel (+z) para baixo da imagem e o comprimento (x) para a direita: a moldura é a pegada
  // exata do retângulo do mapa.
  const halfLength = piece.lengthM / 2;
  const halfDepth = piece.depthM / 2;
  const camera = new THREE.OrthographicCamera(
    -halfLength,
    halfLength,
    halfDepth,
    -halfDepth,
    0.1,
    CAMERA_HEIGHT_M * 2,
  );
  camera.position.set(0, CAMERA_HEIGHT_M, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);

  active.setClearColor(0x000000, 0);
  active.render(scene, camera);
  // Sem liberar materiais: o modelo reaproveita os do arquivo carregado, que o editor e a loja também usam.
  return active.domElement.toDataURL("image/png");
}

function rendererOf(): THREE.WebGLRenderer | null {
  if (renderer) return renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    return renderer;
  } catch {
    return null;
  }
}
