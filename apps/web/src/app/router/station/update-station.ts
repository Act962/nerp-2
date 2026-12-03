import { ORPCError } from "@orpc/server";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { checkFreePlan } from "@/features/station/layout/plan-check";
import { defaultRoomPieces } from "@/features/station/layout/default-furniture";
import { ROOM_KINDS } from "@/features/station/layout/room-kinds";
import { resolveLayout, roomAt, type StationLayout } from "@/features/station/layout/station-layout";
import { parseStationSettings, roomNamesSchema, stationRoomsSchema, templateKeySchema, type StationRooms } from "@/features/station/lib/station-settings";
import { isInsideRoom, pieceRows } from "@/features/station/server/furniture-items";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { z } from "zod";
import { loadStationAccess } from "./_access";

/**
 * Só tipos de sala do NERP, sem os vínculos de salas do Órbita (número, workspace, colunas), e galpão só desta empresa
 * (spec station.md, seção 6). Id de fora não é gravado.
 */
async function roomsProblem(organizationId: string, rooms: StationRooms): Promise<string | null> {
  const all = [...rooms.top, ...rooms.bottom];
  if (all.some((room) => !ROOM_KINDS[room.kind].inNerp)) return "Esse tipo de sala é do Órbita Station.";
  if (all.some((room) => room.trackingId || room.workspaceId || Object.keys(room.columnUserIds ?? {}).length)) return "Número, workspace e colunas são do Órbita Station.";
  const warehouseIds = [...new Set(all.flatMap((room) => (room.nerpWarehouseId ? [room.nerpWarehouseId] : [])))];
  if (!warehouseIds.length) return null;
  const found = await prisma.floorPlan.count({ where: { organizationId, purpose: "WMS", id: { in: warehouseIds } } });
  return found === warehouseIds.length ? null : "Um galpão escolhido não pertence a esta empresa.";
}

/** Itens de decoração dentro de uma sala que mudou de lugar vão junto com ela; itens fora de sala ficam onde estão. */
function decorShifts(before: StationLayout, after: StationLayout, items: readonly { id: string; x: number; z: number }[]) {
  return items.flatMap((item) => {
    const room = roomAt(before, item.x, item.z);
    const moved = room ? after.rooms.find((candidate) => candidate.key === room.key && candidate.kind === room.kind) : undefined;
    if (!room || !moved || (moved.cx === room.cx && moved.cz === room.cz)) return [];
    return [{ id: item.id, x: item.x + moved.cx - room.cx, z: item.z + moved.cz - room.cz }];
  });
}

/** Troca o modelo, os nomes e as salas da estação. Só owner e admin; grava só se a versão lida ainda for a atual. */
export const updateStation = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      templateKey: templateKeySchema,
      roomNames: roomNamesSchema,
      /** `null` volta a estação ao modelo. */
      rooms: stationRoomsSchema.nullable().optional(),
      version: z.number().int().min(0),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.org.id;
    const access = await loadStationAccess(organizationId, context.user.id);
    if (!access.canEdit) throw errors.FORBIDDEN({ message: "Só o dono ou um admin monta as salas." });

    const rooms = input.rooms ? { ...input.rooms, vehicleOverrides: {} } : input.rooms;
    const problem = rooms ? await roomsProblem(organizationId, rooms) : null;
    if (problem) throw errors.BAD_REQUEST({ message: problem });
    const after = resolveLayout(input.templateKey, input.roomNames, rooms ?? null);
    const planProblem = checkFreePlan(after)[0];
    if (planProblem) throw errors.BAD_REQUEST({ message: planProblem.message });

    const current = await prisma.station.findUnique({
      where: { organizationId },
      select: { id: true, templateKey: true, roomNames: true, rooms: true, version: true, furnitureAsItems: true },
    });
    if (!current) throw errors.NOT_FOUND({ message: "A estação desta empresa ainda não foi criada." });
    const before = parseStationSettings(current);
    const beforeLayout = resolveLayout(before.templateKey, before.roomNames, before.rooms);
    const items = await prisma.stationItem.findMany({ where: { stationId: current.id }, select: { id: true, x: true, z: true } });
    const shifts = decorShifts(beforeLayout, after, items);
    // Sala nova (ou que trocou de tipo) e vazia nasce com os móveis padrão do tipo dela.
    const shiftById = new Map(shifts.map((shift) => [shift.id, shift]));
    const itemsAfter = items.map((item) => shiftById.get(item.id) ?? item);
    const newRoomPieces = current.furnitureAsItems
      ? after.rooms
          .filter((room) => !beforeLayout.rooms.some((old) => old.key === room.key && old.kind === room.kind))
          .filter((room) => !itemsAfter.some((item) => isInsideRoom(room, item)))
          .flatMap((room) => defaultRoomPieces(room))
      : [];

    const count = await prisma.$transaction(async (tx) => {
      const { count: updated } = await tx.station.updateMany({
        where: { organizationId, version: input.version },
        data: {
          templateKey: input.templateKey,
          roomNames: input.roomNames,
          ...(rooms !== undefined ? { rooms: rooms ?? Prisma.DbNull } : {}),
          version: { increment: 1 },
        },
      });
      if (updated === 0) return 0;
      for (const shift of shifts) {
        await tx.stationItem.updateMany({ where: { id: shift.id, stationId: current.id }, data: { x: shift.x, z: shift.z, version: { increment: 1 } } });
      }
      if (newRoomPieces.length) await tx.stationItem.createMany({ data: pieceRows(newRoomPieces, { organizationId, stationId: current.id, userId: context.user.id }) });
      return updated;
    });
    const station = await prisma.station.findUnique({ where: { organizationId } });
    if (!station) throw errors.NOT_FOUND({ message: "A estação desta empresa ainda não foi criada." });
    if (count === 0) {
      throw new ORPCError("CONFLICT", {
        message: "Outra pessoa alterou a estação antes de você. Veja a versão nova e tente de novo.",
        data: { station: parseStationSettings(station) },
      });
    }
    return { station: parseStationSettings(station) };
  });
