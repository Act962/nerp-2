// Separação de pedidos online na loja (spec station-separacao-de-pedidos, etapa 1). O pedido pago vira uma tarefa de
// separação por item na planta da loja; a equipe pega o pedido inteiro, separa, outra pessoa confere. Fica fora das
// portas do galpão de propósito: aquelas são do depósito (lote, endereço, carga), e a loja não tem nada disso.
import "server-only";
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { getMemberRole } from "@/lib/org-access";
import {
  empresaEstaNoPiloto,
  faltasDoPedido,
  indicadoresDaSeparacao,
  type MotivoDeFalta,
  type PedidoParaIndicador,
  podeConferir,
  ROTULO_DO_MOTIVO,
  type TarefaDoPedido,
  validarQuantidadeSeparada,
} from "../domain/pedido-da-loja";
import { primeiroNome } from "../domain/tarefas";

const OPEN_TASK_STATUSES = ["PENDENTE", "EM_ANDAMENTO"] as const;
const ORDER_TASK_TYPES = ["SEPARACAO", "CONFERENCIA"] as const;
const OPEN_SALE_STATUSES = ["CONFIRMED", "PROCESSING"] as const;
const QUEUE_ORDERS_LIMIT = 50;
const OPEN_TASKS_SCAN_LIMIT = 2000;
const INDICATOR_SALES_LIMIT = 5000;
const SHORTAGE_LIST_LIMIT = 30;

export type EtapaDoPedidoNaLoja = (typeof ORDER_TASK_TYPES)[number];

interface Escopo {
  organizationId: string;
  userId: string;
}

/** Só tarefa de pedido em planta de loja: as do galpão seguem pelas portas do WMS. */
const storeOrderTaskWhere = (organizationId: string) =>
  ({
    organizationId,
    saleId: { not: null },
    type: { in: [...ORDER_TASK_TYPES] },
    floorPlan: { purpose: "LOJA" },
  }) satisfies Prisma.WarehouseTaskWhereInput;

/** D-1: a loja que atende o pedido é a escolhida como Loja 3D do catálogo. Sem ela ou sem planta, não há fila. */
async function plantaDaLojaQueAtende(organizationId: string) {
  const settings = await prisma.catalogSettings.findUnique({
    where: { organizationId },
    select: { store3dStoreId: true },
  });
  if (!settings?.store3dStoreId) return null;
  return prisma.floorPlan.findFirst({
    where: {
      organizationId,
      storeId: settings.store3dStoreId,
      purpose: "LOJA",
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
}

/**
 * RF-1: pedido pago vira uma tarefa de separação por item. Chamado depois do commit da confirmação; a confirmação
 * chega repetida, então a venda é travada e a existência das tarefas é conferida dentro da mesma transação.
 */
export async function gerarSeparacaoDoPedido(saleId: string) {
  const sale = await prisma.sale.findFirst({
    where: {
      id: saleId,
      origin: { not: "PDV" },
      status: { in: [...OPEN_SALE_STATUSES] },
    },
    select: {
      id: true,
      organizationId: true,
      items: { select: { id: true, productId: true, quantity: true } },
    },
  });
  if (!sale || sale.items.length === 0) return { created: 0 };
  if (
    !empresaEstaNoPiloto(
      process.env.STATION_PICKING_ORG_IDS,
      sale.organizationId,
    )
  ) {
    return { created: 0 };
  }
  const floorPlan = await plantaDaLojaQueAtende(sale.organizationId);
  if (!floorPlan) return { created: 0 };

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales" WHERE "id" = ${sale.id} FOR UPDATE`;
    const existing = await tx.warehouseTask.count({
      where: { saleId: sale.id, type: "SEPARACAO" },
    });
    if (existing > 0) return { created: 0 };
    const { count } = await tx.warehouseTask.createMany({
      data: sale.items.map((item) => ({
        organizationId: sale.organizationId,
        floorPlanId: floorPlan.id,
        type: "SEPARACAO" as const,
        saleId: sale.id,
        saleItemId: item.id,
        productId: item.productId,
        quantity: item.quantity,
      })),
    });
    return { created: count };
  });
}

/** Igual ao de cima, para os pontos de confirmação: falha na fila não pode derrubar o pagamento já gravado. */
export async function gerarSeparacaoDoPedidoSemFalhar(saleId: string) {
  try {
    await gerarSeparacaoDoPedido(saleId);
  } catch (error) {
    console.error("Erro ao gerar a separação do pedido", saleId, error);
  }
}

const orderTaskSelect = {
  id: true,
  type: true,
  status: true,
  saleId: true,
  saleItemId: true,
  quantity: true,
  doneQuantity: true,
  assigneeId: true,
  startedAt: true,
  completedAt: true,
  notes: true,
  product: {
    select: { name: true, unit: true, barcode: true, thumbnail: true },
  },
} satisfies Prisma.WarehouseTaskSelect;

async function firstNamesOf(userIds: (string | null)[]) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map<string, string | null>();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, primeiroNome(user.name)]));
}

/**
 * RF-2: a fila da loja, do pedido mais antigo para o mais novo, mais os pedidos conferidos que esperam a entrega.
 * S-3: do cliente só sai o primeiro nome e o número do pedido.
 */
export async function listarPedidosDaLoja(escopo: Escopo) {
  const { organizationId, userId } = escopo;
  const [open, readySales] = await Promise.all([
    prisma.warehouseTask.findMany({
      where: {
        ...storeOrderTaskWhere(organizationId),
        status: { in: [...OPEN_TASK_STATUSES] },
      },
      orderBy: { createdAt: "asc" },
      take: OPEN_TASKS_SCAN_LIMIT,
      select: { saleId: true },
    }),
    prisma.sale.findMany({
      where: {
        organizationId,
        origin: { not: "PDV" },
        status: { in: [...OPEN_SALE_STATUSES] },
        deliveryLoadId: null,
        warehouseTasks: {
          some: {
            type: "CONFERENCIA",
            status: "CONCLUIDA",
            floorPlan: { purpose: "LOJA" },
          },
          none: {
            type: { in: [...ORDER_TASK_TYPES] },
            status: { in: [...OPEN_TASK_STATUSES] },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: QUEUE_ORDERS_LIMIT,
      select: {
        id: true,
        saleNumber: true,
        customer: { select: { name: true } },
      },
    }),
  ]);
  const saleIds = [
    ...new Set(
      open.map((task) => task.saleId).filter((id): id is string => !!id),
    ),
  ].slice(0, QUEUE_ORDERS_LIMIT);

  const [sales, tasks] = await Promise.all([
    prisma.sale.findMany({
      // Pedido cancelado depois de entrar na fila some dela.
      where: {
        id: { in: saleIds },
        organizationId,
        status: { in: [...OPEN_SALE_STATUSES] },
      },
      select: {
        id: true,
        saleNumber: true,
        createdAt: true,
        paidAt: true,
        customer: { select: { name: true } },
      },
    }),
    prisma.warehouseTask.findMany({
      where: {
        ...storeOrderTaskWhere(organizationId),
        saleId: { in: saleIds },
        status: { not: "CANCELADA" },
      },
      orderBy: { createdAt: "asc" },
      select: orderTaskSelect,
    }),
  ]);
  const firstNames = await firstNamesOf(tasks.map((task) => task.assigneeId));
  const saleById = new Map(sales.map((sale) => [sale.id, sale]));

  const orders = saleIds.flatMap((saleId) => {
    const sale = saleById.get(saleId);
    if (!sale) return [];
    const ofSale = tasks.filter((task) => task.saleId === saleId);
    const pickingTasks = ofSale.filter((task) => task.type === "SEPARACAO");
    const hasOpenPicking = pickingTasks.some(
      (task) => task.status !== "CONCLUIDA",
    );
    const stage: EtapaDoPedidoNaLoja = hasOpenPicking
      ? "SEPARACAO"
      : "CONFERENCIA";
    const stageTasks = ofSale.filter((task) => task.type === stage);
    const holderId =
      stageTasks.find((task) => task.status === "EM_ANDAMENTO")?.assigneeId ??
      null;
    return [
      {
        saleId,
        saleNumber: sale.saleNumber,
        customerFirstName: primeiroNome(sale.customer?.name),
        receivedAt: (sale.paidAt ?? sale.createdAt).toISOString(),
        stage,
        holder: !holderId
          ? ("NA_FILA" as const)
          : holderId === userId
            ? ("COMIGO" as const)
            : ("COM_OUTRO" as const),
        holderFirstName: holderId ? (firstNames.get(holderId) ?? null) : null,
        wasPickedByMe: pickingTasks.some((task) => task.assigneeId === userId),
        items: stageTasks.map((task) => ({
          taskId: task.id,
          productName: task.product.name,
          unit: task.product.unit,
          barcode: task.product.barcode,
          thumbnail: task.product.thumbnail || null,
          quantity: Number(task.quantity),
          doneQuantity:
            task.doneQuantity === null ? null : Number(task.doneQuantity),
          isDone: task.status === "CONCLUIDA",
        })),
      },
    ];
  });

  return {
    orders,
    readyOrders: readySales.map((sale) => ({
      saleId: sale.id,
      saleNumber: sale.saleNumber,
      customerFirstName: primeiroNome(sale.customer?.name),
    })),
  };
}

export type PedidoDaFila = Awaited<
  ReturnType<typeof listarPedidosDaLoja>
>["orders"][number];

/**
 * RF-2 e RF-5: pegar o pedido inteiro. É uma atualização condicional: dois ao mesmo tempo, só um leva. Na conferência,
 * quem separou não pega; o dono pega com motivo, que fica na tarefa.
 */
export async function pegarPedido(
  escopo: Escopo,
  input: { saleId: string; stage: EtapaDoPedidoNaLoja; reason?: string | null },
) {
  const { organizationId, userId } = escopo;
  const stageWhere = {
    ...storeOrderTaskWhere(organizationId),
    saleId: input.saleId,
    type: input.stage,
  } satisfies Prisma.WarehouseTaskWhereInput;
  const tasksOfStage = await prisma.warehouseTask.count({ where: stageWhere });
  if (tasksOfStage === 0)
    throw new ORPCError("NOT_FOUND", { message: "Pedido não encontrado" });

  let ownerNote: string | null = null;
  if (input.stage === "CONFERENCIA") {
    const pickers = await prisma.warehouseTask.findMany({
      where: {
        ...storeOrderTaskWhere(organizationId),
        saleId: input.saleId,
        type: "SEPARACAO",
        status: "CONCLUIDA",
      },
      select: { assigneeId: true },
    });
    const pickerIds = pickers.map((task) => task.assigneeId);
    const isOwner =
      pickerIds.includes(userId) &&
      (await getMemberRole(organizationId, userId)) === "owner";
    const rule = podeConferir({
      userId,
      pickerIds,
      isOwner,
      reason: input.reason,
    });
    if (!rule.ok) {
      throw new ORPCError(isOwner ? "BAD_REQUEST" : "FORBIDDEN", {
        message: rule.message,
      });
    }
    if (pickerIds.includes(userId)) {
      ownerNote = `Conferido por quem separou (dono): ${input.reason?.trim()}`;
    }
  }

  const { count } = await prisma.warehouseTask.updateMany({
    where: { ...stageWhere, status: "PENDENTE", assigneeId: null },
    data: {
      status: "EM_ANDAMENTO",
      assigneeId: userId,
      startedAt: new Date(),
      ...(ownerNote ? { notes: ownerNote } : {}),
    },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "Outra pessoa já pegou este pedido",
    });
}

export async function devolverPedido(
  escopo: Escopo,
  input: { saleId: string; stage: EtapaDoPedidoNaLoja },
) {
  const { count } = await prisma.warehouseTask.updateMany({
    where: {
      ...storeOrderTaskWhere(escopo.organizationId),
      saleId: input.saleId,
      type: input.stage,
      status: "EM_ANDAMENTO",
      assigneeId: escopo.userId,
    },
    data: { status: "PENDENTE", assigneeId: null, startedAt: null },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "Só quem pegou o pedido pode devolver",
    });
}

async function myOpenOrderTask(
  escopo: Escopo,
  taskId: string,
  type: EtapaDoPedidoNaLoja,
) {
  const task = await prisma.warehouseTask.findFirst({
    where: {
      ...storeOrderTaskWhere(escopo.organizationId),
      id: taskId,
      type,
    },
    select: {
      id: true,
      status: true,
      assigneeId: true,
      quantity: true,
      saleId: true,
      floorPlanId: true,
      notes: true,
      product: { select: { barcode: true } },
    },
  });
  if (!task?.saleId)
    throw new ORPCError("NOT_FOUND", { message: "Item não encontrado" });
  if (task.status !== "EM_ANDAMENTO" || task.assigneeId !== escopo.userId) {
    throw new ORPCError("FORBIDDEN", {
      message: "Só quem pegou o pedido pode fazer isso",
    });
  }
  return { ...task, saleId: task.saleId };
}

const onlyDigits = (text: string) => text.replace(/\D/g, "");

/**
 * RF-3 e RF-4: confirmar a quantidade pega de um item. Com o último item, nasce a conferência do que foi separado; a
 * venda é travada para dois itens concluídos juntos não deixarem o pedido sem conferência.
 */
export async function separarItem(
  escopo: Escopo,
  input: {
    taskId: string;
    doneQuantity: number;
    reason?: MotivoDeFalta | null;
    scannedBarcode?: string | null;
  },
) {
  const { organizationId, userId } = escopo;
  const task = await myOpenOrderTask(escopo, input.taskId, "SEPARACAO");
  const rule = validarQuantidadeSeparada({
    quantity: Number(task.quantity),
    doneQuantity: input.doneQuantity,
    reason: input.reason,
  });
  if (!rule.ok) throw new ORPCError("BAD_REQUEST", { message: rule.message });
  const scanned = onlyDigits(input.scannedBarcode ?? "");
  if (scanned && scanned !== onlyDigits(task.product.barcode ?? "")) {
    throw new ORPCError("BAD_REQUEST", {
      message: "O código lido é de outro produto",
    });
  }
  const isShort = input.doneQuantity < Number(task.quantity);

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales" WHERE "id" = ${task.saleId} FOR UPDATE`;
    const { count } = await tx.warehouseTask.updateMany({
      where: { id: task.id, status: "EM_ANDAMENTO", assigneeId: userId },
      data: {
        status: "CONCLUIDA",
        doneQuantity: input.doneQuantity,
        completedAt: new Date(),
        notes: isShort && input.reason ? ROTULO_DO_MOTIVO[input.reason] : null,
      },
    });
    if (count === 0)
      throw new ORPCError("BAD_REQUEST", {
        message: "O item mudou enquanto isso; atualize a tela",
      });

    const ofSale = {
      ...storeOrderTaskWhere(organizationId),
      saleId: task.saleId,
    } satisfies Prisma.WarehouseTaskWhereInput;
    const openPicking = await tx.warehouseTask.count({
      where: {
        ...ofSale,
        type: "SEPARACAO",
        status: { in: [...OPEN_TASK_STATUSES] },
      },
    });
    const conferences = await tx.warehouseTask.count({
      where: { ...ofSale, type: "CONFERENCIA" },
    });
    if (openPicking > 0 || conferences > 0) return;
    const picked = await tx.warehouseTask.findMany({
      where: {
        ...ofSale,
        type: "SEPARACAO",
        status: "CONCLUIDA",
        doneQuantity: { gt: 0 },
      },
      select: { saleItemId: true, productId: true, doneQuantity: true },
    });
    if (picked.length === 0) return;
    await tx.warehouseTask.createMany({
      data: picked.map((row) => ({
        organizationId,
        floorPlanId: task.floorPlanId,
        type: "CONFERENCIA" as const,
        saleId: task.saleId,
        saleItemId: row.saleItemId,
        productId: row.productId,
        quantity: row.doneQuantity ?? 0,
        createdById: userId,
      })),
    });
  });
}

/** RF-5: conferir um item. Achou menos do que foi separado: diga o que houve. */
export async function conferirItem(
  escopo: Escopo,
  input: { taskId: string; doneQuantity: number; notes?: string | null },
) {
  const task = await myOpenOrderTask(escopo, input.taskId, "CONFERENCIA");
  const quantity = Number(task.quantity);
  if (input.doneQuantity < 0 || input.doneQuantity > quantity) {
    throw new ORPCError("BAD_REQUEST", {
      message: `A quantidade vai de 0 a ${quantity.toLocaleString("pt-BR")}`,
    });
  }
  const notes = input.notes?.trim() ?? "";
  if (input.doneQuantity < quantity && !notes) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Conferiu menos que o separado: diga o motivo",
    });
  }
  const { count } = await prisma.warehouseTask.updateMany({
    where: { id: task.id, status: "EM_ANDAMENTO", assigneeId: escopo.userId },
    data: {
      status: "CONCLUIDA",
      doneQuantity: input.doneQuantity,
      completedAt: new Date(),
      ...(notes
        ? { notes: task.notes ? `${task.notes}\n${notes}` : notes }
        : {}),
    },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "O item mudou enquanto isso; atualize a tela",
    });
}

/** RF-6: pedido conferido e sem carga foi retirado ou entregue pela loja. Com carga, quem fecha é a carga. */
export async function entregarPedido(escopo: Escopo, saleId: string) {
  const { organizationId } = escopo;
  const ofSale = {
    ...storeOrderTaskWhere(organizationId),
    saleId,
  } satisfies Prisma.WarehouseTaskWhereInput;
  const [checked, open] = await Promise.all([
    prisma.warehouseTask.count({
      where: { ...ofSale, type: "CONFERENCIA", status: "CONCLUIDA" },
    }),
    prisma.warehouseTask.count({
      where: { ...ofSale, status: { in: [...OPEN_TASK_STATUSES] } },
    }),
  ]);
  if (checked === 0 && open === 0)
    throw new ORPCError("NOT_FOUND", { message: "Pedido não encontrado" });
  if (checked === 0 || open > 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "O pedido ainda não foi conferido",
    });
  const now = new Date();
  const { count } = await prisma.sale.updateMany({
    where: {
      id: saleId,
      organizationId,
      deliveryLoadId: null,
      status: { in: [...OPEN_SALE_STATUSES] },
    },
    data: { status: "COMPLETED", completedAt: now },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "Este pedido já foi entregue ou está numa carga",
    });
}

const toTarefaDoPedido = (task: {
  type: string;
  status: string;
  saleItemId: string | null;
  quantity: Prisma.Decimal;
  doneQuantity: Prisma.Decimal | null;
  startedAt: Date | null;
  completedAt: Date | null;
  notes: string | null;
}): TarefaDoPedido => ({
  type: task.type,
  status: task.status,
  saleItemId: task.saleItemId,
  quantity: Number(task.quantity),
  doneQuantity: task.doneQuantity === null ? null : Number(task.doneQuantity),
  startedAt: task.startedAt,
  completedAt: task.completedAt,
  notes: task.notes,
});

/** As tarefas de loja de um pedido, para a página do cliente (RF-6 e RF-7). Vazio = pedido fora da fila. */
export async function tarefasDoPedidoNaLoja(
  organizationId: string,
  saleId: string,
) {
  const tasks = await prisma.warehouseTask.findMany({
    where: {
      ...storeOrderTaskWhere(organizationId),
      saleId,
      status: { not: "CANCELADA" },
    },
    select: {
      type: true,
      status: true,
      saleItemId: true,
      quantity: true,
      doneQuantity: true,
      startedAt: true,
      completedAt: true,
      notes: true,
    },
  });
  return tasks.map(toTarefaDoPedido);
}

/** RF-8: indicadores básicos por loja no período, lidos das tarefas, e os valores a devolver por falta. */
export async function indicadoresDaLoja(organizationId: string, days: number) {
  const since = new Date(Date.now() - days * 24 * 60 * 60_000);
  const groups = await prisma.warehouseTask.groupBy({
    by: ["saleId", "floorPlanId", "type", "status"],
    where: {
      ...storeOrderTaskWhere(organizationId),
      status: { not: "CANCELADA" },
      createdAt: { gte: since },
    },
    _sum: { quantity: true, doneQuantity: true },
    _max: { completedAt: true },
  });
  const saleIds = [
    ...new Set(
      groups.map((group) => group.saleId).filter((id): id is string => !!id),
    ),
  ].slice(0, INDICATOR_SALES_LIMIT);
  const [sales, floorPlans] = await Promise.all([
    prisma.sale.findMany({
      where: { id: { in: saleIds }, organizationId },
      select: { id: true, saleNumber: true, createdAt: true, paidAt: true },
    }),
    prisma.floorPlan.findMany({
      where: {
        organizationId,
        id: { in: [...new Set(groups.map((group) => group.floorPlanId))] },
      },
      select: { id: true, store: { select: { name: true } } },
    }),
  ]);
  const saleById = new Map(sales.map((sale) => [sale.id, sale]));

  interface Acumulado extends PedidoParaIndicador {
    saleId: string;
    floorPlanId: string;
    hasConference: boolean;
    isConferenceDone: boolean;
  }
  const bySale = new Map<string, Acumulado>();
  for (const group of groups) {
    const sale = group.saleId ? saleById.get(group.saleId) : undefined;
    if (!sale) continue;
    const entry = bySale.get(sale.id) ?? {
      saleId: sale.id,
      floorPlanId: group.floorPlanId,
      receivedAt: sale.paidAt ?? sale.createdAt,
      orderedUnits: 0,
      pickedUnits: 0,
      isPickingDone: true,
      readyAt: null,
      hasConference: false,
      isConferenceDone: true,
    };
    const isDone = group.status === "CONCLUIDA";
    if (group.type === "SEPARACAO") {
      entry.orderedUnits += Number(group._sum.quantity ?? 0);
      if (isDone) entry.pickedUnits += Number(group._sum.doneQuantity ?? 0);
      else entry.isPickingDone = false;
    } else {
      entry.hasConference = true;
      if (!isDone) entry.isConferenceDone = false;
      else if (
        group._max.completedAt &&
        (!entry.readyAt || group._max.completedAt > entry.readyAt)
      ) {
        entry.readyAt = group._max.completedAt;
      }
    }
    bySale.set(sale.id, entry);
  }
  const orders = [...bySale.values()].map((entry) => ({
    ...entry,
    readyAt:
      entry.isPickingDone && entry.hasConference && entry.isConferenceDone
        ? entry.readyAt
        : null,
  }));

  const stores = floorPlans.map((floorPlan) => ({
    floorPlanId: floorPlan.id,
    storeName: floorPlan.store.name,
    ...indicadoresDaSeparacao(
      orders.filter((order) => order.floorPlanId === floorPlan.id),
    ),
  }));

  const shortSaleIds = orders
    .filter(
      (order) => order.isPickingDone && order.pickedUnits < order.orderedUnits,
    )
    .sort(
      (first, second) =>
        second.receivedAt.getTime() - first.receivedAt.getTime(),
    )
    .slice(0, SHORTAGE_LIST_LIMIT)
    .map((order) => order.saleId);
  const [shortItems, shortTasks] = await Promise.all([
    prisma.saleItem.findMany({
      where: { saleId: { in: shortSaleIds } },
      select: {
        id: true,
        saleId: true,
        productName: true,
        quantity: true,
        total: true,
      },
    }),
    prisma.warehouseTask.findMany({
      where: {
        ...storeOrderTaskWhere(organizationId),
        saleId: { in: shortSaleIds },
        status: { not: "CANCELADA" },
      },
      select: {
        saleId: true,
        type: true,
        status: true,
        saleItemId: true,
        quantity: true,
        doneQuantity: true,
        startedAt: true,
        completedAt: true,
        notes: true,
      },
    }),
  ]);
  const refunds = shortSaleIds.flatMap((saleId) => {
    const sale = saleById.get(saleId);
    if (!sale) return [];
    const { refundTotal } = faltasDoPedido(
      shortItems
        .filter((item) => item.saleId === saleId)
        .map((item) => ({
          saleItemId: item.id,
          productName: item.productName,
          quantity: Number(item.quantity),
          total: Number(item.total),
        })),
      shortTasks.filter((task) => task.saleId === saleId).map(toTarefaDoPedido),
    );
    return [
      {
        saleId,
        saleNumber: sale.saleNumber,
        receivedAt: (sale.paidAt ?? sale.createdAt).toISOString(),
        refundTotal,
      },
    ];
  });

  return { days, stores, refunds };
}
