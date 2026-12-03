// Modelos 3D servidos de public/station/models (KayKit — Kay Lousberg; Kenney Space Station Kit —
// www.kenney.nl; pessoas — Quaternius; todos CC0). Cada modelo é baixado uma vez; os móveis da cena são clones que dividem a geometria.
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { DecorItem } from "../layout/decor-catalog";
import { PERSON_MODEL_KEYS, type PersonModelKey } from "../lib/people-models";
import { litMaterial } from "./materials";
import { RoomPieceMaterials, buildRoomPiece } from "./room-pieces";
import { TradeDecorMaterials, buildTradeDecor } from "./trade-decor";

const MODELS_URL = "/station/models";

export const FURNITURE_FILES = {
  chair_A_wood: { file: "chair_A_wood.glb", atlas: "kaykit" },
  "kenney:chair-armrest": { file: "kenney-chair-armrest.glb", atlas: "kenney" },
  "kenney:chair-armrest-headrest": { file: "kenney-chair-armrest-headrest.glb", atlas: "kenney" },
  "kenney:table": { file: "kenney-table.glb", atlas: "kenney" },
  "kenney:table-large": { file: "kenney-table-large.glb", atlas: "kenney" },
  "kenney:container-wide": { file: "kenney-container-wide.glb", atlas: "kenney" },
  "kenney:container-tall": { file: "kenney-container-tall.glb", atlas: "kenney" },
  chair_stool: { file: "chair_stool.glb", atlas: "kaykit" },
  table_medium_long: { file: "table_medium_long.glb", atlas: "kaykit" },
  couch_pillows: { file: "couch_pillows.glb", atlas: "kaykit" },
  "kenney:table-display-planet": { file: "kenney-table-display-planet.glb", atlas: "kenney" },
  cactus_medium_A: { file: "cactus_medium_A.glb", atlas: "kaykit" },
  cactus_medium_B: { file: "cactus_medium_B.glb", atlas: "kaykit" },
} as const;

export type FurnitureName = keyof typeof FURNITURE_FILES;

export interface PeopleAssets {
  /** Na Loja 3D do cliente só o modelo escolhido é baixado; o estúdio baixa o resto quando abre. */
  models: Partial<Record<PersonModelKey, { scene: THREE.Group; clips: THREE.AnimationClip[] }>>;
}

async function loadImage(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Falha ao baixar ${url} (${response.status})`);
  return createImageBitmap(await response.blob());
}

function markShared(root: THREE.Object3D) {
  root.traverse((object) => {
    object.userData.sharesGeometry = true;
  });
}

export class ModelLibrary {
  private readonly loader = new GLTFLoader();
  private readonly abort = new AbortController();
  private readonly furniture = new Map<FurnitureName, THREE.Group>();
  private readonly atlasMaterials = new Map<string, THREE.MeshStandardMaterial>();
  /** Modelos da decoração (spec 0118): baixados só quando um item aparece ou é escolhido. */
  private readonly decor = new Map<string, THREE.Group>();
  private readonly decorLoading = new Map<string, Promise<void>>();
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly bitmaps: ImageBitmap[] = [];
  /** Itens montados em código (spec 0131, D-14): criados só quando o primeiro aparece. */
  private tradeMaterials: TradeDecorMaterials | null = null;
  private roomPieceMaterials: RoomPieceMaterials | null = null;
  people: PeopleAssets | null = null;

  private async loadGltf(url: string): Promise<GLTF> {
    const gltf = await this.loader.loadAsync(url);
    if (this.abort.signal.aborted) throw new DOMException("Carregamento cancelado", "AbortError");
    gltf.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      this.ownedGeometries.add(object.geometry);
      // Texturas que vêm dentro do .glb: a cena troca o material, mas a textura original pode já estar na GPU.
      const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        Object.values(material).forEach((value) => {
          if (value instanceof THREE.Texture) this.ownedTextures.push(value);
        });
      });
    });
    return gltf;
  }

  async loadFurniture(): Promise<void> {
    const atlasMaterials = this.atlasMaterials;
    await Promise.all(
      ["kaykit", "kenney"].map(async (atlasName) => {
        const bitmap = await loadImage(`${MODELS_URL}/furniture/atlas-${atlasName}.png`, this.abort.signal);
        this.bitmaps.push(bitmap);
        const texture = new THREE.Texture(bitmap);
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        this.ownedTextures.push(texture);
        const material = litMaterial({ map: texture, roughness: 0.65 });
        material.userData.shared = true;
        this.ownedMaterials.push(material);
        atlasMaterials.set(atlasName, material);
      }),
    );
    await Promise.all(
      (Object.entries(FURNITURE_FILES) as [FurnitureName, (typeof FURNITURE_FILES)[FurnitureName]][]).map(async ([name, { file, atlas }]) => {
        // Um móvel que falha não derruba a estação: ele só não aparece (spec 0117, CB-5).
        try {
          const gltf = await this.loadGltf(`${MODELS_URL}/furniture/${file}`);
          gltf.scene.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return;
            object.material = atlasMaterials.get(atlas)!;
            object.castShadow = true;
            object.receiveShadow = true;
          });
          markShared(gltf.scene);
          this.furniture.set(name, gltf.scene);
        } catch (error) {
          if (!this.abort.signal.aborted) console.warn(`[orbita-station] móvel ${name} indisponível`, error);
        }
      }),
    );
  }

  /** Pessoas da estação (spec 0142): oito modelos de roupa comum, cada um com as animações dele. */
  async loadPeople(keys: readonly PersonModelKey[] = PERSON_MODEL_KEYS): Promise<void> {
    const missing = keys.filter((key) => !this.people?.models[key]);
    const loaded = await Promise.all(missing.map((key) => this.loadGltf(`${MODELS_URL}/people/${key}.glb`)));
    loaded.forEach((gltf) => {
      // As pessoas da cena são clones: geometria e materiais ficam com a biblioteca.
      markShared(gltf.scene);
      gltf.scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          material.userData.shared = true;
          this.ownedMaterials.push(material);
        });
      });
    });
    const models: PeopleAssets["models"] = this.people?.models ?? {};
    missing.forEach((key, index) => {
      models[key] = { scene: loaded[index].scene, clips: loaded[index].animations };
    });
    this.people ??= { models };
  }

  /** Baixa os modelos que faltam. Um modelo que falha só não aparece (vira a caixa de "Item indisponível"). */
  async loadDecor(items: readonly DecorItem[]): Promise<void> {
    await Promise.all(
      items.map((item) => {
        if (this.decor.has(item.key)) return Promise.resolve();
        const source = item.model;
        if (!source) {
          this.tradeMaterials ??= new TradeDecorMaterials();
          this.roomPieceMaterials ??= new RoomPieceMaterials();
          const built = buildTradeDecor(item.key, this.tradeMaterials) ?? buildRoomPiece(item.key, this.roomPieceMaterials, (name) => this.cloneFurniture(name));
          if (built) {
            built.traverse((object) => {
              if (object instanceof THREE.Mesh) this.ownedGeometries.add(object.geometry);
            });
            markShared(built);
            this.decor.set(item.key, built);
          }
          return Promise.resolve();
        }
        const pending = this.decorLoading.get(item.key);
        if (pending) return pending;
        const loading = this.loadGltf(`${MODELS_URL}/furniture/${source.file}`)
          .then((gltf) => {
            gltf.scene.traverse((object) => {
              if (!(object instanceof THREE.Mesh)) return;
              const atlas = this.atlasMaterials.get(source.atlas);
              if (atlas) object.material = atlas;
              object.castShadow = true;
              object.receiveShadow = true;
            });
            markShared(gltf.scene);
            this.decor.set(item.key, gltf.scene);
          })
          .catch((error) => {
            if (!this.abort.signal.aborted) console.warn(`[orbita-station] item ${item.key} indisponível`, error);
          })
          .finally(() => this.decorLoading.delete(item.key));
        this.decorLoading.set(item.key, loading);
        return loading;
      }),
    );
  }

  cloneDecor(itemKey: string): THREE.Object3D | null {
    return this.decor.get(itemKey)?.clone() ?? null;
  }

  hasFurniture(name: FurnitureName): boolean {
    return this.furniture.has(name);
  }

  cloneFurniture(name: FurnitureName): THREE.Object3D | null {
    return this.furniture.get(name)?.clone() ?? null;
  }

  dispose() {
    this.abort.abort();
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedMaterials.forEach((material) => material.dispose());
    this.ownedTextures.forEach((texture) => texture.dispose());
    this.bitmaps.forEach((bitmap) => bitmap.close());
    this.tradeMaterials?.dispose();
    this.roomPieceMaterials?.dispose();
    this.furniture.clear();
    this.decor.clear();
  }
}
