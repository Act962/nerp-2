// Marcadores de "ir até lá" do avatar (editor da loja e Loja 3D): o círculo verde no chão e a caixa verde do espaço de
// um produto na prateleira. Os dois são só visuais: o clique atravessa e acha o chão ou o móvel.
import * as THREE from "three";

const MARKER_COLOR = "#22c55e";

/** Círculo verde no chão: aonde o avatar vai ao clicar. */
export function createWalkMarker(): THREE.Group {
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.3, 40),
    new THREE.MeshBasicMaterial({
      color: MARKER_COLOR,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 40),
    new THREE.MeshBasicMaterial({
      color: MARKER_COLOR,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );
  for (const part of [ring, disc]) {
    part.rotation.x = -Math.PI / 2;
    part.renderOrder = 5;
    part.raycast = () => {};
    marker.add(part);
  }
  marker.position.y = 0.02;
  marker.visible = false;
  return marker;
}

/** Espaço de um produto: caixa verde translúcida com contorno (a escala dá a largura, a altura e o fundo). */
export function createSlotHighlight(): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const fill = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: MARKER_COLOR,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: MARKER_COLOR }),
  );
  for (const part of [fill, outline]) {
    part.raycast = () => {};
    part.renderOrder = 6;
    group.add(part);
  }
  group.visible = false;
  return group;
}

/** Pulsação leve dos marcadores (tempo em ms). */
export const markerPulse = (time: number, amount: number) =>
  1 + Math.sin(time * 0.006) * amount;
