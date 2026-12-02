// Personagem da estação (spec 0142): pessoa de roupa comum e proporção humana (Quaternius Ultimate Modular Men e
// Women, CC0). Todo mundo sai daqui: avatar, colegas, atendentes, mecânicos, leads e operadores do galpão.
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { AvatarLook } from "../lib/avatar-look";
import { PEOPLE_MODELS, personModelOf } from "../lib/people-models";
import { FLOOR_TOP } from "../layout/station-layout";
import type { PeopleAssets } from "./model-library";

/** Altura de uma pessoa no mundo, em metros: a estação toda é em escala real. */
const AVATAR_HEIGHT_M = 1.8;
const SKIN_MATERIALS = /^Skin/;
const HAIR_MATERIALS = /^Hair|^Moustache|^Eyebrows/;
/** Peças do pacote que não são roupa de trabalho (a pistola do terno). */
const HIDDEN_PARTS = /Pistol/;
/** Clipes do pacote antigo que o estúdio e os emotes ainda pedem: cada um vira o equivalente deste pacote. */
const CLIP_ALIASES: Record<string, string> = {
  Idle_A: "Idle",
  Idle_B: "Idle_Neutral",
  Walking_A: "Walk",
  Walking_B: "Walk",
  Running_A: "Run",
  Running_B: "Run",
  Jump_Full_Short: "Roll",
  Jump_Full_Long: "Roll",
  Hit_A: "HitRecieve",
  Hit_B: "HitRecieve",
  Interact: "Interact",
  PickUp: "Interact",
  Use_Item: "Interact",
  Throw: "Interact",
  Spawn_Ground: "Wave",
};
/** Coxas na horizontal e canelas na vertical: o pacote não tem animação de sentar. */
/** Pose sentada: até onde a coxa vai à frente do quadril (o joelho mira ali). */
const THIGH_REACH_M = 0.45;
const seatHip = new THREE.Vector3();
const seatKnee = new THREE.Vector3();
const seatForward = new THREE.Vector3();
const seatAxis = new THREE.Vector3();
const seatTarget = new THREE.Vector3();
const seatDown = new THREE.Vector3();
const seatFloor = new THREE.Vector3();
/** Altura do osso do tornozelo com o pé no chão. */
const ANKLE_HEIGHT_M = 0.09;
/** Quanto o quadril desce ao sentar, para caber nas cadeiras da estação (em metros). */
const SEATED_DROP_M = 0.52;

/** Ponto mais baixo dos pés na pose atual, no sistema do pai do modelo (para assentar a sola no chão). */
function lowestSolePoint(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const vertex = new THREE.Vector3();
  let lowest = Number.POSITIVE_INFINITY;
  model.traverse((object) => {
    // Peça com mais de uma cor vira um grupo com o nome da peça e uma malha por cor.
    if (!(object instanceof THREE.SkinnedMesh) || !/_Feet$/.test(object.name) && !/_Feet$/.test(object.parent?.name ?? "")) return;
    object.skeleton.update();
    const position = object.geometry.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
      object.getVertexPosition(index, vertex);
      object.localToWorld(vertex);
      if (model.parent) model.parent.worldToLocal(vertex);
      lowest = Math.min(lowest, vertex.y);
    }
  });
  return Number.isFinite(lowest) ? lowest : 0;
}

export interface CharacterRig {
  root: THREE.Group;
  /** `walkRate`: ritmo da passada (1 = o do clipe); quem anda mais rápido acelera as pernas para não deslizar. */
  update: (delta: number, isWalking: boolean, walkRate?: number) => void;
  /** Aceno (spec 0120, RF-7). */
  wave: () => void;
  /** Toca um clipe uma vez (emote) e volta a parado ou andando. Clipe desconhecido é ignorado. */
  playOnce: (clipName: string) => void;
  /** Pose fixa em laço no lugar de parado/andando (estúdio). `null` volta ao normal. */
  setPose: (clipName: string | null) => void;
  /** Sentado no posto (spec 0130): as pernas dobram por cima da animação parada. */
  setSeated: (isSeated: boolean) => void;
  /** Ferramenta na mão direita (spec 0131, RF-48), em metros; `null` guarda. O objeto continua de quem chamou. */
  holdTool: (tool: THREE.Object3D | null) => void;
  /**
   * As duas mãos num ponto cada (Loja 3D: a manopla do carrinho), no sistema do `root`, por cima da animação. `null`
   * solta e os braços voltam a balançar.
   */
  setReach: (targets: { left: THREE.Vector3; right: THREE.Vector3 } | null) => void;
}

const aimFrom = new THREE.Vector3();
const aimChild = new THREE.Vector3();
const aimTarget = new THREE.Vector3();
const aimDelta = new THREE.Quaternion();
const aimWorld = new THREE.Quaternion();
const aimParent = new THREE.Quaternion();

/** Gira o osso para o filho dele apontar para o alvo (no mundo), mantendo o resto do braço preso nele. */
function aimBone(boneObject: THREE.Object3D, child: THREE.Object3D, targetWorld: THREE.Vector3) {
  if (!boneObject.parent) return;
  boneObject.getWorldPosition(aimFrom);
  child.getWorldPosition(aimChild);
  const current = aimChild.sub(aimFrom).normalize();
  const desired = aimTarget.copy(targetWorld).sub(aimFrom).normalize();
  aimDelta.setFromUnitVectors(current, desired);
  boneObject.getWorldQuaternion(aimWorld);
  boneObject.parent.getWorldQuaternion(aimParent);
  boneObject.quaternion.copy(aimParent.invert().multiply(aimDelta.multiply(aimWorld)));
  boneObject.updateMatrixWorld(true);
}

/** Gira o osso para o eixo dele (`axisLocal`, no espaço do osso) apontar para o alvo — para osso sem filho que sirva de mira. */
function aimAxis(boneObject: THREE.Object3D, axisLocal: THREE.Vector3, targetWorld: THREE.Vector3) {
  if (!boneObject.parent) return;
  boneObject.updateWorldMatrix(true, false);
  boneObject.getWorldPosition(aimFrom);
  const current = boneObject.localToWorld(aimChild.copy(axisLocal)).sub(aimFrom).normalize();
  const desired = aimTarget.copy(targetWorld).sub(aimFrom).normalize();
  aimDelta.setFromUnitVectors(current, desired);
  boneObject.getWorldQuaternion(aimWorld);
  boneObject.parent.getWorldQuaternion(aimParent);
  boneObject.quaternion.copy(aimParent.invert().multiply(aimDelta.multiply(aimWorld)));
  boneObject.updateMatrixWorld(true);
}

/** O cotovelo mira um pouco abaixo da mão: o braço chega dobrado, não reto como um robô. */
const ELBOW_DROP_M = 0.08;

/**
 * Fábrica de personagens: modelos e materiais são da biblioteca. Pele, cabelo e camisa pintados são cópias guardadas
 * por cor e divididas entre as pessoas (marcadas como compartilhadas): sair de cena não as apaga, só o `dispose`.
 */
export class CharacterFactory {
  private readonly paintedMaterials = new Map<string, THREE.Material>();

  constructor(private readonly assets: PeopleAssets) {}

  build(look: AvatarLook): CharacterRig {
    const wantedKey = personModelOf(look);
    // Modelo ainda não baixado (Loja 3D baixa só o escolhido): usa um que já está aqui até o resto chegar.
    const modelKey = this.assets.models[wantedKey] ? wantedKey : (Object.keys(this.assets.models)[0] as typeof wantedKey);
    const asset = this.assets.models[modelKey]!;
    const shirtMaterials = new Set<string>(PEOPLE_MODELS.find((model) => model.key === modelKey)?.shirtMaterials ?? []);
    const root = new THREE.Group();
    const model = cloneSkinned(asset.scene) as THREE.Group;
    root.add(model);
    const paint = (material: THREE.Material, color: string) => {
      const key = `${material.uuid}:${color}`;
      const cached = this.paintedMaterials.get(key);
      if (cached) return cached;
      const copy = (material as THREE.MeshStandardMaterial).clone();
      copy.color.set(color);
      copy.userData.shared = true;
      this.paintedMaterials.set(key, copy);
      return copy;
    };
    model.traverse((object) => {
      if (HIDDEN_PARTS.test(object.name)) object.visible = false;
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.frustumCulled = false;
      const isBody = /_Body$/.test(object.name) || /_Body$/.test(object.parent?.name ?? "");
      const recolor = (material: THREE.Material) => {
        if (SKIN_MATERIALS.test(material.name)) return paint(material, look.skin);
        if (HAIR_MATERIALS.test(material.name)) return paint(material, look.hairColor);
        if (isBody && shirtMaterials.has(material.name)) return paint(material, look.shirt ?? look.suit);
        return material;
      };
      object.material = Array.isArray(object.material) ? object.material.map(recolor) : recolor(object.material);
    });
    // Escala real: o modelo é medido de pé e levado a 1,80 m, com a sola no chão.
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const height = box.max.y - box.min.y;
    const scale = height > 0.5 && height < 5 ? AVATAR_HEIGHT_M / height : 1;
    model.scale.setScalar(scale);
    model.position.y = -box.min.y * scale;

    const mixer = new THREE.AnimationMixer(model);
    const actionCache = new Map<string, THREE.AnimationAction>();
    const actionOf = (name: string) => {
      const clipName = CLIP_ALIASES[name] ?? name;
      const cached = actionCache.get(clipName);
      if (cached) return cached;
      const clip = asset.clips.find((candidate) => candidate.name === clipName);
      if (!clip) return null;
      const action = mixer.clipAction(clip);
      actionCache.set(clipName, action);
      return action;
    };
    let current = actionOf("Idle")!;
    current.play();
    // A sola vai em cima do piso da estação (que fica em `FLOOR_TOP`, não no zero), medida já na pose parada: a
    // animação abaixa o corpo em relação à pose de descanso.
    mixer.update(0);
    model.position.y += FLOOR_TOP - lowestSolePoint(model);
    const standingY = model.position.y;
    let pose: string | null = null;
    let oneShot: THREE.AnimationAction | null = null;
    const fadeTo = (next: THREE.AnimationAction) => {
      if (next === current) return;
      next.reset().play();
      current.crossFadeTo(next, 0.2, false);
      current = next;
    };
    mixer.addEventListener("finished", (event) => {
      if (event.action === oneShot) oneShot = null;
    });
    // O GLTFLoader tira o ponto dos nomes ("Wrist.L" chega como "WristL"): procura dos dois jeitos.
    const bone = (name: string) =>
      model.getObjectByName(name) ??
      model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
    // Pernas de cada lado (coxa, canela, pé) para a pose sentada. Nestes modelos o pé não é filho da canela: guarda o
    // eixo e o comprimento da canela medidos em pé, para mirar a canela pelo eixo dela e levar o pé até a ponta.
    model.updateMatrixWorld(true);
    const legs = (["L", "R"] as const).flatMap((side) => {
      const thigh = bone(`UpperLeg.${side}`);
      const shin = bone(`LowerLeg.${side}`);
      const foot = bone(`Foot.${side}`);
      if (!thigh || !shin || !foot) return [];
      const kneeWorld = shin.getWorldPosition(new THREE.Vector3());
      const footWorld = foot.getWorldPosition(new THREE.Vector3());
      const shinAxis = shin.worldToLocal(footWorld.clone()).normalize();
      return [{ thigh, shin, foot, shinAxis, shinLength: kneeWorld.distanceTo(footWorld) }];
    });
    const rightHand = bone("Wrist.R");
    const arms = (["L", "R"] as const).flatMap((side) => {
      const upper = bone(`UpperArm.${side}`);
      const lower = bone(`LowerArm.${side}`);
      const wrist = bone(`Wrist.${side}`);
      return upper && lower && wrist ? [{ side, upper, lower, wrist }] : [];
    });
    let reach: { left: THREE.Vector3; right: THREE.Vector3 } | null = null;
    const reachWorld = new THREE.Vector3();
    let heldTool: THREE.Object3D | null = null;
    let isSeated = false;
    const playOnce = (clipName: string) => {
      const action = actionOf(clipName);
      if (!action) return;
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
      oneShot = action;
      // O mesmo emote de novo: recomeça do início em vez de ignorar.
      if (action === current) action.reset().play();
      else fadeTo(action);
    };
    return {
      root,
      update: (delta, isWalking, walkRate = 1) => {
        // Emote em andamento manda até acabar; depois volta à pose do estúdio ou a parado/andando.
        if (!oneShot) fadeTo(actionOf(pose ?? (isWalking ? "Walk" : "Idle")) ?? actionOf("Idle")!);
        const walk = actionOf("Walk");
        if (walk) walk.timeScale = walkRate;
        mixer.update(delta);
        const isSitting = isSeated && !isWalking;
        model.position.y = isSitting ? standingY - SEATED_DROP_M : standingY;
        if (isSitting && legs.length) {
          // Mira em vez de girar o osso: o eixo local muda de modelo para modelo (girar fixo dobrava a perna para trás).
          // Coxa para a frente do corpo, quase na horizontal; canela para baixo, até o chão.
          root.updateMatrixWorld(true);
          legs.forEach(({ thigh, shin, foot, shinAxis, shinLength }) => {
            thigh.getWorldPosition(seatHip);
            root.localToWorld(seatForward.set(0, 0, 0));
            seatAxis.copy(root.localToWorld(new THREE.Vector3(0, 0, 1))).sub(seatForward);
            aimBone(thigh, shin, seatTarget.copy(seatHip).addScaledVector(seatAxis, THIGH_REACH_M).add(seatDown.set(0, -0.04, 0)));
            shin.getWorldPosition(seatKnee);
            // Canela até o tornozelo ficar rente ao chão: o que sobra do comprimento vai para a frente (perna inclinada).
            root.getWorldPosition(seatFloor);
            const drop = Math.min(shinLength, Math.max(0.05, seatKnee.y - (seatFloor.y + ANKLE_HEIGHT_M)));
            const ahead = Math.sqrt(Math.max(0, shinLength * shinLength - drop * drop));
            seatTarget.copy(seatKnee).addScaledVector(seatAxis, ahead).add(seatDown.set(0, -drop, 0));
            aimAxis(shin, shinAxis, seatTarget);
            if (foot.parent) {
              foot.position.copy(foot.parent.worldToLocal(seatTarget.clone()));
              foot.updateMatrixWorld(true);
            }
          });
        }
        if (reach) {
          const targets = reach;
          root.updateMatrixWorld(true);
          arms.forEach((arm) => {
            // Ossos ".L" são do lado esquerdo do personagem, que fica em +x quando ele olha para +z.
            const target = arm.side === "L" ? targets.left : targets.right;
            root.localToWorld(reachWorld.copy(target).add(new THREE.Vector3(0, -ELBOW_DROP_M, 0)));
            aimBone(arm.upper, arm.lower, reachWorld);
            root.localToWorld(reachWorld.copy(target));
            aimBone(arm.lower, arm.wrist, reachWorld);
          });
        }
      },
      wave: () => playOnce("Wave"),
      playOnce,
      setPose: (clipName) => {
        pose = clipName && actionOf(clipName) ? clipName : null;
      },
      setSeated: (seated) => {
        isSeated = seated;
      },
      setReach: (targets) => {
        reach = targets;
      },
      holdTool: (tool) => {
        if (tool === heldTool) return;
        heldTool?.removeFromParent();
        heldTool = tool;
        if (!tool || !rightHand) return;
        // O pulso fica dentro do modelo em escala: desfaz a escala para a ferramenta manter o tamanho real.
        tool.scale.setScalar(1 / scale);
        rightHand.add(tool);
      },
    };
  }

  dispose() {
    this.paintedMaterials.forEach((material) => material.dispose());
    this.paintedMaterials.clear();
  }
}
