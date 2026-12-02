// Visão do avatar (spec 0141): em 1ª pessoa, câmera nos olhos de quem tem 1,80 m, olhando para onde o avatar está
// virado; em 3ª pessoa, a mesma direção, só que atrás e acima dele, com o corpo à vista.
import * as THREE from "three";

const EYE_HEIGHT_M = 1.65;
const FIELD_OF_VIEW_DEG = 70;
/** Olhar para cima e para baixo arrastando a vista, sem virar de ponta-cabeça. */
const MAX_PITCH = THREE.MathUtils.degToRad(60);
const LOOK_RADIANS_PER_PX = 0.004;
/** Como a câmera de trás fica em relação ao avatar: distância, altura (m) e inclinação (rad, negativo olha para baixo). */
export interface BehindPreset {
  distance: number;
  height: number;
  tilt: number;
}

/** Na 3ª pessoa a câmera já olha um pouco para baixo, para o avatar ficar no terço de baixo da tela. */
export const BEHIND_PRESETS = {
  /** O padrão da Loja 3D. */
  behind: { distance: 3.4, height: 2.7, tilt: THREE.MathUtils.degToRad(-14) },
  /** Por cima do ombro: perto do avatar, bom para ver a prateleira que ele olha. */
  close: { distance: 1.9, height: 1.9, tilt: THREE.MathUtils.degToRad(-8) },
  /** De cima: a loja em volta do avatar. */
  high: { distance: 6, height: 6.5, tilt: THREE.MathUtils.degToRad(-38) },
} satisfies Record<string, BehindPreset>;

export class FirstPersonView {
  readonly camera = new THREE.PerspectiveCamera(
    FIELD_OF_VIEW_DEG,
    1,
    0.05,
    400,
  );
  private pitch = 0;

  constructor() {
    this.camera.rotation.order = "YXZ";
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Arrastar a vista para cima e para baixo; o giro para os lados é o do próprio avatar. */
  lookUpDown(deltaY: number) {
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - deltaY * LOOK_RADIANS_PER_PX,
      -MAX_PITCH,
      MAX_PITCH,
    );
  }

  /** Quanto o arraste para os lados gira o avatar, em radianos. */
  static turnOf(deltaX: number) {
    return -deltaX * LOOK_RADIANS_PER_PX;
  }

  update(
    position: THREE.Vector3,
    facing: number,
    isBehind: boolean,
    preset: BehindPreset = BEHIND_PRESETS.behind,
  ) {
    if (isBehind) {
      this.camera.position.set(
        position.x - Math.sin(facing) * preset.distance,
        preset.height,
        position.z - Math.cos(facing) * preset.distance,
      );
    } else {
      this.camera.position.set(position.x, EYE_HEIGHT_M, position.z);
    }
    // `facing` é o ângulo de andar (0 = +z); a câmera olha para -z, então meia volta.
    this.camera.rotation.set(
      this.pitch + (isBehind ? preset.tilt : 0),
      facing + Math.PI,
      0,
    );
  }
}
