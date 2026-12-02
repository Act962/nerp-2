// Cargas de entrega do galpão (spec wms-entregas): docas da planta (MapObject EXIT) com a carga aberta em cada uma.
// Usado pela tela "Entregas" e pela leitura do galpão que o Órbita Station desenha.
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";

export const OPEN_LOAD_STATUSES = ["AT_DOCK", "LOADING", "LOADED"] as const;
/** Cargo do colaborador que dirige (motorista é um `Collaborator` com este cargo). */
export const DRIVER_ROLE = "Motorista";
/** Pedido que pode entrar numa carga. */
export const LOADABLE_SALE_STATUSES = ["CONFIRMED", "PROCESSING"] as const;

const firstName = (name: string | null | undefined) =>
  name?.trim().split(/\s+/)[0] ?? null;

export const loadSelect = {
  id: true,
  status: true,
  dockId: true,
  arrivedAt: true,
  loadingStartedAt: true,
  loadedAt: true,
  loadedById: true,
  dispatchedAt: true,
  deliveredAt: true,
  notes: true,
  vehicle: {
    select: {
      id: true,
      plate: true,
      model: true,
      kind: true,
      capacityKg: true,
      bodyColor: true,
      bodyLogoKey: true,
      cabColor: true,
      carrier: { select: { name: true } },
    },
  },
  driver: {
    select: {
      id: true,
      name: true,
      employment: true,
      phone: true,
      carrier: { select: { name: true } },
    },
  },
  sales: {
    orderBy: { saleNumber: "asc" },
    select: {
      id: true,
      saleNumber: true,
      total: true,
      customer: { select: { name: true } },
      items: {
        select: { quantity: true, product: { select: { grossWeightG: true } } },
      },
    },
  },
} satisfies Prisma.DeliveryLoadSelect;

type LoadRow = Prisma.DeliveryLoadGetPayload<{ select: typeof loadSelect }>;

/** Carga completa, para a tela do NERP (com telefone e transportadora do motorista). */
/** Carga completa. `userNames`: nome de quem passou as etapas (ver `toLoads`). */
export function toLoad(
  row: LoadRow,
  userNames: ReadonlyMap<string, string> = new Map(),
) {
  const weightG = row.sales.reduce(
    (total, sale) =>
      total +
      sale.items.reduce(
        (saleTotal, item) =>
          saleTotal + Number(item.quantity) * (item.product.grossWeightG ?? 0),
        0,
      ),
    0,
  );
  return {
    id: row.id,
    status: row.status,
    dockId: row.dockId,
    arrivedAt: row.arrivedAt.toISOString(),
    loadingStartedAt: row.loadingStartedAt?.toISOString() ?? null,
    loadedAt: row.loadedAt?.toISOString() ?? null,
    loadedByName: row.loadedById
      ? (userNames.get(row.loadedById) ?? null)
      : null,
    dispatchedAt: row.dispatchedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    notes: row.notes,
    vehicle: { ...row.vehicle, carrierName: row.vehicle.carrier?.name ?? null },
    driver: row.driver
      ? {
          id: row.driver.id,
          name: row.driver.name,
          employment: row.driver.employment,
          phone: row.driver.phone,
          carrierName: row.driver.carrier?.name ?? null,
        }
      : null,
    sales: row.sales.map((sale) => ({
      id: sale.id,
      saleNumber: sale.saleNumber,
      total: Number(sale.total),
      customerName: sale.customer?.name ?? null,
    })),
    weightKg: Math.round(weightG / 1000),
  };
}

export type DeliveryLoadView = ReturnType<typeof toLoad>;

/** Cargas com o nome de quem confirmou o carregamento, numa consulta só. */
export async function toLoads(rows: LoadRow[]) {
  const userIds = [
    ...new Set(rows.flatMap((row) => (row.loadedById ? [row.loadedById] : []))),
  ];
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
    : [];
  const userNames = new Map(users.map((user) => [user.id, user.name]));
  return rows.map((row) => toLoad(row, userNames));
}

/**
 * O que o Órbita Station recebe de cada carga aberta: só o necessário para desenhar o caminhão na doca. Primeiro nome
 * do motorista e do cliente; nada de telefone, documento ou transportadora (spec wms-entregas, segurança de dados).
 */
export function toStationLoad(load: DeliveryLoadView) {
  return {
    id: load.id,
    dockId: load.dockId,
    status: load.status,
    vehicle: {
      plate: load.vehicle.plate,
      kind: load.vehicle.kind,
      capacityKg: load.vehicle.capacityKg,
      bodyColor: load.vehicle.bodyColor,
      cabColor: load.vehicle.cabColor,
      // Rota da mesma origem: a textura do 3D não depende do CORS do bucket.
      bodyLogoUrl: load.vehicle.bodyLogoKey
        ? `/api/s3/image?key=${encodeURIComponent(load.vehicle.bodyLogoKey)}`
        : null,
    },
    driver: load.driver
      ? {
          firstName: firstName(load.driver.name),
          employment: load.driver.employment,
        }
      : null,
    sales: load.sales.map((sale) => ({
      saleNumber: sale.saleNumber,
      customerFirstName: firstName(sale.customerName),
    })),
    weightKg: load.weightKg,
    // Caminhão "carregado" só com conferência confirmada no NERP; antes disso são só pedidos vinculados.
    isLoadConfirmed: load.loadedAt !== null,
    loadedAt: load.loadedAt,
    loadedByFirstName: firstName(load.loadedByName),
  };
}

export async function listDocks(organizationId: string, floorPlanId: string) {
  return prisma.mapObject.findMany({
    where: {
      organizationId,
      floorPlanId,
      type: "EXIT",
      name: { startsWith: "Doca", mode: "insensitive" },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, geometry: true },
  });
}

export async function listOpenLoads(
  organizationId: string,
  floorPlanId: string,
) {
  const rows = await prisma.deliveryLoad.findMany({
    where: {
      organizationId,
      floorPlanId,
      status: { in: [...OPEN_LOAD_STATUSES] },
    },
    orderBy: { arrivedAt: "asc" },
    select: loadSelect,
  });
  return toLoads(rows);
}
