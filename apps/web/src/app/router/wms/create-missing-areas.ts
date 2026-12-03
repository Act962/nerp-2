import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpao } from "@/features/wms/server/compor";
import { autorDaAcao } from "@/features/wms/server/membro-pelo-orbita";
import { z } from "zod";

// Cria Recebimento, Separação, Expedição, Avarias e Vencidos que faltam no galpão (spec wms-areas-padrao). Chamado pelo
// Órbita Station (chave S2S, escopo `stocks:rw`): quem pediu vem do Órbita e precisa ser membro da empresa.
export const createMissingAreas = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      floorPlanId: z.string(),
      /** Só pela chave S2S (Órbita). Pela sessão vale o usuário logado. */
      actorUserId: z.string().optional(),
      actorEmail: z.string().email().optional(),
      /** `true`: só devolve as áreas com o lugar proposto, sem gravar (o editor do Station mostra antes). */
      preview: z.boolean().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const userId = await autorDaAcao(context, input);
    if (!userId)
      throw errors.FORBIDDEN({
        message: "Quem pediu não é da empresa no NERP",
      });
    const galpao = await comporGalpao(
      { organizationId: context.org.id, userId },
      input.floorPlanId,
    );
    const comandos = galpao.comandos("areas");
    if (input.preview)
      return {
        proposed: await comandos.proporAreasQueFaltam(input.floorPlanId),
        created: [],
        refused: [],
      };
    return {
      proposed: [],
      ...(await comandos.criarAreasQueFaltam(input.floorPlanId)),
    };
  });
