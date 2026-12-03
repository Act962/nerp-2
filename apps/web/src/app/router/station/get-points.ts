import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { readStationPoints } from "@/features/station/server/orbita-points";
import { loadStationAccess } from "./_access";

/** Nível, pontos, ranking do mês e meta do dia de quem está na estação, vindos do Órbita. Só os da própria pessoa. */
export const getPoints = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context, errors }) => {
    const access = await loadStationAccess(context.org.id, context.user.id);
    if (!access.canView) throw errors.FORBIDDEN({ message: "Sem acesso ao Station." });
    return readStationPoints(context.org.id, { id: context.user.id, email: context.user.email });
  });
