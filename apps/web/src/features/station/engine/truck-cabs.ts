// Cabines dos caminhões da doca: dois modelos baixados (ver CREDITS.txt) dos quais só a cabine e as rodas são usadas;
// o baú é desenhado no código na medida real (real-truck.ts). Medidas aqui ficam na unidade do modelo, sem escala.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { TruckCab } from "../lib/truck-dimensions";
import { litMaterial } from "./materials";

const VEHICLES_URL = "/station/models/vehicles";

export interface MeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Pintura da cabine, que aceita a cor do veículo: material de cor lisa ou o atlas de textura (só os tons claros). */
  paint?: "solid" | "atlas";
}

/** Material da lataria em cada modelo (nome no glTF). */
const PAINT_MATERIALS: Record<string, "solid" | "atlas"> = { truck_base_colour: "solid", Atlas: "atlas" };

export interface CabTemplate {
  /** Cabine (com chassi, no cavalo) e eixo dianteiro, com a traseira da cabine em z = 0 e a frente para +z. */
  cab: MeshPart[];
  /** Um eixo traseiro (par de rodas) centrado na origem, apoiado no chão. */
  rearWheel: MeshPart[];
  frontWheel: MeshPart[];
  frontAxleZ: number;
  /** Largura de fora a fora das rodas dianteiras: dá a escala (o retrovisor engana). */
  width: number;
  height: number;
  length: number;
  wheelDiameter: number;
  /** Só no cavalo: onde fica o engate da carreta. */
  fifthWheelZ: number;
}

interface CabSource {
  file: string;
  bodyNode: string;
  /** Triângulos atrás deste z pertencem ao baú do modelo, que é trocado pelo baú real. */
  cutZ: number | null;
  frontWheelNodes: string[];
  rearWheelNode: string;
  /** Rodas do próprio cavalo, que ficam na cabine. */
  keepNodes: string[];
  fifthWheelZ: number;
}

const CAB_SOURCES: Record<TruckCab, CabSource> = {
  light: { file: "cab-van-quaternius.glb", bodyNode: "Truck", cutZ: 0.41, frontWheelNodes: ["FrontWheel_R", "FrontWheel_L"], rearWheelNode: "BackWheels", keepNodes: [], fifthWheelZ: 0 },
  heavy: { file: "cab-truck-jtoastie.glb", bodyNode: "Truck", cutZ: 1.95, frontWheelNodes: ["FrontTires"], rearWheelNode: "TruckTiresBack1", keepNodes: [], fifthWheelZ: 0 },
  tractor: { file: "cab-truck-jtoastie.glb", bodyNode: "Truck", cutZ: null, frontWheelNodes: ["FrontTires"], rearWheelNode: "CargoTires01", keepNodes: ["TruckTiresBack1", "TruckTiresBack2"], fifthWheelZ: 0.22 },
};

/** Nome do nó do glTF (filho do RootNode) a que a malha pertence: malhas com vários materiais viram vários filhos. */
function nodeNameOf(object: THREE.Object3D): string {
  let current = object;
  while (current.parent && current.parent.name !== "RootNode" && current.parent.type !== "Scene") current = current.parent;
  return current.name;
}

/** Mantém só os triângulos com todos os vértices na frente de `cutZ`. */
function keepFrontOf(geometry: THREE.BufferGeometry, cutZ: number): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const triangleCount = (index ? index.count : position.count) / 3;
  const kept: number[] = [];
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const corners = [0, 1, 2].map((corner) => (index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner));
    if (corners.every((vertex) => position.getZ(vertex) > cutZ)) kept.push(...corners);
  }
  geometry.setIndex(kept);
  return geometry;
}

function boundsOf(parts: MeshPart[]): THREE.Box3 {
  const box = new THREE.Box3();
  parts.forEach((part) => {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  });
  return box;
}

function translateParts(parts: MeshPart[], x: number, y: number, z: number) {
  parts.forEach((part) => part.geometry.translate(x, y, z));
}

export class TruckCabLibrary {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<TruckCab, CabTemplate>();
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials = new Set<THREE.Material>();
  private loading: Promise<void> | null = null;
  private isDisposed = false;

  load(): Promise<void> {
    this.loading ??= this.loadAll();
    return this.loading;
  }

  template(cab: TruckCab): CabTemplate | null {
    return this.templates.get(cab) ?? null;
  }

  dispose() {
    this.isDisposed = true;
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedMaterials.forEach((material) => {
      (material as THREE.MeshStandardMaterial).map?.dispose();
      material.dispose();
    });
  }

  private async loadAll() {
    const files = [...new Set(Object.values(CAB_SOURCES).map((source) => source.file))];
    const scenes = new Map<string, THREE.Group>();
    await Promise.all(
      files.map(async (file) => {
        try {
          scenes.set(file, (await this.loader.loadAsync(`${VEHICLES_URL}/${file}`)).scene);
        } catch (error) {
          console.warn(`[orbita-station] cabine ${file} indisponível`, error);
        }
      }),
    );
    if (this.isDisposed) return;
    const materials = new Map<THREE.Material, THREE.Material>();
    (Object.keys(CAB_SOURCES) as TruckCab[]).forEach((cab) => {
      const scene = scenes.get(CAB_SOURCES[cab].file);
      if (scene) this.templates.set(cab, this.buildTemplate(scene, CAB_SOURCES[cab], materials));
    });
    // As peças usadas foram copiadas; o original sai da memória (as texturas seguem nos materiais novos).
    scenes.forEach((scene) =>
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: THREE.Material) => material.dispose());
      }),
    );
  }

  private buildTemplate(scene: THREE.Group, source: CabSource, materials: Map<THREE.Material, THREE.Material>): CabTemplate {
    scene.updateMatrixWorld(true);
    const cab: MeshPart[] = [];
    const frontWheel: MeshPart[] = [];
    const rearWheel: MeshPart[] = [];
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const nodeName = nodeNameOf(object);
      const target = nodeName === source.bodyNode || source.keepNodes.includes(nodeName) ? cab : source.frontWheelNodes.includes(nodeName) ? frontWheel : nodeName === source.rearWheelNode ? rearWheel : null;
      if (!target) return;
      const geometry = (object.geometry as THREE.BufferGeometry).clone().applyMatrix4(object.matrixWorld);
      if (target === cab && nodeName === source.bodyNode && source.cutZ !== null) keepFrontOf(geometry, source.cutZ);
      this.ownedGeometries.push(geometry);
      const original = object.material as THREE.Material;
      const paint = target === cab ? PAINT_MATERIALS[original.name] : undefined;
      target.push({ geometry, material: this.sharedMaterial(original, materials), ...(paint ? { paint } : {}) });
    });
    const frontBox = boundsOf(frontWheel);
    const frontAxleZ = (frontBox.min.z + frontBox.max.z) / 2;
    const cabWithWheels = boundsOf([...cab, ...frontWheel]);
    const backZ = source.cutZ ?? cabWithWheels.min.z;
    // Traseira da cabine em z = 0, chão em y = 0 e centro em x = 0.
    translateParts([...cab, ...frontWheel], 0, -cabWithWheels.min.y, -backZ);
    const rearBox = boundsOf(rearWheel);
    translateParts(rearWheel, -(rearBox.min.x + rearBox.max.x) / 2, -rearBox.min.y, -(rearBox.min.z + rearBox.max.z) / 2);
    const size = cabWithWheels.getSize(new THREE.Vector3());
    return {
      cab,
      rearWheel,
      frontWheel,
      frontAxleZ: frontAxleZ - backZ,
      width: frontBox.max.x - frontBox.min.x,
      height: size.y,
      length: cabWithWheels.max.z - backZ,
      wheelDiameter: rearBox.max.y - rearBox.min.y,
      fifthWheelZ: source.fifthWheelZ - backZ,
    };
  }

  /** Material do modelo trocado pelo padrão de luz da estação, um por material original. */
  private sharedMaterial(original: THREE.Material, materials: Map<THREE.Material, THREE.Material>): THREE.Material {
    const cached = materials.get(original);
    if (cached) return cached;
    const standard = original as THREE.MeshStandardMaterial;
    const material = litMaterial({ map: standard.map ?? null, color: standard.color?.clone() ?? new THREE.Color(0xffffff), roughness: 0.55, metalness: 0.15 });
    material.userData.shared = true;
    materials.set(original, material);
    this.ownedMaterials.add(material);
    return material;
  }
}
