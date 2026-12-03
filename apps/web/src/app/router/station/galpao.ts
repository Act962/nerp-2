import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { areaChangeSchema, encostarNaDocaSchema } from "@/features/station/domain/galpao-v1";
import { resolveLayout } from "@/features/station/layout/station-layout";
import { avatarLookSchema } from "@/features/station/lib/avatar-look";
import { parseStationSettings } from "@/features/station/lib/station-settings";
import { encostarNaDoca, liberarDoca, quadroDasDocas } from "@/features/wms/adapters/nativo/patio";
import type { GalpaoV1 } from "@/features/wms/domain/galpao-v1";
import { comporGalpao } from "@/features/wms/server/compor";
import prisma from "@/lib/db";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { loadStationAccess } from "./_access";

// Sala do galpão do Station do NERP (spec station-galpao.md). Lê e grava direto no WMS (`comporGalpao`), sem S2S. O
// galpão vem sempre da sala gravada na estação desta empresa, nunca do navegador (RF-2).

const procedure = base.use(requireAuthMiddleware).use(requireOrgMiddleware);
const roomInputSchema = z.object({ roomKey: z.string().min(1).max(32) });
const WMS_HREF = (warehouseId: string) => `/wms/${warehouseId}`;
const NEW_SALES_ORDER_HREF = "/forca-de-vendas/pedidos/novo";

type Escopo = { organizationId: string; userId: string };

/** Galpão gravado na sala do galpão. `null` quando a sala não existe ou não é de galpão. */
async function warehouseOfRoom(organizationId: string, roomKey: string) {
  const station = await prisma.station.findUnique({ where: { organizationId }, select: { templateKey: true, roomNames: true, rooms: true, version: true } });
  if (!station) return null;
  const settings = parseStationSettings(station);
  const room = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms).rooms.find((candidate) => candidate.key === roomKey);
  if (room?.kind !== "nerp") return null;
  return { warehouseId: room.config?.nerpWarehouseId ?? null, dockCount: room.docks?.length ?? 0 };
}

/** Confere acesso (ver ou editar o Station e a permissão do galpão) e devolve o galpão da sala. */
async function roomContext(context: { org: { id: string }; user: { id: string } }, roomKey: string, need: "view" | "edit") {
  const escopo: Escopo = { organizationId: context.org.id, userId: context.user.id };
  const access = await loadStationAccess(escopo.organizationId, escopo.userId);
  const isAllowed = need === "edit" ? access.canEdit : access.canView && access.canOpenRoom("nerp");
  if (!isAllowed) throw new ORPCError("FORBIDDEN", { message: need === "edit" ? "Só o dono ou um admin muda a planta." : "Sem acesso ao galpão." });
  const room = await warehouseOfRoom(escopo.organizationId, roomKey);
  if (!room) throw new ORPCError("NOT_FOUND", { message: "Sala do galpão não encontrada." });
  return { escopo, ...room };
}

/** Avatar de quem está com tarefa em andamento: só membros desta empresa. */
async function operatorLooksOf(organizationId: string, snapshot: GalpaoV1) {
  const userIds = [...new Set(snapshot.tasks.inProgress.flatMap((task) => (task.assigneeId ? [task.assigneeId] : [])))];
  if (userIds.length === 0) return {};
  const members = await prisma.member.findMany({ where: { organizationId, userId: { in: userIds } }, select: { userId: true, stationAvatar: true } });
  return Object.fromEntries(members.map((member) => [member.userId, avatarLookSchema.safeParse(member.stationAvatar).data ?? null]));
}

/** Galpões do WMS para o editor de salas. */
export const listWarehousesForEditor = procedure.handler(async ({ context, errors }) => {
  const access = await loadStationAccess(context.org.id, context.user.id);
  if (!access.canEdit) throw errors.FORBIDDEN({ message: "Só o dono ou um admin monta as salas." });
  const floorPlans = await prisma.floorPlan.findMany({
    where: { organizationId: context.org.id, purpose: "WMS" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, widthM: true, heightM: true, ceilingHeightM: true, branchCode: true, store: { select: { name: true } }, _count: { select: { wmsStreets: true } } },
  });
  return {
    status: "connected" as const,
    message: null,
    warehouses: floorPlans.map((floorPlan) => ({
      id: floorPlan.id,
      name: floorPlan.name,
      storeName: floorPlan.store.name,
      widthM: floorPlan.widthM,
      lengthM: floorPlan.heightM,
      ceilingHeightM: floorPlan.ceilingHeightM,
      branchCode: floorPlan.branchCode,
      streetCount: floorPlan._count.wmsStreets,
    })),
  };
});

/** "O galpão mudou?": o navegador pergunta a cada 30 s com a pessoa na sala e só baixa o galpão quando muda. */
export const getWarehouseVersion = procedure.input(roomInputSchema).handler(async ({ input, context }) => {
  const room = await roomContext(context, input.roomKey, "view");
  if (!room.warehouseId) return { status: "unlinked" as const, version: null };
  const galpao = await comporGalpao(room.escopo, room.warehouseId);
  const versao = await galpao.leitura.lerVersao(room.warehouseId);
  return versao ? { status: "connected" as const, version: versao.version } : { status: "error" as const, version: null };
});

/** O galpão desenhado na sala, com o avatar de quem tem tarefa em andamento. */
export const getWarehouse = procedure.input(roomInputSchema).handler(async ({ input, context }) => {
  const room = await roomContext(context, input.roomKey, "view");
  const empty = { snapshot: null, nerpWarehouseUrl: null, nerpSalesOrderUrl: null, operatorLooks: {} };
  if (!room.warehouseId) return { status: "unlinked" as const, message: "Escolha o galpão desta sala no editor da estação.", ...empty };
  const galpao = await comporGalpao(room.escopo, room.warehouseId);
  const snapshot = await galpao.leitura.lerGalpao(room.warehouseId);
  if (!snapshot) return { status: "error" as const, message: "Galpão não encontrado no WMS.", ...empty };
  return {
    status: "connected" as const,
    message: null,
    snapshot,
    operatorLooks: await operatorLooksOf(room.escopo.organizationId, snapshot),
    nerpWarehouseUrl: WMS_HREF(room.warehouseId),
    nerpSalesOrderUrl: NEW_SALES_ORDER_HREF,
  };
});

/** Áreas desenhadas no editor da planta. Galpão espelhado do ERP aceita só áreas (capacidade `areas`). */
export const saveAreas = procedure
  .input(roomInputSchema.extend({ changes: z.array(areaChangeSchema).min(1).max(100) }))
  .handler(async ({ input, context, errors }) => {
    const room = await roomContext(context, input.roomKey, "edit");
    if (!room.warehouseId) throw errors.NOT_FOUND({ message: "Sala do galpão sem galpão." });
    const galpao = await comporGalpao(room.escopo, room.warehouseId);
    return { results: await galpao.comandos("areas").salvarAreas(room.warehouseId, input.changes) };
  });

/** Áreas do processo que faltam, com o lugar proposto; o editor mostra e só grava no "Salvar". */
export const proposeMissingAreas = procedure.input(roomInputSchema).handler(async ({ input, context, errors }) => {
  const room = await roomContext(context, input.roomKey, "edit");
  if (!room.warehouseId) throw errors.NOT_FOUND({ message: "Sala do galpão sem galpão." });
  const galpao = await comporGalpao(room.escopo, room.warehouseId);
  return { areas: await galpao.comandos("areas").proporAreasQueFaltam(room.warehouseId) };
});

async function dockContext(context: { org: { id: string }; user: { id: string } }, roomKey: string) {
  const room = await roomContext(context, roomKey, "view");
  if (!room.warehouseId) throw new ORPCError("NOT_FOUND", { message: "Sala do galpão sem galpão." });
  // Confere que a origem do galpão aceita o pátio (o espelho do ERP aceita).
  (await comporGalpao(room.escopo, room.warehouseId)).comandos("patio");
  return { escopo: room.escopo, warehouseId: room.warehouseId, dockCount: room.dockCount };
}

export const getDockBoard = procedure.input(roomInputSchema).handler(async ({ input, context }) => {
  const dock = await dockContext(context, input.roomKey);
  return { dockCount: dock.dockCount, ...(await quadroDasDocas(dock.escopo.organizationId, dock.warehouseId)) };
});

export const dockVehicle = procedure.input(roomInputSchema.merge(encostarNaDocaSchema)).handler(async ({ input, context, errors }) => {
  const dock = await dockContext(context, input.roomKey);
  if (input.dockNumber > dock.dockCount) throw errors.BAD_REQUEST({ message: "A sala não tem essa doca." });
  const { roomKey: _roomKey, ...encostar } = input;
  await encostarNaDoca(dock.escopo, { ...encostar, floorPlanId: dock.warehouseId });
  return { ok: true };
});

export const releaseDock = procedure.input(roomInputSchema.extend({ loadId: z.string().min(1) })).handler(async ({ input, context }) => {
  const dock = await dockContext(context, input.roomKey);
  await liberarDoca(dock.escopo, { floorPlanId: dock.warehouseId, loadId: input.loadId });
  return { ok: true };
});
