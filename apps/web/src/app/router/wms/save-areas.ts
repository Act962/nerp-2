import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { TIPOS_DE_AREA_EDITAVEIS } from "@/features/wms/ports/galpao-comandos";
import { comporGalpao } from "@/features/wms/server/compor";
import { autorDaAcao } from "@/features/wms/server/membro-pelo-orbita";
import { z } from "zod";

const areaSchema = z.object({
  type: z.enum(TIPOS_DE_AREA_EDITAVEIS),
  name: z.string().trim().max(60).nullable(),
  geometry: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
    rotation: z.number().finite(),
  }),
});

const mudancaSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("create"), area: areaSchema }),
  z.object({
    kind: z.literal("update"),
    id: z.string(),
    expectedUpdatedAt: z.string(),
    area: areaSchema,
  }),
  z.object({
    kind: z.literal("delete"),
    id: z.string(),
    expectedUpdatedAt: z.string(),
  }),
]);

// Áreas da planta desenhadas no Órbita Station (spec wms-planta-pelo-orbita; chave S2S, escopo `stocks:rw`). Quem
// editou vem do Órbita (id e e-mail) e precisa ser membro da empresa da chave.
export const saveAreas = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      floorPlanId: z.string(),
      /** Só pela chave S2S (Órbita). Pela sessão vale o usuário logado. */
      actorUserId: z.string().optional(),
      actorEmail: z.string().email().optional(),
      changes: z.array(mudancaSchema).min(1).max(100),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const userId = await autorDaAcao(context, input);
    if (!userId)
      throw errors.FORBIDDEN({
        message: "Quem editou não é da empresa no NERP",
      });
    const galpao = await comporGalpao(
      { organizationId: context.org.id, userId },
      input.floorPlanId,
    );
    const results = await galpao
      .comandos("areas")
      .salvarAreas(input.floorPlanId, input.changes);
    return { results };
  });
