// Meta de tarefas por pessoa por dia do galpão, configurada na sala do galpão do Station (spec station-galpao.md, RF-6).
import "server-only";
import prisma from "@/lib/db";
import { resolveLayout } from "../layout/station-layout";
import { parseStationSettings } from "../lib/station-settings";

/**
 * `undefined`: a empresa ainda não tem Station no NERP (o Órbita usa a meta antiga dele). `null`: tem Station e o
 * galpão não tem meta.
 */
export async function taskGoalOfWarehouse(organizationId: string, warehouseId: string): Promise<number | null | undefined> {
  const station = await prisma.station.findUnique({ where: { organizationId }, select: { templateKey: true, roomNames: true, rooms: true, version: true } });
  if (!station) return undefined;
  const settings = parseStationSettings(station);
  const room = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms).rooms.find(
    (candidate) => candidate.kind === "nerp" && candidate.config?.nerpWarehouseId === warehouseId,
  );
  return room?.config?.taskGoalPerDay ?? null;
}
