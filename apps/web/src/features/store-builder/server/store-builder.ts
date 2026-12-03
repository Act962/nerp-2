// "Montar loja" (specs/loja-3d-montar-loja.md): a loja editada em 3D, num rascunho, e publicada de uma vez. Grava no mesmo
// mapa da loja (FloorPlan LOJA + MapObject) e no mesmo planograma que o resto do sistema usa: nada paralelo. Só toca no
// que é do editor (posição, giro, tipo, nome e `properties.builder`); dados de trade do espaço ficam como estão.
import type { Prisma } from "@/generated/prisma/client";
import {
  limparGondola,
  montarGondola,
  montarGondolaComProdutos,
  montarLojaPeloMapa,
} from "@/features/planogram/server/montar-loja-pelo-mapa";
import prisma from "@/lib/db";
import { MODEL_BY_KEY, defaultModelOf } from "../domain/catalogo-moveis";
import { PIECES, type PieceRole, roleOf } from "../domain/pecas";
import {
  type DraftPiece,
  fitSlots,
  type PieceSlots,
  slotGridOf,
  DEFAULT_WALL_HEIGHT_M,
} from "../domain/rascunho";

const DEFAULT_LAYERS = [
  "Estrutura",
  "Gôndolas",
  "Promoções",
  "Empresas",
  "Elétrica",
  "Hidráulica",
  "Auditorias",
];

type RawRect = {
  kind?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
};

/** O que o editor guarda no espaço do mapa (configuração dele; não é consultado por dentro). */
export type BuilderProps = {
  role?: PieceRole;
  modelKey?: string;
  shelves?: number;
  color?: string;
  accent?: string;
  endCaps?: boolean;
  /** Móveis agrupados no editor (andam juntos): o mesmo id em todos. */
  groupId?: string | null;
  frontCategoryId?: string | null;
  backCategoryId?: string | null;
};

export interface BuilderPiece {
  id: string;
  role: PieceRole;
  modelKey: string | null;
  name: string;
  /** Centro no mapa (m), comprimento, fundo e giro (graus) — o retângulo do mapa gira em torno do centro. */
  centerX: number;
  centerY: number;
  lengthM: number;
  depthM: number;
  rotation: number;
  shelves: number | null;
  color: string | null;
  accent: string | null;
  heightM: number | null;
  groupId: string | null;
  endCaps: boolean;
  frontCategoryId: string | null;
  backCategoryId: string | null;
  productCount: number;
  slots: PieceSlots | null;
  slotsEdited: boolean;
}

export interface BuilderState {
  store: { id: string; name: string };
  floorPlan: {
    id: string;
    widthM: number;
    heightM: number;
    updatedAt: string;
  } | null;
  pieces: BuilderPiece[];
  /** O que a fachada precisa: nome no letreiro, cores da marca (catálogo) e o pé-direito da planta. */
  facade: BuilderFacade;
  categories: { id: string; name: string; productCount: number }[];
}

export interface BuilderFacade {
  name: string;
  themeColor: string | null;
  brandColors: string[];
  ceilingM: number | null;
}

export const builderOf = (properties: unknown): BuilderProps => {
  const builder =
    properties && typeof properties === "object"
      ? (properties as Record<string, unknown>).builder
      : undefined;
  return builder && typeof builder === "object"
    ? (builder as BuilderProps)
    : {};
};

type PublishedFixture = {
  modules: {
    shelves: {
      index: number;
      items: { position: number; productId: string }[];
    }[];
  }[];
};

/** Espaços publicados no planograma (1ª gôndola = frente, 2ª = verso), na grade do móvel. */
function slotsOf(
  fixtures: PublishedFixture[],
  piece: Pick<DraftPiece, "role" | "lengthM" | "shelves">,
): PieceSlots | null {
  if (fixtures.length === 0) return null;
  const { perModule } = slotGridOf(piece);
  const sideOf = (fixture: PublishedFixture | undefined) => {
    const levels: (string | null)[][] = [];
    fixture?.modules.forEach((module, moduleIndex) => {
      for (const shelf of module.shelves) {
        levels[shelf.index] ??= [];
        for (const item of shelf.items)
          levels[shelf.index][moduleIndex * perModule + item.position] =
            item.productId;
      }
    });
    return Array.from(levels, (level) =>
      Array.from(level ?? [], (id) => id ?? null),
    );
  };
  return fitSlots(
    { front: sideOf(fixtures[0]), back: sideOf(fixtures[1]) },
    piece,
  );
}

// Parede retangular do mapa entra como bloco: dá para mover, esticar, mudar a altura e a cor.
const EDITOR_TYPES = [
  "GONDOLA",
  "ISLAND",
  "CHECKOUT",
  "ENTRANCE",
  "WALL",
] as const;

async function lojaFloorPlan(organizationId: string, storeId: string) {
  return prisma.floorPlan.findFirst({
    where: { organizationId, storeId, purpose: "LOJA" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      widthM: true,
      heightM: true,
      updatedAt: true,
      ceilingHeightM: true,
    },
  });
}

export async function carregarMontagem(
  organizationId: string,
  storeId: string,
): Promise<BuilderState | null> {
  const store = await prisma.store.findFirst({
    where: { id: storeId, organizationId },
    select: { id: true, name: true },
  });
  if (!store) return null;
  const floorPlan = await lojaFloorPlan(organizationId, storeId);

  const [objects, categories, productCounts] = await Promise.all([
    floorPlan
      ? prisma.mapObject.findMany({
          where: {
            organizationId,
            floorPlanId: floorPlan.id,
            type: { in: [...EDITOR_TYPES] },
          },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          select: {
            id: true,
            type: true,
            name: true,
            geometry: true,
            heightM: true,
            properties: true,
            planogramFixtures: {
              orderBy: [{ order: "asc" }, { id: "asc" }],
              select: {
                modules: {
                  orderBy: { index: "asc" },
                  select: {
                    shelves: {
                      select: {
                        index: true,
                        items: { select: { position: true, productId: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        })
      : [],
    prisma.category.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, parentId: true },
    }),
    prisma.product.groupBy({
      by: ["categoryId"],
      where: { organizationId, isActive: true, categoryId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const countByCategory = new Map(
    productCounts.map((row) => [row.categoryId, row._count._all]),
  );
  const nameById = new Map(categories.map((row) => [row.id, row.name]));
  const categoryRows = categories
    .map((category) => ({
      id: category.id,
      name: category.parentId
        ? `${nameById.get(category.parentId) ?? ""} › ${category.name}`
        : category.name,
      productCount:
        (countByCategory.get(category.id) ?? 0) +
        categories
          .filter((child) => child.parentId === category.id)
          .reduce(
            (sum, child) => sum + (countByCategory.get(child.id) ?? 0),
            0,
          ),
    }))
    .filter((category) => category.productCount > 0)
    .sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));

  const pieces = objects.flatMap((object): BuilderPiece[] => {
    const rect = object.geometry as RawRect | null;
    if (rect?.kind !== "RECT" || !rect.width || !rect.height) return [];
    const builder = builderOf(object.properties);
    const role = roleOf(
      object.type,
      Math.min(rect.width, rect.height),
      builder.role,
    );
    if (!role) return [];
    // Desenho antigo com o comprimento no fundo: vira comprimento em x girado 90°.
    const isTall = rect.height > rect.width;
    return [
      {
        id: object.id,
        role,
        modelKey:
          builder.modelKey && MODEL_BY_KEY.has(builder.modelKey)
            ? builder.modelKey
            : (defaultModelOf(role)?.key ?? null),
        name: object.name ?? PIECES[role].label,
        centerX: (rect.x ?? 0) + rect.width / 2,
        centerY: (rect.y ?? 0) + rect.height / 2,
        lengthM: isTall ? rect.height : rect.width,
        depthM: isTall ? rect.width : rect.height,
        rotation: (rect.rotation ?? 0) + (isTall ? 90 : 0),
        shelves: builder.shelves ?? null,
        color: builder.color ?? null,
        accent: builder.accent ?? null,
        heightM:
          role === "BLOCO" ? (object.heightM ?? DEFAULT_WALL_HEIGHT_M) : null,
        groupId: builder.groupId ?? null,
        endCaps: builder.endCaps ?? false,
        frontCategoryId: builder.frontCategoryId ?? null,
        backCategoryId: builder.backCategoryId ?? null,
        productCount: object.planogramFixtures.reduce(
          (sum, fixture) =>
            sum +
            fixture.modules.reduce(
              (moduleSum, module) =>
                moduleSum +
                module.shelves.reduce(
                  (shelfSum, shelf) => shelfSum + shelf.items.length,
                  0,
                ),
              0,
            ),
          0,
        ),
        slots: slotsOf(object.planogramFixtures, {
          role,
          lengthM: isTall ? rect.height : rect.width,
          shelves: builder.shelves ?? null,
        }),
        slotsEdited: false,
      },
    ];
  });

  const catalog = await prisma.catalogSettings.findUnique({
    where: { organizationId },
    select: { metaTitle: true, theme: true, brandColors: true },
  });

  return {
    store,
    facade: {
      name: catalog?.metaTitle || store.name,
      themeColor: catalog?.theme ?? null,
      brandColors: catalog?.brandColors ?? [],
      ceilingM: floorPlan?.ceilingHeightM ?? null,
    },
    floorPlan: floorPlan
      ? {
          id: floorPlan.id,
          widthM: floorPlan.widthM,
          heightM: floorPlan.heightM,
          updatedAt: floorPlan.updatedAt.toISOString(),
        }
      : null,
    pieces,
    categories: categoryRows,
  };
}

/** Cria a planta da loja (com a entrada no meio da frente) ou muda o tamanho dela. */
export async function definirTamanho({
  organizationId,
  storeId,
  widthM,
  heightM,
}: {
  organizationId: string;
  storeId: string;
  widthM: number;
  heightM: number;
}): Promise<{ floorPlanId: string } | null> {
  const store = await prisma.store.findFirst({
    where: { id: storeId, organizationId },
    select: { id: true },
  });
  if (!store) return null;
  const existing = await lojaFloorPlan(organizationId, storeId);
  if (existing) {
    await prisma.floorPlan.update({
      where: { id: existing.id },
      data: { widthM, heightM },
    });
    return { floorPlanId: existing.id };
  }
  const created = await prisma.floorPlan.create({
    data: {
      organizationId,
      storeId,
      name: "Loja",
      purpose: "LOJA",
      widthM,
      heightM,
      layers: {
        create: DEFAULT_LAYERS.map((name, order) => ({
          organizationId,
          name,
          order,
        })),
      },
    },
    select: { id: true, layers: { select: { id: true, name: true } } },
  });
  const entrance = PIECES.ENTRADA;
  await prisma.mapObject.create({
    data: {
      organizationId,
      floorPlanId: created.id,
      layerId:
        created.layers.find((layer) => layer.name === "Estrutura")?.id ??
        created.layers[0].id,
      type: "ENTRANCE",
      shapeKind: "RECT",
      name: entrance.label,
      geometry: {
        kind: "RECT",
        x: widthM / 2 - entrance.defaultLengthM / 2,
        y: heightM - entrance.depthM,
        width: entrance.defaultLengthM,
        height: entrance.depthM,
        rotation: 0,
      },
      properties: { builder: { role: "ENTRADA" } },
    },
  });
  return { floorPlanId: created.id };
}

export type DraftPieceInput = {
  /** Id do espaço no mapa, ou `null` para móvel novo. */
  id: string | null;
  draftId: string;
  role: PieceRole;
  modelKey: string | null;
  name: string;
  centerX: number;
  centerY: number;
  lengthM: number;
  depthM: number;
  rotation: number;
  shelves: number | null;
  color: string | null;
  accent: string | null;
  heightM: number | null;
  groupId: string | null;
  endCaps: boolean;
  frontCategoryId: string | null;
  backCategoryId: string | null;
  slots: PieceSlots | null;
  slotsEdited: boolean;
};

export type PublicarResultado =
  | { status: "publicado"; idByDraft: Record<string, string>; montadas: number }
  | { status: "nao-encontrado" }
  | { status: "desatualizado" }
  | { status: "categoria-invalida" }
  | { status: "produto-invalido" };

/**
 * "Salvar alterações e publicar": grava o rascunho inteiro numa transação (só escritas de banco, Regra 18) e depois
 * remonta o planograma das gôndolas cuja categoria, medida, tipo ou prateleiras mudaram.
 * `baseUpdatedAt` é a versão da planta que o rascunho abriu: se outra pessoa publicou depois, recusa (quem publicou por
 * último não apaga o trabalho do outro sem saber).
 */
export async function publicarRascunho({
  organizationId,
  userId,
  floorPlanId,
  baseUpdatedAt,
  pieces,
  deletedIds,
}: {
  organizationId: string;
  userId: string;
  floorPlanId: string;
  baseUpdatedAt: string;
  pieces: DraftPieceInput[];
  deletedIds: string[];
}): Promise<PublicarResultado> {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "LOJA" },
    select: {
      id: true,
      updatedAt: true,
      layers: { select: { id: true, name: true } },
    },
  });
  if (!floorPlan || floorPlan.layers.length === 0)
    return { status: "nao-encontrado" };
  if (floorPlan.updatedAt.toISOString() !== baseUpdatedAt)
    return { status: "desatualizado" };

  const categoryIds = [
    ...new Set(
      pieces.flatMap((piece) =>
        [piece.frontCategoryId, piece.backCategoryId].filter(
          (id): id is string => !!id,
        ),
      ),
    ),
  ];
  if (categoryIds.length) {
    const found = await prisma.category.count({
      where: { organizationId, id: { in: categoryIds } },
    });
    if (found !== categoryIds.length) return { status: "categoria-invalida" };
  }

  const slotProductIds = [
    ...new Set(
      pieces
        .filter((piece) => piece.slotsEdited && piece.slots)
        .flatMap((piece) =>
          [...(piece.slots?.front ?? []), ...(piece.slots?.back ?? [])].flat(),
        )
        .filter((id): id is string => !!id),
    ),
  ];
  if (slotProductIds.length) {
    const found = await prisma.product.count({
      where: { organizationId, id: { in: slotProductIds } },
    });
    if (found !== slotProductIds.length) return { status: "produto-invalido" };
  }

  const existing = await prisma.mapObject.findMany({
    where: {
      organizationId,
      floorPlanId,
      type: { in: [...EDITOR_TYPES] },
    },
    select: { id: true, type: true, geometry: true, properties: true },
  });
  const existingById = new Map(existing.map((object) => [object.id, object]));
  const toDelete = deletedIds.filter(
    (id) => existingById.get(id) && existingById.get(id)?.type !== "ENTRANCE",
  );
  const layerId =
    floorPlan.layers.find((layer) => layer.name === "Gôndolas")?.id ??
    floorPlan.layers[0].id;

  // O que precisa de planograma novo: móvel com produto cuja categoria, medida, tipo ou prateleiras mudaram.
  const needsRebuild = (piece: DraftPieceInput) => {
    if (!PIECES[piece.role].hasProducts) return false;
    if (piece.slotsEdited) return true;
    const previous = piece.id ? existingById.get(piece.id) : null;
    if (!previous) return !!piece.frontCategoryId;
    const before = builderOf(previous.properties);
    const rect = previous.geometry as RawRect | null;
    const previousLength = Math.max(rect?.width ?? 0, rect?.height ?? 0);
    return (
      (before.frontCategoryId ?? null) !== piece.frontCategoryId ||
      (before.backCategoryId ?? null) !== piece.backCategoryId ||
      (before.shelves ?? null) !== piece.shelves ||
      (before.role ?? null) !== piece.role ||
      Math.abs(previousLength - piece.lengthM) > 0.01
    );
  };
  const rebuild = pieces.filter(needsRebuild);

  const idByDraft: Record<string, string> = {};
  await prisma.$transaction(async (tx) => {
    if (toDelete.length) {
      // Planograma que só servia aos móveis apagados sai junto; o que serve a outro espaço só perde o vínculo.
      const linked = await tx.planogramFixture.findMany({
        where: { organizationId, mapObjectId: { in: toDelete } },
        select: {
          planogramId: true,
          planogram: {
            select: { fixtures: { select: { mapObjectId: true } } },
          },
        },
      });
      const orphanPlanograms = [
        ...new Set(
          linked
            .filter((fixture) =>
              fixture.planogram.fixtures.every(
                (other) =>
                  !!other.mapObjectId && toDelete.includes(other.mapObjectId),
              ),
            )
            .map((fixture) => fixture.planogramId),
        ),
      ];
      if (orphanPlanograms.length)
        await tx.planogram.deleteMany({
          where: { organizationId, id: { in: orphanPlanograms } },
        });
      await tx.planogramFixture.updateMany({
        where: { organizationId, mapObjectId: { in: toDelete } },
        data: { mapObjectId: null },
      });
      await tx.mapObject.deleteMany({
        where: { organizationId, floorPlanId, id: { in: toDelete } },
      });
    }
    for (const piece of pieces) {
      const spec = PIECES[piece.role];
      const geometry = {
        kind: "RECT",
        x: piece.centerX - piece.lengthM / 2,
        y: piece.centerY - piece.depthM / 2,
        width: piece.lengthM,
        height: piece.depthM,
        rotation: piece.rotation,
      } satisfies Prisma.InputJsonObject;
      const builder: BuilderProps = {
        role: piece.role,
        modelKey: piece.modelKey ?? undefined,
        shelves: piece.shelves ?? undefined,
        color: piece.color ?? undefined,
        accent: piece.accent ?? undefined,
        endCaps: piece.endCaps,
        groupId: piece.groupId,
        frontCategoryId: piece.frontCategoryId,
        backCategoryId: piece.backCategoryId,
      };
      const previous = piece.id ? existingById.get(piece.id) : null;
      if (previous) {
        await tx.mapObject.update({
          where: { id: previous.id },
          data: {
            type: spec.mapType,
            shapeKind: "RECT",
            geometry,
            name: piece.name,
            ...(piece.role === "BLOCO" ? { heightM: piece.heightM } : {}),
            properties: {
              ...((previous.properties ?? {}) as Prisma.InputJsonObject),
              builder: builder as Prisma.InputJsonObject,
            },
          },
        });
        idByDraft[piece.draftId] = previous.id;
      } else {
        const created = await tx.mapObject.create({
          data: {
            organizationId,
            floorPlanId,
            layerId,
            type: spec.mapType,
            shapeKind: "RECT",
            name: piece.name,
            geometry,
            ...(piece.role === "BLOCO" ? { heightM: piece.heightM } : {}),
            properties: { builder: builder as Prisma.InputJsonObject },
          },
          select: { id: true },
        });
        idByDraft[piece.draftId] = created.id;
      }
    }
    // A versão da planta muda a cada publicação: é o que avisa o rascunho de outra pessoa.
    await tx.floorPlan.update({
      where: { id: floorPlanId },
      data: { updatedAt: new Date() },
    });
  });

  // Remontar fica fora da transação (cada uma tem a sua): só o móvel que mudou.
  let montadas = 0;
  for (const piece of rebuild) {
    const mapObjectId = idByDraft[piece.draftId];
    await limparGondola(organizationId, mapObjectId);
    // Móvel montado espaço a espaço e sem categoria: remonta pelos espaços (cortados ou completados na medida nova).
    // Pela categoria ele ficaria vazio, e os produtos escolhidos sumiriam só por mudar o tamanho ou as prateleiras.
    const hasPlacedProducts =
      !!piece.slots &&
      [...piece.slots.front, ...piece.slots.back].some((row) =>
        row.some(Boolean),
      );
    if (
      piece.slots &&
      (piece.slotsEdited || (!piece.frontCategoryId && hasPlacedProducts))
    ) {
      const result = await montarGondolaComProdutos({
        organizationId,
        mapObjectId,
        userId,
        mainCategoryId: piece.frontCategoryId,
        slots: fitSlots(piece.slots, piece),
      });
      if (result.status === "montada") montadas++;
      continue;
    }
    if (!piece.frontCategoryId) continue;
    const result = await montarGondola({
      organizationId,
      mapObjectId,
      userId,
      frontCategoryId: piece.frontCategoryId,
      backCategoryId: piece.backCategoryId,
    });
    if (result.status === "montada") montadas++;
  }
  return { status: "publicado", idByDraft, montadas };
}

/** "Preencher os vazios": os móveis com prateleira ainda sem produto recebem os produtos por categoria. */
export async function preencherTudo({
  organizationId,
  userId,
  floorPlanId,
}: {
  organizationId: string;
  userId: string;
  floorPlanId: string;
}) {
  return montarLojaPeloMapa({ organizationId, floorPlanId, userId });
}

export interface SlotProduct {
  id: string;
  name: string;
  price: number;
  stock: number;
  imageUrl: string | null;
  categoryId: string | null;
  /** Altura do cadastro em metros (o editor desenha o produto no tamanho real). */
  heightM: number | null;
}

const imageUrlOf = (photo: string | undefined): string | null => {
  const trimmed = photo?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) return trimmed;
  return `/api/s3/image?key=${encodeURIComponent(trimmed)}`;
};

/**
 * Quantos produtos o editor pode pedir de uma vez pelos ids (os de todos os móveis da loja). Cabe um mercado de bairro
 * inteiro, igual ao teto da Loja 3D.
 */
export const MAX_SLOT_PRODUCT_IDS = 3000;

/** Produtos para pôr nos espaços do móvel em foco: por categoria (com as subcategorias), por nome ou por id. */
export async function buscarProdutosParaEspacos({
  organizationId,
  categoryId,
  search,
  ids,
}: {
  organizationId: string;
  categoryId: string | null;
  search: string | null;
  ids: string[] | null;
}): Promise<SlotProduct[]> {
  const where: Prisma.ProductWhereInput = { organizationId, isActive: true };
  if (ids) where.id = { in: ids };
  else {
    if (categoryId) {
      const children = await prisma.category.findMany({
        where: { organizationId, parentId: categoryId },
        select: { id: true },
      });
      where.categoryId = {
        in: [categoryId, ...children.map((child) => child.id)],
      };
    }
    if (search?.trim())
      where.name = { contains: search.trim(), mode: "insensitive" };
  }
  const rows = await prisma.product.findMany({
    where,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: ids ? Math.min(ids.length, MAX_SLOT_PRODUCT_IDS) : 120,
    select: {
      id: true,
      name: true,
      salePrice: true,
      currentStock: true,
      thumbnail: true,
      images: true,
      categoryId: true,
      heightMm: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    price: Number(row.salePrice),
    stock: Number(row.currentStock),
    imageUrl: imageUrlOf(row.thumbnail || row.images[0]),
    categoryId: row.categoryId,
    heightM: row.heightMm ? row.heightMm / 1000 : null,
  }));
}
