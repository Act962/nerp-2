// Móveis que eram desenhados pela sala, agora itens da estação (spec 0131, seção 15). Cada um repete o desenho que a
// sala fazia (antigo `furnish-room.ts`) em volta do próprio centro, com a frente para +z (o lado das pessoas): posto onde a sala punha, fica
// igual ao de antes. Modelos .glb vêm já carregados pela biblioteca (`cloneFurniture`).
import * as THREE from "three";
import { ROOM_KINDS } from "../layout/room-kinds";
import { MEETING_TABLE_LENGTHS, PARTITION_LENGTHS, ROOM_RUG_KINDS, STALL_WIDTHS } from "../layout/decor-catalog";
import { FLOOR_TOP } from "../layout/station-layout";
import { ORBITA_PALETTE, glowMaterial, litMaterial } from "./materials";
import type { FurnitureName } from "./model-library";
import { addBox, addCylinder } from "./primitives";

const CHAIR_SCALE: [number, number, number] = [1.1, 0.6, 1.1];
const SPACE_CHAIR_SCALE: [number, number, number] = [1.7, 1.2, 1.7];

/** Materiais dos móveis da sala, um jogo por biblioteca: todos os itens iguais dividem os mesmos. */
export class RoomPieceMaterials {
  readonly wall = litMaterial({ color: ORBITA_PALETTE.wall, metalness: 0.15, roughness: 0.7 });
  readonly dark = litMaterial({ color: ORBITA_PALETTE.dark, metalness: 0.3, roughness: 0.6 });
  readonly white = litMaterial({ color: ORBITA_PALETTE.white, roughness: 0.55 });
  readonly woodLight = litMaterial({ color: 0xb98457, roughness: 0.7 });
  readonly metal = litMaterial({ color: ORBITA_PALETTE.metal, metalness: 0.75, roughness: 0.3 });
  readonly screen = litMaterial({ color: 0x10303a, emissive: 0x3de0f0, emissiveIntensity: 1.8, roughness: 0.2 });
  readonly glow = glowMaterial({ color: new THREE.Color(0x3de0f0).multiplyScalar(2.2) });
  readonly counterTop = litMaterial({ color: 0xe9e7f2 });
  readonly counterBody = litMaterial({ color: 0x3a3f63 });
  readonly glass = litMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.28, depthWrite: false, roughness: 0.05, metalness: 0.3, envMapIntensity: 1.4 });
  readonly glassEdge = glowMaterial({ color: new THREE.Color(0x3de0f0).multiplyScalar(2.2) });
  readonly laptopBody = litMaterial({ color: 0x8a91ad });
  readonly laptopScreen = litMaterial({ color: 0x10303a, emissive: 0x3de0f0, emissiveIntensity: 1.8, roughness: 0.2 });
  readonly stall = litMaterial({ color: 0x9fb5c9 });
  readonly fieldBoard = litMaterial({ color: 0xd9f0d4 });
  readonly agendaSlot = litMaterial({ color: 0xd9d3ee });
  readonly safeWheel = litMaterial({ color: 0xf2c230 });
  readonly pad = litMaterial({ color: 0x3de0f0, emissive: 0x3de0f0, emissiveIntensity: 0.5 });
  readonly padRing = glowMaterial({ color: 0x9ff3ff });
  readonly notes = ["#3de0f0", "#ffc93c", "#ff8a3d", "#43d17a"].map((color) => litMaterial({ color: new THREE.Color(color) }));
  private readonly accents = new Map<string, THREE.MeshStandardMaterial>();
  private readonly rugs = new Map<string, THREE.MeshStandardMaterial>();

  /** Faixa na cor do tipo de sala (Comercial, Agenda). */
  accent(kind: keyof typeof ROOM_KINDS): THREE.MeshStandardMaterial {
    const color = ROOM_KINDS[kind].color;
    let material = this.accents.get(color);
    if (!material) {
      material = litMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.35 });
      this.accents.set(color, material);
    }
    return material;
  }

  rug(kind: keyof typeof ROOM_KINDS): THREE.MeshStandardMaterial {
    let material = this.rugs.get(kind);
    if (!material) {
      material = litMaterial({ color: new THREE.Color(ROOM_KINDS[kind].color).lerp(new THREE.Color(0xffffff), 0.45) });
      this.rugs.set(kind, material);
    }
    return material;
  }

  dispose() {
    const own = Object.values(this).filter((value): value is THREE.Material => value instanceof THREE.Material);
    [...own, ...this.notes, ...this.accents.values(), ...this.rugs.values()].forEach((material) => material.dispose());
  }
}

type CloneFurniture = (name: FurnitureName) => THREE.Object3D | null;
type Builder = (group: THREE.Group, materials: RoomPieceMaterials, furniture: CloneFurniture) => void;

/** Modelo .glb no centro da peça, com a escala e o giro que a sala usava. */
function addModel(group: THREE.Group, furniture: CloneFurniture, name: FurnitureName, scale: number | [number, number, number], rotationY = 0, x = 0, z = 0) {
  const model = furniture(name);
  if (!model) return;
  if (Array.isArray(scale)) model.scale.set(...scale);
  else model.scale.setScalar(scale);
  model.position.set(x, 0, z);
  model.rotation.y = rotationY;
  model.userData.isFurnitureModel = true;
  group.add(model);
}

const GUICHE_SLOT = 3;
const GUICHE_DEPTH = 1;

const BUILDERS: Record<string, Builder> = {
  guiche: (group, materials) => {
    addBox(group, GUICHE_SLOT, 0.6, GUICHE_DEPTH, materials.counterBody, 0, 0.55, 0);
    addBox(group, GUICHE_SLOT, 0.1, GUICHE_DEPTH + 0.15, materials.counterTop, 0, 0.88, 0);
    addBox(group, GUICHE_SLOT, 0.06, 0.06, materials.glow, 0, 0.32, GUICHE_DEPTH / 2 + 0.02);
    addBox(group, 0.8, 0.04, 0.5, materials.laptopBody, 0, 0.95, -0.12);
    const screen = addBox(group, 0.8, 0.5, 0.04, materials.laptopScreen, 0, 1.19, -0.05, Math.PI);
    screen.rotation.x = -0.25;
    addBox(group, 0.5, 0.03, 0.18, materials.dark, 0, 0.95, -0.38);
    const paneWidth = (GUICHE_SLOT - 0.9) / 2;
    [-1, 1].forEach((side) => {
      addBox(group, paneWidth, 0.75, 0.04, materials.glass, side * (0.45 + paneWidth / 2), 1.32, GUICHE_DEPTH / 2 - 0.05);
      addBox(group, paneWidth, 0.03, 0.06, materials.glassEdge, side * (0.45 + paneWidth / 2), 1.7, GUICHE_DEPTH / 2 - 0.05);
      addBox(group, 0.05, 0.85, GUICHE_DEPTH + 0.1, materials.glass, (side * GUICHE_SLOT) / 2, 1.36, 0);
      addBox(group, 0.07, 0.03, GUICHE_DEPTH + 0.1, materials.glassEdge, (side * GUICHE_SLOT) / 2, 1.79, 0);
    });
  },
  "attendant-chair": (group, _materials, furniture) => addModel(group, furniture, "kenney:chair-armrest-headrest", SPACE_CHAIR_SCALE),
  "waiting-chair": (group, _materials, furniture) => addModel(group, furniture, "kenney:chair-armrest", SPACE_CHAIR_SCALE),
  "queue-marker": (group, materials) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 28), materials.glow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.27;
    group.add(ring);
  },
  "wall-screen": (group, materials) => {
    addBox(group, 2.4, 1.2, 0.12, materials.screen, 0, 1.6, 0);
  },
  "wall-screen-large": (group, materials) => {
    addBox(group, 4, 2, 0.12, materials.screen, 0, 1.7, 0);
  },
  workstation: (group, materials, furniture) => {
    addModel(group, furniture, "kenney:table", [1.82, 1.9, 1.67]);
    addBox(group, 0.36, 0.03, 0.24, materials.metal, 0, 1.03, -0.25);
    addBox(group, 0.07, 0.22, 0.07, materials.metal, 0, 1.14, -0.25);
    addBox(group, 0.9, 0.55, 0.08, materials.screen, 0, 1.5, -0.25);
  },
  "sales-desk": (group, materials, furniture) => {
    addModel(group, furniture, "kenney:table-large", [1.79, 1.8, 0.94], Math.PI);
    addBox(group, 2.5, 0.06, 0.04, materials.accent("sales"), 0, 0.94, 0.44);
    addBox(group, 0.8, 0.5, 0.08, materials.screen, -0.5, 1.26, -0.15, Math.PI);
  },
  stool: (group, _materials, furniture) => addModel(group, furniture, "chair_stool", CHAIR_SCALE),
  whiteboard: (group, materials) => {
    addBox(group, 3, 1.6, 0.15, materials.white, 0, 1.4, 0);
    materials.notes.forEach((note, index) => addBox(group, 0.6, 0.35, 0.06, note, -1 + index * 0.66, 1.6, 0.1));
  },
  "field-board": (group, materials) => {
    addBox(group, 5, 2, 0.15, materials.fieldBoard, 0, 1.5, 0);
  },
  "agenda-counter": (group, materials) => {
    addBox(group, 5, 1.05, 0.9, materials.woodLight, 0, 0.78, 0);
    addBox(group, 5.1, 0.12, 1.05, materials.accent("agenda"), 0, 1.32, 0);
  },
  "agenda-board": (group, materials) => {
    addBox(group, 4.4, 2.4, 0.15, materials.white, 0, 1.6, 0);
    for (let column = 0; column < 4; column++)
      for (let row = 0; row < 3; row++)
        addBox(group, 0.9, 0.55, 0.06, (column + row) % 3 ? materials.agendaSlot : materials.accent("agenda"), -1.55 + column * 1.03, 0.95 + row * 0.7, 0.1);
  },
  safe: (group, materials) => {
    addBox(group, 2.2, 2.2, 1.4, materials.metal, 0, 1.35, 0);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 8, 20), materials.safeWheel);
    wheel.position.set(0, 1.4, 0.72);
    wheel.userData.animation = "spin";
    group.add(wheel);
  },
  "file-cabinet-tall": (group, _materials, furniture) => addModel(group, furniture, "kenney:container-tall", [2, 2, 1.2]),
  "file-cabinet-wide": (group, _materials, furniture) => addModel(group, furniture, "kenney:container-wide", [2, 2, 1.2]),
  "round-table": (group, materials) => {
    addCylinder(group, 1.1, 1.1, 0.12, materials.white, 0, 0.88, 0, 24);
    addCylinder(group, 0.15, 0.3, 0.6, materials.dark, 0, 0.55, 0);
  },
  "wood-chair": (group, _materials, furniture) => addModel(group, furniture, "chair_A_wood", CHAIR_SCALE),
  "couch-large": (group, _materials, furniture) => addModel(group, furniture, "couch_pillows", 0.8),
  "tall-locker": (group, _materials, furniture) => addModel(group, furniture, "kenney:container-tall", [2, 2.67, 1.67]),
  sink: (group, materials) => {
    addBox(group, 1.4, 0.8, 0.6, materials.white, 0, 0.65, 0);
  },
  "arrival-pad": (group, materials) => {
    addCylinder(group, 1.6, 1.7, 0.16, materials.pad, 0, 0.33, 0, 28);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.08, 6, 40), materials.padRing);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.45;
    ring.userData.animation = "pulse";
    group.add(ring);
  },
  "holo-table": (group, _materials, furniture) => addModel(group, furniture, "kenney:table-display-planet", 2.2),
};

MEETING_TABLE_LENGTHS.forEach((length) => {
  BUILDERS[`meeting-table-${length}`] = (group, _materials, furniture) => addModel(group, furniture, "table_medium_long", [length / 3, 0.69, 1.2]);
});
PARTITION_LENGTHS.forEach((length) => {
  BUILDERS[`partition-${length}`] = (group, materials) => {
    addBox(group, 0.25, 1.6, length, materials.wall, 0, 1.05, 0);
  };
});
STALL_WIDTHS.forEach((width) => {
  BUILDERS[`restroom-stall-${width}`] = (group, materials) => {
    addBox(group, width, 1.6, 1.6, materials.stall, 0, 1.05, 0);
  };
});
ROOM_RUG_KINDS.forEach((kind) => {
  BUILDERS[`room-rug-${kind}`] = (group, materials) => {
    addBox(group, 7, 0.03, 4.2, materials.rug(kind), 0, 0.265, 0);
  };
});

/** Móvel da sala pela chave do catálogo; `null` se a chave não é deste arquivo. */
export function buildRoomPiece(itemKey: string, materials: RoomPieceMaterials, furniture: CloneFurniture): THREE.Group | null {
  const builder = BUILDERS[itemKey];
  if (!builder) return null;
  const group = new THREE.Group();
  builder(group, materials, furniture);
  // As alturas acima são as da sala (do chão do mundo); o item é posto em cima do piso, em `FLOOR_TOP`.
  group.children.forEach((child) => {
    if (!child.userData.isFurnitureModel) child.position.y -= FLOOR_TOP;
  });
  return group;
}
