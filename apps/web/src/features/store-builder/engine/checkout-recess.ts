// Vão das pernas do operador nos modelos de caixa (catálogo de móveis): o gabinete some ali e painéis fecham o fundo
// e as pontas, como num caixa de verdade. Usado pela Loja 3D e pelo editor da loja, para os dois mostrarem o mesmo
// móvel. O recorte é por planos (nada muda no arquivo do modelo).
import * as THREE from "three";
import type { CheckoutLayout } from "../domain/catalogo-moveis";

export type CheckoutRecess = NonNullable<CheckoutLayout["recess"]>;

type Own = <T extends { dispose(): void }>(item: T) => T;

/** Planos do recorte nas coordenadas do modelo; os do mundo são recalculados quando o móvel anda ou gira. */
interface RecessClip {
  local: THREE.Plane[];
  world: THREE.Plane[];
}

/** O vão do modelo na medida do móvel desenhado (o modelo é esticado para a pegada). */
export function scaleRecess(
  recess: CheckoutRecess,
  scaleX: number,
  scaleZ: number,
): CheckoutRecess {
  return {
    ...recess,
    fromX: recess.fromX * scaleX,
    toX: recess.toX * scaleX,
    fromZ: recess.fromZ * scaleZ,
    toZ: recess.toZ * scaleZ,
  };
}

/**
 * Some com o que estiver na caixa do vão (abaixo de `belowY`). Só o fragmento do lado negativo de todos os planos
 * some (clipIntersection). Precisa de `renderer.localClippingEnabled`.
 */
export function openOperatorRecess(
  object: THREE.Object3D,
  recess: CheckoutRecess,
  own: Own = (item) => item,
) {
  const local = [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -recess.toX),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), recess.fromX),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -recess.toZ),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), recess.fromZ),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -recess.belowY),
  ];
  const clip: RecessClip = {
    local,
    world: local.map((plane) => plane.clone()),
  };
  object.userData.recessClip = clip;
  updateRecessPlanes(object);
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const clipped = (material: THREE.Material) => {
      const copy = own(material.clone());
      copy.clippingPlanes = clip.world;
      copy.clipIntersection = true;
      return copy;
    };
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(clipped)
      : clipped(mesh.material);
  });
}

/** Leva o recorte para onde o móvel está agora (o editor move e gira os móveis). */
export function updateRecessPlanes(object: THREE.Object3D) {
  const clip = object.userData.recessClip as RecessClip | undefined;
  if (!clip) return;
  object.updateWorldMatrix(true, false);
  clip.local.forEach((plane, index) => {
    clip.world[index].copy(plane).applyMatrix4(object.matrixWorld);
  });
}

/**
 * Painéis que fecham o vão: o fundo (lado do cliente) e as pontas que caem no meio do balcão. Nas coordenadas do
 * móvel, com o comprimento em x.
 */
export function addRecessPanels(
  parent: THREE.Object3D,
  recess: CheckoutRecess,
  customerSide: number,
  halfLength: number,
  material: THREE.Material,
  own: Own = (item) => item,
) {
  const panel = (width: number, depth: number, x: number, z: number) => {
    const mesh = new THREE.Mesh(
      own(new THREE.BoxGeometry(width, recess.belowY, depth)),
      material,
    );
    mesh.position.set(x, recess.belowY / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  };
  const customerFaceZ = customerSide > 0 ? recess.toZ : recess.fromZ;
  panel(
    recess.toX - recess.fromX,
    0.02,
    (recess.fromX + recess.toX) / 2,
    customerFaceZ,
  );
  for (const endX of [recess.fromX, recess.toX])
    if (Math.abs(endX) < halfLength - 0.05)
      panel(
        0.02,
        recess.toZ - recess.fromZ,
        endX,
        (recess.fromZ + recess.toZ) / 2,
      );
}
