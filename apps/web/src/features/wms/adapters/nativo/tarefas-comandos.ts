// Tarefas de armazém no galpão do próprio NERP (spec wms-p2a). A separação nasce da carga em ordem FEFO; concluir tira
// a mercadoria do lote e leva para a vaga de expedição (o saldo não muda: a venda já baixou). Separadas todas, nasce a
// conferência item a item. Toda mudança de situação só acontece se a situação ainda é a esperada.
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { formatAddress, streetCodeOf } from "../../lib/address";
import {
  planejarSeparacao,
  type LinhaParaSeparar,
  type LoteDisponivel,
} from "../../domain/separacao";
import type { ConcluirTarefaInput } from "../../ports/galpao-comandos";
import { OPEN_LOAD_STATUSES } from "./cargas";
import type { EscopoNativo } from "./escopo";
import { movePlanogramItem } from "./mover-lote";
import { criarReposicaoSeFaltar, pickingDoProduto } from "./reposicao";
import {
  getOccurrenceAccess,
  OPEN_OCCURRENCE_STATUSES,
} from "./ocorrencias-leitura";

const OPEN_TASK_STATUSES = ["PENDENTE", "EM_ANDAMENTO"] as const;
/** Só se separa de porta-palete ou de área de armazenagem: recebimento, avarias, vencidos e expedição ficam de fora. */
const PICKABLE_AREA_TYPES = ["PALLET_RACK", "DEPOSIT"] as const;

const normalizeAddress = (address: string) =>
  address.replace(/[^0-9A-Za-z]/g, "").toUpperCase();

/** Vaga onde a mercadoria separada aguarda a carga: a primeira da área de Expedição (ou de Separação). */
async function destinationSlot(
  tx: Prisma.TransactionClient,
  organizationId: string,
  floorPlanId: string,
) {
  for (const area of [
    { type: "EXIT" as const, name: /expedi/i },
    { type: "SECTOR" as const, name: /separa/i },
  ]) {
    const shelves = await tx.planogramShelf.findMany({
      where: {
        organizationId,
        module: {
          fixture: {
            planogram: { purpose: "WMS", floorPlanId },
            mapObject: { type: area.type },
          },
        },
      },
      orderBy: [{ module: { index: "asc" } }, { index: "asc" }],
      take: 60,
      select: {
        id: true,
        index: true,
        module: {
          select: {
            index: true,
            fixture: {
              select: {
                order: true,
                mapObject: { select: { name: true } },
                planogram: {
                  select: {
                    code: true,
                    floorPlan: { select: { addressMask: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const shelf = shelves.find((candidate) =>
      area.name.test(candidate.module.fixture.mapObject?.name ?? ""),
    );
    if (shelf) {
      const { fixture } = shelf.module;
      return {
        shelfId: shelf.id,
        address: formatAddress(fixture.planogram.floorPlan?.addressMask, {
          street: streetCodeOf(fixture.planogram.code),
          building: fixture.order,
          level: shelf.index + 1,
          position: shelf.module.index + 1,
        }),
      };
    }
  }
  return null;
}

/** Gerar a separação da carga: uma tarefa por lote usado, em ordem FEFO. Gerar de novo só cria o que falta. */
export async function gerarSeparacao(
  escopo: EscopoNativo,
  deliveryLoadId: string,
) {
  const { organizationId, userId } = escopo;
  return prisma.$transaction(async (tx) => {
    const load = await tx.deliveryLoad.findFirst({
      where: {
        id: deliveryLoadId,
        organizationId,
        status: { in: [...OPEN_LOAD_STATUSES] },
      },
      select: {
        id: true,
        floorPlanId: true,
        sales: {
          select: {
            id: true,
            items: { select: { id: true, productId: true, quantity: true } },
          },
        },
      },
    });
    if (!load)
      throw new ORPCError("NOT_FOUND", {
        message: "Carga aberta não encontrada",
      });
    const saleItems = load.sales.flatMap((sale) =>
      sale.items.map((item) => ({ ...item, saleId: sale.id })),
    );
    if (saleItems.length === 0)
      throw new ORPCError("BAD_REQUEST", {
        message: "A carga não tem pedidos",
      });

    const existing = await tx.warehouseTask.findMany({
      where: {
        organizationId,
        type: "SEPARACAO",
        status: { not: "CANCELADA" },
        // O que a loja já separou do pedido (sem carga) conta: senão o galpão separaria o mesmo item de novo.
        OR: [
          { deliveryLoadId: load.id },
          {
            deliveryLoadId: null,
            saleId: { in: load.sales.map((sale) => sale.id) },
          },
        ],
      },
      select: {
        saleItemId: true,
        status: true,
        quantity: true,
        doneQuantity: true,
      },
    });
    const plannedByItem = new Map<string, number>();
    for (const task of existing) {
      if (!task.saleItemId) continue;
      const planned =
        task.status === "CONCLUIDA"
          ? Number(task.doneQuantity ?? 0)
          : Number(task.quantity);
      plannedByItem.set(
        task.saleItemId,
        (plannedByItem.get(task.saleItemId) ?? 0) + planned,
      );
    }
    const lines: LinhaParaSeparar[] = saleItems
      .map((item) => ({
        saleId: item.saleId,
        saleItemId: item.id,
        productId: item.productId,
        quantity: Number(item.quantity) - (plannedByItem.get(item.id) ?? 0),
      }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0) return { created: 0, shortages: [] };

    const productIds = [...new Set(lines.map((line) => line.productId))];
    const lots = await tx.planogramItem.findMany({
      where: {
        organizationId,
        productId: { in: productIds },
        planogram: { purpose: "WMS", floorPlanId: load.floorPlanId },
        shelf: {
          module: {
            fixture: {
              OR: [
                { mapObjectId: null },
                { mapObject: { type: { in: [...PICKABLE_AREA_TYPES] } } },
              ],
            },
          },
        },
      },
      select: {
        id: true,
        productId: true,
        shelfId: true,
        quantity: true,
        lot: true,
        expiresAt: true,
        occurrences: {
          where: { status: { in: [...OPEN_OCCURRENCE_STATUSES] } },
          select: { quantity: true },
        },
        warehouseTasks: {
          where: { type: "SEPARACAO", status: { in: [...OPEN_TASK_STATUSES] } },
          select: { quantity: true },
        },
        shelf: {
          select: {
            index: true,
            fixedProductId: true,
            module: {
              select: {
                index: true,
                fixture: {
                  select: {
                    order: true,
                    planogram: {
                      select: {
                        code: true,
                        floorPlan: {
                          select: {
                            addressMask: true,
                            addressingMode: true,
                            pickingMaxLevel: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    const available: LoteDisponivel[] = lots.map((lot) => {
      const { fixture } = lot.shelf.module;
      const blocked = lot.occurrences.reduce(
        (total, occurrence) => total + Number(occurrence.quantity),
        0,
      );
      const reserved = lot.warehouseTasks.reduce(
        (total, task) => total + Number(task.quantity),
        0,
      );
      return {
        lotId: lot.id,
        productId: lot.productId,
        address: formatAddress(fixture.planogram.floorPlan?.addressMask, {
          street: streetCodeOf(fixture.planogram.code),
          building: fixture.order,
          level: lot.shelf.index + 1,
          position: lot.shelf.module.index + 1,
        }),
        lot: lot.lot,
        expiresAt: lot.expiresAt,
        available: Number(lot.quantity ?? 0) - blocked - reserved,
        isPicking:
          fixture.planogram.floorPlan?.addressingMode === "MISTO" &&
          lot.shelf.index + 1 <=
            (fixture.planogram.floorPlan?.pickingMaxLevel ?? 0) &&
          lot.shelf.fixedProductId === lot.productId,
      };
    });

    const { separacoes, faltas } = planejarSeparacao(lines, available);
    const destination = await destinationSlot(
      tx,
      organizationId,
      load.floorPlanId,
    );
    if (separacoes.length > 0) {
      await tx.warehouseTask.createMany({
        data: separacoes.map((separacao) => ({
          organizationId,
          floorPlanId: load.floorPlanId,
          type: "SEPARACAO" as const,
          deliveryLoadId: load.id,
          saleId: separacao.saleId,
          saleItemId: separacao.saleItemId,
          productId: separacao.productId,
          lotId: separacao.lotId,
          fromAddress: separacao.fromAddress,
          toAddress: destination?.address ?? null,
          lot: separacao.lot,
          quantity: separacao.quantity,
          notes: separacao.isOutsidePicking
            ? "Fora do picking: o picking não tinha o suficiente"
            : null,
          createdById: userId,
        })),
      });
    }
    return {
      created: separacoes.length,
      shortages: faltas.map((falta) => ({
        productId: falta.productId,
        quantity: falta.quantity,
      })),
    };
  });
}

async function myOpenTask(
  organizationId: string,
  userId: string,
  taskId: string,
) {
  const task = await prisma.warehouseTask.findFirst({
    where: { id: taskId, organizationId },
    select: {
      id: true,
      type: true,
      status: true,
      assigneeId: true,
      quantity: true,
      lotId: true,
      fromAddress: true,
      toAddress: true,
      floorPlanId: true,
      deliveryLoadId: true,
      saleId: true,
      saleItemId: true,
      productId: true,
    },
  });
  if (!task)
    throw new ORPCError("NOT_FOUND", { message: "Tarefa não encontrada" });
  if (task.status !== "EM_ANDAMENTO" || task.assigneeId !== userId) {
    throw new ORPCError("FORBIDDEN", {
      message: "Só quem pegou a tarefa pode fazer isso",
    });
  }
  return task;
}

export async function pegarTarefa(escopo: EscopoNativo, taskId: string) {
  const { count } = await prisma.warehouseTask.updateMany({
    where: {
      id: taskId,
      organizationId: escopo.organizationId,
      status: "PENDENTE",
      assigneeId: null,
      source: "NERP",
    },
    data: {
      status: "EM_ANDAMENTO",
      assigneeId: escopo.userId,
      startedAt: new Date(),
    },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "Outra pessoa já pegou esta tarefa",
    });
}

/** Leitura do QR do endereço: é o que comprova onde a pessoa está. QR de outro endereço não conta. */
export async function lerEndereco(
  escopo: EscopoNativo,
  taskId: string,
  address: string,
) {
  const task = await myOpenTask(escopo.organizationId, escopo.userId, taskId);
  const scanned = normalizeAddress(address);
  const expected = [task.fromAddress, task.toAddress]
    .filter((value): value is string => !!value)
    .map(normalizeAddress);
  const isRightAddress = expected.includes(scanned);
  if (isRightAddress) {
    await prisma.warehouseTask.update({
      where: { id: task.id },
      data: {
        scannedAt: new Date(),
        scannedAddress: address.trim().toUpperCase(),
      },
    });
  }
  return { isRightAddress };
}

/**
 * Concluir. Separação: move a quantidade do lote para a vaga de expedição (histórico com origem, destino, lote e venda).
 * Separadas todas as da carga, nasce uma conferência por item. Conferência: só registra o conferido.
 */
export async function concluirTarefa(
  escopo: EscopoNativo,
  input: ConcluirTarefaInput,
) {
  const { organizationId, userId } = escopo;
  const task = await myOpenTask(organizationId, userId, input.taskId);
  const quantity = Number(task.quantity);
  if (input.doneQuantity < 0 || input.doneQuantity > quantity) {
    throw new ORPCError("BAD_REQUEST", {
      message: `A quantidade vai de 0 a ${quantity.toLocaleString("pt-BR")}`,
    });
  }
  if (input.doneQuantity < quantity && !input.notes?.trim()) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Separou ou conferiu menos: diga o motivo",
    });
  }
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.warehouseTask.updateMany({
      where: { id: task.id, status: "EM_ANDAMENTO", assigneeId: userId },
      data: {
        status: "CONCLUIDA",
        doneQuantity: input.doneQuantity,
        completedAt: new Date(),
        // Sem motivo novo, fica a observação de quando a tarefa nasceu (ex.: "fora do picking").
        ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      },
    });
    if (count === 0)
      throw new ORPCError("BAD_REQUEST", {
        message: "A tarefa mudou enquanto isso; atualize a tela",
      });
    // Reposição (spec wms-p2c): desce o lote do pulmão para o picking fixo do produto.
    if (task.type === "REPOSICAO") {
      const picking = await pickingDoProduto(
        tx,
        organizationId,
        task.floorPlanId,
        task.productId,
      );
      if (!picking)
        throw new ORPCError("BAD_REQUEST", {
          message: "O produto não tem mais picking neste galpão",
        });
      if (input.doneQuantity > 0 && task.lotId) {
        await movePlanogramItem(tx, {
          organizationId,
          userId,
          itemId: task.lotId,
          toShelfId: picking.shelfId,
          quantity: input.doneQuantity,
        });
      }
      return;
    }
    if (task.type !== "SEPARACAO") return;

    const destination = await destinationSlot(
      tx,
      organizationId,
      task.floorPlanId,
    );
    if (input.doneQuantity > 0 && task.lotId) {
      await movePlanogramItem(tx, {
        organizationId,
        userId,
        itemId: task.lotId,
        toShelfId: destination?.shelfId ?? null,
        quantity: input.doneQuantity,
        saleId: task.saleId,
      });
      await criarReposicaoSeFaltar(
        tx,
        organizationId,
        userId,
        task.floorPlanId,
        task.productId,
      );
    }
    if (!task.deliveryLoadId) return;
    const pending = await tx.warehouseTask.count({
      where: {
        deliveryLoadId: task.deliveryLoadId,
        type: "SEPARACAO",
        status: { in: [...OPEN_TASK_STATUSES] },
      },
    });
    const hasConference = await tx.warehouseTask.count({
      where: {
        deliveryLoadId: task.deliveryLoadId,
        type: "CONFERENCIA",
        status: { not: "CANCELADA" },
      },
    });
    if (pending > 0 || hasConference > 0) return;
    const picked = await tx.warehouseTask.groupBy({
      by: ["saleItemId", "saleId", "productId"],
      where: {
        deliveryLoadId: task.deliveryLoadId,
        type: "SEPARACAO",
        status: "CONCLUIDA",
      },
      _sum: { doneQuantity: true },
    });
    const toConfer = picked.filter(
      (row) => Number(row._sum.doneQuantity ?? 0) > 0,
    );
    if (toConfer.length === 0) return;
    await tx.warehouseTask.createMany({
      data: toConfer.map((row) => ({
        organizationId,
        floorPlanId: task.floorPlanId,
        type: "CONFERENCIA" as const,
        deliveryLoadId: task.deliveryLoadId,
        saleId: row.saleId,
        saleItemId: row.saleItemId,
        productId: row.productId,
        toAddress: destination?.address ?? null,
        fromAddress: destination?.address ?? null,
        quantity: Number(row._sum.doneQuantity ?? 0),
        createdById: userId,
      })),
    });
  });
}

export async function devolverTarefa(escopo: EscopoNativo, taskId: string) {
  const { count } = await prisma.warehouseTask.updateMany({
    where: {
      id: taskId,
      organizationId: escopo.organizationId,
      status: "EM_ANDAMENTO",
      assigneeId: escopo.userId,
    },
    data: {
      status: "PENDENTE",
      assigneeId: null,
      startedAt: null,
      scannedAt: null,
      scannedAddress: null,
    },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "Só quem pegou a tarefa pode devolver",
    });
}

/** Cancelar: quem gerou ou o gestor (dono, administrador ou quem aprova perdas). */
export async function cancelarTarefa(escopo: EscopoNativo, taskId: string) {
  const [access, task] = await Promise.all([
    getOccurrenceAccess(escopo.organizationId, escopo.userId),
    prisma.warehouseTask.findFirst({
      where: { id: taskId, organizationId: escopo.organizationId },
      select: { id: true, createdById: true },
    }),
  ]);
  if (!task)
    throw new ORPCError("NOT_FOUND", { message: "Tarefa não encontrada" });
  if (task.createdById !== escopo.userId && !access.canDecide) {
    throw new ORPCError("FORBIDDEN", {
      message: "Só quem gerou ou o gestor cancela a tarefa",
    });
  }
  const { count } = await prisma.warehouseTask.updateMany({
    where: { id: task.id, status: { in: [...OPEN_TASK_STATUSES] } },
    data: { status: "CANCELADA" },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", { message: "A tarefa já terminou" });
}

/** Tirar pedido da carga ou cancelar a carga: as tarefas abertas dele deixam de fazer sentido. */
export async function cancelarTarefasAbertas(
  tx: Prisma.TransactionClient,
  where: { deliveryLoadId: string; saleId?: string },
) {
  await tx.warehouseTask.updateMany({
    where: { ...where, status: { in: [...OPEN_TASK_STATUSES] } },
    data: { status: "CANCELADA" },
  });
}

/** "Terminar carga": com separação gerada, só depois de toda a conferência concluída (spec wms-p2a, CA-9). */
export async function conferenciaPendente(deliveryLoadId: string) {
  const [picking, openPicking, conferences, openConferences] =
    await Promise.all([
      prisma.warehouseTask.count({
        where: {
          deliveryLoadId,
          type: "SEPARACAO",
          status: { not: "CANCELADA" },
        },
      }),
      prisma.warehouseTask.count({
        where: {
          deliveryLoadId,
          type: "SEPARACAO",
          status: { in: [...OPEN_TASK_STATUSES] },
        },
      }),
      prisma.warehouseTask.count({
        where: {
          deliveryLoadId,
          type: "CONFERENCIA",
          status: { not: "CANCELADA" },
        },
      }),
      prisma.warehouseTask.count({
        where: {
          deliveryLoadId,
          type: "CONFERENCIA",
          status: { in: [...OPEN_TASK_STATUSES] },
        },
      }),
    ]);
  if (picking === 0) return null;
  if (openPicking > 0) return `Faltam ${openPicking} separação(ões) da carga`;
  if (conferences === 0) return "A conferência da carga ainda não foi gerada";
  if (openConferences > 0)
    return `Faltam ${openConferences} conferência(s) da carga`;
  return null;
}

/**
 * A carga saiu: a mercadoria separada para ela deixa a vaga de expedição (spec wms-p2a). Tira de cada lote da
 * expedição o que as separações concluídas da carga levaram para lá, com o histórico de saída; o saldo não muda (a
 * venda já baixou).
 */
export async function baixarExpedicaoDaCarga(
  tx: Prisma.TransactionClient,
  escopo: EscopoNativo,
  deliveryLoadId: string,
  plate: string,
) {
  const picked = await tx.warehouseTask.groupBy({
    by: ["productId", "lot", "saleId"],
    where: { deliveryLoadId, type: "SEPARACAO", status: "CONCLUIDA" },
    _sum: { doneQuantity: true },
  });
  for (const row of picked) {
    let remaining = Number(row._sum.doneQuantity ?? 0);
    if (remaining <= 0) continue;
    const lots = await tx.planogramItem.findMany({
      where: {
        organizationId: escopo.organizationId,
        productId: row.productId,
        lot: row.lot,
        shelf: { module: { fixture: { mapObject: { type: "EXIT" } } } },
      },
      orderBy: { quantity: "asc" },
      select: { id: true, quantity: true },
    });
    for (const lot of lots) {
      if (remaining <= 0) break;
      const quantity = Math.min(remaining, Number(lot.quantity ?? 0));
      if (quantity <= 0) continue;
      remaining -= quantity;
      await movePlanogramItem(tx, {
        organizationId: escopo.organizationId,
        userId: escopo.userId,
        itemId: lot.id,
        toShelfId: null,
        quantity,
        saleId: row.saleId,
        destinationLabel: `Carga ${plate}`,
      });
    }
  }
}
