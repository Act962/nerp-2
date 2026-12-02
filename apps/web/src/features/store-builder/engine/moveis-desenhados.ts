// Móveis desenhados em código, sem arquivo de modelo, na medida da peça: a ilha de hortifruti e a ilha de mesas
// encaixadas. Os níveis onde o produto apoia vêm do catálogo (`catalogo-moveis.ts`), o mesmo lugar de onde sai o desenho.
import * as THREE from "three";
import {
  FRUIT_ISLAND_TIERS,
  type FurnitureModel,
  TABLE_ISLAND_KEY,
  TABLE_ISLAND_TIERS,
} from "../domain/catalogo-moveis";
import type { DraftPiece } from "../domain/rascunho";

const fruitIslandWood = new THREE.MeshStandardMaterial({
  color: "#6f4e37",
  roughness: 0.8,
});
const fruitIslandFrame = new THREE.MeshStandardMaterial({
  color: "#23262b",
  roughness: 0.5,
  metalness: 0.4,
});
const fruitIslandSteel = new THREE.MeshStandardMaterial({
  color: "#c3c9d1",
  roughness: 0.35,
  metalness: 0.6,
});
const FRUIT_RAIL_M = 0.012;
const FRUIT_GUARD_HEIGHT_M = 0.08;

/**
 * Ilha de hortifruti, como a banca do mercado: deque largo de madeira sobre pés de metal, bandeja de aço em cima
 * (avança sobre o deque) e prateleira de madeira no topo, com grade de arame segurando as frutas. Desenhada em
 * código a partir de `FRUIT_ISLAND_TIERS` (os mesmos níveis onde os produtos apoiam), na medida da peça.
 */
function fruitIslandOf(piece: DraftPiece, model: FurnitureModel): THREE.Group {
  const group = new THREE.Group();
  const depthScale = piece.depthM / model.depthM;
  const [deck, tray, shelf] = FRUIT_ISLAND_TIERS;
  const box = (
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  /** Grade de arame em volta de um tampo: barra em cima e pezinhos, nos quatro lados. */
  const guard = (length: number, halfDepth: number, topM: number) => {
    const railY = topM + FRUIT_GUARD_HEIGHT_M;
    for (const side of [-1, 1]) {
      box(
        [length, FRUIT_RAIL_M, FRUIT_RAIL_M],
        [0, railY, side * halfDepth],
        fruitIslandFrame,
      );
      box(
        [FRUIT_RAIL_M, FRUIT_RAIL_M, halfDepth * 2],
        [(side * length) / 2, railY, 0],
        fruitIslandFrame,
      );
      const posts = Math.max(2, Math.round(length / 0.4));
      for (let post = 0; post <= posts; post++)
        box(
          [FRUIT_RAIL_M, FRUIT_GUARD_HEIGHT_M, FRUIT_RAIL_M],
          [
            -length / 2 + (length * post) / posts,
            topM + FRUIT_GUARD_HEIGHT_M / 2,
            side * halfDepth,
          ],
          fruitIslandFrame,
        );
    }
  };
  const deckLength = piece.lengthM * deck.lengthRatio;
  const trayLength = piece.lengthM * tray.lengthRatio;
  const shelfLength = piece.lengthM * shelf.lengthRatio;
  const deckHalf = deck.halfDepthM * depthScale;
  const trayHalf = tray.halfDepthM * depthScale;
  const shelfHalf = shelf.halfDepthM * depthScale;

  // Pés de metal e o deque de madeira.
  for (const alongX of [-1, 0, 1])
    for (const side of [-1, 1])
      box(
        [0.06, deck.topM - 0.05, 0.06],
        [
          alongX * (deckLength / 2 - 0.14),
          (deck.topM - 0.05) / 2,
          side * (deckHalf - 0.12),
        ],
        fruitIslandFrame,
      );
  box(
    [deckLength, 0.05, deckHalf * 2],
    [0, deck.topM - 0.025, 0],
    fruitIslandWood,
  );
  guard(deckLength - 0.02, deckHalf - 0.01, deck.topM);

  // Corpo de madeira no meio, que sustenta a bandeja de aço.
  const bodyHeight = tray.topM - 0.04 - deck.topM;
  box(
    [trayLength * 0.86, bodyHeight, deck.innerM * depthScale * 2 - 0.04],
    [0, deck.topM + bodyHeight / 2, 0],
    fruitIslandWood,
  );
  box(
    [trayLength, 0.04, trayHalf * 2],
    [0, tray.topM - 0.024, 0],
    fruitIslandFrame,
  );
  box(
    [trayLength - 0.03, 0.008, trayHalf * 2 - 0.03],
    [0, tray.topM - 0.004, 0],
    fruitIslandSteel,
  );
  guard(trayLength - 0.02, trayHalf - 0.01, tray.topM);

  // Prateleira do topo em dois postes.
  const postHeight = shelf.topM - 0.03 - tray.topM;
  for (const side of [-1, 1])
    box(
      [0.04, postHeight, 0.04],
      [side * (shelfLength / 2 - 0.08), tray.topM + postHeight / 2, 0],
      fruitIslandFrame,
    );
  box(
    [shelfLength, 0.03, shelfHalf * 2],
    [0, shelf.topM - 0.015, 0],
    fruitIslandWood,
  );
  return group;
}

const tableIslandWood = new THREE.MeshStandardMaterial({
  color: "#6b462a",
  roughness: 0.7,
});
const tableIslandIron = new THREE.MeshStandardMaterial({
  color: "#1c1d20",
  roughness: 0.45,
  metalness: 0.5,
});
const TABLE_TUBE_M = 0.035;
const TABLE_TOP_M = 0.035;
/** Comprimento de cada conjunto de mesas (uma alta e as duas baixas); a peça repete o conjunto. */
const TABLE_SET_LENGTH_M = 1.2;
/** Quanto a mesa baixa entra por baixo da alta, a partir da borda dela. */
const TABLE_NEST_M = 0.24;

function addBox(
  group: THREE.Group,
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

/**
 * Mesa de tampo de madeira e estrutura de tubo preto: quatro pés, travessa embaixo do tampo e base perto do chão.
 * `openSide` deixa a base aberta do lado que entra por baixo da mesa alta (a travessa de lá bateria nos pés dela).
 */
function tableOf(
  group: THREE.Group,
  centerX: number,
  centerZ: number,
  lengthM: number,
  depthM: number,
  topM: number,
  baseY: number,
  openSide: -1 | 0 | 1,
) {
  const legX = lengthM / 2 - 0.03;
  const legZ = depthM / 2 - 0.03;
  const legHeight = topM - TABLE_TOP_M - baseY;
  addBox(
    group,
    [lengthM, TABLE_TOP_M, depthM],
    [centerX, topM - TABLE_TOP_M / 2, centerZ],
    tableIslandWood,
  );
  for (const alongX of [-1, 1])
    for (const alongZ of [-1, 1])
      addBox(
        group,
        [TABLE_TUBE_M, legHeight, TABLE_TUBE_M],
        [
          centerX + alongX * legX,
          baseY + legHeight / 2,
          centerZ + alongZ * legZ,
        ],
        tableIslandIron,
      );
  const apronY = topM - TABLE_TOP_M - 0.03;
  for (const alongZ of [-1, 1])
    addBox(
      group,
      [legX * 2, 0.05, TABLE_TUBE_M],
      [centerX, apronY, centerZ + alongZ * legZ],
      tableIslandIron,
    );
  for (const alongX of [-1, 1]) {
    addBox(
      group,
      [TABLE_TUBE_M, 0.05, legZ * 2],
      [centerX + alongX * legX, apronY, centerZ],
      tableIslandIron,
    );
    if (baseY === 0)
      addBox(
        group,
        [TABLE_TUBE_M, TABLE_TUBE_M, legZ * 2],
        [centerX + alongX * legX, 0.06, centerZ],
        tableIslandIron,
      );
  }
  if (baseY === 0)
    for (const alongZ of [-1, 1])
      if (alongZ !== openSide && openSide !== 0)
        addBox(
          group,
          [legX * 2, TABLE_TUBE_M, TABLE_TUBE_M],
          [centerX, 0.06, centerZ + alongZ * legZ],
          tableIslandIron,
        );
}

/**
 * Ilha de mesas encaixadas (ninho), como a de utilidades e louça do mercado: mesa alta no meio, mesas baixas dos dois
 * lados entrando por baixo dela e um nicho em cima, tampo de madeira e estrutura de ferro preto. O conjunto se repete a
 * cada ~1,2 m do comprimento. Desenhada a partir de `TABLE_ISLAND_TIERS`, na medida da peça.
 */
function tableIslandOf(piece: DraftPiece, model: FurnitureModel): THREE.Group {
  const group = new THREE.Group();
  const depthScale = piece.depthM / model.depthM;
  const [low, tall, niche] = TABLE_ISLAND_TIERS;
  const sets = Math.max(1, Math.round(piece.lengthM / TABLE_SET_LENGTH_M));
  const setLength = piece.lengthM / sets;
  const tallHalf = tall.halfDepthM * depthScale;
  const lowOuter = low.halfDepthM * depthScale;
  const lowInner = tallHalf - TABLE_NEST_M;
  const tallLength = setLength - 0.02;
  // A baixa passa entre os pés da alta: mais curta que o vão entre eles.
  const lowLength = tallLength - 0.06 - TABLE_TUBE_M - 0.04;

  for (let set = 0; set < sets; set++) {
    const centerX = -piece.lengthM / 2 + setLength * (set + 0.5);
    tableOf(group, centerX, 0, tallLength, tallHalf * 2, tall.topM, 0, 0);
    for (const side of [-1, 1] as const)
      tableOf(
        group,
        centerX,
        side * ((lowInner + lowOuter) / 2),
        lowLength,
        lowOuter - lowInner,
        low.topM,
        0,
        -side as -1 | 1,
      );
  }

  const nicheHalf = niche.halfDepthM * depthScale;
  tableOf(
    group,
    0,
    0,
    piece.lengthM * niche.lengthRatio,
    nicheHalf * 2,
    niche.topM,
    tall.topM,
    0,
  );
  return group;
}

/** Desenho do móvel feito em código, pela chave do modelo. */
export function drawnPieceOf(
  piece: DraftPiece,
  model: FurnitureModel,
): THREE.Group {
  return model.key === TABLE_ISLAND_KEY
    ? tableIslandOf(piece, model)
    : fruitIslandOf(piece, model);
}
