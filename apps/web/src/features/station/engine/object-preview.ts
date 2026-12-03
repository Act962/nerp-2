// Prévia 3D de um objeto da estação no painel lateral (spec 0131, seção 13): veículo ou posto, girando no arraste. O
// ângulo da prévia é o giro do objeto na estação. Renderizador próprio: o reflexo de ambiente da estação pertence ao
// contexto WebGL dela, por isso os materiais são copiados sem ele (como no estúdio do personagem).
import * as THREE from "three";

/** Passo do giro, em graus: o mesmo que a estação guarda. */
export const ROTATION_STEP_DEG = 15;

export class ObjectPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private readonly holder = new THREE.Group();
  private readonly ownMaterials: THREE.Material[] = [];
  /** Base e anel desta prévia (a geometria do objeto copiado é da estação e continua lá). */
  private readonly stage: THREE.Mesh[] = [];
  private readonly resizeObserver: ResizeObserver;
  private frameId = 0;
  private yawDeg: number;
  private shownYaw: number;
  private dragX: number | null = null;
  private dragYaw = 0;

  constructor(
    private readonly host: HTMLElement,
    source: THREE.Object3D,
    initialDeg: number,
    private readonly onChange: ((deg: number) => void) | null,
  ) {
    this.yawDeg = initialDeg;
    this.shownYaw = THREE.MathUtils.degToRad(initialDeg);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.style.cssText = `display:block;width:100%;height:100%;touch-action:none;cursor:${onChange ? "grab" : "default"}`;
    host.appendChild(canvas);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2838, 0.9 * Math.PI));
    const key = new THREE.DirectionalLight(0xffffff, 0.9 * Math.PI);
    key.position.set(4, 8, 6);
    const rim = new THREE.DirectionalLight(0x9fd8ff, 0.4 * Math.PI);
    rim.position.set(-5, 4, -6);
    this.scene.add(key, rim);

    // Cópia com materiais próprios, sem o reflexo de ambiente da estação.
    const copy = source.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.visible = true;
    copy.traverse((object) => {
      object.visible = true;
      if (!(object instanceof THREE.Mesh)) return;
      const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
      const copies = materials.map((material) => {
        const clone = material.clone();
        if (clone instanceof THREE.MeshStandardMaterial) clone.envMap = null;
        this.ownMaterials.push(clone);
        return clone;
      });
      object.material = Array.isArray(object.material) ? copies : copies[0];
    });
    const box = new THREE.Box3().setFromObject(copy);
    const center = box.getCenter(new THREE.Vector3());
    copy.position.set(-center.x, -box.min.y, -center.z);
    this.holder.add(copy);
    this.scene.add(this.holder);

    // Base redonda com brilho, como um pedestal de vitrine.
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.z) * 0.62 + 0.2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.06, 48), new THREE.MeshStandardMaterial({ color: 0x1b1f33, roughness: 0.6 }));
    base.position.y = -0.03;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.03, 8, 64), new THREE.MeshBasicMaterial({ color: 0x3de0f0 }));
    ring.rotation.x = Math.PI / 2;
    this.scene.add(base, ring);
    this.stage.push(base, ring);

    const distance = Math.max(size.x, size.y, size.z) * 2.4 + 1;
    this.camera.position.set(0, size.y * 0.5 + distance * 0.55, distance);
    this.camera.lookAt(0, size.y * 0.35, 0);

    if (onChange) {
      canvas.addEventListener("pointerdown", this.handleDown);
      canvas.addEventListener("pointermove", this.handleMove);
      canvas.addEventListener("pointerup", this.handleUp);
      canvas.addEventListener("pointercancel", this.handleUp);
    }
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.frameId = requestAnimationFrame(this.render);
  }

  /** Giro vindo de fora (botões de atalho): a prévia acompanha. */
  setRotation(deg: number) {
    this.yawDeg = deg;
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.ownMaterials.forEach((material) => material.dispose());
    this.stage.forEach((mesh) => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private readonly handleDown = (event: PointerEvent) => {
    this.dragX = event.clientX;
    this.dragYaw = this.yawDeg;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor = "grabbing";
  };

  private readonly handleMove = (event: PointerEvent) => {
    if (this.dragX === null) return;
    const raw = this.dragYaw + (event.clientX - this.dragX) * 0.8;
    const snapped = (((Math.round(raw / ROTATION_STEP_DEG) * ROTATION_STEP_DEG) % 360) + 360) % 360;
    if (snapped === this.yawDeg) return;
    this.yawDeg = snapped;
    this.onChange?.(snapped);
  };

  private readonly handleUp = (event: PointerEvent) => {
    this.dragX = null;
    if (this.renderer.domElement.hasPointerCapture(event.pointerId)) this.renderer.domElement.releasePointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor = "grab";
  };

  private resize() {
    const width = Math.max(this.host.clientWidth, 1);
    const height = Math.max(this.host.clientHeight, 1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private readonly render = () => {
    this.frameId = requestAnimationFrame(this.render);
    const target = THREE.MathUtils.degToRad(this.yawDeg);
    // Caminho mais curto até o ângulo novo (de 345° para 0° gira 15°, não 345°).
    let delta = target - this.shownYaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    this.shownYaw += delta * 0.2;
    this.holder.rotation.y = this.shownYaw;
    this.renderer.render(this.scene, this.camera);
  };
}
