import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { ROOM_APP_KEYS } from "@/features/station/layout/room-kinds";
import { avatarLookSchema } from "@/features/station/lib/avatar-look";
import { parseStationSettings } from "@/features/station/lib/station-settings";
import { ensureFurnitureItems } from "@/features/station/server/furniture-items";
import prisma from "@/lib/db";
import { loadStationAccess } from "./_access";

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

/** Lê a estação da empresa ativa, criando-a no primeiro acesso (spec station.md, RF-2). */
export const getStation = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context, errors }) => {
    const organizationId = context.org.id;
    const access = await loadStationAccess(organizationId, context.user.id);
    if (!access.canView) throw errors.FORBIDDEN({ message: "Sem acesso ao Station." });

    let station = await prisma.station.findUnique({ where: { organizationId } });
    if (!station) {
      try {
        station = await prisma.station.create({ data: { organizationId } });
      } catch (error) {
        // Dois membros abrindo a estação pela primeira vez ao mesmo tempo: o segundo lê a do primeiro.
        if (!isUniqueViolation(error)) throw error;
        station = await prisma.station.findUniqueOrThrow({ where: { organizationId } });
      }
    }
    await ensureFurnitureItems(organizationId, context.user.id);

    const member = await prisma.member.findFirst({ where: { organizationId, userId: context.user.id }, select: { stationAvatar: true } });
    const avatar = avatarLookSchema.safeParse(member?.stationAvatar);
    return {
      station: parseStationSettings(station),
      organizationName: context.org.name,
      // Avatar inválido no banco vira null: o cliente usa o visual padrão.
      avatar: avatar.success ? avatar.data : null,
      canEdit: access.canEdit,
      appAccess: Object.fromEntries(ROOM_APP_KEYS.map((appKey) => [appKey, access.canUsePage(appKey)])),
      // Salas de chat e de produção são do Órbita Station: no NERP ninguém tem acesso a elas.
      roomAccess: { trackingIds: [] as string[], workspaceIds: [] as string[] },
    };
  });
