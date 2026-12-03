// Sinalização do endereçamento no galpão, como num CD real: placa da rua presa na cabeceira do porta-palete (na própria
// estrutura, na altura dos olhos de quem passa de empilhadeira), placa do prédio no alto de cada
// porta-palete (dos dois lados) e o número do nível no montante. Só desenho: os números vêm do endereço do NERP.
import * as THREE from "three";

const STREET_SIGN = { width: 1.6, height: 0.7, fill: "#1d4ed8", text: "#ffffff" };
const BUILDING_SIGN = { width: 0.7, height: 0.5, fill: "#16a34a", text: "#ffffff" };
const LEVEL_SIGN = { width: 0.22, height: 0.22, fill: "#ffffff", text: "#111827" };
const PICKING_TAG_HEIGHT_M = 0.13;
const PICKING_TAG_FILL = "#1d4ed8";
const SIGN_LIFT_M = 0.45;
/** Placa da rua presa no quadro da ponta, nesta altura (ou mais baixa, se o porta-palete for baixo). */
const STREET_SIGN_Y_M = 2.4;
/** Placa da rua cabe na profundidade do quadro da ponta: um pouco mais larga, nunca menor que isto. */
const STREET_SIGN_MIN_WIDTH_M = 0.9;
const POLE_SIZE_M = 0.08;

type SignStyle = typeof STREET_SIGN;

export class WarehouseSigns {
  readonly group = new THREE.Group();
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly poleGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly poleMaterial = new THREE.MeshStandardMaterial({ color: "#6b7280", metalness: 0.4, roughness: 0.5 });
  private readonly materials = new Map<string, THREE.MeshBasicMaterial>();
  /** Pontas de cada rua (no sistema da raiz do galpão), para a placa da cabeceira. */
  private readonly streetEnds = new Map<string, { label: string; points: THREE.Vector3[]; axis: THREE.Vector3; top: number; depth: number }>();

  /** Placa do prédio no alto do porta-palete, na frente e atrás, e o número de cada nível no montante da esquerda. */
  addRack(rack: { streetId: string; streetCode: string; building: number; width: number; depth: number; height: number; levelYs: number[]; leftUprightX: number; firstLevel: number }, frame: THREE.Matrix4) {
    const faceZ = rack.depth / 2 + 0.01;
    const signY = rack.height + SIGN_LIFT_M;
    const buildingText = String(rack.building).padStart(2, "0");
    [1, -1].forEach((side) => {
      this.addSign(buildingText, BUILDING_SIGN, new THREE.Vector3(0, signY, side * faceZ), new THREE.Vector3(0, 0, side), frame);
      // Haste curta prendendo a placa no topo do porta-palete.
      this.addPole(new THREE.Vector3(0, rack.height + SIGN_LIFT_M / 2 - BUILDING_SIGN.height / 4, side * (faceZ - 0.02)), SIGN_LIFT_M, frame);
    });
    rack.levelYs.forEach((levelY, levelIndex) => {
      this.addSign(String(levelIndex + rack.firstLevel), LEVEL_SIGN, new THREE.Vector3(rack.leftUprightX + 0.14, levelY + 0.2, faceZ), new THREE.Vector3(0, 0, 1), frame);
    });
    const axis = new THREE.Vector3(1, 0, 0).transformDirection(frame).setY(0).normalize();
    const ends = [new THREE.Vector3(-rack.width / 2, 0, 0), new THREE.Vector3(rack.width / 2, 0, 0)].map((point) => point.applyMatrix4(frame));
    const street = this.streetEnds.get(rack.streetId) ?? { label: `RUA ${rack.streetCode}`, points: [], axis, top: 0, depth: 0 };
    street.points.push(...ends);
    street.top = Math.max(street.top, rack.height);
    street.depth = Math.max(street.depth, rack.depth);
    this.streetEnds.set(rack.streetId, street);
  }

  /** Faixa azul do picking (spec 0139): o produto fixo do endereço, logo acima da longarina. */
  addPickingTag(productName: string, width: number, position: THREE.Vector3, frame: THREE.Matrix4) {
    const text = productName.length > 22 ? `${productName.slice(0, 21)}…` : productName;
    this.addSign(text, { width, height: PICKING_TAG_HEIGHT_M, fill: PICKING_TAG_FILL, text: "#ffffff" }, position, new THREE.Vector3(0, 0, 1), frame);
  }

  /** Placa da rua nas duas cabeceiras da fileira, presa no quadro da ponta e virada para quem chega pelo corredor. */
  finish() {
    this.streetEnds.forEach((street) => {
      const along = street.points.map((point) => point.dot(street.axis));
      const first = street.points[along.indexOf(Math.min(...along))];
      const last = street.points[along.indexOf(Math.max(...along))];
      const width = Math.max(STREET_SIGN_MIN_WIDTH_M, street.depth * 1.05);
      const style = { ...STREET_SIGN, width, height: (width * STREET_SIGN.height) / STREET_SIGN.width };
      const signY = Math.min(STREET_SIGN_Y_M, street.top - style.height);
      [
        { point: first, facing: street.axis.clone().negate() },
        { point: last, facing: street.axis.clone() },
      ].forEach(({ point, facing }) => {
        // Rente ao montante da ponta, por fora: parece parafusada na estrutura.
        this.addSign(street.label, style, point.clone().addScaledVector(facing, 0.06).setY(signY), facing, null);
      });
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    this.materials.forEach((material) => {
      material.map?.dispose();
      material.dispose();
    });
    this.materials.clear();
    this.plane.dispose();
    this.poleGeometry.dispose();
    this.poleMaterial.dispose();
    this.streetEnds.clear();
  }

  private addSign(text: string, style: SignStyle, position: THREE.Vector3, facing: THREE.Vector3, frame: THREE.Matrix4 | null) {
    const mesh = new THREE.Mesh(this.plane, this.materialOf(text, style));
    mesh.scale.set(style.width, style.height, 1);
    const worldPosition = frame ? position.clone().applyMatrix4(frame) : position;
    const worldFacing = frame ? facing.clone().transformDirection(frame) : facing;
    mesh.position.copy(worldPosition);
    mesh.rotation.y = Math.atan2(worldFacing.x, worldFacing.z);
    this.group.add(mesh);
  }

  private addPole(center: THREE.Vector3, height: number, frame: THREE.Matrix4 | null) {
    const pole = new THREE.Mesh(this.poleGeometry, this.poleMaterial);
    pole.scale.set(POLE_SIZE_M, height, POLE_SIZE_M);
    pole.position.copy(frame ? center.clone().applyMatrix4(frame) : center);
    pole.castShadow = true;
    this.group.add(pole);
  }

  private materialOf(text: string, style: SignStyle) {
    const key = `${style.fill}|${style.width.toFixed(2)}|${text}`;
    const cached = this.materials.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = Math.round((256 * style.height) / style.width);
    const context = canvas.getContext("2d")!;
    context.fillStyle = style.fill;
    context.beginPath();
    context.roundRect(0, 0, canvas.width, canvas.height, 18);
    context.fill();
    context.fillStyle = style.text;
    context.font = `bold ${Math.round(Math.min(canvas.height * 0.62, 64))}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, canvas.width / 2, canvas.height / 2 + 4, canvas.width - 20);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    this.materials.set(key, material);
    return material;
  }
}
