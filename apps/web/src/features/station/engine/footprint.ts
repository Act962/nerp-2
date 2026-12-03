// Chão ocupado por um objeto 3D girado (posto, veículo), em retângulos alinhados aos eixos: é o formato de obstáculo que
// o caminho e a colisão entendem. Um retângulo só, girado a 45°, tomaria o dobro do chão; por isso vira uma fila de
// quadrados ao longo do lado maior.
import * as THREE from "three";
import type { Obstacle } from "../layout/station-layout";

/** Tamanho no sistema do próprio objeto (sem o giro dele), centro no mundo e giro. */
export interface Footprint {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  yaw: number;
}

const inverseWorld = new THREE.Matrix4();
const relative = new THREE.Matrix4();
const meshBox = new THREE.Box3();
const worldScale = new THREE.Vector3();
const worldQuaternion = new THREE.Quaternion();
const worldEuler = new THREE.Euler();

export function measureFootprint(object: THREE.Object3D): Footprint | null {
  object.updateWorldMatrix(true, true);
  inverseWorld.copy(object.matrixWorld).invert();
  const box = new THREE.Box3();
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.visible) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    meshBox.copy(child.geometry.boundingBox!).applyMatrix4(relative.multiplyMatrices(inverseWorld, child.matrixWorld));
    box.union(meshBox);
  });
  if (box.isEmpty()) return null;
  object.matrixWorld.decompose(new THREE.Vector3(), worldQuaternion, worldScale);
  const center = box.getCenter(new THREE.Vector3()).applyMatrix4(object.matrixWorld);
  const size = box.getSize(new THREE.Vector3());
  return { x: center.x, z: center.z, halfX: (size.x * worldScale.x) / 2, halfZ: (size.z * worldScale.z) / 2, yaw: worldEuler.setFromQuaternion(worldQuaternion, "YXZ").y };
}

/** `shrink`: folga tirada de cada lado, para encostar sem parecer que bateu no ar. */
export function footprintObstacles(footprint: Footprint, shrink = 0.1): Obstacle[] {
  const halfX = Math.max(footprint.halfX - shrink, 0.05);
  const halfZ = Math.max(footprint.halfZ - shrink, 0.05);
  const cos = Math.cos(footprint.yaw);
  const sin = Math.sin(footprint.yaw);
  // Alinhado (0°, 90°, 180°): um retângulo exato.
  if (Math.abs(sin) < 0.05 || Math.abs(cos) < 0.05) {
    const isTurned = Math.abs(sin) > Math.abs(cos);
    return [{ x: footprint.x, z: footprint.z, halfWidth: isTurned ? halfZ : halfX, halfDepth: isTurned ? halfX : halfZ }];
  }
  const isLongX = halfX >= halfZ;
  const halfShort = Math.min(halfX, halfZ);
  const halfLong = Math.max(halfX, halfZ);
  const count = Math.max(1, Math.ceil(halfLong / halfShort));
  // Eixo do lado maior no mundo (o objeto gira em Y).
  const axisX = isLongX ? cos : sin;
  const axisZ = isLongX ? -sin : cos;
  const obstacles: Obstacle[] = [];
  for (let index = 0; index < count; index++) {
    const along = count === 1 ? 0 : -halfLong + halfShort + ((2 * (halfLong - halfShort)) / (count - 1)) * index;
    obstacles.push({ x: footprint.x + axisX * along, z: footprint.z + axisZ * along, halfWidth: halfShort, halfDepth: halfShort });
  }
  return obstacles;
}

export function obstaclesOverlap(first: readonly Obstacle[], second: readonly Obstacle[]): boolean {
  return first.some((box) => second.some((other) => Math.abs(box.x - other.x) < box.halfWidth + other.halfWidth && Math.abs(box.z - other.z) < box.halfDepth + other.halfDepth));
}
