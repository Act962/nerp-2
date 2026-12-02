import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { isLiveKitConfigured, liveKitUrl, mintDataOnlyToken } from "@/lib/livekit";
import { firstName, loadStationAccess } from "./_access";

const TOKEN_TTL_SECONDS = 15 * 60;

/** Uma sala do LiveKit por empresa: o token só abre a da empresa ativa (spec station.md, seção 6). */
export const stationRoomName = (organizationId: string) => `nerp:${organizationId}`;

/** Token da presença ao vivo (RF-6). Sem LiveKit configurado, devolve `null` e a estação abre sem os colegas. */
export const getJoinToken = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context, errors }) => {
    const access = await loadStationAccess(context.org.id, context.user.id);
    if (!access.canView) throw errors.FORBIDDEN({ message: "Sem acesso ao Station." });
    const url = liveKitUrl();
    if (!isLiveKitConfigured() || !url) return null;
    const roomName = stationRoomName(context.org.id);
    const token = await mintDataOnlyToken({ roomName, identity: context.user.id, name: firstName(context.user.name), ttlSeconds: TOKEN_TTL_SECONDS });
    return { token, url, roomName };
  });
