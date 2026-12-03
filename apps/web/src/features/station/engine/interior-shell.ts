// Parte de cima das paredes e o teto das salas, só nas vistas do avatar (1ª e 3ª pessoa): de dentro, a sala parece
// fechada. Na vista de cima as paredes continuam baixas e sem teto, para enxergar dentro. Teto só de baixo para cima
// (face única): quem olha de fora, por cima, continua vendo a sala.
import * as THREE from "three";
import { DOCK_DOOR_HEIGHT, DOCK_WIDTH, DOOR_WIDTH, FLOOR_TOP, WALL_HEIGHT, roomYaw, type LocalWall, type RoomLayout, type StationLayout } from "../layout/station-layout";
import { withoutSharedWall } from "./build-structure";
import { litMaterial, type StationMaterials } from "./materials";

/** Pé-direito das salas comuns, do piso ao teto. */
export const ROOM_CEILING_M = 3.6;
/** Galpão sem pé-direito no NERP e sem porta-palete: altura de um CD pequeno. */
const WAREHOUSE_CEILING_FALLBACK_M = 9;
/** Folga acima do porta-palete mais alto. */
const WAREHOUSE_CEILING_GAP_M = 1.5;
const WALL_THICKNESS_M = 0.4;
/** Topo do batente da porta (build-structure: viga em 2,55 m com 0,3 m de altura) e do cabeçalho da doca. */
const DOOR_TOP_Y = 2.7;
const DOCK_TOP_Y = FLOOR_TOP + DOCK_DOOR_HEIGHT + 1;

interface Opening {
  along: number;
  width: number;
  topY: number;
}

interface WallSpec {
  wall: LocalWall;
  axis: "x" | "z";
  offset: number;
  length: number;
}

/** Altura do teto do galpão: o pé-direito do NERP, ou o porta-palete mais alto com folga. */
export function warehouseCeilingM(ceilingHeightM: number | null | undefined, tallestRackM: number): number {
  if (ceilingHeightM && ceilingHeightM > ROOM_CEILING_M) return ceilingHeightM;
  return Math.max(WAREHOUSE_CEILING_FALLBACK_M, tallestRackM + WAREHOUSE_CEILING_GAP_M);
}

export class InteriorShell {
  readonly root = new THREE.Group();
  private readonly ceilingMaterial = litMaterial({ color: 0x2b2740, roughness: 0.9, metalness: 0.05, side: THREE.BackSide });
  private readonly ownedMaterials = new Set<THREE.Material>();

  constructor(private readonly materials: StationMaterials) {
    this.root.visible = false;
  }

  /** Refaz para as salas atuais. `ceilingOf` dá o pé-direito de cada sala. */
  build(layout: StationLayout, ceilingOf: (room: RoomLayout) => number) {
    this.clear();
    layout.rooms.filter((room) => !room.isOpenAir).forEach((room) => this.buildRoom(room, ceilingOf(room)));
  }

  setVisible(isVisible: boolean) {
    this.root.visible = isVisible;
  }

  dispose() {
    this.clear();
    this.ceilingMaterial.dispose();
  }

  private clear() {
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.root.clear();
    this.ownedMaterials.forEach((material) => material.dispose());
    this.ownedMaterials.clear();
  }

  private buildRoom(room: RoomLayout, ceilingY: number) {
    const group = new THREE.Group();
    group.position.set(room.cx, 0, room.cz);
    group.rotation.y = roomYaw(room);
    this.root.add(group);
    const wallColor = room.config?.appearance?.wallColor;
    let wallMaterial: THREE.Material = this.materials.wall;
    if (wallColor) {
      wallMaterial = litMaterial({ color: new THREE.Color(wallColor), roughness: 0.7, metalness: 0.15 });
      this.ownedMaterials.add(wallMaterial);
    }
    const top = FLOOR_TOP + ceilingY;
    const halfWidth = room.width / 2;
    const halfDepth = room.depth / 2;
    const towardDoor = room.towardDoor;
    const walls: WallSpec[] = [
      { wall: towardDoor === 1 ? "back" : "front", axis: "x", offset: -halfDepth, length: room.width },
      { wall: towardDoor === 1 ? "front" : "back", axis: "x", offset: halfDepth, length: room.width },
      { wall: "left", axis: "z", offset: -halfWidth, length: room.depth },
      { wall: "right", axis: "z", offset: halfWidth, length: room.depth },
    ];
    const wallTop = FLOOR_TOP + WALL_HEIGHT;
    walls.forEach((wall) => {
      const openings: Opening[] = [
        ...room.doors.filter((door) => door.wall === wall.wall).map((door) => ({ along: door.along, width: DOOR_WIDTH, topY: DOOR_TOP_Y })),
        ...(room.docks ?? []).filter((dock) => dock.wall === wall.wall).map((dock) => ({ along: dock.along, width: DOCK_WIDTH, topY: DOCK_TOP_Y })),
      ].sort((first, second) => first.along - second.along);
      // Trechos de parede: em cima da parede baixa (cheia) e em cima de cada vão (a partir do topo do batente).
      const pieces: { from: number; to: number; bottom: number }[] = [];
      let start = -wall.length / 2;
      openings.forEach((opening) => {
        pieces.push({ from: start, to: opening.along - opening.width / 2, bottom: wallTop });
        pieces.push({ from: opening.along - opening.width / 2, to: opening.along + opening.width / 2, bottom: opening.topY });
        start = opening.along + opening.width / 2;
      });
      pieces.push({ from: start, to: wall.length / 2, bottom: wallTop });
      // Trecho encostado na vizinha: a parede alta única também é dela.
      const kept = withoutSharedWall([[-wall.length / 2, wall.length / 2]], room.sharedWalls, wall.wall);
      pieces
        .flatMap((piece) =>
          kept.flatMap(([keptFrom, keptTo]) => {
            const from = Math.max(piece.from, keptFrom);
            const to = Math.min(piece.to, keptTo);
            return to > from ? [{ ...piece, from, to }] : [];
          }),
        )
        .filter((piece) => piece.to - piece.from > 0.05 && top - piece.bottom > 0.05)
        .forEach((piece) => {
          const length = piece.to - piece.from;
          const center = (piece.from + piece.to) / 2;
          const height = top - piece.bottom;
          const y = piece.bottom + height / 2;
          const size: [number, number, number] = wall.axis === "x" ? [length, height, WALL_THICKNESS_M] : [WALL_THICKNESS_M, height, length];
          const position: [number, number, number] = wall.axis === "x" ? [center, y, wall.offset] : [wall.offset, y, center];
          this.addPart(group, size, position, wallMaterial);
        });
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.depth), this.ceilingMaterial);
    // Plano deitado com a face para baixo: o lado de trás (BackSide) é o que aparece de dentro.
    ceiling.rotation.x = -Math.PI / 2;
    ceiling.position.y = top;
    group.add(ceiling);
  }

  private addPart(group: THREE.Group, size: [number, number, number], position: [number, number, number], material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    // Sem sombra: o teto e a parede alta escureceriam o chão da sala inteira.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}
