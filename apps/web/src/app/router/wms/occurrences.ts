import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { avisarEtapaAoOrbita } from "@/features/wms/server/avisar-etapa-ao-orbita";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  discardedCostThisMonth,
  getOccurrenceAccess,
  OPEN_OCCURRENCE_STATUSES,
  occurrenceSelect,
  toOccurrences,
} from "@/features/wms/adapters/nativo/ocorrencias-leitura";
import { comporGalpao, comporGalpaoPor } from "@/features/wms/server/compor";
import prisma from "@/lib/db";
import { z } from "zod";

// Ocorrências de estoque (spec wms-p1-ocorrencias). As regras ficam no adapter (`adapters/nativo/ocorrencias-comandos.ts`);
// aqui só a entrada, o galpão composto e a capacidade da origem (spec wms-p2a).

const OCCURRENCE_TYPES = [
  "AVARIA",
  "VENCIDO",
  "BLOQUEIO",
  "QUARENTENA",
] as const;
const OCCURRENCE_ORIGINS = [
  "RECEBIMENTO",
  "ARMAZENAGEM",
  "SEPARACAO",
  "TRANSPORTE",
  "INVENTARIO",
] as const;
const LIST_LIMIT = 200;

const escopoDe = (context: { org: { id: string }; user: { id: string } }) => ({
  organizationId: context.org.id,
  userId: context.user.id,
});

export const listOccurrences = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      warehouseId: z.string(),
      status: z
        .enum(["OPEN", "DESCARTADA", "RECUPERADA", "CANCELADA"])
        .default("OPEN"),
    }),
  )
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    const galpao = await comporGalpao(escopoDe(context), input.warehouseId);
    const status =
      input.status === "OPEN"
        ? { in: [...OPEN_OCCURRENCE_STATUSES] }
        : input.status;
    const [rows, access, discardedThisMonth] = await Promise.all([
      prisma.stockOccurrence.findMany({
        where: { organizationId, floorPlanId: input.warehouseId, status },
        orderBy:
          input.status === "OPEN"
            ? { reportedAt: "asc" }
            : { decidedAt: "desc" },
        take: LIST_LIMIT,
        select: occurrenceSelect,
      }),
      getOccurrenceAccess(organizationId, context.user.id),
      discardedCostThisMonth(organizationId, input.warehouseId),
    ]);
    const canAct = galpao.capacidades.includes("ocorrencias");
    return {
      occurrences: await toOccurrences(rows),
      access: {
        ...access,
        canRegister: access.canRegister && canAct,
        canDecide: access.canDecide && canAct,
        userId: context.user.id,
      },
      source: galpao.source,
      discardedThisMonth,
    };
  });

/** Registrar no lote de um endereço. Com `moveToShelfId`, leva a quantidade para a área (Avarias, Vencidos) no mesmo passo. */
export const registerOccurrence = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      itemId: z.string(),
      type: z.enum(OCCURRENCE_TYPES),
      origin: z.enum(OCCURRENCE_ORIGINS),
      quantity: z.number().positive().max(1_000_000),
      reason: z.string().trim().min(3).max(500),
      moveToShelfId: z.string().nullable().optional(),
      deliveryLoadId: z.string().nullable().optional(),
      taskId: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const { itemId, ...rest } = input;
    const galpao = await comporGalpaoPor(escopoDe(context), { lotId: itemId });
    const occurrence = await galpao
      .comandos("ocorrencias")
      .registrarOcorrencia({ lotId: itemId, ...rest });
    const registered = await prisma.stockOccurrence.findFirst({
      where: { id: occurrence.id, organizationId: context.org.id },
      select: { floorPlanId: true, reportedById: true },
    });
    if (registered)
      avisarEtapaAoOrbita({
        organizationId: context.org.id,
        step: "ocorrencia",
        refId: occurrence.id,
        userId: registered.reportedById,
        warehouseId: registered.floorPlanId,
      });
    return occurrence;
  });

export const requestDiscard = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ occurrenceId: z.string() }))
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpaoPor(escopoDe(context), {
      occurrenceId: input.occurrenceId,
    });
    await galpao.comandos("ocorrencias").pedirDescarte(input.occurrenceId);
    return { status: "AGUARDANDO_APROVACAO" as const };
  });

/** Aprovar o descarte: baixa o saldo físico. Quem registrou não aprova a própria, exceto dono ou administrador. */
export const approveDiscard = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      occurrenceId: z.string(),
      note: z.string().trim().min(3).max(500),
    }),
  )
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpaoPor(escopoDe(context), {
      occurrenceId: input.occurrenceId,
    });
    await galpao
      .comandos("ocorrencias")
      .aprovarDescarte(input.occurrenceId, input.note);
    return { status: "DESCARTADA" as const };
  });

export const recoverOccurrence = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      occurrenceId: z.string(),
      note: z.string().trim().max(500).optional(),
      toShelfId: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpaoPor(escopoDe(context), {
      occurrenceId: input.occurrenceId,
    });
    await galpao
      .comandos("ocorrencias")
      .recuperarOcorrencia(
        input.occurrenceId,
        input.note || null,
        input.toShelfId ?? null,
      );
    return { status: "RECUPERADA" as const };
  });

export const cancelOccurrence = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ occurrenceId: z.string() }))
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpaoPor(escopoDe(context), {
      occurrenceId: input.occurrenceId,
    });
    await galpao.comandos("ocorrencias").cancelarOcorrencia(input.occurrenceId);
    return { status: "CANCELADA" as const };
  });

/** Devolução de cliente: volta ao saldo físico e entra bloqueada na área de Avarias até a inspeção. */
export const registerReturn = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      productId: z.string(),
      quantity: z.number().positive().max(1_000_000),
      shelfId: z.string(),
      reason: z.string().trim().min(3).max(500),
      saleId: z.string().nullable().optional(),
      lot: z.string().trim().max(60).nullable().optional(),
      expiresAt: z.coerce.date().nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpaoPor(escopoDe(context), {
      shelfId: input.shelfId,
    });
    return galpao.comandos("ocorrencias").registrarDevolucao(input);
  });
