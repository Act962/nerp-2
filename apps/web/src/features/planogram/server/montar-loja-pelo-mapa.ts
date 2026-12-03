// Montagem automática de planograma a partir do mapa da loja (specs/loja-3d-montar-loja.md):
// - "Montar loja": cada gôndola/ilha sem planograma recebe os produtos ativos agrupados por categoria;
// - "Montar gôndola": uma gôndola com a categoria escolhida na frente e outra no verso.
// Gôndola dupla (≥ 0,8 m de fundo, ou ilha) tem frente e verso: duas gôndolas do planograma ligadas ao mesmo espaço do
// mapa, a primeira é a frente. O que a empresa já montou nunca é tocado.
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { FixtureKind } from "@/generated/prisma/enums";
import prisma from "@/lib/db";
import { buildShelvesForFixture } from "../engine/fixture-presets";

const GONDOLA_SHELVES = 4;
const ISLAND_SHELVES = 2;
/** Módulo de 1 m: a medida do módulo da gôndola do editor 3D (catálogo de móveis). */
const MODULE_MM = 1000;
/** Um produto a cada 25 cm de prateleira: a foto continua legível na Loja 3D. */
const MIN_PRODUCT_SLOT_MM = 250;
/** Teto de produtos lidos de uma vez: uma loja grande cabe com folga. */
const MAX_PRODUCTS = 5000;
/** O mesmo limite da Loja 3D para mostrar produto dos dois lados. */
const DOUBLE_SIDED_MIN_DEPTH_M = 0.8;

type CellFixture = {
  kind: FixtureKind;
  heightMm: number;
  depthMm: number;
  baseHeightMm: number;
};

type MapCell = {
  id: string;
  type: string;
  name: string | null;
  geometry: unknown;
  properties: unknown;
};

type ShelfProduct = {
  id: string;
  categoryId: string | null;
  widthMm: number | null;
  heightMm: number | null;
  depthMm: number | null;
};

const PRODUCT_SELECT = {
  id: true,
  categoryId: true,
  widthMm: true,
  heightMm: true,
  depthMm: true,
} as const;

function cellFixtureOf(properties: unknown, isIsland: boolean): CellFixture {
  const fixture =
    properties && typeof properties === "object"
      ? ((properties as Record<string, unknown>).fixture as
          | Record<string, unknown>
          | undefined)
      : undefined;
  const numberOr = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value > 0
      ? Math.round(value)
      : fallback;
  const kind =
    typeof fixture?.kind === "string" &&
    (Object.values(FixtureKind) as string[]).includes(fixture.kind)
      ? (fixture.kind as FixtureKind)
      : isIsland
        ? FixtureKind.ILHA
        : FixtureKind.GONDOLA;
  return {
    kind,
    heightMm: numberOr(fixture?.heightMm, isIsland ? 1000 : 1900),
    depthMm: numberOr(fixture?.depthMm, isIsland ? 600 : 400),
    baseHeightMm: numberOr(fixture?.baseHeightMm, 100),
  };
}

/** Prateleiras escolhidas no editor 3D (`properties.builder.shelves`), se houver. */
function builderShelvesOf(properties: unknown): number | null {
  const builder =
    properties && typeof properties === "object"
      ? (properties as Record<string, unknown>).builder
      : undefined;
  const shelves =
    builder && typeof builder === "object"
      ? (builder as Record<string, unknown>).shelves
      : undefined;
  return typeof shelves === "number" && shelves >= 1 && shelves <= 8
    ? Math.round(shelves)
    : null;
}

/** Comprimento e fundo da gôndola, em metros, pelo retângulo desenhado. */
function sizeOf(geometry: unknown): { lengthM: number; depthM: number } {
  const raw = geometry as {
    kind?: string;
    width?: number;
    height?: number;
  } | null;
  if (raw?.kind !== "RECT" || !raw.width || !raw.height)
    return { lengthM: MODULE_MM / 1000, depthM: 0 };
  return {
    lengthM: Math.max(raw.width, raw.height),
    depthM: Math.min(raw.width, raw.height),
  };
}

export function isDoubleSidedCell(cell: {
  type: string;
  geometry: unknown;
}): boolean {
  return (
    cell.type === "ISLAND" ||
    sizeOf(cell.geometry).depthM >= DOUBLE_SIDED_MIN_DEPTH_M
  );
}

/** As linhas que vão para o banco, juntas, para gravar tudo numa transação só. */
class PlanogramDraft {
  readonly planograms: Prisma.PlanogramCreateManyInput[] = [];
  readonly fixtures: Prisma.PlanogramFixtureCreateManyInput[] = [];
  readonly modules: Prisma.PlanogramModuleCreateManyInput[] = [];
  readonly shelves: Prisma.PlanogramShelfCreateManyInput[] = [];
  readonly items: Prisma.PlanogramItemCreateManyInput[] = [];

  constructor(
    private readonly organizationId: string,
    private readonly floorPlanId: string,
    private readonly userId: string,
  ) {}

  /**
   * Planograma da gôndola com uma gôndola do planograma por lado. Devolve, por lado, as prateleiras de cima para
   * baixo, módulo a módulo, e quantos produtos cabem em cada uma.
   */
  addCell(
    cell: MapCell,
    mainCategoryId: string | null,
  ): {
    planogramId: string;
    sides: string[][];
    /** Por lado: módulo → prateleira (de baixo para cima) → id da prateleira. */
    grids: string[][][];
    perShelf: number;
  } {
    const { organizationId } = this;
    const isIsland = cell.type === "ISLAND";
    const dims = cellFixtureOf(cell.properties, isIsland);
    const lengthMm = Math.round(sizeOf(cell.geometry).lengthM * 1000);
    const moduleCount = Math.max(1, Math.round(lengthMm / MODULE_MM));
    const moduleWidthMm = Math.round(lengthMm / moduleCount);
    const name = cell.name?.trim() || (isIsland ? "Ilha" : "Gôndola");
    const planogramId = randomUUID();
    this.planograms.push({
      id: planogramId,
      organizationId,
      name,
      categoryId: mainCategoryId,
      floorPlanId: this.floorPlanId,
      createdById: this.userId,
    });

    const sideNames = isDoubleSidedCell(cell)
      ? [`${name} · frente`, `${name} · verso`]
      : [name];
    const grids: string[][][] = [];
    const sides = sideNames.map((sideName, order) => {
      const grid: string[][] = [];
      grids.push(grid);
      const fixtureId = randomUUID();
      this.fixtures.push({
        id: fixtureId,
        organizationId,
        planogramId,
        mapObjectId: cell.id,
        kind: dims.kind,
        name: sideName,
        order,
        widthMm: moduleWidthMm,
        heightMm: dims.heightMm,
        depthMm: dims.depthMm,
        baseHeightMm: dims.baseHeightMm,
      });
      const sideShelves: string[] = [];
      for (let moduleIndex = 0; moduleIndex < moduleCount; moduleIndex++) {
        const moduleId = randomUUID();
        this.modules.push({
          id: moduleId,
          organizationId,
          fixtureId,
          index: moduleIndex,
          widthMm: moduleWidthMm,
        });
        const moduleShelves = buildShelvesForFixture(
          {
            heightMm: dims.heightMm,
            baseHeightMm: dims.baseHeightMm,
            widthMm: moduleWidthMm,
            depthMm: dims.depthMm,
            shelfCount:
              builderShelvesOf(cell.properties) ??
              (isIsland ? ISLAND_SHELVES : GONDOLA_SHELVES),
          },
          moduleId,
        ).map((shelf) => {
          const shelfId = randomUUID();
          this.shelves.push({
            id: shelfId,
            organizationId,
            moduleId,
            index: shelf.index,
            yMm: shelf.yMm,
            widthMm: shelf.widthMm,
            depthMm: shelf.depthMm,
            thicknessMm: shelf.thicknessMm,
            kind: shelf.kind,
            layoutMode: shelf.layoutMode,
            dividers: [],
          });
          return shelfId;
        });
        grid.push([...moduleShelves]);
        sideShelves.push(...[...moduleShelves].reverse());
      }
      return sideShelves;
    });
    return {
      planogramId,
      sides,
      grids,
      perShelf: Math.max(1, Math.floor(moduleWidthMm / MIN_PRODUCT_SLOT_MM)),
    };
  }

  /**
   * Enche as prateleiras com a fila de produtos a partir de `start`. Cada categoria começa numa prateleira nova.
   * Devolve até onde a fila andou.
   */
  fill(
    planogramId: string,
    shelfIds: readonly string[],
    perShelf: number,
    queue: readonly ShelfProduct[],
    start: number,
  ): number {
    let cursor = start;
    shelfIds.forEach((shelfId) => {
      const category = queue[cursor]?.categoryId;
      let position = 0;
      while (
        position < perShelf &&
        cursor < queue.length &&
        queue[cursor].categoryId === category
      ) {
        const product = queue[cursor];
        this.items.push({
          organizationId: this.organizationId,
          planogramId,
          shelfId,
          productId: product.id,
          position,
          widthMm: product.widthMm ?? 0,
          heightMm: product.heightMm ?? 0,
          depthMm: product.depthMm ?? 0,
        });
        position++;
        cursor++;
      }
    });
    return cursor;
  }

  /**
   * Produtos escolhidos espaço a espaço no editor (móvel em foco): `slots[nível][posição]`, com a posição corrida pelo
   * comprimento todo (módulo = posição ÷ `perShelf`).
   */
  fillSlots(
    planogramId: string,
    grid: string[][],
    perShelf: number,
    slots: readonly (readonly (string | null)[])[],
    productsById: ReadonlyMap<string, ShelfProduct>,
  ) {
    slots.forEach((positions, level) => {
      positions.forEach((productId, position) => {
        const product = productId ? productsById.get(productId) : undefined;
        const shelfId = grid[Math.floor(position / perShelf)]?.[level];
        if (!product || !shelfId) return;
        this.items.push({
          organizationId: this.organizationId,
          planogramId,
          shelfId,
          productId: product.id,
          position: position % perShelf,
          widthMm: product.widthMm ?? 0,
          heightMm: product.heightMm ?? 0,
          depthMm: product.depthMm ?? 0,
        });
      });
    });
  }

  /** Grava tudo se nenhuma das gôndolas ganhou planograma nesse meio-tempo (dois cliques juntos). Só banco (Regra 18). */
  save(mapObjectIds: readonly string[]): Promise<boolean> {
    const { organizationId } = this;
    return prisma.$transaction(async (tx) => {
      const taken = await tx.planogramFixture.count({
        where: { organizationId, mapObjectId: { in: [...mapObjectIds] } },
      });
      if (taken > 0) return false;
      await tx.planogram.createMany({ data: this.planograms });
      await tx.planogramFixture.createMany({ data: this.fixtures });
      await tx.planogramModule.createMany({ data: this.modules });
      await tx.planogramShelf.createMany({ data: this.shelves });
      if (this.items.length)
        await tx.planogramItem.createMany({ data: this.items });
      return true;
    });
  }
}

export type MontarLojaResultado = {
  gondolas: number;
  produtos: number;
  jaMontadas: number;
};

export async function montarLojaPeloMapa({
  organizationId,
  floorPlanId,
  userId,
}: {
  organizationId: string;
  floorPlanId: string;
  userId: string;
}): Promise<MontarLojaResultado | null> {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "LOJA" },
    select: { id: true },
  });
  if (!floorPlan) return null;

  const cells = await prisma.mapObject.findMany({
    where: {
      organizationId,
      floorPlanId,
      type: { in: ["GONDOLA", "ISLAND"] },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      type: true,
      name: true,
      geometry: true,
      properties: true,
      planogramFixtures: {
        select: {
          modules: {
            select: {
              shelves: { select: { items: { select: { productId: true } } } },
            },
          },
        },
      },
    },
  });
  const pending = cells.filter((cell) => cell.planogramFixtures.length === 0);
  const alreadyPlaced = new Set(
    cells.flatMap((cell) =>
      cell.planogramFixtures.flatMap((fixture) =>
        fixture.modules.flatMap((module) =>
          module.shelves.flatMap((shelf) =>
            shelf.items.map((item) => item.productId),
          ),
        ),
      ),
    ),
  );
  const jaMontadas = cells.length - pending.length;
  if (pending.length === 0) return { gondolas: 0, produtos: 0, jaMontadas };

  const products = await prisma.product.findMany({
    where: {
      organizationId,
      isActive: true,
      id: { notIn: [...alreadyPlaced] },
    },
    orderBy: [{ category: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    take: MAX_PRODUCTS,
    select: PRODUCT_SELECT,
  });
  // Sem categoria vai para o fim, depois de todas as categorias.
  const queue = [
    ...products.filter((product) => product.categoryId),
    ...products.filter((product) => !product.categoryId),
  ];

  const draft = new PlanogramDraft(organizationId, floorPlanId, userId);
  let cursor = 0;
  pending.forEach((cell) => {
    const { planogramId, sides, perShelf } = draft.addCell(
      cell,
      queue[cursor]?.categoryId ?? null,
    );
    sides.forEach((shelfIds) => {
      cursor = draft.fill(planogramId, shelfIds, perShelf, queue, cursor);
    });
  });

  const isSaved = await draft.save(pending.map((cell) => cell.id));
  if (!isSaved) return { gondolas: 0, produtos: 0, jaMontadas: cells.length };
  return {
    gondolas: pending.length,
    produtos: draft.items.length,
    jaMontadas,
  };
}

export type MontarGondolaResultado =
  | { status: "montada"; produtos: number; temVerso: boolean }
  | { status: "ja-montada" }
  | { status: "nao-encontrada" }
  | { status: "categoria-invalida" };

/** Uma gôndola com a categoria da frente e, se ela for dupla, a do verso. */
export async function montarGondola({
  organizationId,
  mapObjectId,
  userId,
  frontCategoryId,
  backCategoryId,
}: {
  organizationId: string;
  mapObjectId: string;
  userId: string;
  frontCategoryId: string;
  backCategoryId: string | null;
}): Promise<MontarGondolaResultado> {
  const cell = await prisma.mapObject.findFirst({
    where: {
      id: mapObjectId,
      organizationId,
      type: { in: ["GONDOLA", "ISLAND"] },
      floorPlan: { purpose: "LOJA" },
    },
    select: {
      id: true,
      type: true,
      name: true,
      geometry: true,
      properties: true,
      floorPlanId: true,
      _count: { select: { planogramFixtures: true } },
    },
  });
  if (!cell) return { status: "nao-encontrada" };
  if (cell._count.planogramFixtures > 0) return { status: "ja-montada" };

  const categoryIds = [
    ...new Set([frontCategoryId, backCategoryId].filter(Boolean)),
  ] as string[];
  const categoryCount = await prisma.category.count({
    where: { organizationId, id: { in: categoryIds } },
  });
  if (categoryCount !== categoryIds.length)
    return { status: "categoria-invalida" };

  // A categoria e as subcategorias dela.
  const children = await prisma.category.findMany({
    where: { organizationId, parentId: { in: categoryIds } },
    select: { id: true, parentId: true },
  });
  const productsOf = (categoryId: string) =>
    prisma.product.findMany({
      where: {
        organizationId,
        isActive: true,
        categoryId: {
          in: [
            categoryId,
            ...children
              .filter((child) => child.parentId === categoryId)
              .map((child) => child.id),
          ],
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: MAX_PRODUCTS,
      select: PRODUCT_SELECT,
    });

  const draft = new PlanogramDraft(organizationId, cell.floorPlanId, userId);
  const { planogramId, sides, perShelf } = draft.addCell(cell, frontCategoryId);
  const sideCategories = [frontCategoryId, backCategoryId];
  for (const [sideIndex, shelfIds] of sides.entries()) {
    const categoryId = sideCategories[sideIndex];
    if (!categoryId) continue;
    // Um lado é uma categoria só: as subcategorias seguem sem pular de prateleira.
    const products = (await productsOf(categoryId)).map((product) => ({
      ...product,
      categoryId,
    }));
    draft.fill(planogramId, shelfIds, perShelf, products, 0);
  }

  const isSaved = await draft.save([cell.id]);
  if (!isSaved) return { status: "ja-montada" };
  return {
    status: "montada",
    produtos: draft.items.length,
    temVerso: sides.length > 1,
  };
}

/** Tira os planogramas desta gôndola (os que só servem a ela), para montar de novo ou ao apagar a gôndola. */
export async function limparGondola(
  organizationId: string,
  mapObjectId: string,
): Promise<void> {
  const linked = await prisma.planogramFixture.findMany({
    where: { organizationId, mapObjectId },
    select: {
      planogramId: true,
      planogram: { select: { fixtures: { select: { mapObjectId: true } } } },
    },
  });
  const planogramIds = [
    ...new Set(
      linked
        .filter((fixture) =>
          fixture.planogram.fixtures.every(
            (other) => other.mapObjectId === mapObjectId,
          ),
        )
        .map((fixture) => fixture.planogramId),
    ),
  ];
  await prisma.$transaction([
    prisma.planogram.deleteMany({
      where: { organizationId, id: { in: planogramIds } },
    }),
    prisma.planogramFixture.updateMany({
      where: { organizationId, mapObjectId },
      data: { mapObjectId: null },
    }),
  ]);
}

export type PieceSlotsInput = {
  front: (string | null)[][];
  back: (string | null)[][];
};

/** Uma gôndola com os produtos escolhidos espaço a espaço (frente e verso). Produto de outra empresa é ignorado. */
export async function montarGondolaComProdutos({
  organizationId,
  mapObjectId,
  userId,
  mainCategoryId,
  slots,
}: {
  organizationId: string;
  mapObjectId: string;
  userId: string;
  mainCategoryId: string | null;
  slots: PieceSlotsInput;
}): Promise<
  | { status: "montada"; produtos: number }
  | { status: "nao-encontrada" }
  | { status: "ja-montada" }
> {
  const cell = await prisma.mapObject.findFirst({
    where: {
      id: mapObjectId,
      organizationId,
      type: { in: ["GONDOLA", "ISLAND"] },
      floorPlan: { purpose: "LOJA" },
    },
    select: {
      id: true,
      type: true,
      name: true,
      geometry: true,
      properties: true,
      floorPlanId: true,
      _count: { select: { planogramFixtures: true } },
    },
  });
  if (!cell) return { status: "nao-encontrada" };
  if (cell._count.planogramFixtures > 0) return { status: "ja-montada" };

  const productIds = [
    ...new Set(
      [...slots.front, ...slots.back].flat().filter((id): id is string => !!id),
    ),
  ];
  const products = productIds.length
    ? await prisma.product.findMany({
        where: { organizationId, id: { in: productIds } },
        select: PRODUCT_SELECT,
      })
    : [];
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );

  const draft = new PlanogramDraft(organizationId, cell.floorPlanId, userId);
  const { planogramId, grids, perShelf } = draft.addCell(cell, mainCategoryId);
  draft.fillSlots(planogramId, grids[0], perShelf, slots.front, productsById);
  if (grids[1])
    draft.fillSlots(planogramId, grids[1], perShelf, slots.back, productsById);
  const isSaved = await draft.save([cell.id]);
  if (!isSaved) return { status: "ja-montada" };
  return { status: "montada", produtos: draft.items.length };
}
