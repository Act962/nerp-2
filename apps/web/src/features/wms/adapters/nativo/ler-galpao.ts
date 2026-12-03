// Leitura do galpão inteiro (spec wms-galpao): é o que a tela do WMS e o Órbita Station desenham. Uma consulta por
// tabela, sem N+1: ruas → prédios → apartamentos → níveis → itens, mais produtos e saldo da filial.
import { formatAddress, streetCodeOf } from "@/features/wms/lib/address";
import {
  listOpenLoads,
  toStationLoad,
} from "@/features/wms/adapters/nativo/cargas";
import {
  discardedCostThisMonth,
  listOpenOccurrences,
  toStationOccurrence,
} from "@/features/wms/adapters/nativo/ocorrencias-leitura";
import prisma from "@/lib/db";
import { capacidadesDaOrigem } from "../../domain/capacidades";
import { papelDoEndereco } from "../../domain/enderecamento";
import { GALPAO_CONTRACT_VERSION, type GalpaoV1 } from "../../domain/galpao-v1";
import { lerTarefasDoGalpao } from "./tarefas-leitura";
import { constructUrl } from "@/lib/utils";

/** Quantos produtos com saldo sem endereço a leitura devolve; o total vem sempre. */
const UNADDRESSED_LIST_LIMIT = 50;

export interface WarehouseRectGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

function contarAptosPorNivel(modules: { shelves: { index: number }[] }[]) {
  const aptosPorNivel = new Map<number, number>();
  for (const moduleNode of modules)
    for (const shelf of moduleNode.shelves)
      aptosPorNivel.set(shelf.index, (aptosPorNivel.get(shelf.index) ?? 0) + 1);
  return aptosPorNivel;
}

/** Vão menor que isso não cabe palete: é endereço de picking dividindo um vão, não um vão com montante próprio. */
const MIN_PALLET_BAY_MM = 1_100;

/** Junta larguras menores que um vão de palete na vizinha, para o montante só ficar onde cabe palete de verdade. */
export function juntarVaosEstreitos(widthsMm: number[]): number[] {
  const merged: number[] = [];
  let pending = 0;
  for (const widthMm of widthsMm) {
    pending += widthMm;
    if (pending >= MIN_PALLET_BAY_MM) {
      merged.push(pending);
      pending = 0;
    }
  }
  if (pending > 0) {
    if (merged.length) merged[merged.length - 1] += pending;
    else merged.push(pending);
  }
  return merged;
}

/**
 * Vãos de palete do prédio (onde ficam os montantes). O nível com menos aptos manda: os aptos de picking do chão
 * dividem o vão. Prédio só com o chão não tem nível para comparar: usa o vão mais comum do galpão. Vão estreito
 * demais para um palete junta com o vizinho (2 endereços de 90 cm = 1 vão de 180 cm).
 */
function vaosDoPredio(
  fixture: {
    widthMm: number;
    modules: { widthMm: number; shelves: { index: number }[] }[];
  },
  vaoComumMm: number | null,
) {
  const aptosPorNivel = contarAptosPorNivel(fixture.modules);
  if (aptosPorNivel.size === 1 && vaoComumMm) {
    const vaos = Math.max(1, Math.round(fixture.widthMm / vaoComumMm));
    return Array.from({ length: vaos }, () =>
      Math.round(fixture.widthMm / vaos),
    );
  }
  const vaos = Math.min(...aptosPorNivel.values());
  if (!Number.isFinite(vaos) || vaos >= fixture.modules.length)
    return juntarVaosEstreitos(
      fixture.modules.map((moduleNode) => moduleNode.widthMm),
    );
  return juntarVaosEstreitos(
    Array.from({ length: vaos }, () => Math.round(fixture.widthMm / vaos)),
  );
}

/** Largura de vão mais comum entre os prédios com mais de um nível. */
function vaoMaisComum(
  fixtures: {
    widthMm: number;
    modules: { widthMm: number; shelves: { index: number }[] }[];
  }[],
): number | null {
  const contagem = new Map<number, number>();
  for (const fixture of fixtures) {
    if (contarAptosPorNivel(fixture.modules).size < 2) continue;
    for (const widthMm of vaosDoPredio(fixture, null))
      contagem.set(widthMm, (contagem.get(widthMm) ?? 0) + 1);
  }
  const [maisComum] = [...contagem.entries()].sort(
    (first, second) => second[1] - first[1],
  );
  return maisComum?.[0] ?? null;
}

export async function loadWarehouse(
  organizationId: string,
  floorPlanId: string,
): Promise<GalpaoV1 | null> {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "WMS" },
    select: {
      id: true,
      name: true,
      widthM: true,
      heightM: true,
      ceilingHeightM: true,
      branchCode: true,
      addressMask: true,
      addressingMode: true,
      pickingMaxLevel: true,
      source: true,
      sourceSyncedAt: true,
      store: { select: { id: true, name: true } },
      objects: {
        select: {
          id: true,
          type: true,
          name: true,
          geometry: true,
          heightM: true,
          updatedAt: true,
        },
      },
    },
  });
  if (!floorPlan) return null;

  const streets = await prisma.planogram.findMany({
    where: { organizationId, purpose: "WMS", floorPlanId },
    orderBy: { code: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      fixtures: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          name: true,
          order: true,
          widthMm: true,
          heightMm: true,
          depthMm: true,
          mapObjectId: true,
          modules: {
            orderBy: { index: "asc" },
            select: {
              id: true,
              index: true,
              widthMm: true,
              shelves: {
                orderBy: { index: "asc" },
                select: {
                  id: true,
                  index: true,
                  yMm: true,
                  widthMm: true,
                  maxWeightKg: true,
                  fixedProductId: true,
                  pickingMinQty: true,
                  pickingMaxQty: true,
                },
              },
            },
          },
        },
      },
      items: {
        select: {
          id: true,
          shelfId: true,
          productId: true,
          quantity: true,
          lot: true,
          expiresAt: true,
        },
      },
    },
  });

  const objectsById = new Map(
    floorPlan.objects.map((object) => [object.id, object]),
  );
  const cells: GalpaoV1["cells"] = [];
  const cellByShelf = new Map<string, (typeof cells)[number]>();

  const vaoComumMm = vaoMaisComum(streets.flatMap((street) => street.fixtures));
  const racks = streets.flatMap((street) => {
    const streetCode = streetCodeOf(street.code);
    return street.fixtures.map((fixture) => {
      // Altura de cada nível pelo índice, olhando todos os aptos: no galpão espelhado um apto pode não ter
      // todos os níveis (só existe o endereço que existe no ERP).
      const levelYByIndex = new Map<number, number>();
      for (const moduleNode of fixture.modules)
        for (const shelf of moduleNode.shelves)
          if (!levelYByIndex.has(shelf.index))
            levelYByIndex.set(shelf.index, shelf.yMm);
      const topLevelIndex = Math.max(-1, ...levelYByIndex.keys());
      const levelStep =
        topLevelIndex > 0
          ? (levelYByIndex.get(topLevelIndex) ?? 0) / topLevelIndex
          : 0;
      const levelHeights = Array.from(
        { length: topLevelIndex + 1 },
        (_, index) => levelYByIndex.get(index) ?? Math.round(index * levelStep),
      );
      const fixtureObject = fixture.mapObjectId
        ? objectsById.get(fixture.mapObjectId)
        : undefined;
      const isFloorArea =
        !!fixtureObject && fixtureObject.type !== "PALLET_RACK";
      fixture.modules.forEach((moduleNode) => {
        moduleNode.shelves.forEach((shelf) => {
          const cell = {
            shelfId: shelf.id,
            rackId: fixture.id,
            level: shelf.index + 1,
            position: moduleNode.index + 1,
            address: formatAddress(floorPlan.addressMask, {
              street: streetCode,
              building: fixture.order,
              level: shelf.index + 1,
              position: moduleNode.index + 1,
            }),
            role: papelDoEndereco({
              mode: floorPlan.addressingMode,
              pickingMaxLevel: floorPlan.pickingMaxLevel,
              level: shelf.index + 1,
              isFloorArea,
            }),
            fixedProductId: shelf.fixedProductId,
            // Largura e posição do endereço no prédio: no nível dividido (picking no chão) o apto é mais estreito
            // que o vão de palete, e o desenho usa isto em vez do vão.
            widthMm: shelf.widthMm,
            xMm: moduleNode.index * shelf.widthMm,
            pickingMinQty:
              shelf.pickingMinQty === null ? null : Number(shelf.pickingMinQty),
            pickingMaxQty:
              shelf.pickingMaxQty === null ? null : Number(shelf.pickingMaxQty),
          };
          cells.push(cell);
          cellByShelf.set(shelf.id, cell);
        });
      });
      const mapObject = fixture.mapObjectId
        ? objectsById.get(fixture.mapObjectId)
        : undefined;
      const geometry = mapObject?.geometry as
        | ({ kind?: string } & Partial<WarehouseRectGeometry>)
        | null
        | undefined;
      return {
        id: fixture.id,
        streetId: street.id,
        streetCode,
        streetName: street.name,
        building: fixture.order,
        name: fixture.name,
        widthMm: fixture.widthMm,
        heightMm: fixture.heightMm,
        depthMm: fixture.depthMm,
        // Vãos do prédio: o nível com menos aptos manda (no espelho, os aptos de picking do chão dividem o vão).
        positionWidthsMm: vaosDoPredio(fixture, vaoComumMm),
        levelHeightsMm: levelHeights,
        /** Carga máxima de cada nível, em kg (`null` = não informada). */
        levelMaxWeightsKg:
          fixture.modules[0]?.shelves.map((shelf) => shelf.maxWeightKg) ?? [],
        /**
         * `null`: porta-palete. Com valor: vagas de palete no chão de uma área da planta (recebimento, separação,
         * expedição, avarias, vencidos), no tipo da área. A posição é o retângulo da própria área.
         */
        floorArea:
          mapObject && mapObject.type !== "PALLET_RACK"
            ? { id: mapObject.id, type: mapObject.type, name: mapObject.name }
            : null,
        placement:
          geometry?.kind === "RECT"
            ? {
                x: geometry.x ?? 0,
                y: geometry.y ?? 0,
                width: geometry.width ?? 0,
                height: geometry.height ?? 0,
                rotation: geometry.rotation ?? 0,
              }
            : null,
      };
    });
  });

  const items = streets.flatMap((street) =>
    street.items.flatMap((item) => {
      const cell = cellByShelf.get(item.shelfId);
      if (!cell) return [];
      return [
        {
          id: item.id,
          shelfId: item.shelfId,
          rackId: cell.rackId,
          level: cell.level,
          position: cell.position,
          address: cell.address,
          productId: item.productId,
          quantity: Number(item.quantity ?? 0),
          lot: item.lot,
          expiresAt: item.expiresAt?.toISOString() ?? null,
        },
      ];
    }),
  );

  // Mercadoria na expedição já foi vendida e separada (spec wms-p2a): espera o caminhão, não conta como saldo endereçado.
  const shippingRackIds = new Set(
    racks
      .filter((rack) => rack.floorArea?.type === "EXIT")
      .map((rack) => rack.id),
  );
  const addressedByProduct = new Map<string, number>();
  for (const item of items) {
    if (shippingRackIds.has(item.rackId)) continue;
    addressedByProduct.set(
      item.productId,
      (addressedByProduct.get(item.productId) ?? 0) + item.quantity,
    );
  }

  const branchStocks = floorPlan.branchCode
    ? await prisma.productBranchStock.findMany({
        where: { organizationId, branchCode: floorPlan.branchCode },
        select: { productId: true, stock: true },
      })
    : [];
  const branchStockByProduct = new Map(
    branchStocks.map((row) => [row.productId, Number(row.stock)]),
  );

  const unaddressed = branchStocks
    .map((row) => ({
      productId: row.productId,
      quantity:
        Number(row.stock) - (addressedByProduct.get(row.productId) ?? 0),
    }))
    .filter((row) => row.quantity > 0)
    .sort((first, second) => second.quantity - first.quantity);

  const productIds = [
    ...new Set([
      ...items.map((item) => item.productId),
      // Produto fixo de picking aparece mesmo sem lote: a etiqueta do picking mostra o nome dele.
      ...cells.flatMap((cell) =>
        cell.fixedProductId ? [cell.fixedProductId] : [],
      ),
      ...unaddressed
        .slice(0, UNADDRESSED_LIST_LIMIT)
        .map((row) => row.productId),
    ]),
  ];
  const products = productIds.length
    ? await findWarehouseProducts(organizationId, productIds)
    : [];

  // Ocorrências abertas (spec wms-p1-ocorrencias): bloqueiam do disponível sem mexer no saldo físico.
  const [openOccurrences, discardedThisMonthCost] = await Promise.all([
    listOpenOccurrences(organizationId, floorPlanId),
    discardedCostThisMonth(organizationId, floorPlanId),
  ]);
  const blockedByProduct = new Map<string, number>();
  for (const occurrence of openOccurrences) {
    blockedByProduct.set(
      occurrence.productId,
      (blockedByProduct.get(occurrence.productId) ?? 0) + occurrence.quantity,
    );
  }

  // Sem filial no galpão, o saldo de referência é o do produto.
  const productViews = toProductViews(
    products,
    (product) =>
      floorPlan.branchCode
        ? (branchStockByProduct.get(product.id) ?? 0)
        : Number(product.currentStock),
    addressedByProduct,
    blockedByProduct,
  );

  return {
    contractVersion: GALPAO_CONTRACT_VERSION,
    source: floorPlan.source,
    sourceSyncedAt: floorPlan.sourceSyncedAt?.toISOString() ?? null,
    capabilities: capacidadesDaOrigem(floorPlan.source),
    tasks: await lerTarefasDoGalpao(organizationId, floorPlanId),
    warehouse: {
      id: floorPlan.id,
      name: floorPlan.name,
      storeId: floorPlan.store.id,
      storeName: floorPlan.store.name,
      branchCode: floorPlan.branchCode,
      widthM: floorPlan.widthM,
      lengthM: floorPlan.heightM,
      ceilingHeightM: floorPlan.ceilingHeightM,
      addressMask: floorPlan.addressMask,
      addressingMode: floorPlan.addressingMode,
      pickingMaxLevel: floorPlan.pickingMaxLevel,
    },
    areas: floorPlan.objects
      .filter((object) => object.type !== "PALLET_RACK")
      .map((object) => ({
        id: object.id,
        type: object.type,
        name: object.name,
        geometry: object.geometry,
        heightM: object.heightM,
        /** Versão da área: o Órbita devolve ao editar, para o NERP recusar quem leu antes de outra mudança. */
        updatedAt: object.updatedAt.toISOString(),
      })),
    racks,
    cells,
    items,
    // Cargas abertas nas docas, só com o que o Órbita pode mostrar (sem telefone, documento nem transportadora).
    loads: (await listOpenLoads(organizationId, floorPlanId)).map(
      toStationLoad,
    ),
    occurrences: openOccurrences.map(toStationOccurrence),
    losses: {
      blockedQuantity: openOccurrences.reduce(
        (total, occurrence) => total + occurrence.quantity,
        0,
      ),
      blockedCost:
        Math.round(
          openOccurrences.reduce(
            (total, occurrence) => total + occurrence.totalCost,
            0,
          ) * 100,
        ) / 100,
      discardedThisMonthCost,
    },
    products: productViews,
    unaddressed: {
      productCount: unaddressed.length,
      quantity: unaddressed.reduce((total, row) => total + row.quantity, 0),
      top: unaddressed.slice(0, UNADDRESSED_LIST_LIMIT),
    },
    // Endereços acima do saldo (spec wms-p0-fidelidade): venda ou ajuste que não baixou o endereço. Só avisa, não corrige.
    divergence: {
      productCount: productViews.filter(
        (product) => product.overAddressedQuantity > 0,
      ).length,
      quantity: productViews.reduce(
        (total, product) => total + product.overAddressedQuantity,
        0,
      ),
    },
  };
}

function toProductViews(
  products: ProductRow[],
  referenceStockOf: (product: ProductRow) => number,
  addressedByProduct: Map<string, number>,
  blockedByProduct: Map<string, number>,
) {
  return products.map((product) => {
    const stock = referenceStockOf(product);
    const addressedQuantity = addressedByProduct.get(product.id) ?? 0;
    const blockedQuantity = blockedByProduct.get(product.id) ?? 0;
    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      barcode: product.barcode,
      imageUrl: product.thumbnail
        ? constructUrl(product.thumbnail)
        : (product.images[0] ?? null),
      supplierName: product.supplier?.name ?? null,
      unit: product.unit,
      packQty: product.packQty,
      unitWidthMm: product.widthMm,
      unitHeightMm: product.heightMm,
      unitDepthMm: product.depthMm,
      packWidthMm: product.packWidthMm,
      packHeightMm: product.packHeightMm,
      packDepthMm: product.packDepthMm,
      minStock: Number(product.minStock),
      stock,
      addressedQuantity,
      overAddressedQuantity: Math.max(0, addressedQuantity - stock),
      blockedQuantity,
      availableStock: Math.max(0, stock - blockedQuantity),
    };
  });
}

function findWarehouseProducts(organizationId: string, productIds: string[]) {
  return prisma.product.findMany({
    where: { organizationId, id: { in: productIds } },
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      images: true,
      thumbnail: true,
      unit: true,
      packQty: true,
      widthMm: true,
      heightMm: true,
      depthMm: true,
      packWidthMm: true,
      packHeightMm: true,
      packDepthMm: true,
      minStock: true,
      currentStock: true,
      supplier: { select: { name: true } },
    },
  });
}

type ProductRow = Awaited<ReturnType<typeof findWarehouseProducts>>[number];
