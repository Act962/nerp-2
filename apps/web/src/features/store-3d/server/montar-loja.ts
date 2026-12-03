// Monta a Loja 3D do catálogo (specs/loja-3d.md): o mapa da loja escolhida (gôndolas, ilhas, checkouts, setores), o
// planograma (qual produto em qual prateleira) e os produtos com a mesma regra e o mesmo preço da vitrine.
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { MODEL_BY_KEY } from "@/features/store-builder/domain/catalogo-moveis";
import { slotGridOf } from "@/features/store-builder/domain/rascunho";
import { builderOf } from "@/features/store-builder/server/store-builder";
import {
  buscarProdutosDaVitrine,
  carregarVitrine,
  precificar,
  type Vitrine,
} from "@/features/storefront/server/vitrine";
import prisma from "@/lib/db";
import {
  LOJA_CONTRACT_VERSION,
  type LojaFixture,
  type LojaRect,
  type LojaV1,
} from "../domain/loja-v1";

/** Faixas de categoria que cabem na placa de corredor de uma gôndola. */
const MAX_SECTIONS_PER_FIXTURE = 4;

/**
 * Teto de produtos na loja: cada produto é uma peça e uma etiqueta, e o celular sofre com muitos. Cabe um mercado de
 * bairro inteiro (o Armazém Carvalho tem ~2.200); a foto e a etiqueta só carregam perto do cliente.
 */
const MAX_PRODUCTS = 3000;
const PRODUCT_SLOT_M = 0.5;
const GONDOLA_LEVELS = 4;
const ISLAND_LEVELS = 2;
const EXTRA_CHECKOUT_GAP_M = 2.6;

type RawRect = {
  kind?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
};

type PlanogramCell = {
  moduleIndex: number;
  position: number;
  productId: string;
};

export type LojaIndisponivel = "catalogo" | "desligada" | "sem-mapa";

const rectOf = (geometry: unknown): LojaRect | null => {
  const raw = geometry as RawRect | null;
  if (raw?.kind !== "RECT" || !raw.width || !raw.height) return null;
  return {
    x: raw.x ?? 0,
    y: raw.y ?? 0,
    width: raw.width,
    height: raw.height,
    rotation: raw.rotation ?? 0,
  };
};

/** Modelo do editor 3D guardado no espaço do mapa (`properties.builder`), se for um do catálogo. */
function modelOf(properties: unknown): LojaFixture["model"] {
  const builder = builderOf(properties);
  if (!builder.modelKey || !MODEL_BY_KEY.has(builder.modelKey)) return null;
  return {
    key: builder.modelKey,
    shelves: builder.shelves ?? null,
    color: builder.color ?? null,
    accent: builder.accent ?? null,
    endCaps: builder.endCaps ?? false,
  };
}

const centerOf = (rect: LojaRect) => ({
  x: rect.x + rect.width / 2,
  y: rect.y + rect.height / 2,
});

/** Quantos produtos cabem numa prateleira: um a cada meio metro do lado mais comprido. */
const slotsPerShelf = (rect: LojaRect) =>
  Math.max(1, Math.floor(Math.max(rect.width, rect.height) / PRODUCT_SLOT_M));

/** Imagem que o WebGL consegue carregar: caminho do próprio app como está; chave do bucket pela rota da mesma origem. */
export function textureUrlOf(photo: string): string | null {
  const trimmed = photo.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) return trimmed;
  return `/api/s3/image?key=${encodeURIComponent(trimmed)}`;
}

export type LojaAudience = "cliente" | "equipe";

interface LojaParams {
  organizationId: string;
  organizationName: string;
  storeId: string;
  settings: {
    showPrices: boolean;
    logo: string | null;
    theme: string | null;
    brandColors: string[];
    metaTitle: string | null;
  };
  vitrine: Vitrine;
  /** Cliente vê só o que o catálogo mostra; a equipe vê todo produto ativo, com estoque da loja (spec loja-3d-equipe). */
  audience: LojaAudience;
}

export async function montarLoja(
  subdomain: string,
): Promise<{ loja: LojaV1 } | { indisponivel: LojaIndisponivel }> {
  const organization = await prisma.organization.findUnique({
    where: { subdomain },
    select: { id: true, name: true, verifiedAt: true },
  });
  if (!organization?.verifiedAt) return { indisponivel: "catalogo" };
  const settings = await prisma.catalogSettings.findUnique({
    where: { organizationId: organization.id },
    select: {
      isActive: true,
      showPrices: true,
      store3dStoreId: true,
      logo: true,
      theme: true,
      brandColors: true,
      metaTitle: true,
    },
  });
  if (!settings?.isActive) return { indisponivel: "catalogo" };
  if (!settings.store3dStoreId) return { indisponivel: "desligada" };
  const vitrine = await carregarVitrine(subdomain);
  if (!vitrine) return { indisponivel: "catalogo" };
  return montarLojaDaPlanta({
    organizationId: organization.id,
    organizationName: organization.name,
    storeId: settings.store3dStoreId,
    settings,
    vitrine,
    audience: "cliente",
  });
}

/** Vitrine da equipe: todo produto ativo, com ou sem estoque, preço da tabela padrão. */
export const vitrineDaEquipe = (organizationId: string): Vitrine => ({
  organizationId,
  sortOrder: "ASC",
  mostrarSemEstoque: true,
  visiveis: { organizationId, isActive: true },
});

/** Loja 3D da equipe (spec loja-3d-equipe): qualquer loja da organização, com ou sem catálogo ligado. */
export async function montarLojaDaEquipe(
  organizationId: string,
  storeId: string,
): Promise<{ loja: LojaV1 } | { indisponivel: LojaIndisponivel }> {
  const [organization, settings] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
    prisma.catalogSettings.findUnique({
      where: { organizationId },
      select: { logo: true, theme: true, brandColors: true, metaTitle: true },
    }),
  ]);
  return montarLojaDaPlanta({
    organizationId,
    organizationName: organization?.name ?? "",
    storeId,
    settings: {
      showPrices: true,
      logo: settings?.logo ?? null,
      theme: settings?.theme ?? null,
      brandColors: settings?.brandColors ?? [],
      metaTitle: settings?.metaTitle ?? null,
    },
    vitrine: vitrineDaEquipe(organizationId),
    audience: "equipe",
  });
}

async function montarLojaDaPlanta({
  organizationId,
  organizationName,
  storeId,
  settings,
  vitrine,
  audience,
}: LojaParams): Promise<{ loja: LojaV1 } | { indisponivel: LojaIndisponivel }> {
  // A loja precisa ser da organização do catálogo (CA-5); a planta é sempre a de loja, nunca a do WMS.
  const floorPlan = await prisma.floorPlan.findFirst({
    where: {
      organizationId: organizationId,
      storeId: storeId,
      purpose: "LOJA",
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      widthM: true,
      heightM: true,
      ceilingHeightM: true,
      store: { select: { name: true } },
    },
  });
  if (!floorPlan) return { indisponivel: "sem-mapa" };

  const mapObjects = await prisma.mapObject.findMany({
    where: {
      organizationId: organizationId,
      floorPlanId: floorPlan.id,
      type: {
        in: ["GONDOLA", "ISLAND", "CHECKOUT", "WALL", "SECTOR", "ENTRANCE"],
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      type: true,
      name: true,
      geometry: true,
      heightM: true,
      sector: { select: { name: true } },
      properties: true,
    },
  });
  const placed = mapObjects.flatMap((object) => {
    const rect = rectOf(object.geometry);
    return rect ? [{ ...object, rect }] : [];
  });

  // Produtos de cada prateleira pelo planograma: prateleiras de mesma altura (índice) de todos os módulos, da esquerda
  // para a direita.
  const linkedIds = placed
    .filter((object) => object.type === "GONDOLA" || object.type === "ISLAND")
    .map((object) => object.id);
  const fixtures = linkedIds.length
    ? await prisma.planogramFixture.findMany({
        where: {
          organizationId: organizationId,
          mapObjectId: { in: linkedIds },
        },
        orderBy: [{ order: "asc" }, { id: "asc" }],
        select: {
          mapObjectId: true,
          modules: {
            orderBy: { index: "asc" },
            select: {
              shelves: {
                orderBy: { index: "asc" },
                select: {
                  index: true,
                  items: {
                    orderBy: { position: "asc" },
                    select: { productId: true, position: true },
                  },
                },
              },
            },
          },
        },
      })
    : [];
  // A primeira gôndola do planograma ligada ao espaço é a frente; as demais, o verso (gôndola dupla).
  const planogramShelves = new Map<
    string,
    { front: string[][]; back: string[][] }
  >();
  // Onde cada produto está na grade do móvel (módulo e posição), para a loja respeitar os espaços do editor.
  const planogramCells = new Map<
    string,
    { front: PlanogramCell[][]; back: PlanogramCell[][] }
  >();
  fixtures.forEach((fixture) => {
    if (!fixture.mapObjectId) return;
    const existing = planogramShelves.get(fixture.mapObjectId);
    const sides = existing ?? { front: [], back: [] };
    const levels = existing ? sides.back : sides.front;
    const cellSides = planogramCells.get(fixture.mapObjectId) ?? {
      front: [],
      back: [],
    };
    const cellLevels = existing ? cellSides.back : cellSides.front;
    fixture.modules.forEach((module, moduleIndex) => {
      for (const shelf of module.shelves) {
        levels[shelf.index] ??= [];
        levels[shelf.index].push(...shelf.items.map((item) => item.productId));
        cellLevels[shelf.index] ??= [];
        cellLevels[shelf.index].push(
          ...shelf.items.map((item) => ({
            moduleIndex,
            position: item.position,
            productId: item.productId,
          })),
        );
      }
    });
    planogramShelves.set(fixture.mapObjectId, sides);
    planogramCells.set(fixture.mapObjectId, cellSides);
  });

  // Cliente: mesma regra da vitrine (ativo, no catálogo, com foto), sem esconder o esgotado: na loja ele aparece
  // vermelho. Equipe: todo produto ativo (D-5).
  const visibleWhere: Prisma.ProductWhereInput =
    audience === "cliente"
      ? {
          organizationId,
          isActive: true,
          showInCatalog: true,
          OR: [{ thumbnail: { not: "" } }, { images: { isEmpty: false } }],
        }
      : { organizationId, isActive: true };
  const planogramProductIds = [
    ...new Set(
      [...planogramShelves.values()].flatMap((sides) => [
        ...sides.front.flat(),
        ...sides.back.flat(),
      ]),
    ),
  ];
  const planogramRows = planogramProductIds.length
    ? await buscarProdutosDaVitrine({
        where: { ...visibleWhere, id: { in: planogramProductIds } },
        orderBy: [{ name: "asc" }],
      })
    : [];
  const fillerRows = await buscarProdutosDaVitrine({
    where: { ...visibleWhere, id: { notIn: planogramProductIds } },
    orderBy: [{ categoryId: "asc" }, { name: "asc" }, { id: "asc" }],
    take: MAX_PRODUCTS,
  });

  // Gôndola sem planograma: produtos do catálogo por categoria, na ordem, até a empresa montar o planograma (D-3).
  const visiblePlanogram = new Set(planogramRows.map((row) => row.id));
  const filler = fillerRows.map((row) => row.id);
  let fillerCursor = 0;
  let productCount = 0;
  const visibleLevels = (levels: string[][]) =>
    Array.from(levels, (level) => [
      ...new Set((level ?? []).filter((id) => visiblePlanogram.has(id))),
    ]).map((level) => {
      const allowed = level.slice(0, Math.max(0, MAX_PRODUCTS - productCount));
      productCount += allowed.length;
      return allowed;
    });
  const shelvesOf = (
    object: (typeof placed)[number],
  ): { shelves: string[][]; backShelves?: string[][] } => {
    const levelCount =
      object.type === "ISLAND" ? ISLAND_LEVELS : GONDOLA_LEVELS;
    const fromPlanogram = planogramShelves.get(object.id);
    if (
      fromPlanogram &&
      [...fromPlanogram.front, ...fromPlanogram.back].some(
        (level) => level?.length,
      )
    ) {
      const shelves = visibleLevels(fromPlanogram.front);
      return fromPlanogram.back.length
        ? { shelves, backShelves: visibleLevels(fromPlanogram.back) }
        : { shelves };
    }
    const perShelf = slotsPerShelf(object.rect);
    const shelves = Array.from({ length: levelCount }, () => {
      const room = Math.min(
        perShelf,
        MAX_PRODUCTS - productCount,
        filler.length - fillerCursor,
      );
      const level =
        room > 0 ? filler.slice(fillerCursor, fillerCursor + room) : [];
      fillerCursor += level.length;
      productCount += level.length;
      return level;
    });
    return { shelves };
  };

  const registers = await prisma.cashRegister.findMany({
    where: { organizationId: organizationId, isActive: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      sessions: { where: { status: "OPEN" }, select: { id: true }, take: 1 },
    },
  });

  /** Móvel do editor: os produtos visíveis nos espaços da grade dele (a mesma conta do editor), vazios como `null`. */
  const slotsOf = (object: (typeof placed)[number]): LojaFixture["slots"] => {
    const builder = builderOf(object.properties);
    const cells = planogramCells.get(object.id);
    if (!builder.role || !cells) return undefined;
    const grid = slotGridOf({
      role: builder.role,
      modelKey: builder.modelKey ?? null,
      lengthM: Math.max(object.rect.width, object.rect.height),
      shelves: builder.shelves ?? null,
    });
    const rowsOf = (levels: PlanogramCell[][]) =>
      Array.from(levels, (level) => {
        const row: (string | null)[] = Array(grid.positions).fill(null);
        for (const cell of level ?? []) {
          const index = cell.moduleIndex * grid.perModule + cell.position;
          if (index < grid.positions && visiblePlanogram.has(cell.productId))
            row[index] = cell.productId;
        }
        return row;
      });
    return {
      positions: grid.positions,
      front: rowsOf(cells.front),
      ...(cells.back.length ? { back: rowsOf(cells.back) } : {}),
    };
  };

  const lojaFixtures: LojaFixture[] = [];
  let checkoutIndex = 0;
  placed.forEach((object) => {
    if (object.type === "GONDOLA" || object.type === "ISLAND") {
      lojaFixtures.push({
        id: object.id,
        kind: object.type,
        name: object.name ?? "",
        rect: object.rect,
        heightM: object.heightM,
        ...shelvesOf(object),
        slots: slotsOf(object),
        model: modelOf(object.properties),
        registerIndex: null,
      });
    } else if (object.type === "CHECKOUT") {
      lojaFixtures.push({
        id: object.id,
        kind: "CHECKOUT",
        name: object.name ?? "",
        rect: object.rect,
        heightM: object.heightM,
        shelves: [],
        registerIndex: checkoutIndex < registers.length ? checkoutIndex : null,
        model: modelOf(object.properties),
      });
      checkoutIndex++;
    } else if (object.type === "WALL") {
      lojaFixtures.push({
        id: object.id,
        kind: "WALL",
        name: object.name ?? "",
        rect: object.rect,
        heightM: object.heightM,
        color: builderOf(object.properties).color ?? null,
        shelves: [],
        registerIndex: null,
      });
    }
  });
  // Um checkout por caixa cadastrado (RF-10): os que não têm lugar no mapa entram ao lado do último.
  const lastCheckout = [...lojaFixtures]
    .reverse()
    .find((fixture) => fixture.kind === "CHECKOUT");
  const entranceObject = placed.find((object) => object.type === "ENTRANCE");
  const entrance = entranceObject
    ? centerOf(entranceObject.rect)
    : { x: floorPlan.widthM / 2, y: floorPlan.heightM - 1.5 };
  for (let index = checkoutIndex; index < registers.length; index++) {
    const base = lastCheckout?.rect ?? {
      x: entrance.x - 6,
      y: entrance.y - 4,
      width: 2.2,
      height: 0.95,
      rotation: 0,
    };
    const offset =
      (index - checkoutIndex + (lastCheckout ? 1 : 0)) * EXTRA_CHECKOUT_GAP_M;
    lojaFixtures.push({
      id: `extra-checkout-${index}`,
      kind: "CHECKOUT",
      name: registers[index].name,
      rect: {
        ...base,
        x: Math.min(floorPlan.widthM - base.width - 0.5, base.x + offset),
      },
      heightM: null,
      shelves: [],
      registerIndex: index,
    });
  }

  const sectorSigns = placed
    .filter((object) => object.type === "SECTOR")
    .map((object) => ({
      name: object.sector?.name ?? object.name ?? "",
      ...centerOf(object.rect),
    }));
  // Sem área de setor desenhada: a placa fica no meio das gôndolas do mesmo setor.
  if (sectorSigns.length === 0) {
    const bySector = new Map<string, { x: number; y: number }[]>();
    placed.forEach((object) => {
      if (
        object.sector?.name &&
        (object.type === "GONDOLA" || object.type === "ISLAND")
      )
        bySector.set(object.sector.name, [
          ...(bySector.get(object.sector.name) ?? []),
          centerOf(object.rect),
        ]);
    });
    bySector.forEach((points, name) => {
      sectorSigns.push({
        name,
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      });
    });
  }

  const shownIds = [
    ...new Set(
      lojaFixtures.flatMap((fixture) => [
        ...fixture.shelves.flat(),
        ...(fixture.backShelves ?? []).flat(),
      ]),
    ),
  ];
  const rowsById = new Map(
    [...planogramRows, ...fillerRows].map((row) => [row.id, row]),
  );
  const shownRows = shownIds.flatMap((id) => {
    const row = rowsById.get(id);
    return row ? [row] : [];
  });
  const priced = await precificar(vitrine, shownRows, undefined);
  const [units, batches] = await Promise.all([
    prisma.product.findMany({
      where: { organizationId, id: { in: shownIds } },
      select: {
        id: true,
        unit: true,
        sku: true,
        barcode: true,
        currentStock: true,
        minStock: true,
        widthMm: true,
        heightMm: true,
        category: { select: { name: true } },
      },
    }),
    prisma.productBatch.groupBy({
      by: ["productId"],
      where: {
        organizationId: organizationId,
        storeId: storeId,
        productId: { in: shownIds },
        quantity: { gt: 0 },
        status: { in: ["OK", "NEAR_EXPIRY"] },
      },
      _min: { validade: true },
    }),
  ]);
  const unitById = new Map(units.map((product) => [product.id, product.unit]));
  const codeById = new Map(
    units.map((product) => [
      product.id,
      product.barcode || product.sku || null,
    ]),
  );
  // Medida da embalagem (planograma): o produto aparece no tamanho real na prateleira.
  const sizeById = new Map(
    units.map((product) => [
      product.id,
      product.heightMm
        ? {
            heightM: product.heightMm / 1000,
            widthM: product.widthMm ? product.widthMm / 1000 : null,
          }
        : null,
    ]),
  );
  const staffById =
    audience === "equipe"
      ? await dadosDaEquipe(organizationId, storeId, units, lojaFixtures)
      : null;
  const expiryById = new Map(
    batches.map((batch) => [batch.productId, batch._min.validade]),
  );

  // Seções de cada móvel (placa da gôndola e mapa da loja): as categorias escolhidas no editor, frente e verso; sem
  // elas, a categoria que mais aparece nas prateleiras de cada lado.
  const categoryById = new Map(
    units.map((product) => [product.id, product.category?.name ?? null]),
  );
  const chosenIdsOf = (properties: unknown) => {
    const builder = builderOf(properties);
    return [builder.frontCategoryId, builder.backCategoryId].filter(
      (categoryId): categoryId is string => !!categoryId,
    );
  };
  const chosenCategoryIds = [
    ...new Set(placed.flatMap((object) => chosenIdsOf(object.properties))),
  ];
  const chosenCategories = chosenCategoryIds.length
    ? await prisma.category.findMany({
        where: { organizationId, id: { in: chosenCategoryIds } },
        select: { id: true, name: true },
      })
    : [];
  const chosenNameById = new Map(
    chosenCategories.map((category) => [category.id, category.name]),
  );
  const propertiesById = new Map(
    placed.map((object) => [object.id, object.properties]),
  );
  const topCategoriesOf = (productIds: readonly string[]) => {
    const counts = new Map<string, number>();
    for (const productId of productIds) {
      const category = categoryById.get(productId);
      if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((first, second) => second[1] - first[1])
      .map(([category]) => category);
  };
  for (const fixture of lojaFixtures) {
    if (fixture.kind === "WALL" || fixture.kind === "CHECKOUT") continue;
    const chosen = chosenIdsOf(propertiesById.get(fixture.id)).map(
      (categoryId) => chosenNameById.get(categoryId),
    );
    // As escolhidas no editor primeiro; depois as que mais aparecem nos produtos, até encher a placa.
    const names = [
      ...chosen,
      ...topCategoriesOf([
        ...fixture.shelves.flat(),
        ...(fixture.backShelves ?? []).flat(),
      ]),
    ];
    const sections = [
      ...new Set(names.filter((name): name is string => !!name)),
    ].slice(0, MAX_SECTIONS_PER_FIXTURE);
    fixture.sections = sections;
    fixture.section = sections.length ? sections.join(" / ") : null;
  }

  const products: LojaV1["products"] = {};
  priced.forEach((product) => {
    // `precificar` já devolve o preço que o checkout cobra; é oferta quando fica abaixo do preço de cadastro.
    const listedPrice = Number(rowsById.get(product.id)?.salePrice);
    const offer =
      Number.isFinite(listedPrice) && product.salePrice < listedPrice
        ? product.salePrice
        : null;
    products[product.id] = {
      id: product.id,
      name: product.name,
      slug: product.slug,
      price: settings.showPrices ? product.salePrice : null,
      listPrice: settings.showPrices && offer !== null ? listedPrice : null,
      hasOffer: settings.showPrices && offer !== null,
      unit: String(unitById.get(product.id) ?? "UN"),
      imageUrl: textureUrlOf(product.thumbnail),
      description: product.description,
      expiresAt: expiryById.get(product.id)?.toISOString() ?? null,
      size: sizeById.get(product.id) ?? null,
      code: codeById.get(product.id) ?? null,
      isSoldOut: staffById
        ? (staffById.get(product.id)?.stock ?? 0) <= 0
        : !product.productIsDisponile,
      ...(staffById?.get(product.id) && { staff: staffById.get(product.id) }),
    };
  });

  return {
    loja: {
      contractVersion: LOJA_CONTRACT_VERSION,
      catalog: {
        name: settings.metaTitle ?? organizationName,
        logoUrl: settings.logo ? textureUrlOf(settings.logo) : null,
        showPrices: settings.showPrices,
        themeColor: settings.theme,
        brandColors: settings.brandColors,
      },
      store: {
        name: floorPlan.store.name,
        widthM: floorPlan.widthM,
        lengthM: floorPlan.heightM,
        ceilingM: floorPlan.ceilingHeightM ?? undefined,
      },
      entrance,
      fixtures: lojaFixtures,
      sectors: sectorSigns,
      products,
      registers: registers.map((register) => ({
        name: register.name,
        isOpen: register.sessions.length > 0,
      })),
    },
  };
}

/**
 * O que só a equipe vê (spec loja-3d-equipe): códigos, estoque e mínimo da loja (StoreProduct; sem ele, os do
 * produto) e onde o produto está na loja.
 */
async function dadosDaEquipe(
  organizationId: string,
  storeId: string,
  products: {
    id: string;
    sku: string | null;
    barcode: string | null;
    currentStock: unknown;
    minStock: unknown;
  }[],
  fixtures: readonly LojaFixture[],
): Promise<Map<string, NonNullable<LojaV1["products"][string]["staff"]>>> {
  const storeRows = await prisma.storeProduct.findMany({
    where: {
      organizationId,
      storeId,
      productId: { in: products.map((product) => product.id) },
    },
    select: { productId: true, currentStock: true, minStock: true },
  });
  const storeById = new Map(storeRows.map((row) => [row.productId, row]));
  const locationById = new Map<string, string>();
  fixtures.forEach((fixture) => {
    const name = fixture.name || "Gôndola";
    const sides = fixture.backShelves
      ? [
          { levels: fixture.shelves, label: `${name} · frente` },
          { levels: fixture.backShelves, label: `${name} · verso` },
        ]
      : [{ levels: fixture.shelves, label: name }];
    for (const { levels, label } of sides) {
      for (const [levelIndex, level] of levels.entries()) {
        for (const productId of level) {
          if (!locationById.has(productId))
            locationById.set(
              productId,
              `${label} · prateleira ${levelIndex + 1}`,
            );
        }
      }
    }
  });
  return new Map(
    products.map((product) => {
      const store = storeById.get(product.id);
      const stock = Number(store?.currentStock ?? product.currentStock ?? 0);
      const minStock = Number(store?.minStock ?? product.minStock ?? 0);
      return [
        product.id,
        {
          sku: product.sku,
          barcode: product.barcode,
          stock,
          minStock,
          location: locationById.get(product.id) ?? null,
          isNearRupture: stock > 0 && stock < minStock,
        },
      ];
    }),
  );
}
