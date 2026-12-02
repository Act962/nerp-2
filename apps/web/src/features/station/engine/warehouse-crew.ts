// Equipe do galpão (spec 0134): quem opera cada equipamento (empilhadeira, retrátil, manual, transpaleteira) e quem
// trabalha em cada posto de separação aparece nele, com o avatar e o primeiro nome, como os atendentes nas cadeiras.
// Vem dos móveis com função "Operador do equipamento" e "Posto de estoquista" e da pessoa escolhida em cada um.
import * as THREE from "three";
import { CREW_ROLES, type ItemRole } from "../layout/decor-catalog";
import type { PlacedDecor } from "../layout/decor-placement";
import { FLOOR_TOP } from "../layout/station-layout";
import { defaultLook } from "../lib/avatar-look";
import type { CharacterFactory, CharacterRig } from "./character";
import { deskNameTag } from "./decor-layer";
import { disposeObject } from "./primitives";

/** Onde a pessoa fica em cada equipamento, no sistema do próprio item (frente = +z), e se vai sentada. */
interface CrewSpot {
  x: number;
  y: number;
  z: number;
  /** Giro a mais em relação à frente do item (π = de costas para a frente, olhando para a bancada). */
  turn: number;
  isSeated: boolean;
  /** Altura da plaquinha de nome acima dos pés da pessoa: acima do teto da cabine, quando há. */
  tagY: number;
}

const SPOTS: Record<string, CrewSpot> = {
  forklift: { x: 0, y: 0.55, z: -0.5, turn: 0, isSeated: true, tagY: 1.95 },
  "reach-truck": { x: 0, y: 0.15, z: -0.75, turn: 0, isSeated: false, tagY: 2.05 },
  "manual-stacker": { x: 0, y: 0, z: -1.45, turn: 0, isSeated: false, tagY: 2.15 },
  "pallet-jack": { x: 0, y: 0, z: -1.35, turn: 0, isSeated: false, tagY: 2.15 },
  "picking-table": { x: 0, y: 0, z: 0.75, turn: Math.PI, isSeated: false, tagY: 2.15 },
};
const DEFAULT_SPOT: CrewSpot = { x: 0, y: 0, z: 0.9, turn: Math.PI, isSeated: false, tagY: 2.15 };

interface CrewMember {
  key: string;
  userId: string;
  rig: CharacterRig;
  tag: THREE.Sprite;
}

export class WarehouseCrew {
  private readonly members = new Map<string, CrewMember>();
  /** Quem está com tarefa em andamento no NERP aparece no endereço da tarefa (spec 0137), não no equipamento. */
  private hiddenUserIds: ReadonlySet<string> = new Set();

  constructor(
    private readonly deps: { scene: THREE.Scene; sharedMaterials: Set<THREE.Material>; bindEnvironment: (root: THREE.Object3D) => void },
  ) {}

  /** Refaz a equipe pelos móveis com função: quem saiu some, quem mudou de equipamento ou de avatar é refeito. */
  set(items: readonly (PlacedDecor & { role: ItemRole })[], characters: CharacterFactory | null) {
    const crewItems = characters ? items.filter((item) => CREW_ROLES.includes(item.role) && item.roleUserId) : [];
    const wanted = new Map(crewItems.map((item) => [item.id, item]));
    this.members.forEach((member, itemId) => {
      const item = wanted.get(itemId);
      if (item && member.key === memberKey(item)) return;
      this.remove(itemId);
    });
    crewItems.forEach((item) => {
      if (this.members.has(item.id) || !characters) return;
      const spot = SPOTS[item.itemKey] ?? DEFAULT_SPOT;
      const yaw = (item.quarterTurns * Math.PI) / 2;
      const rig = characters.build(item.roleUserLook ?? defaultLook(item.roleUserId!));
      rig.setSeated(spot.isSeated);
      this.deps.bindEnvironment(rig.root);
      // Mesmo giro do item: (x, z) local vira mundo como a rotação em y do Three.js.
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      rig.root.position.set(item.x + spot.x * cos + spot.z * sin, FLOOR_TOP + spot.y, item.z - spot.x * sin + spot.z * cos);
      rig.root.rotation.y = yaw + spot.turn;
      const tag = deskNameTag(item.roleUserName ?? "Operador");
      tag.position.y = spot.tagY;
      // O nome fica por cima de cabeça, teto da cabine e porta-palete, como as etiquetas da Produção.
      tag.material.depthTest = false;
      tag.renderOrder = 10;
      rig.root.add(tag);
      this.deps.scene.add(rig.root);
      this.members.set(item.id, { key: memberKey(item), userId: item.roleUserId!, rig, tag });
    });
    this.applyHidden();
  }

  setHiddenUserIds(userIds: ReadonlySet<string>) {
    this.hiddenUserIds = userIds;
    this.applyHidden();
  }

  private applyHidden() {
    this.members.forEach((member) => {
      member.rig.root.visible = !this.hiddenUserIds.has(member.userId);
    });
  }

  update(delta: number) {
    this.members.forEach((member) => member.rig.update(delta, false));
  }

  dispose() {
    [...this.members.keys()].forEach((itemId) => this.remove(itemId));
  }

  private remove(itemId: string) {
    const member = this.members.get(itemId);
    if (!member) return;
    member.tag.material.map?.dispose();
    member.tag.material.dispose();
    member.rig.root.remove(member.tag);
    disposeObject(member.rig.root, this.deps.sharedMaterials);
    this.deps.scene.remove(member.rig.root);
    this.members.delete(itemId);
  }
}

/** O que, mudando, refaz o boneco: lugar, giro, equipamento, pessoa e avatar. */
const memberKey = (item: PlacedDecor & { role: ItemRole }) =>
  JSON.stringify([item.itemKey, item.x, item.z, item.quarterTurns, item.roleUserId, item.roleUserName, item.roleUserLook ?? null]);
