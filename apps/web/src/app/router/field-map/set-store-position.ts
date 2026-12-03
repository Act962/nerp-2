import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { isInBrazil } from "@/lib/brazil-bounds";
import prisma from "@/lib/db";
import { z } from "zod";
import { canManageStores } from "./_can-manage-stores";

/**
 * Corrige o pino de uma loja já cadastrada.
 *
 * Entra como `MANUAL`, igual a cadastrar pelo clique no mapa: é uma pessoa
 * dizendo onde a loja está, e isso vale mais que o geocode ou a média das
 * fotos — nenhuma rodada automática sobrescreve depois. É também o que faz a
 * captura passar a marcar "fora da loja" a partir deste ponto.
 */
export const setStorePosition = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string(),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }),
  )
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    if (!(await canManageStores(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({
        message: "Você não tem permissão para editar clientes",
      });
    }
    if (!isInBrazil(input.latitude, input.longitude)) {
      throw errors.BAD_REQUEST({
        message: "O ponto escolhido está fora do Brasil",
      });
    }

    const store = await prisma.store.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true },
    });
    if (!store) throw errors.NOT_FOUND({ message: "Cliente não encontrado" });

    await prisma.store.update({
      where: { id: store.id },
      data: {
        latitude: input.latitude,
        longitude: input.longitude,
        geoSource: "MANUAL",
        geoStatus: "OK",
        geoPrecision: "manual",
        geoError: null,
        geoUpdatedAt: new Date(),
      },
    });

    return { id: store.id };
  });
