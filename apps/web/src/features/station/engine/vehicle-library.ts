// Veículos e cargas da sala de Produção (spec 0131): Car Kit da Kenney (CC0), baixado só quando a estação tem uma sala
// de Produção. A carroceria é pintada na cor do checklist trocando a célula dela na paleta, com o mesmo degradê.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VEHICLE_MODELS, type VehicleModel } from "../lib/station-settings";
import { litMaterial } from "./materials";

export { VEHICLE_MODELS, type VehicleModel };

const VEHICLES_URL = "/station/models/vehicles";
const PALETTE_COLUMNS = 8;
const PALETTE_ROWS = 4;

export interface VehicleTemplate {
  root: THREE.Group;
  /** Medidas depois da escala, com a frente apontando para +z. */
  width: number;
  length: number;
  height: number;
  bodyCell: number | null;
}

/** Comprimento de cada tipo no mundo, em metros: cabe no elevador e no pátio. */
const TARGET_LENGTH: Record<VehicleModel, number> = {
  sedan: 3.6,
  suv: 3.7,
  "hatchback-sports": 3.4,
  van: 4,
  truck: 4.8,
  "truck-flat": 4.8,
  delivery: 4.6,
  tractor: 3.4,
  box: 0.8,
};

function cellOf(u: number, v: number): number {
  const column = Math.min(PALETTE_COLUMNS - 1, Math.max(0, Math.floor(u * PALETTE_COLUMNS)));
  const row = Math.min(PALETTE_ROWS - 1, Math.max(0, Math.floor(v * PALETTE_ROWS)));
  return row * PALETTE_COLUMNS + column;
}

export class VehicleLibrary {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<VehicleModel, VehicleTemplate>();
  private loading: Promise<void> | null = null;
  private palette: ImageBitmap | null = null;
  private baseMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly paintedMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private isDisposed = false;

  /** Baixa tudo uma vez; um modelo que falha só não aparece (vira a caixa de reserva da cena). */
  load(): Promise<void> {
    this.loading ??= this.loadAll();
    return this.loading;
  }

  template(model: VehicleModel): VehicleTemplate | null {
    return this.templates.get(model) ?? null;
  }

  /** Cor média da pintura original do modelo: o capô aberto sai da mesma cor do carro. */
  bodyColor(model: VehicleModel): string | null {
    const bodyCell = this.templates.get(model)?.bodyCell ?? null;
    if (bodyCell === null || !this.palette) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const cellWidth = this.palette.width / PALETTE_COLUMNS;
    const cellHeight = this.palette.height / PALETTE_ROWS;
    context.drawImage(this.palette, (bodyCell % PALETTE_COLUMNS) * cellWidth, Math.floor(bodyCell / PALETTE_COLUMNS) * cellHeight, cellWidth, cellHeight, 0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${red}, ${green}, ${blue})`;
  }

  /** Material da paleta com a carroceria do modelo pintada na cor pedida (`null` = cor original). */
  material(model: VehicleModel, color: string | null): THREE.MeshStandardMaterial | null {
    const base = this.baseMaterial;
    const bodyCell = this.templates.get(model)?.bodyCell ?? null;
    if (!base || !color || bodyCell === null || !this.palette) return base;
    const key = `${bodyCell}|${color}`;
    const cached = this.paintedMaterials.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = this.palette.width;
    canvas.height = this.palette.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(this.palette, 0, 0);
    const cellWidth = canvas.width / PALETTE_COLUMNS;
    const cellHeight = canvas.height / PALETTE_ROWS;
    const left = (bodyCell % PALETTE_COLUMNS) * cellWidth;
    const top = Math.floor(bodyCell / PALETTE_COLUMNS) * cellHeight;
    const pixels = context.getImageData(left, top, cellWidth, cellHeight);
    const target = new THREE.Color(color);
    let lightSum = 0;
    for (let i = 0; i < pixels.data.length; i += 4) lightSum += pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2];
    const averageLight = lightSum / (pixels.data.length / 4) || 1;
    // Mantém o degradê da célula: cada pixel recebe a cor nova na proporção do seu brilho.
    for (let i = 0; i < pixels.data.length; i += 4) {
      const shade = Math.min(1.6, (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / averageLight);
      pixels.data[i] = Math.min(255, target.r * 255 * shade);
      pixels.data[i + 1] = Math.min(255, target.g * 255 * shade);
      pixels.data[i + 2] = Math.min(255, target.b * 255 * shade);
    }
    context.putImageData(pixels, left, top);
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.push(texture);
    const material = litMaterial({ map: texture, roughness: 0.45, metalness: 0.2 });
    material.userData.shared = true;
    this.paintedMaterials.set(key, material);
    return material;
  }

  dispose() {
    this.isDisposed = true;
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedTextures.forEach((texture) => texture.dispose());
    this.paintedMaterials.forEach((material) => material.dispose());
    this.baseMaterial?.dispose();
    this.palette?.close();
  }

  private async loadAll() {
    const response = await fetch(`${VEHICLES_URL}/Textures/colormap.png`);
    if (!response.ok) throw new Error(`Falha ao baixar a paleta dos veículos (${response.status})`);
    const palette = await createImageBitmap(await response.blob());
    if (this.isDisposed) return palette.close();
    this.palette = palette;
    const texture = new THREE.Texture(palette);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.ownedTextures.push(texture);
    this.baseMaterial = litMaterial({ map: texture, roughness: 0.45, metalness: 0.2 });
    this.baseMaterial.userData.shared = true;
    await Promise.all(VEHICLE_MODELS.map((model) => this.loadModel(model).catch((error) => console.warn(`[orbita-station] veículo ${model} indisponível`, error))));
  }

  private async loadModel(model: VehicleModel) {
    const gltf = await this.loader.loadAsync(`${VEHICLES_URL}/${model}.glb`);
    if (this.isDisposed) return;
    const scene = gltf.scene;
    const cellCounts = new Map<number, number>();
    let frontZ = 0;
    scene.traverse((object) => {
      if (/wheel-front/.test(object.name)) frontZ += object.position.z;
      if (!(object instanceof THREE.Mesh)) return;
      this.ownedGeometries.add(object.geometry);
      (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: THREE.Material) => material.dispose());
      object.material = this.baseMaterial!;
      object.castShadow = true;
      object.userData.sharesGeometry = true;
      const uv = object.geometry.getAttribute("uv");
      if (object.name !== "body" || !uv) return;
      for (let i = 0; i < uv.count; i++) {
        const cell = cellOf(uv.getX(i), uv.getY(i));
        cellCounts.set(cell, (cellCounts.get(cell) ?? 0) + 1);
      }
    });
    // A pintura é a célula mais usada da carroceria fora dos cinzas e do vidro (os pneus e o para-brisa).
    const ignored = new Set([0, 1, 17, 18, 19, 20, 21, 22]);
    const bodyCell = [...cellCounts.entries()].filter(([cell]) => !ignored.has(cell)).sort((first, second) => second[1] - first[1])[0]?.[0] ?? null;
    const holder = new THREE.Group();
    holder.add(scene);
    if (frontZ < 0) scene.rotation.y = Math.PI;
    const box = new THREE.Box3().setFromObject(holder);
    const size = box.getSize(new THREE.Vector3());
    const length = Math.max(size.z, 0.01);
    const scale = TARGET_LENGTH[model] / length;
    scene.scale.multiplyScalar(scale);
    const scaledBox = new THREE.Box3().setFromObject(holder);
    const center = scaledBox.getCenter(new THREE.Vector3());
    scene.position.x -= center.x;
    scene.position.z -= center.z;
    scene.position.y -= scaledBox.min.y;
    const scaledSize = scaledBox.getSize(new THREE.Vector3());
    this.templates.set(model, { root: holder, width: scaledSize.x, length: scaledSize.z, height: scaledSize.y, bodyCell });
  }
}

/** Modelo do Car Kit pelo nome do veículo no cartão: "VW GOL" vira hatch, "HILUX" vira SUV, "SCANIA" vira caminhão. */
export function modelForVehicle(vehicle: string, items: "cars" | "heavy" | "cargo", seed: number): VehicleModel {
  if (items === "cargo") return "box";
  const name = vehicle.toLowerCase();
  if (items === "heavy") {
    if (/trator|tractor|colheit|retro/.test(name)) return "tractor";
    if (/ba[uú]|entrega|delivery/.test(name)) return "delivery";
    return seed % 2 === 0 ? "truck" : "truck-flat";
  }
  if (/van|sprinter|master|ducato|kombi|furg/.test(name)) return "van";
  if (/hilux|s10|ranger|compass|renegade|tracker|creta|t-?cross|kicks|hr-?v|suv|toro|strada|saveiro|duster|ecosport/.test(name)) return "suv";
  if (/gol|onix|hb20|ka|mobi|uno|sandero|polo|fox|celta|argo|kwid|up|march|fiesta|palio|bravo|civic|golf/.test(name)) return "hatchback-sports";
  return "sedan";
}
