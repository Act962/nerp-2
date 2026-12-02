// Acabamento da cena: reflexo de ambiente e desenho direto. O Station do NERP fica sempre no gráfico leve, sem brilho
// (bloom): pesava no computador do galpão e quase não aparecia na vista de cima.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/** Mapa de reflexo da sala genérica. Devolve o alvo inteiro: liberar só a textura deixaria o alvo na GPU. */
export function createEnvironmentTarget(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = new RoomEnvironment();
  const target = generator.fromScene(environment, 0.04);
  environment.dispose();
  generator.dispose();
  return target;
}

export class FinishPipeline {
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private camera: THREE.Camera,
  ) {}

  /** Vista de cima ou visão do avatar (spec 0141): a mesma cena por outra câmera. */
  setCamera(camera: THREE.Camera) {
    this.camera = camera;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
