// Atendentes sentados no balcão do NasaChat (spec 0130). O motor pergunta aqui onde fica o guichê de cada um
// para levar o lead atendido até lá; quem está com a estação aberta não senta, anda (RF-8). Desde a spec 0131
// (seção 15) os lugares são os móveis com a função "Cadeira de atendente", onde quer que estejam.
import * as THREE from "three";
import type { AvatarLook } from "../lib/avatar-look";
import type { RoomLayout } from "../layout/station-layout";
import type { CharacterFactory, CharacterRig } from "./character";
import { disposeObject } from "./primitives";

/** O pacote não tem cadeira na altura do quadril do personagem: a raiz sobe um pouco ao sentar (protótipo v33). */
export const SEATED_LIFT = 0.08;

export interface CounterAttendantInput {
  userId: string;
  name: string;
  look: AvatarLook;
  servingLeadId: string | null;
  servingOverflow: number;
}

export type CounterLabel =
  | { kind: "attendant"; userId: string; name: string; x: number; y: number }
  | { kind: "overflow"; count: number; x: number; y: number };

/** Cadeira de atendente da sala: lugar, para onde olha e de quem é (`null` = qualquer atendente). */
export interface AttendantSeat {
  x: number;
  z: number;
  yaw: number;
  userId: string | null;
}

/** Lugar da fila: marca de fila (de pé) ou cadeira de espera (sentado). */
export interface QueuePlace {
  x: number;
  z: number;
  yaw: number;
  isSeat: boolean;
}

/** Os lugares da sala de Atendimento, lidos dos móveis com função. */
export interface ChatSpots {
  seats: AttendantSeat[];
  queue: QueuePlace[];
}

/** O cliente atendido fica de pé à frente da cadeira, do outro lado do balcão (spec 0131, RF-58). */
const WINDOW_DISTANCE = 2.6;

interface SeatedAttendant {
  name: string;
  lookKey: string;
  rig: CharacterRig;
  seat: AttendantSeat;
}

interface ChatCounterDeps {
  scene: THREE.Scene;
  sharedMaterials: ReadonlySet<THREE.Material>;
  bindEnvironment: (root: THREE.Object3D) => void;
  toScreen: (x: number, y: number, z: number) => { x: number; y: number };
}

export class ChatCounterLayer {
  private readonly seated = new Map<string, SeatedAttendant>();
  private seatByUserId = new Map<string, AttendantSeat>();
  private overflow = 0;
  private hiddenUserIds: ReadonlySet<string> = new Set();
  private isChatVisible = false;

  constructor(private readonly deps: ChatCounterDeps) {}

  /**
   * Cada atendente senta na cadeira com o nome dele; quem não tem cadeira própria ocupa uma livre, na ordem recebida
   * (RF-3 e spec 0131, RF-58). Cadeira de alguém que não está atendendo agora fica livre. Sem cadeira: "+N atendentes".
   */
  setAttendants(chat: RoomLayout | null, characters: CharacterFactory | null, attendants: readonly CounterAttendantInput[], seats: readonly AttendantSeat[]) {
    if (!chat || !characters) {
      this.clear();
      return;
    }
    const attendantIds = new Set(attendants.map((attendant) => attendant.userId));
    const seatByUserId = new Map<string, AttendantSeat>();
    seats.forEach((seat) => {
      if (seat.userId && attendantIds.has(seat.userId) && !seatByUserId.has(seat.userId)) seatByUserId.set(seat.userId, seat);
    });
    const taken = new Set(seatByUserId.values());
    const free = seats.filter((seat) => !taken.has(seat));
    attendants.forEach((attendant) => {
      if (seatByUserId.has(attendant.userId)) return;
      const seat = free.shift();
      if (seat) seatByUserId.set(attendant.userId, seat);
    });
    const shown = attendants.filter((attendant) => seatByUserId.has(attendant.userId));
    this.overflow = attendants.length - shown.length;
    this.seatByUserId = seatByUserId;
    this.seated.forEach((seat, userId) => {
      if (this.seatByUserId.has(userId)) return;
      disposeObject(seat.rig.root, this.deps.sharedMaterials);
      this.seated.delete(userId);
    });
    shown.forEach((attendant) => {
      const chair = seatByUserId.get(attendant.userId)!;
      const lookKey = JSON.stringify(attendant.look);
      let seat = this.seated.get(attendant.userId);
      if (seat && seat.lookKey !== lookKey) {
        disposeObject(seat.rig.root, this.deps.sharedMaterials);
        seat = undefined;
      }
      if (!seat) {
        const rig = characters.build(attendant.look);
        rig.setSeated(true);
        this.deps.bindEnvironment(rig.root);
        rig.root.visible = false;
        this.deps.scene.add(rig.root);
        seat = { name: attendant.name, lookKey, rig, seat: chair };
        this.seated.set(attendant.userId, seat);
      }
      seat.name = attendant.name;
      seat.seat = chair;
      seat.rig.root.position.set(chair.x, SEATED_LIFT, chair.z);
      seat.rig.root.rotation.y = chair.yaw;
    });
  }

  /** Guichê do atendente, ou `null` se ele não tem cadeira (passou das cadeiras ou saiu da lista). */
  windowSpotOf(userId: string): THREE.Vector3 | null {
    const seat = this.seatByUserId.get(userId);
    if (!seat) return null;
    return new THREE.Vector3(seat.x + Math.sin(seat.yaw) * WINDOW_DISTANCE, 0, seat.z + Math.cos(seat.yaw) * WINDOW_DISTANCE);
  }

  update(delta: number, isChatVisible: boolean, hiddenUserIds: ReadonlySet<string>) {
    this.isChatVisible = isChatVisible;
    this.hiddenUserIds = hiddenUserIds;
    this.seated.forEach((seat, userId) => {
      seat.rig.root.visible = isChatVisible && !hiddenUserIds.has(userId);
      if (seat.rig.root.visible) seat.rig.update(delta, false);
    });
  }

  labels(chat: RoomLayout | null): CounterLabel[] {
    if (!chat || !this.isChatVisible) return [];
    const labels: CounterLabel[] = [];
    this.seated.forEach((seat, userId) => {
      if (this.hiddenUserIds.has(userId)) return;
      labels.push({ kind: "attendant", userId, name: seat.name, ...this.deps.toScreen(seat.seat.x, 2.1, seat.seat.z) });
    });
    if (this.overflow > 0) {
      // Ao lado da última cadeira; sem cadeira nenhuma, no meio da sala.
      const last = [...this.seatByUserId.values()].pop();
      const { x, z } = last ? { x: last.x + Math.cos(last.yaw) * 1.4, z: last.z - Math.sin(last.yaw) * 1.4 } : { x: chat.cx, z: chat.cz };
      labels.push({ kind: "overflow", count: this.overflow, ...this.deps.toScreen(x, 1.6, z) });
    }
    return labels;
  }

  clear() {
    this.seated.forEach((seat) => disposeObject(seat.rig.root, this.deps.sharedMaterials));
    this.seated.clear();
    this.seatByUserId.clear();
    this.overflow = 0;
  }
}
