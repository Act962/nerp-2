import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpao } from "@/features/wms/server/compor";
import { z } from "zod";

// Planta do galpão com arrastar (spec wms-planta-arrastar): lugar e giro dos porta-paletes. Espelho do ERP recusa
// (capacidade `estrutura`): a sincronização recalcula a posição deles.
export const moveRacks = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      floorPlanId: z.string(),
      moves: z
        .array(
          z.object({
            rackId: z.string(),
            x: z.number().finite(),
            y: z.number().finite(),
            rotation: z.number().finite(),
          }),
        )
        .min(1)
        .max(500),
    }),
  )
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpao(
      { organizationId: context.org.id, userId: context.user.id },
      input.floorPlanId,
    );
    return galpao
      .comandos("estrutura")
      .moverPortaPaletes(input.floorPlanId, input.moves);
  });
