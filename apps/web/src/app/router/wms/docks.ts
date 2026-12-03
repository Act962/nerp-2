import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  VEHICLE_KINDS,
  encostarNaDoca,
  liberarDoca,
  quadroDasDocas,
} from "@/features/wms/adapters/nativo/patio";
import { comporGalpao } from "@/features/wms/server/compor";
import { autorDaAcao } from "@/features/wms/server/membro-pelo-orbita";
import { z } from "zod";

// Pátio das docas pelo Órbita Station (spec wms-patio-pelo-orbita; chave S2S, escopo `stocks:rw`). Quem fez vem do
// Órbita (id e e-mail) e precisa ser membro da empresa da chave.
const actorSchema = {
  floorPlanId: z.string(),
  /** Só pela chave S2S (Órbita). Pela sessão vale o usuário logado. */
  actorUserId: z.string().optional(),
  actorEmail: z.string().email().optional(),
};

async function escopoDoOrbita(
  context: { isS2S?: true; org: { id: string }; user: { id: string } },
  input: { floorPlanId: string; actorUserId?: string; actorEmail?: string },
) {
  const organizationId = context.org.id;
  const userId = await autorDaAcao(context, input);
  if (!userId) return null;
  const escopo = { organizationId, userId };
  (await comporGalpao(escopo, input.floorPlanId)).comandos("patio");
  return escopo;
}

export const dockBoard = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ floorPlanId: z.string() }))
  .handler(async ({ input, context }) => {
    await comporGalpao(
      { organizationId: context.org.id, userId: context.user.id },
      input.floorPlanId,
    );
    return quadroDasDocas(context.org.id, input.floorPlanId);
  });

export const dockVehicle = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      ...actorSchema,
      dockNumber: z.number().int().min(1).max(40),
      vehicle: z.union([
        z.object({ id: z.string() }),
        z.object({
          plate: z.string().trim().min(5).max(10),
          kind: z.enum(VEHICLE_KINDS),
        }),
      ]),
      driver: z
        .union([
          z.object({ id: z.string() }),
          z.object({
            name: z.string().trim().min(2).max(80),
            employment: z.enum(["CLT", "TERCEIRO"]),
          }),
        ])
        .nullable(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const escopo = await escopoDoOrbita(context, input);
    if (!escopo)
      throw errors.FORBIDDEN({
        message: "Quem encostou não é da empresa no NERP",
      });
    return encostarNaDoca(escopo, input);
  });

export const releaseDock = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ ...actorSchema, loadId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const escopo = await escopoDoOrbita(context, input);
    if (!escopo)
      throw errors.FORBIDDEN({
        message: "Quem liberou não é da empresa no NERP",
      });
    return liberarDoca(escopo, input);
  });
