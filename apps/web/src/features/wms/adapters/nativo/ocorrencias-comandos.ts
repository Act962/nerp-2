// Ocorrências de estoque no galpão do próprio NERP (spec wms-p1-ocorrencias). Registrar bloqueia a mercadoria sem mexer
// no saldo; o descarte só baixa o saldo com aprovação de outra pessoa (ou do dono). Toda mudança de situação só
// acontece se a situação ainda é a esperada: dois cliques não descartam duas vezes.
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/db";
import type {
  RegistrarDevolucaoInput,
  RegistrarOcorrenciaInput,
} from "../../ports/galpao-comandos";
import type { EscopoNativo } from "./escopo";
import { movePlanogramItem } from "./mover-lote";
import { findWmsShelf, nextShelfPosition } from "./nivel";
import {
  getOccurrenceAccess,
  OPEN_OCCURRENCE_STATUSES,
} from "./ocorrencias-leitura";

const changedMeanwhile = () =>
  new ORPCError("BAD_REQUEST", {
    message: "A ocorrência mudou enquanto isso; atualize a tela",
  });

async function requireRegister(escopo: EscopoNativo) {
  if (
    !(await getOccurrenceAccess(escopo.organizationId, escopo.userId))
      .canRegister
  ) {
    throw new ORPCError("FORBIDDEN", { message: "Sem permissão de estoque" });
  }
}

async function requireDecider(
  escopo: EscopoNativo,
  occurrenceId: string,
  action: "aprovar" | "recuperar" | "cancelar",
) {
  const [access, occurrence] = await Promise.all([
    getOccurrenceAccess(escopo.organizationId, escopo.userId),
    prisma.stockOccurrence.findFirst({
      where: { id: occurrenceId, organizationId: escopo.organizationId },
      select: { id: true, reportedById: true },
    }),
  ]);
  if (!occurrence)
    throw new ORPCError("NOT_FOUND", { message: "Ocorrência não encontrada" });
  const isOwnReport = occurrence.reportedById === escopo.userId;
  if (action === "cancelar") {
    if (!isOwnReport && !access.canDecide) {
      throw new ORPCError("FORBIDDEN", {
        message: "Só quem registrou ou quem aprova perdas cancela",
      });
    }
    return occurrence;
  }
  if (!access.canDecide) {
    throw new ORPCError("FORBIDDEN", {
      message:
        action === "aprovar"
          ? "Sem permissão para aprovar perda"
          : "Sem permissão para recuperar mercadoria",
    });
  }
  if (isOwnReport && !access.hasFullAccess) {
    throw new ORPCError("FORBIDDEN", {
      message:
        action === "aprovar"
          ? "Quem registrou não aprova a própria perda. Peça a outra pessoa."
          : "Quem registrou não recupera a própria ocorrência. Peça a outra pessoa.",
    });
  }
  return occurrence;
}

/** Registrar no lote de um endereço. Com `moveToShelfId`, leva a quantidade para a área (Avarias, Vencidos) no mesmo passo. */
export async function registrarOcorrencia(
  escopo: EscopoNativo,
  input: RegistrarOcorrenciaInput,
) {
  const { organizationId } = escopo;
  await requireRegister(escopo);
  const created = await prisma.$transaction(async (tx) => {
    const item = await tx.planogramItem.findFirst({
      where: { id: input.lotId, organizationId, planogram: { purpose: "WMS" } },
      select: {
        id: true,
        shelfId: true,
        productId: true,
        quantity: true,
        lot: true,
        expiresAt: true,
        planogram: { select: { floorPlanId: true } },
        product: { select: { costPrice: true } },
        occurrences: {
          where: { status: { in: [...OPEN_OCCURRENCE_STATUSES] } },
          select: { quantity: true },
        },
      },
    });
    if (!item)
      throw new ORPCError("NOT_FOUND", {
        message: "Lote não encontrado no endereço",
      });
    const alreadyBlocked = item.occurrences.reduce(
      (total, occurrence) => total + Number(occurrence.quantity),
      0,
    );
    const free = Number(item.quantity ?? 0) - alreadyBlocked;
    if (input.quantity > free) {
      throw new ORPCError("BAD_REQUEST", {
        message: `O lote tem ${free.toLocaleString("pt-BR")} sem ocorrência aberta`,
      });
    }
    if (input.deliveryLoadId) {
      const load = await tx.deliveryLoad.findFirst({
        where: { id: input.deliveryLoadId, organizationId },
        select: { id: true },
      });
      if (!load)
        throw new ORPCError("NOT_FOUND", { message: "Carga não encontrada" });
    }
    const shelf = await findWmsShelf(tx, organizationId, item.shelfId);
    const occurrence = await tx.stockOccurrence.create({
      data: {
        organizationId,
        floorPlanId: item.planogram.floorPlanId,
        productId: item.productId,
        planogramItemId: item.id,
        address: shelf?.address ?? null,
        lot: item.lot,
        expiresAt: item.expiresAt,
        type: input.type,
        origin: input.origin,
        quantity: input.quantity,
        reason: input.reason,
        unitCost: item.product.costPrice,
        reportedById: escopo.userId,
        deliveryLoadId: input.deliveryLoadId ?? null,
      },
      select: { id: true },
    });
    if (input.taskId) {
      await tx.warehouseTask.updateMany({
        where: { id: input.taskId, organizationId },
        data: { occurrenceId: occurrence.id },
      });
    }
    if (input.moveToShelfId && input.moveToShelfId !== item.shelfId) {
      const moved = await movePlanogramItem(tx, {
        organizationId,
        userId: escopo.userId,
        itemId: item.id,
        toShelfId: input.moveToShelfId,
        quantity: input.quantity,
        occurrenceId: occurrence.id,
      });
      await tx.stockOccurrence.update({
        where: { id: occurrence.id },
        data: { planogramItemId: moved.movedItemId, address: moved.toAddress },
      });
    }
    return occurrence;
  });
  return { id: created.id };
}

export async function pedirDescarte(
  escopo: EscopoNativo,
  occurrenceId: string,
) {
  await requireRegister(escopo);
  const { count } = await prisma.stockOccurrence.updateMany({
    where: {
      id: occurrenceId,
      organizationId: escopo.organizationId,
      status: "BLOQUEADA",
    },
    data: { status: "AGUARDANDO_APROVACAO" },
  });
  if (count === 0) throw changedMeanwhile();
}

/** Aprovar o descarte: baixa o saldo físico (`PERDA` com endereço, lote, custo e ocorrência) e tira a quantidade do lote. */
export async function aprovarDescarte(
  escopo: EscopoNativo,
  occurrenceId: string,
  note: string,
) {
  const { organizationId, userId } = escopo;
  const occurrence = await requireDecider(escopo, occurrenceId, "aprovar");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.stockOccurrence.updateMany({
      where: {
        id: occurrence.id,
        organizationId,
        status: "AGUARDANDO_APROVACAO",
      },
      data: {
        status: "DESCARTADA",
        decidedById: userId,
        decidedAt: new Date(),
        decisionNote: note,
      },
    });
    if (count === 0)
      throw new ORPCError("BAD_REQUEST", {
        message: "A ocorrência precisa estar aguardando aprovação",
      });
    const row = await tx.stockOccurrence.findUniqueOrThrow({
      where: { id: occurrence.id },
      select: {
        productId: true,
        planogramItemId: true,
        quantity: true,
        unitCost: true,
        address: true,
        lot: true,
        product: { select: { currentStock: true } },
        planogramItem: { select: { quantity: true } },
      },
    });
    const quantity = Number(row.quantity);
    if (row.planogramItemId && row.planogramItem) {
      const remaining = Number(row.planogramItem.quantity ?? 0) - quantity;
      if (remaining > 0)
        await tx.planogramItem.update({
          where: { id: row.planogramItemId },
          data: { quantity: remaining },
        });
      else
        await tx.planogramItem.delete({ where: { id: row.planogramItemId } });
    }
    const previousStock = Number(row.product.currentStock);
    const newStock = previousStock - quantity;
    await tx.product.update({
      where: { id: row.productId },
      data: { currentStock: newStock },
    });
    await tx.stockMovement.create({
      data: {
        organizationId,
        productId: row.productId,
        type: "PERDA",
        quantity,
        previousStock,
        newStock,
        unitCost: row.unitCost,
        fromAddress: row.address,
        lot: row.lot,
        occurrenceId: occurrence.id,
        notes: `Descarte aprovado: ${note}`,
        createdById: userId,
      },
    });
  });
}

/** Recuperar: a mercadoria volta ao disponível sem movimento de saldo. Pode voltar a um endereço de armazenagem. */
export async function recuperarOcorrencia(
  escopo: EscopoNativo,
  occurrenceId: string,
  note: string | null,
  toShelfId: string | null,
) {
  const { organizationId, userId } = escopo;
  const occurrence = await requireDecider(escopo, occurrenceId, "recuperar");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.stockOccurrence.updateMany({
      where: {
        id: occurrence.id,
        organizationId,
        status: { in: [...OPEN_OCCURRENCE_STATUSES] },
      },
      data: {
        status: "RECUPERADA",
        decidedById: userId,
        decidedAt: new Date(),
        decisionNote: note || null,
      },
    });
    if (count === 0)
      throw new ORPCError("BAD_REQUEST", {
        message: "A ocorrência já foi decidida",
      });
    const row = await tx.stockOccurrence.findUniqueOrThrow({
      where: { id: occurrence.id },
      select: { planogramItemId: true, quantity: true },
    });
    if (toShelfId && row.planogramItemId) {
      await movePlanogramItem(tx, {
        organizationId,
        userId,
        itemId: row.planogramItemId,
        toShelfId,
        quantity: Number(row.quantity),
        occurrenceId: occurrence.id,
      });
    }
  });
}

/** Cancelar ocorrência registrada por engano: quem registrou ou quem decide. */
export async function cancelarOcorrencia(
  escopo: EscopoNativo,
  occurrenceId: string,
) {
  const occurrence = await requireDecider(escopo, occurrenceId, "cancelar");
  const { count } = await prisma.stockOccurrence.updateMany({
    where: {
      id: occurrence.id,
      organizationId: escopo.organizationId,
      status: { in: [...OPEN_OCCURRENCE_STATUSES] },
    },
    data: {
      status: "CANCELADA",
      decidedById: escopo.userId,
      decidedAt: new Date(),
    },
  });
  if (count === 0)
    throw new ORPCError("BAD_REQUEST", {
      message: "A ocorrência já foi decidida",
    });
}

/** Devolução de cliente: volta ao saldo físico (`DEVOLUCAO`) e entra bloqueada num endereço (Avarias) até a inspeção. */
export async function registrarDevolucao(
  escopo: EscopoNativo,
  input: RegistrarDevolucaoInput,
) {
  const { organizationId, userId } = escopo;
  await requireRegister(escopo);
  const created = await prisma.$transaction(async (tx) => {
    const [product, shelf, sale] = await Promise.all([
      tx.product.findFirst({
        where: { id: input.productId, organizationId },
        select: {
          id: true,
          currentStock: true,
          costPrice: true,
          packWidthMm: true,
          packHeightMm: true,
          packDepthMm: true,
        },
      }),
      findWmsShelf(tx, organizationId, input.shelfId),
      input.saleId
        ? tx.sale.findFirst({
            where: { id: input.saleId, organizationId },
            select: { id: true },
          })
        : null,
    ]);
    if (!product)
      throw new ORPCError("NOT_FOUND", { message: "Produto não encontrado" });
    if (!shelf)
      throw new ORPCError("NOT_FOUND", { message: "Endereço não encontrado" });
    if (input.saleId && !sale)
      throw new ORPCError("NOT_FOUND", { message: "Venda não encontrada" });
    const item = await tx.planogramItem.create({
      data: {
        organizationId,
        planogramId: shelf.planogramId,
        shelfId: shelf.shelfId,
        productId: product.id,
        position: await nextShelfPosition(tx, shelf.shelfId),
        widthMm: product.packWidthMm ?? 0,
        heightMm: product.packHeightMm ?? 0,
        depthMm: product.packDepthMm ?? 0,
        quantity: input.quantity,
        lot: input.lot || null,
        expiresAt: input.expiresAt ?? null,
      },
      select: { id: true },
    });
    const occurrence = await tx.stockOccurrence.create({
      data: {
        organizationId,
        floorPlanId: shelf.floorPlanId,
        productId: product.id,
        planogramItemId: item.id,
        address: shelf.address,
        lot: input.lot || null,
        expiresAt: input.expiresAt ?? null,
        type: "DEVOLUCAO",
        origin: "CLIENTE",
        quantity: input.quantity,
        reason: input.reason,
        unitCost: product.costPrice,
        reportedById: userId,
        saleId: sale?.id ?? null,
      },
      select: { id: true },
    });
    const previousStock = Number(product.currentStock);
    const newStock = previousStock + input.quantity;
    await tx.product.update({
      where: { id: product.id },
      data: { currentStock: newStock },
    });
    await tx.stockMovement.create({
      data: {
        organizationId,
        productId: product.id,
        type: "DEVOLUCAO",
        quantity: input.quantity,
        previousStock,
        newStock,
        unitCost: product.costPrice,
        saleId: sale?.id ?? null,
        toAddress: shelf.address,
        lot: input.lot || null,
        occurrenceId: occurrence.id,
        notes: `Devolução de cliente: ${input.reason}`,
        createdById: userId,
      },
    });
    return occurrence;
  });
  return { id: created.id };
}
