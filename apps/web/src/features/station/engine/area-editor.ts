// Editor da planta do galpão no 3D (spec 0138): desenha as áreas em edição por cima do piso e diz o que está sob o
// mouse (mover a área ou puxar um canto). Quem guarda o rascunho é a interface; aqui só se desenha e se mede.
import * as THREE from "three";
import { boxOf, contains, PLAN_MIN_SIDE_M, rectOf, snapToGrid, type PlanBox, type PlanRect } from "../lib/plan-rect";
import { AREA_COLORS } from "./nerp-warehouse";

export interface DraftArea {
  key: string;
  type: string;
  rect: PlanRect;
  problem: string | null;
}

export interface AreaEditorState {
  areas: DraftArea[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onChange: (key: string, rect: PlanRect) => void;
}

export type AreaDrag = { key: string; mode: "move" | "resize"; cornerX: number; cornerY: number; from: { x: number; y: number }; start: PlanRect };

const HANDLE_SIZE_M = 0.6;
const HANDLE_REACH_M = 0.7;
const INVALID_COLOR = "#ef4444";

export class AreaEditorLayer {
  private readonly group = new THREE.Group();
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly handleGeometry = new THREE.BoxGeometry(HANDLE_SIZE_M, 0.12, HANDLE_SIZE_M);
  private readonly handleMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private readonly owned: THREE.Material[] = [];
  private areas: DraftArea[] = [];

  /** `parent` é a raiz do galpão: origem no centro da planta, x = largura e z = comprimento. */
  constructor(
    parent: THREE.Object3D,
    private readonly widthM: number,
    private readonly lengthM: number,
  ) {
    parent.add(this.group);
  }

  render(areas: DraftArea[], selectedKey: string | null) {
    this.clearMeshes();
    this.areas = areas;
    // A selecionada por último: fica por cima das outras.
    [...areas].sort((first, second) => Number(first.key === selectedKey) - Number(second.key === selectedKey)).forEach((area, order) => {
      const box = boxOf(area.rect);
      const color = area.problem ? INVALID_COLOR : (AREA_COLORS[area.type] ?? "#94a3b8");
      const isSelected = area.key === selectedKey;
      const fill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isSelected ? 0.5 : 0.3, depthWrite: false });
      const outline = new THREE.LineBasicMaterial({ color: isSelected ? "#ffffff" : color });
      this.owned.push(fill, outline);
      const y = 0.03 + order * 0.002;
      const mesh = new THREE.Mesh(this.plane, fill);
      mesh.rotation.x = -Math.PI / 2;
      mesh.scale.set(box.spanX, box.spanY, 1);
      mesh.position.set(box.centerX - this.widthM / 2, y, box.centerY - this.lengthM / 2);
      mesh.renderOrder = 3;
      this.group.add(mesh);
      const corners = this.cornersOf(box).map(([x, z]) => new THREE.Vector3(x - this.widthM / 2, y + 0.01, z - this.lengthM / 2));
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(corners), outline);
      line.renderOrder = 4;
      this.group.add(line);
      if (!isSelected) return;
      corners.forEach((corner) => {
        const handle = new THREE.Mesh(this.handleGeometry, this.handleMaterial);
        handle.position.copy(corner).setY(y + 0.06);
        handle.renderOrder = 5;
        this.group.add(handle);
      });
    });
  }

  /** O que está sob o ponto (metros da planta): um canto da selecionada, ou a menor área que contém o ponto. */
  hit(x: number, y: number, selectedKey: string | null): Omit<AreaDrag, "from" | "start"> | null {
    const selected = this.areas.find((area) => area.key === selectedKey);
    if (selected) {
      const box = boxOf(selected.rect);
      for (const [cornerX, cornerY] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const handleX = box.centerX + (cornerX * box.spanX) / 2;
        const handleY = box.centerY + (cornerY * box.spanY) / 2;
        if (Math.hypot(x - handleX, y - handleY) <= HANDLE_REACH_M) return { key: selected.key, mode: "resize", cornerX, cornerY };
      }
    }
    const inside = this.areas
      .filter((area) => contains(boxOf(area.rect), x, y))
      .sort((first, second) => {
        if (first.key === selectedKey) return -1;
        if (second.key === selectedKey) return 1;
        const firstBox = boxOf(first.rect);
        const secondBox = boxOf(second.rect);
        return firstBox.spanX * firstBox.spanY - secondBox.spanX * secondBox.spanY;
      });
    return inside[0] ? { key: inside[0].key, mode: "move", cornerX: 0, cornerY: 0 } : null;
  }

  /** Retângulo novo de um arraste: mover encaixa o centro na grade; puxar o canto prende o canto oposto. */
  dragTo(drag: AreaDrag, x: number, y: number): PlanRect {
    const start = boxOf(drag.start);
    if (drag.mode === "move") {
      const centerX = snapToGrid(start.centerX + x - drag.from.x);
      const centerY = snapToGrid(start.centerY + y - drag.from.y);
      return rectOf({ ...start, centerX: this.clamp(centerX, start.spanX, this.widthM), centerY: this.clamp(centerY, start.spanY, this.lengthM) }, drag.start.rotation);
    }
    const anchorX = start.centerX - (drag.cornerX * start.spanX) / 2;
    const anchorY = start.centerY - (drag.cornerY * start.spanY) / 2;
    const edgeX = Math.min(this.widthM, Math.max(0, snapToGrid(x)));
    const edgeY = Math.min(this.lengthM, Math.max(0, snapToGrid(y)));
    const spanX = Math.max(PLAN_MIN_SIDE_M, drag.cornerX * (edgeX - anchorX));
    const spanY = Math.max(PLAN_MIN_SIDE_M, drag.cornerY * (edgeY - anchorY));
    return rectOf({ centerX: anchorX + (drag.cornerX * spanX) / 2, centerY: anchorY + (drag.cornerY * spanY) / 2, spanX, spanY }, drag.start.rotation);
  }

  dispose() {
    this.clearMeshes();
    this.group.removeFromParent();
    this.plane.dispose();
    this.handleGeometry.dispose();
    this.handleMaterial.dispose();
  }

  private clamp(center: number, span: number, limit: number) {
    return span >= limit ? limit / 2 : Math.min(limit - span / 2, Math.max(span / 2, center));
  }

  private cornersOf(box: PlanBox): [number, number][] {
    const halfX = box.spanX / 2;
    const halfY = box.spanY / 2;
    return [
      [box.centerX - halfX, box.centerY - halfY],
      [box.centerX + halfX, box.centerY - halfY],
      [box.centerX + halfX, box.centerY + halfY],
      [box.centerX - halfX, box.centerY + halfY],
    ];
  }

  private clearMeshes() {
    this.group.children.forEach((child) => {
      if (child instanceof THREE.LineLoop) child.geometry.dispose();
    });
    this.group.clear();
    this.owned.forEach((material) => material.dispose());
    this.owned.length = 0;
  }
}
