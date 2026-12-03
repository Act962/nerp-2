// Móveis reais na Loja 3D (specs/loja-3d-montar-loja.md, D-15): o mesmo modelo do catálogo que a loja escolheu no editor
// 3D, carregado depois da cena (a loja abre com o chão e os produtos; o móvel aparece quando o arquivo chega).
import type * as THREE from "three";
import {
  type FurnitureModel,
  MODEL_BY_KEY,
} from "@/features/store-builder/domain/catalogo-moveis";
import type { DraftPiece } from "@/features/store-builder/domain/rascunho";
import { buildPieceObject } from "@/features/store-builder/engine/editor-models";
import type { LojaFixture } from "../domain/loja-v1";

export function realModelOf(fixture: LojaFixture): FurnitureModel | null {
  return fixture.model ? (MODEL_BY_KEY.get(fixture.model.key) ?? null) : null;
}

/**
 * Põe o modelo no grupo do móvel (já posicionado e girado) assim que ele carregar. O grupo guarda a promessa em
 * `userData.modelReady` (o modelo, nas coordenadas do grupo): a loja mede o desenho real para o avatar não entrar nele.
 */
export function attachRealModel(group: THREE.Group, fixture: LojaFixture) {
  const model = realModelOf(fixture);
  if (!model || !fixture.model) return;
  group.userData.fixtureId = fixture.id;
  const piece: DraftPiece = {
    id: fixture.id,
    draftId: fixture.id,
    role: model.role,
    modelKey: model.key,
    name: fixture.name,
    centerX: 0,
    centerY: 0,
    lengthM: Math.max(fixture.rect.width, fixture.rect.height),
    depthM: Math.min(fixture.rect.width, fixture.rect.height),
    rotation: 0,
    shelves: fixture.model.shelves,
    color: fixture.model.color,
    accent: fixture.model.accent,
    heightM: null,
    groupId: null,
    endCaps: fixture.model.endCaps,
    frontCategoryId: null,
    backCategoryId: null,
    productCount: 0,
    slots: null,
    slotsEdited: false,
  };
  // Desenho com o comprimento no fundo (mapa antigo): o modelo gira junto.
  const isAlongX = fixture.rect.width >= fixture.rect.height;
  group.userData.modelReady = buildPieceObject(piece)
    .then((object) => {
      if (!isAlongX) object.rotation.y = Math.PI / 2;
      group.add(object);
      return object;
    })
    .catch(() => {
      // Sem o arquivo do modelo a loja continua: só fica sem o móvel desenhado.
      return null;
    });
}
