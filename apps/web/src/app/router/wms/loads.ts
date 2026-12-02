import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { avisarEtapaAoOrbita } from "@/features/wms/server/avisar-etapa-ao-orbita";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  LOADABLE_SALE_STATUSES,
  OPEN_LOAD_STATUSES,
  listDocks,
  listOpenLoads,
  loadSelect,
  toLoads,
} from "@/features/wms/adapters/nativo/cargas";
import { abrirCargaNaDoca } from "@/features/wms/adapters/nativo/patio";
import { andamentoDasCargas } from "@/features/wms/adapters/nativo/tarefas-leitura";
import {
  baixarExpedicaoDaCarga,
  cancelarTarefasAbertas,
  conferenciaPendente,
} from "@/features/wms/adapters/nativo/tarefas-comandos";
import { comporGalpao, comporGalpaoPor } from "@/features/wms/server/compor";
import prisma from "@/lib/db";
import { z } from "zod";

const DISPATCHED_TODAY_LIMIT = 30;
const escopoDe = (context: { org: { id: string }; user: { id: string } }) => ({
  organizationId: context.org.id,
  userId: context.user.id,
});

/** Confere se a origem do galpão da carga permite mexer em cargas (galpão espelhado do ERP é só leitura). */
async function requireLoadCommands(
  context: { org: { id: string }; user: { id: string } },
  loadId: string,
) {
  (
    await comporGalpaoPor(escopoDe(context), { deliveryLoadId: loadId })
  ).comandos("cargas");
}

/** Ordem das situações; "avançar" leva para a próxima. */
const NEXT_STATUS = {
  AT_DOCK: "LOADING",
  LOADING: "LOADED",
  LOADED: "DISPATCHED",
  DISPATCHED: "DELIVERED",
} as const;

/** Docas do galpão, carga aberta em cada uma e as cargas que saíram hoje (tela "Entregas"). */
export const listLoads = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ warehouseId: z.string() }))
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    const galpao = await comporGalpao(escopoDe(context), input.warehouseId);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [docks, openLoads, dispatched] = await Promise.all([
      listDocks(organizationId, input.warehouseId),
      listOpenLoads(organizationId, input.warehouseId),
      prisma.deliveryLoad.findMany({
        where: {
          organizationId,
          floorPlanId: input.warehouseId,
          status: { in: ["DISPATCHED", "DELIVERED"] },
          dispatchedAt: { gte: startOfDay },
        },
        orderBy: { dispatchedAt: "desc" },
        take: DISPATCHED_TODAY_LIMIT,
        select: loadSelect,
      }),
    ]);
    const progress = await andamentoDasCargas(openLoads.map((load) => load.id));
    return {
      docks: docks.map(({ id, name }) => ({ id, name })),
      openLoads: openLoads.map((load) => ({
        ...load,
        progress: progress.get(load.id) ?? null,
      })),
      canAct: galpao.capacidades.includes("cargas"),
      canRunTasks: galpao.capacidades.includes("tarefas"),
      dispatchedToday: await toLoads(dispatched),
    };
  });

export const openLoad = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      warehouseId: z.string(),
      dockId: z.string(),
      vehicleId: z.string(),
      driverId: z.string().nullable(),
    }),
  )
  .handler(async ({ input, context }) => {
    (await comporGalpao(escopoDe(context), input.warehouseId)).comandos(
      "cargas",
    );
    const created = await abrirCargaNaDoca(escopoDe(context), {
      floorPlanId: input.warehouseId,
      dockId: input.dockId,
      vehicleId: input.vehicleId,
      driverId: input.driverId,
    });
    return { id: created.id };
  });

async function requireOpenLoad(organizationId: string, loadId: string) {
  return prisma.deliveryLoad.findFirst({
    where: {
      id: loadId,
      organizationId,
      status: { in: [...OPEN_LOAD_STATUSES] },
    },
    select: { id: true },
  });
}

/** Pedidos que podem entrar numa carga: confirmados ou em processamento, sem outra carga em aberto. */
export const searchLoadableSales = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ query: z.string().trim().max(60) }))
  .handler(async ({ input, context }) => {
    const number = Number(input.query.replace(/\D/g, ""));
    const sales = await prisma.sale.findMany({
      where: {
        organizationId: context.org.id,
        status: { in: [...LOADABLE_SALE_STATUSES] },
        OR: [
          { deliveryLoadId: null },
          { deliveryLoad: { status: { in: ["CANCELLED"] } } },
        ],
        ...(input.query
          ? {
              AND: [
                {
                  OR: [
                    ...(Number.isFinite(number) && number > 0
                      ? [{ saleNumber: number }]
                      : []),
                    {
                      customer: {
                        name: {
                          contains: input.query,
                          mode: "insensitive" as const,
                        },
                      },
                    },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: { saleNumber: "desc" },
      take: 20,
      select: {
        id: true,
        saleNumber: true,
        total: true,
        customer: { select: { name: true } },
      },
    });
    return {
      sales: sales.map((sale) => ({
        id: sale.id,
        saleNumber: sale.saleNumber,
        total: Number(sale.total),
        customerName: sale.customer?.name ?? null,
      })),
    };
  });

export const addSalesToLoad = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      loadId: z.string(),
      saleIds: z.array(z.string()).min(1).max(100),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    await requireLoadCommands(context, input.loadId);
    const organizationId = context.org.id;
    if (!(await requireOpenLoad(organizationId, input.loadId)))
      throw errors.NOT_FOUND({ message: "Carga não encontrada ou já saiu" });
    // Só pedido da organização, entregável e sem outra carga aberta; o resto é ignorado e contado.
    const { count } = await prisma.sale.updateMany({
      where: {
        id: { in: input.saleIds },
        organizationId,
        status: { in: [...LOADABLE_SALE_STATUSES] },
        OR: [
          { deliveryLoadId: null },
          { deliveryLoad: { status: "CANCELLED" } },
        ],
      },
      data: { deliveryLoadId: input.loadId },
    });
    return { added: count, skipped: input.saleIds.length - count };
  });

export const removeSaleFromLoad = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ loadId: z.string(), saleId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    await requireLoadCommands(context, input.loadId);
    const organizationId = context.org.id;
    if (!(await requireOpenLoad(organizationId, input.loadId)))
      throw errors.NOT_FOUND({ message: "Carga não encontrada ou já saiu" });
    await prisma.$transaction(async (tx) => {
      await tx.sale.updateMany({
        where: {
          id: input.saleId,
          organizationId,
          deliveryLoadId: input.loadId,
        },
        data: { deliveryLoadId: null },
      });
      await cancelarTarefasAbertas(tx, {
        deliveryLoadId: input.loadId,
        saleId: input.saleId,
      });
    });
    return { id: input.saleId };
  });

export const advanceLoad = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      loadId: z.string(),
      /** Obrigatório para "Terminar carga": quem clica confirma que conferiu os pedidos no veículo. */
      confirmed: z.boolean().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    await requireLoadCommands(context, input.loadId);
    const load = await prisma.deliveryLoad.findFirst({
      where: { id: input.loadId, organizationId: context.org.id },
      select: {
        id: true,
        status: true,
        floorPlanId: true,
        vehicle: { select: { plate: true } },
        _count: { select: { sales: true } },
      },
    });
    if (!load) throw errors.NOT_FOUND({ message: "Carga não encontrada" });
    const next = NEXT_STATUS[load.status as keyof typeof NEXT_STATUS];
    if (!next)
      throw errors.BAD_REQUEST({
        message: "Esta carga já foi entregue ou cancelada",
      });
    if (next === "LOADED" && !input.confirmed)
      throw errors.BAD_REQUEST({
        message: "Confirme a conferência dos pedidos antes de terminar a carga",
      });
    if (next === "LOADED" && load._count.sales === 0)
      throw errors.BAD_REQUEST({ message: "A carga não tem pedidos" });
    // Com separação gerada, terminar a carga exige a conferência item a item concluída (spec wms-p2a).
    if (next === "LOADED") {
      const missing = await conferenciaPendente(load.id);
      if (missing) throw errors.BAD_REQUEST({ message: missing });
    }
    const now = new Date();
    const userId = context.user.id;
    const stepFields = {
      LOADING: { loadingStartedAt: now, loadingStartedById: userId },
      LOADED: { loadedAt: now, loadedById: userId },
      DISPATCHED: { dispatchedAt: now, dispatchedById: userId },
      DELIVERED: { deliveredAt: now, deliveredById: userId },
    }[next];
    // Só avança se ninguém avançou antes (dois cliques ao mesmo tempo não pulam etapa).
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.deliveryLoad.updateMany({
        where: { id: load.id, status: load.status },
        data: { status: next, ...stepFields },
      });
      if (count === 0)
        throw errors.BAD_REQUEST({
          message: "A carga mudou enquanto isso; atualize a tela",
        });
      // A carga saiu: a mercadoria separada deixa a vaga de expedição (spec wms-p2a).
      if (next === "DISPATCHED")
        await baixarExpedicaoDaCarga(
          tx,
          escopoDe(context),
          load.id,
          load.vehicle.plate,
        );
    });
    if (next === "LOADED" || next === "DELIVERED")
      avisarEtapaAoOrbita({
        organizationId: context.org.id,
        step: next === "LOADED" ? "carregamento_carga" : "entrega",
        refId: load.id,
        userId,
        warehouseId: load.floorPlanId,
      });
    return { status: next };
  });

// Cancelar solta os pedidos (voltam a poder entrar em outra carga) e libera a doca.
export const cancelLoad = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ loadId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    await requireLoadCommands(context, input.loadId);
    const organizationId = context.org.id;
    const load = await requireOpenLoad(organizationId, input.loadId);
    if (!load)
      throw errors.BAD_REQUEST({
        message: "Só dá para cancelar carga que ainda não saiu",
      });
    await prisma.$transaction(async (tx) => {
      await tx.sale.updateMany({
        where: { organizationId, deliveryLoadId: load.id },
        data: { deliveryLoadId: null },
      });
      await tx.deliveryLoad.update({
        where: { id: load.id },
        data: { status: "CANCELLED" },
      });
      await cancelarTarefasAbertas(tx, { deliveryLoadId: load.id });
    });
    return { id: load.id };
  });
