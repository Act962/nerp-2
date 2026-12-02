// Ocorrências de estoque (spec wms-p1-ocorrencias): leitura, permissões e o formato que a tela do NERP e o Órbita
// Station recebem. Ocorrência aberta tira a mercadoria do disponível; o saldo físico só muda com o descarte aprovado.
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { hasFullAccess, memberCan } from "@/lib/permissions";

/** Ocorrências que ainda bloqueiam mercadoria. */
export const OPEN_OCCURRENCE_STATUSES = [
  "BLOQUEADA",
  "AGUARDANDO_APROVACAO",
] as const;

export interface OccurrenceAccess {
  canRegister: boolean;
  /** Aprovar descarte e recuperar. */
  canDecide: boolean;
  /** Dono ou administrador: pode decidir a ocorrência que ele mesmo registrou. */
  hasFullAccess: boolean;
}

export async function getOccurrenceAccess(
  organizationId: string,
  userId: string,
): Promise<OccurrenceAccess> {
  const member = await prisma.member.findFirst({
    where: { organizationId, userId },
    select: { role: true, permissions: true },
  });
  if (!member)
    return { canRegister: false, canDecide: false, hasFullAccess: false };
  const isFullAccess = hasFullAccess(member.role);
  return {
    canRegister: isFullAccess || memberCan(member, "estoque"),
    canDecide: isFullAccess || memberCan(member, "estoque-aprovar-perda"),
    hasFullAccess: isFullAccess,
  };
}

export const occurrenceSelect = {
  id: true,
  floorPlanId: true,
  productId: true,
  planogramItemId: true,
  address: true,
  lot: true,
  expiresAt: true,
  type: true,
  origin: true,
  quantity: true,
  reason: true,
  unitCost: true,
  status: true,
  reportedById: true,
  reportedAt: true,
  decidedById: true,
  decidedAt: true,
  decisionNote: true,
  saleId: true,
  deliveryLoadId: true,
  product: { select: { name: true, unit: true } },
  sale: { select: { saleNumber: true } },
} satisfies Prisma.StockOccurrenceSelect;

type OccurrenceRow = Prisma.StockOccurrenceGetPayload<{
  select: typeof occurrenceSelect;
}>;

/** Ocorrências com o nome de quem registrou e de quem decidiu, numa consulta só. */
export async function toOccurrences(rows: OccurrenceRow[]) {
  const userIds = [
    ...new Set(
      rows.flatMap((row) => [
        row.reportedById,
        ...(row.decidedById ? [row.decidedById] : []),
      ]),
    ),
  ];
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
    : [];
  const names = new Map(users.map((user) => [user.id, user.name]));
  return rows.map((row) => {
    const quantity = Number(row.quantity);
    const unitCost = Number(row.unitCost);
    return {
      id: row.id,
      floorPlanId: row.floorPlanId,
      productId: row.productId,
      productName: row.product.name,
      unit: row.product.unit,
      planogramItemId: row.planogramItemId,
      address: row.address,
      lot: row.lot,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      type: row.type,
      origin: row.origin,
      quantity,
      reason: row.reason,
      unitCost,
      totalCost: Math.round(quantity * unitCost * 100) / 100,
      status: row.status,
      reportedById: row.reportedById,
      reportedByName: names.get(row.reportedById) ?? null,
      reportedAt: row.reportedAt.toISOString(),
      decidedByName: row.decidedById
        ? (names.get(row.decidedById) ?? null)
        : null,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      decisionNote: row.decisionNote,
      saleNumber: row.sale?.saleNumber ?? null,
      deliveryLoadId: row.deliveryLoadId,
    };
  });
}

export type OccurrenceView = Awaited<ReturnType<typeof toOccurrences>>[number];

export async function listOpenOccurrences(
  organizationId: string,
  floorPlanId: string,
) {
  const rows = await prisma.stockOccurrence.findMany({
    where: {
      organizationId,
      floorPlanId,
      status: { in: [...OPEN_OCCURRENCE_STATUSES] },
    },
    orderBy: { reportedAt: "asc" },
    select: occurrenceSelect,
  });
  return toOccurrences(rows);
}

/** Custo das perdas aprovadas no mês corrente, no galpão. */
export async function discardedCostThisMonth(
  organizationId: string,
  floorPlanId: string,
) {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const rows = await prisma.stockOccurrence.findMany({
    where: {
      organizationId,
      floorPlanId,
      status: "DESCARTADA",
      decidedAt: { gte: startOfMonth },
    },
    select: { quantity: true, unitCost: true },
  });
  return (
    Math.round(
      rows.reduce(
        (total, row) => total + Number(row.quantity) * Number(row.unitCost),
        0,
      ) * 100,
    ) / 100
  );
}

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? null;

/** O que o Órbita Station recebe de cada ocorrência aberta: primeiro nome de quem registrou, sem e-mail ou telefone. */
export function toStationOccurrence(occurrence: OccurrenceView) {
  return {
    id: occurrence.id,
    productId: occurrence.productId,
    lotId: occurrence.planogramItemId,
    address: occurrence.address,
    lot: occurrence.lot,
    type: occurrence.type,
    origin: occurrence.origin,
    quantity: occurrence.quantity,
    totalCost: occurrence.totalCost,
    status: occurrence.status,
    reportedAt: occurrence.reportedAt,
    reportedByFirstName: firstName(occurrence.reportedByName),
  };
}
