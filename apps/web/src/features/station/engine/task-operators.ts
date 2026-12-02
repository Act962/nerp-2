// Operador real na sala do galpão (spec 0137): quem está com tarefa em andamento no WMS aparece no endereço comprovado
// pelo último QR lido ("QR lido às HH:MM"); sem QR lido, na área de destino da tarefa, como "posição estimada". Não há
// GPS dentro do galpão: nada de trajeto inventado, o boneco só fica no ponto conhecido.
import * as THREE from "three";
import type { GalpaoTarefa, GalpaoV1 } from "../domain/galpao-v1";
import { type AvatarLook, defaultLook } from "../lib/avatar-look";
import type { CharacterFactory, CharacterRig } from "./character";
import type { NerpWarehouseLayer } from "./nerp-warehouse";
import { disposeObject } from "./primitives";

const TAG_Y = 2.2;
const normalizeAddress = (address: string) => address.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

interface Operator {
  key: string;
  rig: CharacterRig;
  tag: THREE.Sprite;
}

function operatorTag(name: string, detail: string, isProven: boolean): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 96;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(20, 16, 48, 0.88)";
  context.beginPath();
  context.roundRect(4, 4, 312, 88, 18);
  context.fill();
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#ffffff";
  context.font = "bold 30px sans-serif";
  context.fillText(name.slice(0, 18), 160, 32);
  context.font = "22px sans-serif";
  context.fillStyle = isProven ? "#86efac" : "#fcd34d";
  context.fillText(detail.slice(0, 28), 160, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, depthTest: false }));
  sprite.scale.set(1.6, 0.48, 1);
  sprite.position.y = TAG_Y;
  sprite.renderOrder = 10;
  return sprite;
}

/** Onde a pessoa está e se é comprovado: endereço do último QR lido, ou o destino da tarefa (estimado). */
function placeOf(task: GalpaoTarefa) {
  if (task.scannedAddress && task.scannedAt) return { address: task.scannedAddress, isProven: true, detail: `QR lido às ${timeOf(task.scannedAt)}` };
  const address = task.toAddress ?? task.fromAddress;
  if (!address) return null;
  return { address, isProven: false, detail: task.startedAt ? `estimado · desde ${timeOf(task.startedAt)}` : "posição estimada" };
}

export class TaskOperatorsLayer {
  private readonly operators = new Map<string, Operator>();

  constructor(
    private readonly deps: { scene: THREE.Scene; sharedMaterials: Set<THREE.Material>; bindEnvironment: (root: THREE.Object3D) => void },
  ) {}

  /** Refaz os operadores pelas tarefas em andamento. Devolve quem ficou no endereço (para a equipe ilustrativa sumir). */
  set(
    snapshot: GalpaoV1 | null,
    warehouse: NerpWarehouseLayer | null,
    looks: Readonly<Record<string, AvatarLook | null>>,
    characters: CharacterFactory | null,
  ): Set<string> {
    const placed = new Set<string>();
    if (!snapshot || !warehouse || !characters) {
      this.clear();
      return placed;
    }
    const shelfByAddress = new Map(snapshot.cells.map((cell) => [normalizeAddress(cell.address), cell.shelfId]));
    const wanted = new Map<string, { task: GalpaoTarefa; place: NonNullable<ReturnType<typeof placeOf>>; key: string }>();
    snapshot.tasks.inProgress.forEach((task) => {
      const place = placeOf(task);
      const person = task.assigneeId ?? task.assigneeFirstName;
      if (!place || !person || wanted.has(person)) return;
      const look = task.assigneeId ? (looks[task.assigneeId] ?? null) : null;
      wanted.set(person, { task, place, key: JSON.stringify([place.address, place.detail, task.assigneeFirstName, look]) });
    });
    this.operators.forEach((operator, person) => {
      if (wanted.get(person)?.key !== operator.key) this.remove(person);
    });
    wanted.forEach(({ task, place, key }, person) => {
      const shelfId = shelfByAddress.get(normalizeAddress(place.address));
      const spot = shelfId ? warehouse.cellFloorFront(shelfId) : null;
      if (!spot) return;
      if (task.assigneeId) placed.add(task.assigneeId);
      if (this.operators.has(person)) return;
      const look = (task.assigneeId ? looks[task.assigneeId] : null) ?? defaultLook(task.assigneeId ?? person);
      const rig = characters.build(look);
      this.deps.bindEnvironment(rig.root);
      rig.root.position.copy(spot.position);
      rig.root.rotation.y = spot.facing;
      const tag = operatorTag(task.assigneeFirstName ?? "Operador", place.detail, place.isProven);
      rig.root.add(tag);
      this.deps.scene.add(rig.root);
      this.operators.set(person, { key, rig, tag });
    });
    return placed;
  }

  update(delta: number) {
    this.operators.forEach((operator) => operator.rig.update(delta, false));
  }

  dispose() {
    this.clear();
  }

  private clear() {
    [...this.operators.keys()].forEach((person) => this.remove(person));
  }

  private remove(person: string) {
    const operator = this.operators.get(person);
    if (!operator) return;
    operator.tag.material.map?.dispose();
    operator.tag.material.dispose();
    operator.rig.root.remove(operator.tag);
    disposeObject(operator.rig.root, this.deps.sharedMaterials);
    this.deps.scene.remove(operator.rig.root);
    this.operators.delete(person);
  }
}
