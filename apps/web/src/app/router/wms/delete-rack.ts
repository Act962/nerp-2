import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { comporGalpaoPor } from "@/features/wms/server/compor";
import { z } from "zod";

// Apaga um porta-palete (prédio) e o lugar dele na planta. Com produto endereçado, recusa: retirar antes, para não
// sumir com o "onde está" sem ninguém perceber.
export const deleteRack = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ rackId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    (
      await comporGalpaoPor(
        { organizationId: context.org.id, userId: context.user.id },
        { rackId: input.rackId },
      )
    ).comandos("estrutura");
    const organizationId = context.org.id;
    const rack = await prisma.planogramFixture.findFirst({
      where: {
        id: input.rackId,
        organizationId,
        kind: "PORTA_PALETE",
        planogram: { purpose: "WMS" },
      },
      select: { id: true, mapObjectId: true },
    });
    if (!rack)
      throw errors.NOT_FOUND({ message: "Porta-palete não encontrado" });
    const itemCount = await prisma.planogramItem.count({
      where: { organizationId, shelf: { module: { fixtureId: rack.id } } },
    });
    if (itemCount > 0)
      throw errors.BAD_REQUEST({
        message: "Retire os produtos do porta-palete antes de apagar",
      });

    await prisma.$transaction([
      prisma.planogramFixture.delete({ where: { id: rack.id } }),
      ...(rack.mapObjectId
        ? [
            prisma.mapObject.deleteMany({
              where: {
                organizationId,
                id: rack.mapObjectId,
                type: "PALLET_RACK",
              },
            }),
          ]
        : []),
    ]);
    return { id: rack.id };
  });
