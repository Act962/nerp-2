// Uma sala de NasaChat na estação: fila de leads (spec 0121), balcão com atendentes e guichês (spec 0130). Cada sala de
// chat tem a sua, com os leads do número dela ou de todos os funis (spec 0131, RF-7).
import * as THREE from "three";
import { leadLook } from "../lib/avatar-look";
import { doorWaypoints, localToWorld, worldToLocal, type Point2, type RoomLayout } from "../layout/station-layout";
import type { CharacterFactory, CharacterRig } from "./character";
import { ChatCounterLayer, SEATED_LIFT, type ChatSpots, type CounterAttendantInput, type CounterLabel, type QueuePlace } from "./chat-counter-layer";
import { disposeObject } from "./primitives";

const QUEUE_WALK_SPEED = 3.4;

/** Lead esperando resposta no chat (spec 0121, RF-10): só o que o motor precisa para desenhar a fila. */
export interface QueueLeadInput {
  id: string;
  name: string;
}

/** Lead no guichê de um atendente (spec 0130, RF-5). */
export interface ServingLeadInput extends QueueLeadInput {
  attendantId: string;
}

/** O que a interface manda para uma sala de chat a cada leitura dos indicadores. */
export interface ChatRoomInput {
  waiting: readonly QueueLeadInput[];
  /** Quantos esperam além dos que cabem na sala ("+N aguardando"). */
  overflow: number;
  serving: readonly ServingLeadInput[];
  attendants: readonly CounterAttendantInput[];
}

/** Ponto da tela por cima de um lead da fila, ou da etiqueta "+N aguardando" (`id` = null). */
export interface QueueLabel {
  key: string;
  id: string | null;
  overflow: number;
  x: number;
  y: number;
}

/** Ponto da tela por cima do lead num guichê, com o primeiro nome de quem atende. */
export interface ServingLabel {
  id: string;
  x: number;
  y: number;
}

/** Lead da fila: entra pelo portal, anda até o lugar dele e, quando é atendido, sai pelo portal. */
interface QueueLead {
  name: string;
  rig: CharacterRig;
  position: THREE.Vector3;
  route: THREE.Vector3[];
  state: "arriving" | "waiting" | "leaving";
  isHidden: boolean;
  /** Sai andando até a entrada do terreno, sem portal (RF-40). */
  isLeavingByGate: boolean;
  /** Atendente do guichê em que o lead está (spec 0130); `null` = espera na fila. */
  attendantId: string | null;
  /** Lugar da fila (cadeira ou marca); `null` no guichê. */
  place: QueuePlace | null;
}

export interface ChatRoomSceneDeps {
  scene: THREE.Scene;
  sharedMaterials: ReadonlySet<THREE.Material>;
  bindEnvironment: (root: THREE.Object3D) => void;
  toScreen: (x: number, y: number, z: number) => { x: number; y: number };
  /** Abre o portal no ponto; `onOpen` roda quando o clarão sobe. */
  openPortal: (x: number, z: number, onOpen: () => void) => void;
  /** Personagem que está indo embora: o motor ainda o anima até o portal liberar. */
  retire: (rig: CharacterRig, onGone: (release: () => void) => void) => void;
  /** Ponto logo dentro da entrada de pessoas do terreno mais perto (RF-39); `null` = a estação não tem. */
  peopleGate: (near: Point2) => Point2 | null;
  /** Caminho a pé entre dois pontos, desviando de paredes e móveis; `null` = sem caminho. */
  walkRoute: (from: Point2, to: Point2) => Point2[] | null;
  /** Cadeiras de atendente e lugares da fila da sala, vindos dos móveis com função (spec 0131, seção 15). */
  spots: () => ChatSpots;
}

const toFloorPoint = (point: { x: number; z: number }) => new THREE.Vector3(point.x, 0, point.z);

export class ChatRoomScene {
  private readonly counter: ChatCounterLayer;
  private readonly leads = new Map<string, QueueLead>();
  private input: ChatRoomInput = { waiting: [], overflow: 0, serving: [], attendants: [] };
  private places: QueuePlace[] = [];

  constructor(
    readonly room: RoomLayout,
    private readonly characters: CharacterFactory,
    private readonly deps: ChatRoomSceneDeps,
  ) {
    this.counter = new ChatCounterLayer(deps);
  }

  /** Onde estão os leads da sala (para não atravessar ninguém). */
  peoplePositions(): THREE.Vector3[] {
    return [...this.leads.values()].filter((lead) => !lead.isHidden && lead.rig.root.visible).map((lead) => lead.position);
  }

  /**
   * Atendentes antes da fila: o guichê de cada lead atendido depende do posto do atendente (spec 0130).
   * `appearInPlace`: primeira leitura (ou estação remontada), quem já está na fila aparece direto no lugar (RF-40).
   */
  set(input: ChatRoomInput, appearInPlace = false) {
    const spots = this.deps.spots();
    // A sala acabou de ganhar lugares (os móveis chegaram depois dos dados): quem já espera aparece no lugar.
    const isFirstPlaces = this.places.length === 0 && spots.queue.length > 0;
    this.places = spots.queue;
    const shown = input.waiting.slice(0, this.places.length);
    this.input = { ...input, waiting: shown, overflow: input.overflow + input.waiting.length - shown.length };
    this.counter.setAttendants(this.room, this.characters, input.attendants, spots.seats);
    const room = this.room;
    const door = doorWaypoints(room);
    const targets = new Map<string, { input: QueueLeadInput; spot: THREE.Vector3; attendantId: string | null; place: QueuePlace | null }>();
    this.input.waiting.forEach((lead, index) => {
      const place = this.places[index];
      targets.set(lead.id, { input: lead, spot: new THREE.Vector3(place.x, 0, place.z), attendantId: null, place });
    });
    // Atendente sem cadeira (passou das cadeiras): o lead dele não tem guichê para ir e não aparece (RF-3).
    input.serving.forEach((lead) => {
      const spot = this.counter.windowSpotOf(lead.attendantId);
      if (spot) targets.set(lead.id, { input: lead, spot, attendantId: lead.attendantId, place: null });
    });
    const shouldAppearInPlace = appearInPlace || isFirstPlaces;
    const gate = this.deps.peopleGate(door.outside);
    this.leads.forEach((lead, id) => {
      if (targets.has(id) || lead.state === "leaving") return;
      lead.state = "leaving";
      lead.route = [door.inside, door.outside].map(toFloorPoint);
      // Com entrada no terreno, vai a pé até ela e some lá (RF-40).
      const toGate = gate ? this.deps.walkRoute(door.outside, gate) : null;
      if (toGate) {
        lead.route.push(...toGate.map(toFloorPoint));
        lead.isLeavingByGate = true;
      }
    });
    targets.forEach(({ input: leadInput, spot, attendantId, place }, id) => {
      const existing = this.leads.get(id);
      if (existing && existing.state !== "leaving") {
        existing.name = leadInput.name;
        existing.place = place;
        if (existing.attendantId !== attendantId) {
          // Da fila para o guichê (ou de volta): pelo corredor do meio da sala, sem atravessar as cadeiras (RF-6).
          existing.route = this.aisleRoute(existing.position, spot);
          existing.attendantId = attendantId;
          return;
        }
        const currentTarget = existing.route[existing.route.length - 1] ?? existing.position;
        if (currentTarget.distanceTo(spot) < 0.05) return;
        // Trocou de cadeira: pelo corredor do meio, sem atravessar as fileiras.
        existing.route = this.aisleRoute(existing.position, spot);
        return;
      }
      if (existing) {
        disposeObject(existing.rig.root, this.deps.sharedMaterials);
        this.leads.delete(id);
      }
      const rig = this.characters.build(leadLook(id));
      this.deps.bindEnvironment(rig.root);
      rig.root.visible = false;
      this.deps.scene.add(rig.root);
      const inside = toFloorPoint(door.inside);
      const lead: QueueLead = {
        name: leadInput.name,
        rig,
        position: new THREE.Vector3(door.outside.x, 0, door.outside.z),
        route: [inside, ...this.aisleRoute(inside, spot)],
        state: "arriving",
        isHidden: true,
        isLeavingByGate: false,
        attendantId,
        place,
      };
      this.leads.set(id, lead);
      if (shouldAppearInPlace) {
        lead.position.copy(spot);
        lead.route = [];
        lead.state = "waiting";
        lead.isHidden = false;
        return;
      }
      // Com entrada no terreno, o cliente chega por ela e anda até a sala (RF-40).
      const fromGate = gate ? this.deps.walkRoute(gate, door.outside) : null;
      if (gate && fromGate) {
        lead.position.set(gate.x, 0, gate.z);
        lead.route = [...fromGate.map(toFloorPoint), ...lead.route];
        lead.isHidden = false;
        return;
      }
      this.deps.openPortal(door.outside.x, door.outside.z, () => {
        lead.isHidden = false;
      });
    });
  }

  update(delta: number, isVisible: boolean, walkingUserIds: ReadonlySet<string>) {
    this.counter.update(delta, isVisible, walkingUserIds);
    this.leads.forEach((lead, id) => {
      const target = lead.route[0];
      let isWalking = false;
      if (target && !lead.isHidden) {
        const toTarget = target.clone().sub(lead.position).setY(0);
        const distance = toTarget.length();
        const stride = QUEUE_WALK_SPEED * delta;
        if (distance <= stride) {
          lead.position.copy(target);
          lead.route.shift();
        } else {
          lead.position.addScaledVector(toTarget.normalize(), stride);
          lead.rig.root.rotation.y = Math.atan2(toTarget.x, toTarget.z);
          isWalking = true;
        }
      }
      if (!lead.route.length && lead.state === "arriving") lead.state = "waiting";
      if (lead.state === "waiting" && !lead.route.length && lead.place) lead.rig.root.rotation.y = lead.place.yaw;
      // Chegou ao corredor depois de atendido: some no portal e só então é liberado.
      if (lead.state === "leaving" && !lead.route.length && !lead.isHidden) {
        lead.isHidden = true;
        this.leads.delete(id);
        this.deps.retire(lead.rig, (release) => (lead.isLeavingByGate ? release() : this.deps.openPortal(lead.position.x, lead.position.z, release)));
        return;
      }
      // Na fila, espera sentado na cadeira (ou de pé na marca de fila); no guichê, de pé em frente ao atendente (spec 0130).
      const isSeated = lead.state === "waiting" && !lead.route.length && !lead.attendantId && !!lead.place?.isSeat;
      lead.rig.setSeated(isSeated);
      lead.rig.root.position.copy(lead.position);
      if (isSeated) lead.rig.root.position.y = SEATED_LIFT;
      lead.rig.root.visible = isVisible && !lead.isHidden;
      lead.rig.update(delta, isWalking);
    });
  }

  queueLabels(isVisible: boolean): QueueLabel[] {
    const labels: QueueLabel[] = [];
    this.leads.forEach((lead, id) => {
      if (!lead.rig.root.visible || lead.state === "leaving" || lead.attendantId) return;
      labels.push({ key: `${this.room.key}:${id}`, id, overflow: 0, ...this.deps.toScreen(lead.position.x, 2.3, lead.position.z) });
    });
    if (this.input.overflow > 0 && isVisible) {
      // Ao lado de um lugar da fila, para não cobrir o tempo de ninguém; sem lugar nenhum, no meio da sala.
      const place = this.places[Math.min(3, this.places.length - 1)];
      const { x, z } = place ?? { x: this.room.cx - 1.6, z: this.room.cz };
      labels.push({ key: `${this.room.key}:overflow`, id: null, overflow: this.input.overflow, ...this.deps.toScreen(x + 1.6, 1.6, z) });
    }
    return labels;
  }

  counterLabels(): CounterLabel[] {
    return this.counter.labels(this.room);
  }

  servingLabels(): ServingLabel[] {
    const labels: ServingLabel[] = [];
    this.leads.forEach((lead, id) => {
      if (!lead.attendantId || !lead.rig.root.visible || lead.state === "leaving") return;
      labels.push({ id, ...this.deps.toScreen(lead.position.x, 2.3, lead.position.z) });
    });
    return labels;
  }

  /** Lead visível mais perto do ponto, para o botão de proximidade (spec 0120, RF-5). */
  nearestLead(position: THREE.Vector3, maxDistance: number): { id: string; name: string; distance: number } | null {
    let nearest: { id: string; name: string; distance: number } | null = null;
    for (const [id, lead] of this.leads) {
      if (!lead.rig.root.visible || lead.state === "leaving") continue;
      const distance = lead.position.distanceTo(position);
      if (distance < (nearest ? nearest.distance : maxDistance)) nearest = { id, name: lead.name, distance };
    }
    return nearest;
  }

  dispose() {
    this.leads.forEach((lead) => disposeObject(lead.rig.root, this.deps.sharedMaterials));
    this.leads.clear();
    this.counter.clear();
  }

  private aisleRoute(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    // O corredor do meio da sala é a linha da porta (x local 0), no sistema da sala girada.
    const toAisle = (point: THREE.Vector3) => {
      const { x, z } = localToWorld(this.room, 0, worldToLocal(this.room, point.x, point.z).z);
      return new THREE.Vector3(x, 0, z);
    };
    return [toAisle(from), toAisle(to), to.clone()];
  }
}
