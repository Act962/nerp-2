// Leitura das tarefas de armazém (spec wms-p2a): o resumo que vai no Galpão v1, as listas das telas do NERP e a
// produtividade do gestor. Atraso e produtividade são calculados na leitura, sem rotina por trás.
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import type { GalpaoV1 } from "../../domain/galpao-v1";
import { primeiroNome, tarefaEstaAtrasada } from "../../domain/tarefas";

const OPEN_TASK_STATUSES = ["PENDENTE", "EM_ANDAMENTO"] as const;
/** Teto da fila lida para contar atrasos: acima disso a contagem é aproximada. */
const OPEN_TASKS_LIMIT = 5000;
const LIST_LIMIT = 200;

const startOfToday = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

async function namesOf(userIds: (string | null)[]) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map<string, string>();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, user.name]));
}

/** O que o Galpão v1 leva das tarefas: em andamento com posição comprovada, fila por tipo e contagem do dia. */
export async function lerTarefasDoGalpao(
  organizationId: string,
  floorPlanId: string,
): Promise<GalpaoV1["tasks"]> {
  const now = new Date();
  const [open, doneToday] = await Promise.all([
    prisma.warehouseTask.findMany({
      where: {
        organizationId,
        floorPlanId,
        status: { in: [...OPEN_TASK_STATUSES] },
      },
      orderBy: { createdAt: "asc" },
      take: OPEN_TASKS_LIMIT,
      select: {
        id: true,
        type: true,
        status: true,
        productId: true,
        lotId: true,
        fromAddress: true,
        toAddress: true,
        quantity: true,
        assigneeId: true,
        assigneeName: true,
        startedAt: true,
        scannedAt: true,
        scannedAddress: true,
        deliveryLoad: { select: { arrivedAt: true } },
      },
    }),
    prisma.warehouseTask.groupBy({
      by: ["assigneeId", "assigneeName"],
      where: {
        organizationId,
        floorPlanId,
        status: "CONCLUIDA",
        completedAt: { gte: startOfToday() },
      },
      _count: { _all: true },
    }),
  ]);
  const names = await namesOf([
    ...open.map((task) => task.assigneeId),
    ...doneToday.map((row) => row.assigneeId),
  ]);
  const firstNameOf = (
    assigneeId: string | null,
    assigneeName: string | null,
  ) =>
    primeiroNome(
      assigneeId ? (names.get(assigneeId) ?? assigneeName) : assigneeName,
    );

  const pendingByType = new Map<string, { pending: number; late: number }>();
  const inProgress: GalpaoV1["tasks"]["inProgress"] = [];
  for (const task of open) {
    const isLate = tarefaEstaAtrasada(
      {
        status: task.status,
        startedAt: task.startedAt,
        loadArrivedAt: task.deliveryLoad?.arrivedAt ?? null,
      },
      now,
    );
    if (task.status === "PENDENTE") {
      const entry = pendingByType.get(task.type) ?? { pending: 0, late: 0 };
      entry.pending += 1;
      if (isLate) entry.late += 1;
      pendingByType.set(task.type, entry);
      continue;
    }
    inProgress.push({
      id: task.id,
      type: task.type,
      status: task.status,
      productId: task.productId,
      lotId: task.lotId,
      fromAddress: task.fromAddress,
      toAddress: task.toAddress,
      quantity: Number(task.quantity),
      assigneeId: task.assigneeId,
      assigneeFirstName: firstNameOf(task.assigneeId, task.assigneeName),
      startedAt: task.startedAt?.toISOString() ?? null,
      scannedAt: task.scannedAt?.toISOString() ?? null,
      scannedAddress: task.scannedAddress,
      isLate,
    });
  }
  return {
    inProgress,
    pendingByType: [...pendingByType.entries()].map(([type, counts]) => ({
      type,
      ...counts,
    })),
    doneTodayByAssignee: doneToday.map((row) => ({
      assigneeId: row.assigneeId,
      assigneeFirstName: firstNameOf(row.assigneeId, row.assigneeName),
      done: row._count._all,
    })),
  };
}

const taskListSelect = {
  id: true,
  type: true,
  status: true,
  priority: true,
  source: true,
  fromAddress: true,
  toAddress: true,
  lot: true,
  quantity: true,
  doneQuantity: true,
  assigneeId: true,
  assigneeName: true,
  createdById: true,
  createdAt: true,
  startedAt: true,
  completedAt: true,
  scannedAt: true,
  scannedAddress: true,
  notes: true,
  floorPlanId: true,
  deliveryLoadId: true,
  product: { select: { name: true, unit: true, barcode: true } },
  sale: { select: { saleNumber: true } },
  deliveryLoad: {
    select: { arrivedAt: true, vehicle: { select: { plate: true } } },
  },
} satisfies Prisma.WarehouseTaskSelect;

export async function listarTarefas(
  organizationId: string,
  filtro: {
    floorPlanId?: string;
    assigneeId?: string;
    scope: "OPEN" | "DONE_TODAY";
  },
) {
  const rows = await prisma.warehouseTask.findMany({
    where: {
      organizationId,
      // Tarefa de pedido em planta de loja tem fila própria (`server/pedidos-da-loja.ts`).
      ...(filtro.floorPlanId
        ? { floorPlanId: filtro.floorPlanId }
        : { floorPlan: { purpose: "WMS" } }),
      ...(filtro.assigneeId ? { assigneeId: filtro.assigneeId } : {}),
      ...(filtro.scope === "OPEN"
        ? { status: { in: [...OPEN_TASK_STATUSES] } }
        : { status: "CONCLUIDA", completedAt: { gte: startOfToday() } }),
    },
    // Urgentes primeiro; depois a carga que chegou antes à doca; depois a ordem de criação.
    orderBy: [
      { priority: "desc" },
      { deliveryLoad: { arrivedAt: "asc" } },
      { createdAt: "asc" },
    ],
    take: LIST_LIMIT,
    select: taskListSelect,
  });
  const names = await namesOf(rows.map((row) => row.assigneeId));
  const now = new Date();
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    status: row.status,
    priority: row.priority,
    source: row.source,
    productName: row.product.name,
    unit: row.product.unit,
    barcode: row.product.barcode,
    saleNumber: row.sale?.saleNumber ?? null,
    vehiclePlate: row.deliveryLoad?.vehicle.plate ?? null,
    deliveryLoadId: row.deliveryLoadId,
    floorPlanId: row.floorPlanId,
    fromAddress: row.fromAddress,
    toAddress: row.toAddress,
    lot: row.lot,
    quantity: Number(row.quantity),
    doneQuantity: row.doneQuantity === null ? null : Number(row.doneQuantity),
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeId
      ? (names.get(row.assigneeId) ?? row.assigneeName)
      : row.assigneeName,
    createdById: row.createdById,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    scannedAt: row.scannedAt?.toISOString() ?? null,
    scannedAddress: row.scannedAddress,
    notes: row.notes,
    isLate: tarefaEstaAtrasada(
      {
        status: row.status,
        startedAt: row.startedAt,
        loadArrivedAt: row.deliveryLoad?.arrivedAt ?? null,
      },
      now,
    ),
  }));
}

export type TarefaDaLista = Awaited<ReturnType<typeof listarTarefas>>[number];

/** Produtividade por pessoa no dia e em 7 dias (só para o gestor, na tela do NERP). */
export async function produtividade(
  organizationId: string,
  floorPlanId: string,
) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60_000);
  const today = startOfToday();
  const rows = await prisma.warehouseTask.findMany({
    where: {
      organizationId,
      floorPlanId,
      status: "CONCLUIDA",
      completedAt: { gte: sevenDaysAgo },
    },
    select: {
      assigneeId: true,
      assigneeName: true,
      quantity: true,
      doneQuantity: true,
      startedAt: true,
      completedAt: true,
    },
  });
  const names = await namesOf(rows.map((row) => row.assigneeId));
  const byPerson = new Map<
    string,
    {
      name: string;
      today: number;
      week: number;
      units: number;
      minutes: number;
      timed: number;
      shortfalls: number;
    }
  >();
  for (const row of rows) {
    const key = row.assigneeId ?? `nome:${row.assigneeName ?? "?"}`;
    const entry = byPerson.get(key) ?? {
      name:
        (row.assigneeId ? names.get(row.assigneeId) : row.assigneeName) ?? "?",
      today: 0,
      week: 0,
      units: 0,
      minutes: 0,
      timed: 0,
      shortfalls: 0,
    };
    entry.week += 1;
    if (row.completedAt && row.completedAt >= today) entry.today += 1;
    entry.units += Number(row.doneQuantity ?? 0);
    if (row.startedAt && row.completedAt) {
      entry.minutes +=
        (row.completedAt.getTime() - row.startedAt.getTime()) / 60_000;
      entry.timed += 1;
    }
    if (Number(row.doneQuantity ?? 0) < Number(row.quantity))
      entry.shortfalls += 1;
    byPerson.set(key, entry);
  }
  return [...byPerson.values()]
    .map((entry) => ({
      name: entry.name,
      today: entry.today,
      week: entry.week,
      units: entry.units,
      averageMinutes: entry.timed
        ? Math.round(entry.minutes / entry.timed)
        : null,
      shortfalls: entry.shortfalls,
    }))
    .sort((first, second) => second.week - first.week);
}

/** Andamento da separação e da conferência de cada carga (tela de Entregas). */
export async function andamentoDasCargas(deliveryLoadIds: string[]) {
  if (deliveryLoadIds.length === 0)
    return new Map<
      string,
      {
        picking: number;
        pickingDone: number;
        conference: number;
        conferenceDone: number;
      }
    >();
  const rows = await prisma.warehouseTask.groupBy({
    by: ["deliveryLoadId", "type", "status"],
    where: {
      deliveryLoadId: { in: deliveryLoadIds },
      status: { not: "CANCELADA" },
    },
    _count: { _all: true },
  });
  const progress = new Map<
    string,
    {
      picking: number;
      pickingDone: number;
      conference: number;
      conferenceDone: number;
    }
  >();
  for (const row of rows) {
    if (!row.deliveryLoadId) continue;
    const entry = progress.get(row.deliveryLoadId) ?? {
      picking: 0,
      pickingDone: 0,
      conference: 0,
      conferenceDone: 0,
    };
    const count = row._count._all;
    if (row.type === "SEPARACAO") {
      entry.picking += count;
      if (row.status === "CONCLUIDA") entry.pickingDone += count;
    } else if (row.type === "CONFERENCIA") {
      entry.conference += count;
      if (row.status === "CONCLUIDA") entry.conferenceDone += count;
    }
    progress.set(row.deliveryLoadId, entry);
  }
  return progress;
}
