/**
 * Dados de teste das tarefas de armazém (spec wms-p2a): um pedido confirmado com dois produtos endereçados no galpão de
 * teste, com a baixa de estoque da venda (o mesmo `applySaleStockOut` do PDV), colocado na carga aberta sem pedidos.
 *
 * Uso: npx tsx --conditions=react-server --env-file=.env scripts/seed-wms-tarefas.ts
 */
import { applySaleStockOut } from "@/features/sales/server/stock-out";
import prisma from "@/lib/db";

const FLOOR_PLAN_ID = "cmw0ye2v10000wh4ya7vc1hvn"; // CD Teste WMS (Gotham)
const LINES = [
  { productName: "Brilhante Sachê 900ml", quantity: 10 },
  { productName: "Ariel Sabão em Pó 1,6kg", quantity: 6 },
];

async function main() {
  const plan = await prisma.floorPlan.findUniqueOrThrow({ where: { id: FLOOR_PLAN_ID }, select: { organizationId: true } });
  const organizationId = plan.organizationId;
  const owner = await prisma.member.findFirstOrThrow({ where: { organizationId }, orderBy: { createdAt: "asc" }, select: { userId: true } });
  const load = await prisma.deliveryLoad.findFirst({
    where: { organizationId, floorPlanId: FLOOR_PLAN_ID, status: "AT_DOCK", sales: { none: {} } },
    select: { id: true, vehicle: { select: { plate: true } } },
  });
  if (!load) throw new Error("Nenhuma carga na doca sem pedidos: encoste um caminhão na tela de Entregas");
  const products = await prisma.product.findMany({
    where: { organizationId, name: { in: LINES.map((line) => line.productName) } },
    select: { id: true, name: true, salePrice: true, currentStock: true, trackStock: true },
  });
  const items = LINES.map((line) => {
    const product = products.find((candidate) => candidate.name === line.productName);
    if (!product) throw new Error(`Produto ${line.productName} não encontrado`);
    return { product, quantity: line.quantity };
  });
  const total = items.reduce((sum, item) => sum + Number(item.product.salePrice) * item.quantity, 0);
  const last = await prisma.sale.findFirst({ where: { organizationId }, orderBy: { saleNumber: "desc" }, select: { saleNumber: true } });

  const sale = await prisma.$transaction(async (tx) => {
    const created = await tx.sale.create({
      data: {
        organizationId,
        saleNumber: (last?.saleNumber ?? 0) + 1,
        status: "CONFIRMED",
        subtotal: total,
        total,
        createdById: owner.userId,
        deliveryLoadId: load.id,
        items: {
          create: items.map((item) => ({
            productId: item.product.id,
            productName: item.product.name,
            quantity: item.quantity,
            unitPrice: item.product.salePrice,
            total: Number(item.product.salePrice) * item.quantity,
          })),
        },
      },
      select: { id: true, saleNumber: true },
    });
    await applySaleStockOut(tx, {
      organizationId,
      saleId: created.id,
      createdById: owner.userId,
      items: items.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
      productById: new Map(items.map((item) => [item.product.id, { currentStock: item.product.currentStock, trackStock: item.product.trackStock }])),
    });
    return created;
  });
  console.log(`Pedido #${sale.saleNumber} na carga ${load.vehicle.plate}.`);
}

main().finally(() => prisma.$disconnect());
