// Ficha de um produto para a equipe (Loja 3D da equipe e editor da loja): os mesmos dados da loja inteira, buscados
// só para o produto clicado. Montar a loja toda para abrir uma ficha custava segundos num mercado com milhares de
// produtos.
import "server-only";
import {
  buscarProdutosDaVitrine,
  precificar,
} from "@/features/storefront/server/vitrine";
import prisma from "@/lib/db";
import type { LojaProduto } from "../domain/loja-v1";
import { textureUrlOf, vitrineDaEquipe } from "./montar-loja";

/** Onde o produto está na loja: o primeiro espaço dele no planograma ("Gôndola 03 · verso · prateleira 2"). */
async function localizacaoDe(
  organizationId: string,
  storeId: string,
  productId: string,
): Promise<string | null> {
  const fixtures = await prisma.planogramFixture.findMany({
    where: {
      organizationId,
      mapObject: { floorPlan: { storeId, purpose: "LOJA" } },
    },
    orderBy: [{ order: "asc" }, { id: "asc" }],
    select: {
      mapObjectId: true,
      mapObject: { select: { name: true } },
      modules: {
        select: {
          shelves: {
            select: {
              index: true,
              items: { where: { productId }, select: { id: true }, take: 1 },
            },
          },
        },
      },
    },
  });
  // A primeira gôndola do planograma ligada ao espaço é a frente; a segunda, o verso (como na montagem da loja).
  const sidesByObject = new Map<string, number>();
  for (const fixture of fixtures)
    if (fixture.mapObjectId)
      sidesByObject.set(
        fixture.mapObjectId,
        (sidesByObject.get(fixture.mapObjectId) ?? 0) + 1,
      );
  const seen = new Map<string, number>();
  for (const fixture of fixtures) {
    if (!fixture.mapObjectId) continue;
    const sideIndex = seen.get(fixture.mapObjectId) ?? 0;
    seen.set(fixture.mapObjectId, sideIndex + 1);
    const shelf = fixture.modules
      .flatMap((module) => module.shelves)
      .find((candidate) => candidate.items.length > 0);
    if (!shelf) continue;
    const name = fixture.mapObject?.name || "Gôndola";
    const isDouble = (sidesByObject.get(fixture.mapObjectId) ?? 1) > 1;
    const label = isDouble
      ? `${name} · ${sideIndex === 0 ? "frente" : "verso"}`
      : name;
    return `${label} · prateleira ${shelf.index + 1}`;
  }
  return null;
}

/** A ficha do produto na loja, com os dados que só a equipe vê; `null` se o produto não é da organização. */
export async function fichaDoProdutoDaEquipe(
  organizationId: string,
  storeId: string,
  productId: string,
): Promise<LojaProduto | null> {
  const vitrine = vitrineDaEquipe(organizationId);
  const [row] = await buscarProdutosDaVitrine({
    where: { ...vitrine.visiveis, id: productId },
    orderBy: [{ id: "asc" }],
    take: 1,
  });
  if (!row) return null;
  const [[priced], unit, batch, storeRow, location] = await Promise.all([
    precificar(vitrine, [row], undefined),
    prisma.product.findFirst({
      where: { id: productId, organizationId },
      select: {
        unit: true,
        sku: true,
        barcode: true,
        currentStock: true,
        minStock: true,
        widthMm: true,
        heightMm: true,
      },
    }),
    prisma.productBatch.aggregate({
      where: {
        organizationId,
        storeId,
        productId,
        quantity: { gt: 0 },
        status: { in: ["OK", "NEAR_EXPIRY"] },
      },
      _min: { validade: true },
    }),
    prisma.storeProduct.findFirst({
      where: { organizationId, storeId, productId },
      select: { currentStock: true, minStock: true },
    }),
    localizacaoDe(organizationId, storeId, productId),
  ]);
  if (!priced || !unit) return null;
  // Mesmas regras da loja inteira: estoque e mínimo da loja (sem eles, os do produto); oferta quando o preço cobrado
  // fica abaixo do preço de cadastro.
  const stock = Number(storeRow?.currentStock ?? unit.currentStock ?? 0);
  const minStock = Number(storeRow?.minStock ?? unit.minStock ?? 0);
  const listedPrice = Number(row.salePrice);
  const hasOffer =
    Number.isFinite(listedPrice) && priced.salePrice < listedPrice;
  return {
    id: priced.id,
    name: priced.name,
    slug: priced.slug,
    price: priced.salePrice,
    listPrice: hasOffer ? listedPrice : null,
    hasOffer,
    unit: String(unit.unit ?? "UN"),
    imageUrl: textureUrlOf(priced.thumbnail),
    description: priced.description,
    expiresAt: batch._min.validade?.toISOString() ?? null,
    size: unit.heightMm
      ? {
          heightM: unit.heightMm / 1000,
          widthM: unit.widthMm ? unit.widthMm / 1000 : null,
        }
      : null,
    code: unit.barcode || unit.sku || null,
    isSoldOut: stock <= 0,
    staff: {
      sku: unit.sku,
      barcode: unit.barcode,
      stock,
      minStock,
      location,
      isNearRupture: stock > 0 && stock < minStock,
    },
  };
}
