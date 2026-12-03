// Mobília das salas como itens da estação (spec 0131, seção 15). A conversão roda na primeira leitura da estação e
// uma vez só: a marca `furnitureAsItems` é trocada na mesma transação que cria os itens, então dois membros abrindo ao
// mesmo tempo não duplicam nada (o segundo espera a linha da estação e já a encontra convertida).
import { randomUUID } from "node:crypto";
import { defaultRoomPieces, type DefaultPiece } from "@/features/station/layout/default-furniture";
import { resolveLayout, type RoomLayout } from "@/features/station/layout/station-layout";
import { parseStationSettings } from "@/features/station/lib/station-settings";
import prisma from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export function pieceRows(pieces: readonly DefaultPiece[], ids: { organizationId: string; stationId: string; userId: string }): Prisma.StationItemCreateManyInput[] {
  return pieces.map((piece) => ({
    organizationId: ids.organizationId,
    stationId: ids.stationId,
    itemKey: piece.itemKey,
    requestKey: randomUUID(),
    x: piece.x,
    z: piece.z,
    quarterTurns: piece.quarterTurns,
    role: piece.role,
    createdById: ids.userId,
    updatedById: ids.userId,
  }));
}

/** Converte a mobília automática da estação em itens, se ainda não foi. */
export async function ensureFurnitureItems(organizationId: string, userId: string): Promise<void> {
  const station = await prisma.station.findUnique({
    where: { organizationId },
    select: { id: true, templateKey: true, roomNames: true, rooms: true, version: true, furnitureAsItems: true },
  });
  if (!station || station.furnitureAsItems) return;
  const settings = parseStationSettings(station);
  const layout = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms);
  const rows = pieceRows(
    layout.rooms.flatMap((room) => defaultRoomPieces(room)),
    { organizationId, stationId: station.id, userId },
  );
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.station.updateMany({ where: { id: station.id, furnitureAsItems: false }, data: { furnitureAsItems: true } });
    if (count === 0) return;
    if (rows.length) await tx.stationItem.createMany({ data: rows });
  });
}

/** Itens que ficam dentro da sala (o centro do item no piso dela). */
export function isInsideRoom(room: RoomLayout, point: { x: number; z: number }): boolean {
  return Math.abs(point.x - room.cx) <= room.halfX && Math.abs(point.z - room.cz) <= room.halfZ;
}
