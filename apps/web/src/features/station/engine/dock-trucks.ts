// Caminhões nas docas da sala NERP (spec 0134, seção 8): um por carga aberta no WMS do NERP, encostado de ré na doca dela,
// no tipo do veículo e em tamanho real. Sem carga, a doca fica vazia.
import * as THREE from "three";
import type { GalpaoCarga, GalpaoV1 } from "../domain/galpao-v1";
import { DOCK_HEADER_TOP, DOCK_PIT_FLOOR_Y, FLOOR_TOP, type RoomLayout } from "../layout/station-layout";
import { defaultLook } from "../lib/avatar-look";
import { truckDimensionsOf } from "../lib/truck-dimensions";
import type { CharacterFactory, CharacterRig } from "./character";
import { disposeObject } from "./primitives";
import { buildRealTruck, createTruckKit, disposeTruckKit, disposeTruckLogos, type TruckKit } from "./real-truck";
import { TruckCabLibrary } from "./truck-cabs";

/** Folga entre a traseira e a parede: o caminhão encosta nos para-choques da doca. */
const DOCK_GAP_M = 0.6;
/** Área de saída do NERP que é uma doca ("Doca 1"): o nome vai na placa da viga, não no piso. */
export const DOCK_AREA_NAME = /^doca/i;
const SIGN_WIDTH_M = 2.6;
const SIGN_HEIGHT_M = 0.42;
const STATUS_LABELS: Record<string, string> = { AT_DOCK: "Na doca", LOADING: "Carregando", LOADED: "Carregado" };

type DockLayout = NonNullable<RoomLayout["docks"]>[number];

interface TruckEntry {
  key: string;
  root: THREE.Group;
  tag: THREE.Sprite;
  driver: CharacterRig | null;
}

/** Motorista de pé à frente da cabine, do lado dele, de frente para o caminhão: visível de qualquer ângulo da câmera. */
const DRIVER_SIDE_M = 0.6;
const DRIVER_AHEAD_M = 1.1;

interface DockTrucksDeps {
  sharedMaterials: Set<THREE.Material>;
  bindEnvironment: (root: THREE.Object3D) => void;
}

/** "Doca 3" → 2 (índice das docas da sala). Doca sem número segue a ordem do nome. */
function dockIndexOf(dockName: string | null | undefined, fallbackOrder: number) {
  const number = Number(dockName?.match(/\d+/)?.[0]);
  return Number.isFinite(number) && number > 0 ? number - 1 : fallbackOrder;
}

function dockSignMaterial(name: string): THREE.MeshBasicMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 84;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#facc15";
  context.fillRect(0, 0, 512, 84);
  context.fillStyle = "#111827";
  context.font = "bold 58px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name.toUpperCase().slice(0, 14), 256, 45, 490);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture });
}

function truckTag(load: GalpaoCarga): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 168;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(20, 16, 48, 0.88)";
  context.beginPath();
  context.roundRect(4, 4, 504, 160, 22);
  context.fill();
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#ffffff";
  context.font = "bold 44px monospace";
  context.fillText(load.vehicle.plate, 256, 42);
  const driver = load.driver?.firstName ? `${load.driver.firstName}${load.driver.employment === "TERCEIRO" ? " (terceiro)" : ""}` : "Sem motorista";
  context.font = "28px sans-serif";
  context.fillStyle = "#c7d2fe";
  context.fillText(`${driver} · ${STATUS_LABELS[load.status] ?? load.status}`.slice(0, 34), 256, 92);
  // Carregado só com conferência no NERP (spec 0135, RF-4); antes disso são pedidos vinculados.
  context.font = "26px sans-serif";
  context.fillStyle = load.isLoadConfirmed ? "#86efac" : "#fcd34d";
  context.fillText(load.isLoadConfirmed ? `Conferida${load.loadedByFirstName ? ` por ${load.loadedByFirstName}` : ""}` : `${load.sales.length} pedido(s) vinculado(s)`, 256, 136);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, depthTest: false }));
  sprite.scale.set(3.2, 1.05, 1);
  sprite.renderOrder = 10;
  return sprite;
}

export class DockTrucksLayer {
  private readonly trucks = new Map<string, TruckEntry>();
  private input: { room: RoomLayout; snapshot: GalpaoV1 } | null = null;
  private readonly cabs = new TruckCabLibrary();
  private readonly signs = new THREE.Group();
  private signsKey = "";
  private kit: TruckKit | null = null;
  private characters: CharacterFactory | null = null;
  /** Logos dos baús por URL: carregadas uma vez; `null` enquanto carrega ou se falhou (o baú sai sem logo). */
  private readonly logos = new Map<string, THREE.Texture | null>();
  private readonly textureLoader = new THREE.TextureLoader();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly deps: DockTrucksDeps,
  ) {
    scene.add(this.signs);
  }

  set(room: RoomLayout | null, snapshot: GalpaoV1 | null, characters: CharacterFactory | null = null) {
    this.input = room && snapshot ? { room, snapshot } : null;
    this.characters = characters;
    this.renderSigns();
    if (!this.input?.snapshot.loads?.length || !room?.docks?.length) {
      this.clear();
      return;
    }
    void this.cabs.load().then(() => this.render());
  }

  update(delta: number) {
    this.trucks.forEach((truck) => truck.driver?.update(delta, false));
  }

  pick(raycaster: THREE.Raycaster): string | null {
    for (const [loadId, truck] of this.trucks) if (raycaster.intersectObject(truck.root, true).length > 0) return loadId;
    return null;
  }

  dispose() {
    this.clear();
    this.clearSigns();
    this.scene.remove(this.signs);
    this.input = null;
    this.cabs.dispose();
    this.logos.forEach((texture) => texture?.dispose());
    this.logos.clear();
    if (this.kit) disposeTruckKit(this.kit);
    this.kit = null;
  }

  private render() {
    if (!this.input) return;
    const { room, snapshot } = this.input;
    const docks = room.docks ?? [];
    const dockNames = dockAreasOf(snapshot);
    const wanted = new Map<string, { load: GalpaoCarga; dockIndex: number }>();
    (snapshot.loads ?? []).forEach((load) => {
      const dockIndex = this.dockIndexOfArea(load.dockId, dockNames, docks);
      if (dockIndex !== null) wanted.set(load.id, { load, dockIndex });
    });

    this.trucks.forEach((truck, loadId) => {
      const target = wanted.get(loadId);
      if (!target || truck.key !== this.keyOf(target.load, docks[target.dockIndex])) this.remove(loadId);
    });
    wanted.forEach(({ load, dockIndex }, loadId) => {
      if (this.trucks.has(loadId)) return;
      const truck = this.build(load, docks[dockIndex]);
      if (truck) this.trucks.set(loadId, { ...truck, key: this.keyOf(load, docks[dockIndex]) });
    });
  }

  /** Placa amarela com o nome da doca do NERP, nas duas faces da viga: quem está no galpão e o motorista leem. */
  private renderSigns() {
    const docks = this.input?.room.docks ?? [];
    const dockNames = this.input ? dockAreasOf(this.input.snapshot) : [];
    const named = dockNames.flatMap((area) => {
      const dockIndex = this.dockIndexOfArea(area.id, dockNames, docks);
      return dockIndex !== null ? [{ name: area.name?.trim() ?? "", dock: docks[dockIndex] }] : [];
    });
    const key = named.map(({ name, dock }) => `${name}@${dock.x.toFixed(2)},${dock.z.toFixed(2)}`).join("|");
    if (key === this.signsKey) return;
    this.clearSigns();
    this.signsKey = key;
    named.forEach(({ name, dock }) => {
      const material = dockSignMaterial(name);
      [-1, 1].forEach((face) => {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_WIDTH_M, SIGN_HEIGHT_M), material);
        sign.position.set(dock.x + dock.outX * face * 0.31, DOCK_HEADER_TOP - 0.25, dock.z + dock.outZ * face * 0.31);
        sign.rotation.y = Math.atan2(dock.outX * face, dock.outZ * face);
        this.signs.add(sign);
      });
    });
  }

  /**
   * Doca da sala para uma área "Doca N" do WMS. Docas montadas pela planta do WMS trazem o id da área; as do editor da
   * estação seguem o número do nome ("Doca 3" → terceira doca).
   */
  private dockIndexOfArea(areaId: string | null, dockNames: ReturnType<typeof dockAreasOf>, docks: readonly DockLayout[]): number | null {
    if (!areaId) return null;
    const byArea = docks.findIndex((dock) => dock.areaId === areaId);
    if (byArea >= 0) return byArea;
    if (docks.some((dock) => dock.areaId)) return null;
    const order = dockNames.findIndex((area) => area.id === areaId);
    if (order < 0) return null;
    const dockIndex = dockIndexOf(dockNames[order].name, order);
    return dockIndex < docks.length ? dockIndex : null;
  }

  private clearSigns() {
    const materials = new Set<THREE.MeshBasicMaterial>();
    this.signs.children.forEach((child) => {
      const sign = child as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      sign.geometry.dispose();
      materials.add(sign.material);
    });
    materials.forEach((material) => {
      material.map?.dispose();
      material.dispose();
    });
    this.signs.clear();
    this.signsKey = "";
  }

  private keyOf(load: GalpaoCarga, dock: DockLayout) {
    return [dock.x.toFixed(2), dock.z.toFixed(2), dock.outX, dock.outZ, load.isLoadConfirmed ? load.loadedByFirstName ?? "1" : "0", load.sales.length, load.status, load.vehicle.plate, load.vehicle.kind, load.driver?.firstName ?? "", load.driver?.employment ?? "", this.characters ? "c" : "", load.vehicle.bodyColor ?? "", load.vehicle.cabColor ?? "", load.vehicle.bodyLogoUrl && this.logos.get(load.vehicle.bodyLogoUrl) ? load.vehicle.bodyLogoUrl : ""].join("|");
  }

  /** Começa a carregar a logo; quando chega, redesenha (a chave do caminhão muda e ele é refeito com a logo). */
  private logoOf(url: string | null | undefined): THREE.Texture | null {
    if (!url) return null;
    if (this.logos.has(url)) return this.logos.get(url) ?? null;
    this.logos.set(url, null);
    this.textureLoader.load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        this.logos.set(url, texture);
        this.render();
      },
      undefined,
      () => this.logos.set(url, null),
    );
    return null;
  }

  private build(load: GalpaoCarga, dock: DockLayout) {
    const dimensions = truckDimensionsOf(load.vehicle.kind);
    const cab = this.cabs.template(dimensions.cab);
    if (!cab) return null;
    this.kit ??= createTruckKit();
    const truck = buildRealTruck(dimensions, cab, this.kit, FLOOR_TOP - DOCK_PIT_FLOOR_Y, {
      bodyColor: load.vehicle.bodyColor,
      cabColor: load.vehicle.cabColor,
      logo: this.logoOf(load.vehicle.bodyLogoUrl),
    });
    const root = truck.root;
    // De ré no fundo da rampa rebaixada: a frente (+z) aponta para fora e a traseira aberta encosta nos para-choques.
    root.rotation.y = Math.atan2(dock.outX, dock.outZ);
    root.position.set(dock.x + dock.outX * DOCK_GAP_M, DOCK_PIT_FLOOR_Y, dock.z + dock.outZ * DOCK_GAP_M);
    const tag = truckTag(load);
    tag.position.set(0, truck.height + 0.9, truck.length / 2);
    root.add(tag);
    root.userData.loadId = load.id;
    this.scene.add(root);
    return { root, tag, driver: this.buildDriver(load, root, truck.length, dimensions.overallWidthM) };
  }

  private buildDriver(load: GalpaoCarga, truckRoot: THREE.Group, truckLength: number, truckWidth: number): CharacterRig | null {
    if (!load.driver?.firstName || !this.characters) return null;
    const rig = this.characters.build(defaultLook(`driver:${load.id}`));
    this.deps.bindEnvironment(rig.root);
    truckRoot.updateMatrixWorld(true);
    const local = new THREE.Vector3(truckWidth / 2 - DRIVER_SIDE_M, 0, truckLength + DRIVER_AHEAD_M);
    rig.root.position.copy(truckRoot.localToWorld(local));
    rig.root.rotation.y = truckRoot.rotation.y + Math.PI;
    this.scene.add(rig.root);
    return rig;
  }

  private remove(loadId: string) {
    const truck = this.trucks.get(loadId);
    if (!truck) return;
    this.scene.remove(truck.root);
    disposeTruckLogos(truck.root);
    if (truck.driver) disposeObject(truck.driver.root, this.deps.sharedMaterials);
    truck.tag.material.map?.dispose();
    truck.tag.material.dispose();
    this.trucks.delete(loadId);
  }

  private clear() {
    [...this.trucks.keys()].forEach((loadId) => this.remove(loadId));
  }
}

/** Áreas de doca do NERP na ordem do número ("Doca 2" antes de "Doca 10"). */
function dockAreasOf(snapshot: GalpaoV1) {
  return snapshot.areas
    .filter((area) => area.type === "EXIT" && DOCK_AREA_NAME.test(area.name?.trim() ?? ""))
    .sort((first, second) => (first.name ?? "").localeCompare(second.name ?? "", "pt-BR", { numeric: true }));
}
