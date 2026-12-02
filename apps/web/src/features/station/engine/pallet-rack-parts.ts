// Peças do porta-palete no formato real (pedido de 06/11/2026, foto de referência): montante em perfil "C" com a fileira
// de furos de encaixe a cada 5 cm, longarina com degrau em cima (onde o palete apoia) e chapa de encaixe nas pontas.
// Geometrias de tamanho 1 no comprimento: a instância estica para a altura do montante ou o vão da longarina.
import * as THREE from "three";

/** Montante: 9 cm de frente e 7 cm de lado, chapa de 2 mm, com dobra (aba) de 1,5 cm virada para dentro do quadro. */
export const UPRIGHT_FACE_M = 0.09;
export const UPRIGHT_SIDE_M = 0.07;
const UPRIGHT_SHEET_M = 0.002;
const UPRIGHT_LIP_M = 0.015;
/** Passo dos furos do montante (padrão de mercado: 50 mm). */
export const UPRIGHT_SLOT_PITCH_M = 0.05;

/** Longarina: 12 cm de altura e 5 cm de largura, com degrau de 2 × 2 cm na quina de cima, do lado de dentro. */
export const STEP_BEAM_HEIGHT_M = 0.12;
export const STEP_BEAM_DEPTH_M = 0.05;
const STEP_BEAM_STEP_M = 0.02;

/** Chapa de encaixe (conector soldado na ponta da longarina): mais alta que a longarina, com os ganchos nos furos. */
export const CONNECTOR_WIDTH_M = 0.05;
export const CONNECTOR_THICKNESS_M = 0.005;
export const CONNECTOR_EXTRA_HEIGHT_M = 0.05;

/**
 * Perfil "C" do montante, em pé (altura 1, de y = 0 a 1). A frente fica em +z e a abertura com as abas em -z: o
 * montante da frente do quadro abre para o de trás e vice-versa (gire 180° o de trás).
 */
export function createUprightGeometry(): THREE.BufferGeometry {
  const halfFace = UPRIGHT_FACE_M / 2;
  const halfSide = UPRIGHT_SIDE_M / 2;
  const sheet = UPRIGHT_SHEET_M;
  // O desenho é no plano XY; depois de girado, y do desenho vira -z. Frente (z = +halfSide) = y = -halfSide no desenho.
  const shape = new THREE.Shape();
  shape.moveTo(-halfFace, -halfSide);
  shape.lineTo(halfFace, -halfSide);
  shape.lineTo(halfFace, halfSide);
  shape.lineTo(halfFace - UPRIGHT_LIP_M, halfSide);
  shape.lineTo(halfFace - UPRIGHT_LIP_M, halfSide - sheet);
  shape.lineTo(halfFace - sheet, halfSide - sheet);
  shape.lineTo(halfFace - sheet, -halfSide + sheet);
  shape.lineTo(-halfFace + sheet, -halfSide + sheet);
  shape.lineTo(-halfFace + sheet, halfSide - sheet);
  shape.lineTo(-halfFace + UPRIGHT_LIP_M, halfSide - sheet);
  shape.lineTo(-halfFace + UPRIGHT_LIP_M, halfSide);
  shape.lineTo(-halfFace, halfSide);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/**
 * Longarina com degrau, deitada ao longo de x (comprimento 1, centrada). A frente fica em +z e o degrau na quina de
 * cima do lado de dentro (-z), como a longarina da frente do porta-palete; a de trás gira 180°.
 */
export function createStepBeamGeometry(): THREE.BufferGeometry {
  const halfDepth = STEP_BEAM_DEPTH_M / 2;
  const halfHeight = STEP_BEAM_HEIGHT_M / 2;
  // Desenho no plano XY com x = -z da longarina (depois do giro) e y = altura.
  const shape = new THREE.Shape();
  shape.moveTo(-halfDepth, -halfHeight);
  shape.lineTo(halfDepth, -halfHeight);
  shape.lineTo(halfDepth, halfHeight - STEP_BEAM_STEP_M);
  shape.lineTo(halfDepth - STEP_BEAM_STEP_M, halfHeight - STEP_BEAM_STEP_M);
  shape.lineTo(halfDepth - STEP_BEAM_STEP_M, halfHeight);
  shape.lineTo(-halfDepth, halfHeight);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
  geometry.translate(0, 0, -0.5);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

/**
 * Textura da chapa do montante: aço galvanizado com um furo oblongo por passo. Repita em `y` pela altura do montante
 * (`repeat.y = altura / passo`) para os furos ficarem sempre a cada 5 cm, em montante de qualquer altura.
 */
export function createUprightTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#9aa1a8";
  context.fillRect(0, 0, 64, 64);
  // Brilho leve da chapa nas bordas da face.
  const sheen = context.createLinearGradient(0, 0, 64, 0);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.10)");
  context.fillStyle = sheen;
  context.fillRect(0, 0, 64, 64);
  // Furo oblongo (gota alongada) no meio da face, onde o gancho da longarina entra.
  context.fillStyle = "#2b2f33";
  const slotWidth = 12;
  const slotHeight = 30;
  context.beginPath();
  context.roundRect(32 - slotWidth / 2, 32 - slotHeight / 2, slotWidth, slotHeight, slotWidth / 2);
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // As faces do perfil têm u em metros (largura 9 cm na frente, 7 cm no lado): um furo centrado em cada face.
  texture.repeat.set(1 / UPRIGHT_FACE_M, 1);
  texture.offset.set(0.5, 0);
  texture.anisotropy = 4;
  return texture;
}
