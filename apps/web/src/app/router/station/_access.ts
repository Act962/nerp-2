// Quem vê e quem edita o Station do NERP (spec station.md, RF-1 e seção 5). Ver: permissão `station`; editar: owner e
// admin. Salas com módulo próprio (galpão) abrem só para quem tem a permissão daquele módulo.
import prisma from "@/lib/db";
import { PAGE_PERMISSION_KEYS, hasFullAccess, memberHasPermission, type PagePermissionKey } from "@/lib/permissions";
import { ROOM_KINDS, type RoomKindKey } from "@/features/station/layout/room-kinds";

export interface StationAccess {
  canView: boolean;
  canEdit: boolean;
  canOpenRoom: (kind: RoomKindKey) => boolean;
  canUsePage: (key: string) => boolean;
}

const isPageKey = (key: string): key is PagePermissionKey => (PAGE_PERMISSION_KEYS as readonly string[]).includes(key);

export async function loadStationAccess(organizationId: string, userId: string): Promise<StationAccess> {
  const member = await prisma.member.findFirst({ where: { organizationId, userId }, select: { role: true, permissions: true } });
  const canUsePage = (key: string) => isPageKey(key) && memberHasPermission(member, key);
  return {
    canView: canUsePage("station"),
    canEdit: Boolean(member && hasFullAccess(member.role)),
    canOpenRoom: (kind) => {
      const room = ROOM_KINDS[kind];
      if (!room.inNerp) return false;
      return room.accessApp === null || canUsePage(room.accessApp);
    },
    canUsePage,
  };
}

export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || "Colega";
